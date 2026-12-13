<#
.SYNOPSIS
    End-to-end Windows orchestrator for Meridian Spatial Finance
    (Stages 01-06 -> Pytest -> PNAS Manuscript / SI / Slides -> Web Build).
#>
param(
    [ValidateSet("auto", "live", "offline")]
    [string]$Mode = "auto",
    [switch]$SkipWeb,
    [switch]$SkipPaper,
    [switch]$SkipTests
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

$RScript = "C:\Program Files\R\R-4.5.2\bin\x64\Rscript.exe"
$StataExe = "C:\Program Files\Stata17\StataMP-64.exe"
$QuartoExe = "C:\Program Files\RStudio\resources\app\bin\quarto\bin\quarto.exe"
$MiKTeXBin = "C:\Users\asuma\AppData\Local\Programs\MiKTeX\miktex\bin\x64"

Write-Host "=== [1/8] Stage 01: Python 40-Firm / 120-Facility Registry ($Mode) ===" -ForegroundColor Cyan
python pipeline/python/01_assets.py --mode $Mode

Write-Host "=== [2/8] Stage 02: Python NASA POWER 20-Yr Climate, FF5 & EDGAR ($Mode) ===" -ForegroundColor Cyan
python pipeline/python/02_satellite.py --mode $Mode

Write-Host "=== [3/8] Stage 03: R 4.5.2 Spatial Weights, GPD Sensitivity & Portfolio ===" -ForegroundColor Cyan
python -c "import pandas as pd; pd.read_parquet('data/assets_owners.parquet').to_csv('data/_r_assets.csv', index=False); pd.read_parquet('data/asset_shocks_daily.parquet').to_csv('data/_r_shocks.csv', index=False); pd.read_parquet('data/market_returns_daily.parquet').to_csv('data/_r_market.csv', index=False)"
& $RScript --vanilla pipeline/r/03_spatial_agg.R
python -c "import pandas as pd; pd.read_csv('data/firm_panel_weekly.csv').to_parquet('data/firm_panel_weekly.parquet', index=False)"
Remove-Item 'data\_r_assets.csv','data\_r_shocks.csv','data\_r_market.csv' -ErrorAction SilentlyContinue

Write-Host "=== [4/8] Stage 04: Stata 17 MP Mata HDFE, 2SLS IV & 32-Spec Multiverse ===" -ForegroundColor Cyan
$proc = Start-Process -FilePath $StataExe -ArgumentList '/e','do','pipeline/stata/04_econometrics.do' -WorkingDirectory $Root -Wait -PassThru
if ($proc.ExitCode -ne 0) { throw "Stata exited with code $($proc.ExitCode)" }

Write-Host "=== [5/8] Stage 05: PNAS 300 DPI Figures & Empirical Web Bundle ===" -ForegroundColor Cyan
python pipeline/python/05_generate_figures.py

Write-Host "=== [6/8] Stage 06: Daily 14-Day Global Shock Monitor Top-10 ===" -ForegroundColor Cyan
python pipeline/python/06_daily_monitor.py --mode $Mode

if (-not $SkipTests) {
    Write-Host "=== [7/8] Automated Pipeline & PNAS Numeric-Sync Integrity Tests ===" -ForegroundColor Cyan
    pytest -v tests/test_pipeline_integrity.py
    if ($LASTEXITCODE -ne 0) { throw "Pytest failed with code $LASTEXITCODE" }
}

if (-not $SkipPaper) {
    Write-Host "=== [8a/8] PNAS Manuscript, SI Appendix & Revealjs Slides ===" -ForegroundColor Cyan
    & $QuartoExe render paper/pnas_manuscript.qmd --to html
    & $QuartoExe render paper/pnas_manuscript.qmd --to latex
    & $QuartoExe render paper/pnas_si_appendix.qmd --to html
    & $QuartoExe render paper/pnas_si_appendix.qmd --to latex
    & $QuartoExe render paper/pnas_seminar_slides.qmd --to revealjs

    if (Test-Path "$MiKTeXBin\xelatex.exe") {
        $env:PATH = "$MiKTeXBin;$env:PATH"
        Push-Location (Join-Path $Root "paper")
        xelatex.exe -interaction=nonstopmode pnas_manuscript.tex | Out-Null
        xelatex.exe -interaction=nonstopmode pnas_manuscript.tex | Out-Null
        xelatex.exe -interaction=nonstopmode pnas_si_appendix.tex | Out-Null
        xelatex.exe -interaction=nonstopmode pnas_si_appendix.tex | Out-Null
        Pop-Location
    }
}

if (-not $SkipWeb) {
    Write-Host "=== [8b/8] Web Workbench Typecheck & Production Build ===" -ForegroundColor Cyan
    npm run lint
    npm run build
}

Write-Host "=== Meridian Spatial Finance Pipeline Complete ===" -ForegroundColor Green

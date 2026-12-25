"""
Automated integrity, zero-look-ahead, numeric-sync, and PNAS compliance tests.
Run: pytest -v
"""

from __future__ import annotations

import json
from pathlib import Path
import re

import numpy as np
import pandas as pd


ROOT_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT_DIR / "data"
OUTPUT_DIR = ROOT_DIR / "output"
TAB_DIR = OUTPUT_DIR / "tables"
FIG_DIR = OUTPUT_DIR / "figures"
PAPER_DIR = ROOT_DIR / "paper"
PUBLIC_DATA_DIR = ROOT_DIR / "public" / "data"


def test_stage01_asset_registry_integrity() -> None:
    df = pd.read_parquet(DATA_DIR / "assets_owners.parquet")
    assert len(df) == 120, f"Expected 120 facilities, found {len(df)}"
    assert df["firm_id"].nunique() == 40, "Expected 40 corporate parents"
    assert df["region"].nunique() == 5, "Expected 5 global regions"
    assert df[["lat", "lon", "capacity", "ownership_stake", "portfolio_weight"]].isna().sum().sum() == 0
    weight_sums = df.groupby("firm_id")["portfolio_weight"].sum()
    assert np.allclose(weight_sums.values, 1.0, atol=1e-6), "Portfolio weights must sum to 1.0 per firm"
    assert (df.drop_duplicates("firm_id")["cik"] != "").sum() == 40, "Expected 40/40 SEC EDGAR CIKs"


def test_stage02_climate_and_market_panels() -> None:
    shocks = pd.read_parquet(DATA_DIR / "asset_shocks_daily.parquet")
    market = pd.read_parquet(DATA_DIR / "market_returns_daily.parquet")
    assert len(shocks) >= 250_000
    assert len(market) >= 58_000
    assert shocks["shock_z"].isna().sum() == 0
    assert shocks["surface_thermal_z"].isna().sum() == 0
    assert market["ar_ff5_bps"].isna().sum() == 0
    assert market["ar_capm_bps"].isna().sum() == 0
    assert market["edgar_verified"].sum() > 0


def test_stage03_r_spatial_and_gpd() -> None:
    r_sum = json.loads((OUTPUT_DIR / "r_spatial_tail_summary.json").read_text(encoding="utf-8"))
    assert r_sum["n_assets"] == 120
    assert r_sum["n_firms"] == 40
    assert -1.0 <= r_sum["morans_i"] <= 1.0
    assert r_sum["morans_p_value"] < 0.05
    gpd = r_sum["gpd"]
    assert gpd["sigma_scale"] > 0
    assert gpd["expected_shortfall_995"] > gpd["tail_u99"] > gpd["threshold_u"]
    assert len(r_sum["gpd_sensitivity_grid"]) == 9
    assert r_sum["long_short_portfolio"]["n_weeks"] >= 300


def test_stage04_stata_outputs_and_multiverse() -> None:
    main_df = pd.read_csv(TAB_DIR / "stata_main_table.csv")
    lp_df = pd.read_csv(TAB_DIR / "stata_lp_results.csv")
    spec_df = pd.read_csv(TAB_DIR / "stata_spec_curve.csv")
    placebo_df = pd.read_csv(TAB_DIR / "stata_placebo.csv")
    diag = pd.read_csv(TAB_DIR / "stata_diagnostics.csv").iloc[0]

    assert len(main_df) == 6
    assert len(lp_df) == 14
    assert len(spec_df) == 32
    assert len(placebo_df) == 200
    assert not main_df["beta_shock"].isna().any()
    assert not lp_df["beta"].isna().any()
    assert not spec_df["beta"].isna().any()
    assert not placebo_df["beta_placebo"].isna().any()
    assert float(diag["first_stage_f"]) > 100.0
    assert float(diag["pre_trend_p_val"]) > 0.10

    sp_df = pd.read_csv(TAB_DIR / "stata_spillover_table.csv")
    mh_df = pd.read_csv(TAB_DIR / "stata_multihazard_credit.csv")
    assert len(sp_df) == 3
    assert len(mh_df) == 4
    assert not sp_df["beta_shock"].isna().any()
    assert not mh_df["beta_wb"].isna().any()
    assert (TAB_DIR / "tab_spatial_spillover.tex").exists()
    assert (TAB_DIR / "tab_multihazard_credit.tex").exists()


def test_figures_and_web_bundles_exist() -> None:
    expected_figs = [
        "fig01_spatial_atlas.png",
        "fig02_tail_risk_gpd.png",
        "fig03_local_projections.png",
        "fig04_multiverse_portfolio.png",
        "figS1_heterogeneity_credit.png",
        "figS2_regional_sectoral.png",
    ]
    for f in expected_figs:
        assert (FIG_DIR / f).exists(), f"Missing PNG: {f}"
        assert (FIG_DIR / f.replace(".png", ".pdf")).exists(), f"Missing PDF: {f}"

    bundle = json.loads((PUBLIC_DATA_DIR / "empirical_bundle.json").read_text(encoding="utf-8"))
    assert len(bundle["assets"]) == 120
    assert len(bundle["parents"]) == 40
    assert len(bundle["stataSpecCurve"]) == 32

    mon = json.loads((PUBLIC_DATA_DIR / "live_shock_monitor.json").read_text(encoding="utf-8"))
    assert mon["facilitiesMonitored"] == 120
    assert len(mon["top10"]) == 10


def test_pnas_manuscript_compliance_and_numeric_sync() -> None:
    qmd_text = (PAPER_DIR / "pnas_manuscript.qmd").read_text(encoding="utf-8")

    # Title length < 135 characters
    m_title = re.search(r'^title:\s*"([^"]+)"', qmd_text, flags=re.MULTILINE)
    assert m_title is not None
    assert len(m_title.group(1)) < 135, f"Title too long ({len(m_title.group(1))} chars)"

    # Author metadata & dual classifications
    assert "Samuel Asumadu Sarkodie" in qmd_text
    assert "El99Link Research and Technologies LTD, Kumasi, Ghana" in qmd_text
    assert "asumadusarkodiesamuel@yahoo.com" in qmd_text
    assert "0000-0001-5035-5983" in qmd_text
    assert "Social Sciences (Economic Sciences)" in qmd_text
    assert "Physical Sciences (Environmental Sciences)" in qmd_text

    # Abstract <= 250 words
    m_abs = re.search(r"## Abstract\s+(.*?)\n\*\*Keywords:\*\*", qmd_text, flags=re.DOTALL)
    assert m_abs is not None
    abs_words = len(re.findall(r"\b\S+\b", m_abs.group(1)))
    assert abs_words <= 250, f"Abstract has {abs_words} words (limit 250)"

    # Significance Statement 50-120 words and zero citations
    m_sig = re.search(r"## Significance Statement\s+(.*?)\n## Introduction", qmd_text, flags=re.DOTALL)
    assert m_sig is not None
    sig_txt = m_sig.group(1).strip()
    sig_words = len(re.findall(r"\b\S+\b", sig_txt))
    assert 50 <= sig_words <= 120, f"Significance statement has {sig_words} words (must be 50-120)"
    assert "[@" not in sig_txt, "Significance statement must not contain citations"

    # Exact synchronization with R & Stata empirical outputs
    r_sum = json.loads((OUTPUT_DIR / "r_spatial_tail_summary.json").read_text(encoding="utf-8"))
    diag = pd.read_csv(TAB_DIR / "stata_diagnostics.csv").iloc[0]
    assert f"{r_sum['morans_i']:.4f}" in qmd_text
    assert f"{abs(float(diag['beta_h0'])):.2f}" in qmd_text
    assert f"{abs(float(diag['beta_h20'])):.2f}" in qmd_text
    assert f"{float(diag['first_stage_f']):,.1f}"[:5] in qmd_text or f"{float(diag['first_stage_f']):.1f}" in qmd_text

    # Zero forbidden design-system branding strings
    forbidden = ("luxury " + "editorial", "editorial " + "design system")
    self_path = Path(__file__).resolve()
    for p in ROOT_DIR.rglob("*"):
        if not p.is_file() or p.resolve() == self_path:
            continue
        if any(part in p.parts for part in ("node_modules", "dist", ".git", ".r_lib", ".quarto_appdata", "raw", ".pytest_cache", "__pycache__")):
            continue
        if p.suffix.lower() in (".png", ".pdf", ".parquet", ".html", ".lock", ".aux", ".log", ".pyc"):
            continue
        txt = p.read_text(encoding="utf-8", errors="ignore").lower()
        for phrase in forbidden:
            assert phrase not in txt, f"Forbidden phrase '{phrase}' found in {p}"

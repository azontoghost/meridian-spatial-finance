# Meridian Spatial Finance

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25156857.svg)](https://doi.org/10.5281/zenodo.25156857)
[![Live Workbench](https://img.shields.io/badge/Workbench-Live_GitHub_Pages-0f4c5c)](https://azontoghost.github.io/meridian-spatial-finance/)

**Satellite-Observed Physical Climate Shocks Drive Delayed Global Equity Repricing Ahead of Corporate Filings**

Meridian Spatial Finance is a reproducible polyglot research pipeline (**Python 3.10 + R 4.5.2 + Stata 17 MP + Quarto/XeLaTeX**) paired with an interactive TypeScript/React companion workbench. It links 120 physical industrial facilities across five world regions to 40 listed corporate parents, standardizes 20-year daily NASA POWER wet-bulb temperature anomalies per facility, models extreme tail exceedances via Generalized Pareto Distributions and spatial weights in R, and estimates causal Mata high-dimensional fixed-effects local projections and 2SLS physical-shock instrumental variables in Stata 17 MP.

## Polyglot Architecture

| Stage | Runtime | Script | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **01. Asset & Ownership Registry** | Python 3.10 | `pipeline/python/01_assets.py` | 120 facilities / 40 corporate parents (`OpenFIGI`, `SEC EDGAR 40/40 CIKs`, `Climate TRACE v6`) |
| **02. Climate, Market & Filing Panels** | Python 3.10 | `pipeline/python/02_satellite.py` | 263,040 asset-days of NASA POWER wet-bulb anomalies + rolling Fama-French 5F+Mom abnormal returns |
| **03. Spatial Clustering & EVT Tail Fit** | R 4.5.2 | `pipeline/r/03_spatial_agg.R` | `Moran's I = 0.9058` (`p = 0.0010`), MLE GPD (`u95 = 1.4484`, `xi = -0.0213`), 9-cell grid, 314-wk L/S portfolio |
| **04. Causal HDFE & Multiverse** | Stata 17 MP | `pipeline/stata/04_econometrics.do` | 14-horizon Local Projections, 2SLS IV (`F = 1,114.05`), 32-spec multiverse (`93.8%` negative), 200-perm RI |
| **05. Publication Figures & Web JSON** | Python 3.10 | `pipeline/python/05_generate_figures.py` | Six 300 DPI PNAS figures (`fig01`–`fig04`, `figS1`–`figS2`) + web companion data bundle |
| **06. Daily Global Shock Monitor** | Python 3.10 | `pipeline/python/06_daily_monitor.py` | Automated Top-10 exposed firms feed (`.github/workflows/daily-shock-monitor.yml`) |

## Reproducing & Testing

### Automated Integrity Suite

```bash
pytest -v tests/test_pipeline_integrity.py
```

Verifies panel dimensions (`120` assets, `40` parents, `60,400` firm-days), R spatial/GPD invariants, Stata diagnostics & 32-spec multiverse integrity, figure presence, and exact PNAS numeric synchronization.

### Full Pipeline Execution

**Windows (PowerShell):**

```powershell
.\run_pipeline.ps1 -Mode auto
```

**Unix / GNU Make:**

```bash
make all
```

### Interactive Web Workbench & Optional Live Sidecar

```bash
npm install --legacy-peer-deps
npm run dev
```

For interactive local re-estimation of R + Stata directly from the **Re-Run R + Stata** workbench toolbar button, start the FastAPI sidecar in a separate terminal:

```bash
python pipeline/server.py
```

The workbench supports code-split lazy views, a 60-second 3-step Research Walkthrough, ticker/facility quick-search, frameless `?embed=plate&view=<tab>` iframe syndication, and client-side CSV uploads.

## Author & Citation

- **Corresponding Author:** Samuel Asumadu Sarkodie
- **Affiliation:** El99Link Research and Technologies LTD, Kumasi, Ghana
- **Email:** [asumadusarkodiesamuel@yahoo.com](mailto:asumadusarkodiesamuel@yahoo.com)
- **ORCID:** [https://orcid.org/0000-0001-5035-5983](https://orcid.org/0000-0001-5035-5983)
- **Zenodo Concept DOI (All Versions):** [https://doi.org/10.5281/zenodo.25156857](https://doi.org/10.5281/zenodo.25156857)
- **Zenodo Version DOI (`v1.0.1`):** [https://doi.org/10.5281/zenodo.25156858](https://doi.org/10.5281/zenodo.25156858)

```bibtex
@software{sarkodie2026meridian_software,
  author    = {Sarkodie, Samuel Asumadu},
  title     = {Meridian Spatial Finance: Reproducible Python + R + Stata Pipeline and Interactive Research Workbench},
  year      = {2026},
  month     = dec,
  publisher = {Zenodo},
  version   = {v1.0.1},
  doi       = {10.5281/zenodo.25156858},
  url       = {https://doi.org/10.5281/zenodo.25156858}
}

@article{sarkodie2026spatial,
  author  = {Sarkodie, Samuel Asumadu},
  title   = {Satellite-Observed Physical Climate Shocks Drive Delayed Global Equity Repricing Ahead of Corporate Filings},
  journal = {Working Paper},
  year    = {2026},
  doi     = {10.5281/zenodo.25156857},
  url     = {https://doi.org/10.5281/zenodo.25156857},
  note    = {El99Link Research and Technologies LTD, Kumasi, Ghana; ORCID: 0000-0001-5035-5983; Email: asumadusarkodiesamuel@yahoo.com}
}
```

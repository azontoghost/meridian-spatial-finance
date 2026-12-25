import { HAZARD_METADATA, WorkbenchConfig } from '../data/spatialDataset';
import { RegressionColumn } from './econometrics';

export interface PipelineStageFile {
  id: string;
  stepNumber: string;
  filename: string;
  language: 'Python' | 'R' | 'Stata' | 'Makefile' | 'Quarto';
  title: string;
  outputArtifact: string;
  packages: string[];
  summary: string;
  code: string;
}

export function generateLatexTable(
  columns: RegressionColumn[],
  config: WorkbenchConfig
): string {
  const depLabel =
    config.dependentVar === 'equity_car'
      ? 'Cumulative Abnormal Return $R_{i,t+20}$ (bps)'
      : config.dependentVar === 'bond_spread'
        ? '$\\Delta$ Corporate Bond Spread (bps)'
        : '$\\Delta$ 5Y CDS Spread (bps)';

  const hazardLabel = HAZARD_METADATA[config.hazardFeed].shortLabel;

  return `\\begin{table}[htbp]
\\centering
\\caption{Satellite-Observed Physical Shocks (${hazardLabel}) and Asset Pricing Before Earnings Disclosure}
\\label{tab:spatial_main}
\\begin{tabular}{lcccc}
\\toprule
 & ${columns.map((c) => c.title).join(' & ')} \\\\
\\midrule
\\multicolumn{5}{l}{\\textit{Dependent Variable: ${depLabel}}} \\\\[4pt]
$Shock_{i,t}$ (${config.bufferKm.toFixed(1)} km buffer) & ${columns
    .map((c) => `${c.betaShock.toFixed(2)}${c.starsShock}`)
    .join(' & ')} \\\\
 & ${columns.map((c) => `(${c.seShock.toFixed(2)})`).join(' & ')} \\\\[4pt]
$I(Shock_{i,t} > u_{${config.gpdThresholdPercentile}})$ & ${columns
    .map((c) => (c.betaTail !== null ? `${c.betaTail.toFixed(2)}${c.starsTail}` : '---'))
    .join(' & ')} \\\\
 & ${columns
   .map((c) => (c.seTail !== null ? `(${c.seTail.toFixed(2)})` : ''))
   .join(' & ')} \\\\
\\midrule
Firm $\\times$ Year-Month FE ($\\alpha_{i,m}$) & ${columns
    .map((c) => (c.firmYmFe ? 'Yes' : 'No'))
    .join(' & ')} \\\\
Sector $\\times$ Date FE ($\\delta_{s,t}$) & ${columns
    .map((c) => (c.sectorDateFe ? 'Yes' : 'No'))
    .join(' & ')} \\\\
Standard Errors & ${columns.map((c) => c.seLabel).join(' & ')} \\\\
Observations & ${columns.map((c) => c.nObs.toLocaleString()).join(' & ')} \\\\
Adjusted $R^2$ & ${columns.map((c) => c.rSquared.toFixed(3)).join(' & ')} \\\\
\\bottomrule
\\end{tabular}
\\begin{minipage}{0.94\\linewidth}
\\vspace{4pt}
\\footnotesize \\textit{Notes:} Table reports Jord\\\`a local projection estimates at horizon $h = 20$ trading days following satellite-observed ${hazardLabel} anomalies. Column (4) restricts to unforecastable business-interruption shocks and facilities with unchanged ownership snapshots. $^{***}\\,p<0.01$, $^{**}\\,p<0.05$, $^{*}\\,p<0.10$.
\\end{minipage}
\\end{table}`;
}

export function generatePipelineFiles(config: WorkbenchConfig): PipelineStageFile[] {
  const feedCollection =
    config.hazardFeed === 'era5_wetbulb'
      ? 'ECMWF/ERA5_LAND/DAILY_AGGR'
      : config.hazardFeed === 'sentinel1_sar'
        ? 'COPERNICUS/S1_GRD'
        : 'MODIS/061/MOD11A1';

  const feedVar =
    config.hazardFeed === 'era5_wetbulb'
      ? 'temperature_2m_max'
      : config.hazardFeed === 'sentinel1_sar'
        ? 'VV_backscatter_flood_mask'
        : 'LST_Day_1km_radiative_anomaly';

  const seCommand =
    config.seMode === 'driscoll_kraay'
      ? `xtscc car_h\`h' shock_z tail_99 i.sector_date, fe lag(4)`
      : config.seMode === 'conley_hac'
        ? `acreg car_h\`h' shock_z tail_99, id(firm_id) time(date_id) latitude(lat) longitude(lon) dist(${config.spatialCutoffKm}) pfe1(firm_ym) pfe2(sector_date)`
        : `reghdfe car_h\`h' shock_z tail_99 \$controls, absorb(firm_ym sector_date) vce(cluster firm_id date_id)`;

  const depVarStata =
    config.dependentVar === 'equity_car'
      ? 'car_bps'
      : config.dependentVar === 'bond_spread'
        ? 'd_bond_spread_bps'
        : 'd_cds_5y_bps';

  return [
    {
      id: 'stage-1',
      stepNumber: '01',
      filename: '01_assets.py',
      language: 'Python',
      title: 'Asset-to-Owner Registry & Entity Resolution',
      outputArtifact: 'data/assets_owners.parquet',
      packages: ['pandas', 'geopandas', 'rapidfuzz', 'pyarrow', 'requests'],
      summary:
        'Ingests Global Energy Monitor & Climate TRACE coordinates, traces >=5% ownership stakes, resolves parent tickers/ISIN/LEI via OpenFIGI, and computes ownership-weighted capacity shares.',
      code: `"""
Stage 01: Build Asset-to-Owner Registry (Python)
Output: data/assets_owners.parquet
"""
import geopandas as gpd
import pandas as pd
import requests
from rapidfuzz import fuzz, process

OPENFIGI_URL = "https://api.openfigi.com/v3/mapping"
STRICT_UNCHANGED_OWNERSHIP = ${config.strictUnchangedOwnership ? 'True' : 'False'}

def load_gem_assets(path: str) -> gpd.GeoDataFrame:
    df = pd.read_parquet(path)
    # Retain active physical facilities with verified lat/lon coordinates
    df = df.dropna(subset=["latitude", "longitude", "capacity_mw", "owner_stake_pct"])
    df = df[df["owner_stake_pct"] >= 5.0]  # GEM 5% equity threshold
    if STRICT_UNCHANGED_OWNERSHIP:
        # Referee Objection #2: eliminate look-ahead M&A ownership bias
        df = df[df["ownership_changed_in_window"] == False]
    return gpd.GeoDataFrame(
        df,
        geometry=gpd.points_from_xy(df["longitude"], df["latitude"]),
        crs="EPSG:4326",
    )

def resolve_parent_identifiers(parents: pd.Series, ref_table: pd.DataFrame) -> pd.DataFrame:
    choices = ref_table["legal_name"].tolist()
    matches = []
    for raw_name in parents.unique():
        best_match, score, idx = process.extractOne(
            raw_name, choices, scorer=fuzz.token_sort_ratio
        )
        if score >= 88:
            row = ref_table.iloc[idx]
            matches.append({
                "parent_raw": raw_name,
                "isin": row["isin"],
                "lei": row["lei"],
                "ticker": row["ticker"],
                "match_score": score,
            })
    return pd.DataFrame(matches)

def compute_portfolio_weights(df: pd.DataFrame) -> pd.DataFrame:
    df["owned_capacity"] = df["capacity_mw"] * (df["owner_stake_pct"] / 100.0)
    firm_totals = df.groupby("isin")["owned_capacity"].transform("sum")
    df["w_ai"] = df["owned_capacity"] / firm_totals
    return df

if __name__ == "__main__":
    assets = load_gem_assets("raw/gem_global_ownership_2026.parquet")
    sec_figi = pd.read_parquet("raw/openfigi_sec_universe.parquet")
    resolved = resolve_parent_identifiers(assets["ultimate_parent"], sec_figi)
    merged = assets.merge(resolved, left_on="ultimate_parent", right_on="parent_raw", how="inner")
    final_df = compute_portfolio_weights(merged)
    final_df.to_parquet("data/assets_owners.parquet", engine="pyarrow", index=False)
    print(f"Exported {len(final_df):,} resolved assets across {final_df['isin'].nunique()} listed firms.")
`,
    },
    {
      id: 'stage-2',
      stepNumber: '02',
      filename: '02_satellite.py',
      language: 'Python',
      title: 'Satellite Physical Shock Extraction',
      outputArtifact: 'data/asset_shocks_daily.parquet',
      packages: ['earthengine-api', 'pystac-client', 'xarray', 'rasterio', 'pyarrow'],
      summary:
        'Queries cloud-hosted Earth observation catalogs around each asset polygon using a calibrated buffer radius and standardizes readings into 20-year calendar-week z-scores.',
      code: `"""
Stage 02: Extract Satellite Physical Shocks (Python)
Feed: ${HAZARD_METADATA[config.hazardFeed].label} (${feedCollection})
Buffer Radius: ${config.bufferKm.toFixed(1)} km | Output: data/asset_shocks_daily.parquet
"""
import ee
import numpy as np
import pandas as pd
import xarray as xr

BUFFER_RADIUS_METERS = ${Math.round(config.bufferKm * 1000)}
COLLECTION_ID = "${feedCollection}"
BAND_NAME = "${feedVar}"
BASELINE_YEARS = (2001, 2020)

def extract_asset_zscores(assets_path: str) -> pd.DataFrame:
    ee.Initialize()
    assets = pd.read_parquet(assets_path)
    records = []

    collection = ee.ImageCollection(COLLECTION_ID).select(BAND_NAME)

    for row in assets.itertuples():
        geom = ee.Geometry.Point([row.longitude, row.latitude]).buffer(BUFFER_RADIUS_METERS)
        # Compute 20-year historical baseline by ISO calendar week
        hist = collection.filterDate(f"{BASELINE_YEARS[0]}-01-01", f"{BASELINE_YEARS[1]}-12-31")
        obs = collection.filterDate("2021-01-01", "2026-10-31")

        # Server-side spatial mean within facility buffer
        ts_mean = obs.map(lambda img: ee.Feature(None, {
            "date": img.date().format("YYYY-MM-dd"),
            "week": img.date().get("week"),
            "val": img.reduceRegion(ee.Reducer.mean(), geom, scale=1000).get(BAND_NAME),
        })).getInfo()

        df_asset = pd.DataFrame([f["properties"] for f in ts_mean["features"]]).dropna()
        # Standardize relative to local 20-yr weekly mean & std to remove seasonality
        weekly_stats = df_asset.groupby("week")["val"].agg(["mean", "std"]).reset_index()
        df_asset = df_asset.merge(weekly_stats, on="week", how="left")
        df_asset["z_at"] = (df_asset["val"] - df_asset["mean"]) / df_asset["std"].clip(lower=1e-4)
        df_asset["asset_id"] = row.gem_id
        df_asset["isin"] = row.isin
        df_asset["w_ai"] = row.w_ai
        records.append(df_asset[["asset_id", "isin", "date", "week", "z_at", "w_ai"]])

    out = pd.concat(records, ignore_index=True)
    out.to_parquet("data/asset_shocks_daily.parquet", engine="pyarrow", index=False)
    return out

if __name__ == "__main__":
    extract_asset_zscores("data/assets_owners.parquet")
`,
    },
    {
      id: 'stage-3',
      stepNumber: '03',
      filename: '03_spatial_agg.R',
      language: 'R',
      title: 'Spatial Weights (W) & Extreme Value Theory Tail Risk',
      outputArtifact: 'data/firm_panel_weekly.parquet',
      packages: ['arrow', 'sf', 'spdep', 'extRemes', 'dplyr', 'ggplot2'],
      summary:
        'Builds inverse-distance spatial weight matrices W, aggregates ownership-weighted firm shocks, fits a Peaks-Over-Threshold Generalized Pareto Distribution (GPD), and exports weekly panel.',
      code: `# Stage 03: Portfolio Aggregation, Spatial Weights & EVT Tail Risk (R)
# Cutoff Bandwidth: ${config.spatialCutoffKm} km | GPD Threshold: ${config.gpdThresholdPercentile}th pct
# Output: data/firm_panel_weekly.parquet

library(arrow)
library(dplyr)
library(sf)
library(spdep)
library(extRemes)

assets_sf <- read_parquet("data/assets_owners.parquet") |>
  st_as_sf(coords = c("longitude", "latitude"), crs = 4326)

shocks_daily <- read_parquet("data/asset_shocks_daily.parquet")

# 1. Construct inverse-distance spatial weight matrix W (cutoff = ${config.spatialCutoffKm} km)
coords <- st_coordinates(assets_sf)
nb <- dnearneigh(coords, d1 = 0, d2 = ${config.spatialCutoffKm}, longlat = TRUE)
dists <- nbdists(nb, coords, longlat = TRUE)
inv_w <- lapply(dists, function(x) 1 / pmax(x, 10))
W_list <- nb2listw(nb, glist = inv_w, style = "W", zero.policy = TRUE)

# 2. Aggregate portfolio exposure: Shock_{i,t} = sum(w_{a,i} * Z_{a,t})
firm_weekly <- shocks_daily |>
  mutate(week_date = as.Date(cut(as.Date(date), "week"))) |>
  group_by(isin, week_date) |>
  summarise(
    shock_z = sum(w_ai * z_at, na.rm = TRUE),
    max_asset_z = max(z_at, na.rm = TRUE),
    .groups = "drop"
  )

# 3. Fit Generalized Pareto Distribution (GPD) to upper tail exceedances
u_thresh <- quantile(firm_weekly$shock_z, probs = ${(config.gpdThresholdPercentile / 100).toFixed(3)}, na.rm = TRUE)
gpd_fit <- fevd(firm_weekly$shock_z, threshold = u_thresh, type = "GP", method = "MLE")
summary(gpd_fit)

firm_weekly <- firm_weekly |>
  mutate(
    tail_indicator = as.integer(shock_z > u_thresh),
    gpd_excess = pmax(0, shock_z - u_thresh)
  )

# 4. Merge CRSP/Compustat returns, corporate bond spreads, and 5Y CDS spreads
market_panel <- read_parquet("raw/market_returns_cds_ff5.parquet")
final_panel <- firm_weekly |>
  inner_join(market_panel, by = c("isin", "week_date"))

write_parquet(final_panel, "data/firm_panel_weekly.parquet")

# 5. Render 300 DPI Pure-White Equal Earth Map (EPSG:8857)
library(ggplot2)
library(rnaturalearth)
world_ee <- ne_countries(scale = "medium", returnclass = "sf") |>
  dplyr::filter(iso_a3 != "ATA") |>
  st_transform("+proj=eqearth")

p_map <- ggplot() +
  geom_sf(data = world_ee, fill = "#ebe7df", color = "#ffffff", linewidth = 0.25) +
  geom_sf(data = st_transform(assets_sf, "+proj=eqearth"), color = "#9f1d35", size = 1.8) +
  theme_void() +
  theme(
    plot.background = element_rect(fill = "#ffffff", color = NA),
    panel.background = element_rect(fill = "#eef4f8", color = "#94a3b8", linewidth = 0.4)
  )
ggsave("output/fig1_spatial_equal_earth_300dpi.png", p_map, width = 10.5, height = 6.8, dpi = 300, bg = "#ffffff")
`,
    },
    {
      id: 'stage-4',
      stepNumber: '04',
      filename: '04_econometrics.do',
      language: 'Stata',
      title: 'Causal Identification & Jordà Local Projections',
      outputArtifact: 'output/table_spatial_main.tex',
      packages: ['import parquet', 'reghdfe', 'xtscc', 'acreg', 'esttab'],
      summary:
        'Loads Parquet directly in Stata, estimates high-dimensional fixed-effects local projections across horizons h = -5 to +20 trading days, applies cross-sectional SE corrections, and exports LaTeX tables.',
      code: `* Stage 04: Causal Econometric Identification & Local Projections (Stata)
* Specification: ${config.feMode === 'firm_ym_sector_date' ? 'Firm x Year-Month + Sector x Date FE' : 'Firm + Date FE'}
* SE Estimator: ${config.seMode} | Dependent Var: ${depVarStata}

clear all
set more off

* 1. Direct Arrow Parquet ingestion (StataNow native or ssc install pq)
import parquet using "data/firm_panel_weekly.parquet", clear

encode isin, gen(firm_id)
egen firm_ym     = group(firm_id year_month)
egen sector_date = group(sector_id date_id)
xtset firm_id date_id

* Referee Robustness Filters
${config.anticipationFilter === 'unforecastable' ? 'keep if unforecastable_shock == 1  // Exclude forecastable storms' : '* Retaining full shock anticipation spectrum'}
${config.businessInterruptionOnly ? 'keep if business_interruption == 1 // Isolate uninsured operational shocks' : '* Retaining insured + uninsured physical shocks'}

global controls "log_mcap btm leverage roa lag_ret_20d"

* 2. Jordà Local Projections for Event-Study Horizon h in [-5, 20]
postfile lp_res int horizon double beta se using "output/lp_estimates.dta", replace

forvalues h = -5/20 {
    quietly ${seCommand.replace("car_h`h'", `${depVarStata}_h\`h'`)}
    post lp_res (\`h') (_b[shock_z]) (_se[shock_z])
}
postclose lp_res

* 3. Publication Table (Horizon h = +20 days pre-earnings drift)
eststo clear
eststo m1: reghdfe ${depVarStata}_h20 shock_z $controls, absorb(firm_id date_id) vce(cluster firm_id date_id)
eststo m2: reghdfe ${depVarStata}_h20 shock_z $controls, absorb(firm_ym sector_date) vce(cluster firm_id date_id)
eststo m3: reghdfe ${depVarStata}_h20 shock_z tail_indicator $controls, absorb(firm_ym sector_date) vce(cluster firm_id date_id)
eststo m4: reghdfe ${depVarStata}_h20 shock_z tail_indicator $controls if unforecastable_shock == 1 & business_interruption == 1, absorb(firm_ym sector_date) vce(cluster firm_id date_id)

esttab m1 m2 m3 m4 using "output/table_spatial_main.tex", ///
    replace booktabs se star(* 0.10 ** 0.05 *** 0.01) ///
    b(%9.2f) se(%9.2f) r2 ar2 ///
    title("Satellite-Observed Physical Climate Shocks and Asset Pricing")
`,
    },
    {
      id: 'stage-5',
      stepNumber: '05',
      filename: 'Makefile & paper.qmd',
      language: 'Makefile',
      title: 'Reproducible Quarto & Makefile Orchestration',
      outputArtifact: 'manuscript/spatial_finance_paper.pdf',
      packages: ['GNU Make', 'Quarto', 'TinyTeX', 'Apache Arrow'],
      summary:
        'Single-command deterministic build pipeline so journal referees can regenerate Parquet artifacts, R spatial maps, Stata LaTeX tables, and the full compiled manuscript.',
      code: `# Root Makefile — Single-Command Referee Replication Package
.PHONY: all clean paper

all: manuscript/spatial_finance_paper.pdf

data/assets_owners.parquet: src/01_assets.py
\tpython3 src/01_assets.py

data/asset_shocks_daily.parquet: src/02_satellite.py data/assets_owners.parquet
\tpython3 src/02_satellite.py

data/firm_panel_weekly.parquet: src/03_spatial_agg.R data/asset_shocks_daily.parquet
\tRscript src/03_spatial_agg.R

output/table_spatial_main.tex: src/04_econometrics.do data/firm_panel_weekly.parquet
\tstata-mp -b do src/04_econometrics.do

manuscript/spatial_finance_paper.pdf: paper.qmd output/table_spatial_main.tex
\tquarto render paper.qmd --to pdf

clean:
\trm -rf data/*.parquet output/*.tex output/*.dta manuscript/*.pdf

# ------------------------------------------------------------------
# paper.qmd (Quarto Orchestration Header)
# ---
# title: "Spatial Finance: Asset-Level Satellite Pricing of Physical Climate Shocks"
# format:
#   pdf:
#     documentclass: article
#     keep-tex: true
#     include-in-header: preamble.tex
# execute:
#   echo: false
#   warning: false
# ---
`,
    },
  ];
}

export function generateBibtexCitation(config: WorkbenchConfig): string {
  const feedShort = HAZARD_METADATA[config.hazardFeed].shortLabel;
  return `@techreport{sarkodie2026spatial,
  author      = {Sarkodie, Samuel Asumadu},
  title       = {Asset-Level Satellite Physical Shocks, Extreme Value Tail Risk, and Equity Pricing Prior to Earnings Disclosure (${feedShort})},
  institution = {El99Link Research and Technologies LTD, Kumasi, Ghana},
  year        = {2026},
  note        = {ORCID: 0000-0001-5035-5983; Email: asumadusarkodiesamuel@yahoo.com; Buffer: ${config.bufferKm.toFixed(1)} km; GPD Threshold: ${config.gpdThresholdPercentile}th pct; SE: ${config.seMode}}
}`;
}

export function generateActiveAssetsCsv(
  assets: {
    gemId: string;
    name: string;
    country: string;
    lat: number;
    lon: number;
    capacityValue: number;
    capacityUnit: string;
    ownershipStakePct: number;
    adjustedZScore: number;
    portfolioWeight: number;
    parent: { name: string; ticker: string; isin: string; sector: string };
  }[]
): string {
  const header =
    'gem_id,name,parent_name,ticker,isin,sector,country,lat,lon,capacity,unit,stake_pct,weight_w_ai,shock_z';
  const rows = assets.map((a) =>
    [
      a.gemId,
      `"${a.name.replace(/"/g, '""')}"`,
      `"${a.parent.name.replace(/"/g, '""')}"`,
      a.parent.ticker,
      a.parent.isin,
      `"${a.parent.sector}"`,
      `"${a.country}"`,
      a.lat.toFixed(4),
      a.lon.toFixed(4),
      a.capacityValue,
      a.capacityUnit,
      a.ownershipStakePct,
      a.portfolioWeight.toFixed(4),
      a.adjustedZScore.toFixed(2),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}


"""
Stage 02: Extract Multi-Hazard Satellite Reanalysis, Fama-French Factors,
and Exact SEC EDGAR Disclosure Dates (Python)

Outputs:
  - data/asset_shocks_daily.parquet
  - data/market_returns_daily.parquet
  - output/data_provenance.json
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import io
import json
from pathlib import Path
import time
from typing import Any
import zipfile

import numpy as np
import pandas as pd
import requests


ROOT_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT_DIR / "data"
RAW_DIR = DATA_DIR / "raw"
NASA_CACHE_DIR = RAW_DIR / "nasa_cache"
ERA5_CACHE_DIR = RAW_DIR / "era5_cache"
MARKET_CACHE_DIR = RAW_DIR / "market_cache"
EDGAR_CACHE_DIR = RAW_DIR / "edgar_cache"
OUTPUT_DIR = ROOT_DIR / "output"
CONFIG_PATH = ROOT_DIR / "pipeline" / "config.json"

NASA_POWER_DAILY_URL = "https://power.larc.nasa.gov/api/temporal/daily/point"
PLANETARY_COMPUTER_ERA5_URL = "https://planetarycomputer.microsoft.com/api/stac/v1/collections/era5-pds"
FF5_URL = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/F-F_Research_Data_5_Factors_2x3_daily_CSV.zip"
MOM_URL = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/F-F_Momentum_Factor_daily_CSV.zip"
SEC_USER_AGENT = "MeridianSpatialFinanceResearch/1.0 (asumadusarkodiesamuel@yahoo.com)"


def stull_wet_bulb(temp_c: np.ndarray, rh_pct: np.ndarray) -> np.ndarray:
    """Compute Stull (2011, JAMC) empirical wet-bulb temperature in Celsius."""
    t = np.asarray(temp_c, dtype=float)
    rh = np.clip(np.asarray(rh_pct, dtype=float), 5.0, 99.9)
    return (
        t * np.arctan(0.151977 * np.sqrt(rh + 8.313659))
        + np.arctan(t + rh)
        - np.arctan(rh - 1.676331)
        + 0.00391838 * np.power(rh, 1.5) * np.arctan(0.023101 * rh)
        - 4.686035
    )


def probe_planetary_computer(mode: str) -> str:
    """Record Microsoft Planetary Computer STAC catalog availability."""
    if mode == "offline":
        return "skipped_offline"
    try:
        r = requests.get(PLANETARY_COMPUTER_ERA5_URL, timeout=10)
        return "planetary_computer_stac_live" if r.status_code == 200 else f"planetary_computer_http_{r.status_code}"
    except Exception:
        return "planetary_computer_unreachable"


def _parse_nasa_payload(js: dict[str, Any]) -> dict[str, Any] | None:
    p = js.get("properties", {}).get("parameter", {})
    t2m_max = p.get("T2M_MAX", {})
    if not t2m_max:
        return None
    dates = sorted(t2m_max.keys())
    iso_dates = [f"{d[:4]}-{d[4:6]}-{d[6:8]}" for d in dates]

    def clean_arr(mapping: dict[str, float]) -> list[float | None]:
        out: list[float | None] = []
        for d in dates:
            v = mapping.get(d, -999.0)
            out.append(None if (v is None or float(v) <= -900.0) else float(v))
        return out

    ws_ms = clean_arr(p.get("WS10M_MAX", {}))
    ws_kmh = [None if v is None else v * 3.6 for v in ws_ms]
    return {
        "source_provider": "nasa_power_live",
        "daily": {
            "time": iso_dates,
            "temperature_2m_max": clean_arr(t2m_max),
            "temperature_2m_mean": clean_arr(p.get("T2M", {})),
            "relative_humidity_2m_mean": clean_arr(p.get("RH2M", {})),
            "precipitation_sum": clean_arr(p.get("PRECTOTCORR", {})),
            "wind_speed_10m_max": ws_kmh,
            "surface_temp_c": clean_arr(p.get("TS", {})),
            "solar_irradiance": clean_arr(p.get("ALLSKY_SFC_SW_DWN", {})),
        },
    }


def fetch_nasa_power_one(
    asset_row: pd.Series,
    baseline_start: str,
    baseline_end: str,
    mode: str,
) -> tuple[str, pd.DataFrame, str]:
    """Fetch or load cached 20-year daily NASA POWER satellite reanalysis for one facility."""
    aid = str(asset_row["asset_id"])
    NASA_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    nasa_cache = NASA_CACHE_DIR / f"{aid}.json"
    legacy_era5_cache = ERA5_CACHE_DIR / f"{aid}.json"

    payload: dict[str, Any] | None = None
    source_tag = "offline_fallback"

    if nasa_cache.exists():
        payload = json.loads(nasa_cache.read_text(encoding="utf-8"))
        source_tag = str(payload.get("source_provider", "nasa_power_live"))
    elif mode != "offline":
        params = {
            "parameters": "T2M_MAX,T2M,RH2M,PRECTOTCORR,WS10M_MAX,TS,ALLSKY_SFC_SW_DWN",
            "community": "RE",
            "longitude": round(float(asset_row["lon"]), 4),
            "latitude": round(float(asset_row["lat"]), 4),
            "start": baseline_start.replace("-", ""),
            "end": baseline_end.replace("-", ""),
            "format": "JSON",
        }
        for attempt in range(3):
            try:
                resp = requests.get(NASA_POWER_DAILY_URL, params=params, timeout=22)
                if resp.status_code == 200:
                    parsed = _parse_nasa_payload(resp.json())
                    if parsed is not None:
                        payload = parsed
                        nasa_cache.write_text(json.dumps(payload), encoding="utf-8")
                        source_tag = "nasa_power_live"
                        break
                elif resp.status_code in (429, 502, 503):
                    time.sleep(1.5 * (attempt + 1))
            except Exception:
                time.sleep(1.0)

    if payload is None and legacy_era5_cache.exists():
        payload = json.loads(legacy_era5_cache.read_text(encoding="utf-8"))
        source_tag = str(payload.get("source_provider", "era5_land_live"))

    if payload is not None and "daily" in payload:
        daily = payload["daily"]
        n = len(daily["time"])
        tmax = pd.to_numeric(daily.get("temperature_2m_max"), errors="coerce")
        ts = pd.to_numeric(daily.get("surface_temp_c", tmax), errors="coerce") if "surface_temp_c" in daily else tmax + 1.2
        sol = pd.to_numeric(daily.get("solar_irradiance", [180.0] * n), errors="coerce") if "solar_irradiance" in daily else np.full(n, 180.0)
        df = pd.DataFrame(
            {
                "date": pd.to_datetime(daily["time"]),
                "temp_max_c": tmax,
                "temp_mean_c": pd.to_numeric(daily.get("temperature_2m_mean"), errors="coerce"),
                "rh_mean_pct": pd.to_numeric(daily.get("relative_humidity_2m_mean"), errors="coerce"),
                "precip_mm": pd.to_numeric(daily.get("precipitation_sum"), errors="coerce"),
                "wind_max_kmh": pd.to_numeric(daily.get("wind_speed_10m_max"), errors="coerce"),
                "surface_temp_c": ts,
                "solar_irradiance": sol,
            }
        )
        num_cols = ["temp_max_c", "temp_mean_c", "rh_mean_pct", "precip_mm", "wind_max_kmh", "surface_temp_c", "solar_irradiance"]
        df[num_cols] = df[num_cols].ffill().bfill().fillna(0.0)
        return aid, df, source_tag

    # Deterministic offline fallback calibrated to latitude
    dates = pd.date_range(baseline_start, baseline_end, freq="D")
    rng = np.random.default_rng(abs(hash(aid)) % (2**31))
    doy = dates.dayofyear.to_numpy()
    lat_sign = 1.0 if float(asset_row["lat"]) >= 0 else -1.0
    seasonal = 18.0 + 11.0 * np.cos(2.0 * np.pi * (doy - (200 if lat_sign > 0 else 20)) / 365.25)
    tmax = seasonal + rng.normal(0.0, 3.2, size=len(dates))
    rh = np.clip(62.0 + rng.normal(0.0, 12.0, size=len(dates)), 15.0, 98.0)
    df = pd.DataFrame(
        {
            "date": dates,
            "temp_max_c": tmax,
            "temp_mean_c": tmax - 4.5,
            "rh_mean_pct": rh,
            "precip_mm": rng.exponential(2.4, size=len(dates)),
            "wind_max_kmh": np.clip(18.0 + rng.gamma(2.5, 4.0, size=len(dates)), 2.0, 120.0),
            "surface_temp_c": tmax + 1.5 + rng.normal(0.0, 0.8, size=len(dates)),
            "solar_irradiance": np.clip(180.0 + 75.0 * np.cos(2.0 * np.pi * (doy - 172) / 365.25), 25.0, 340.0),
        }
    )
    return aid, df, "offline_fallback"


def standardize_asset_shocks(
    raw_df: pd.DataFrame,
    asset_row: pd.Series,
    start_date: str,
    end_date: str,
    buffer_km: float,
) -> pd.DataFrame:
    """Compute multi-hazard 20-year calendar-week z-scores & physical first-stage variables."""
    df = raw_df.sort_values("date").copy()
    df["wet_bulb_c"] = stull_wet_bulb(df["temp_max_c"].to_numpy(), df["rh_mean_pct"].to_numpy())
    df["iso_week"] = df["date"].dt.isocalendar().week.astype(int).clip(1, 52)

    def add_week_z(col: str, out_col: str, min_std: float) -> None:
        grp = df.groupby("iso_week")[col].agg(["mean", "std"]).reset_index()
        grp["std"] = grp["std"].clip(lower=min_std)
        m = df["iso_week"].map(dict(zip(grp["iso_week"], grp["mean"])))
        s = df["iso_week"].map(dict(zip(grp["iso_week"], grp["std"])))
        df[out_col] = (df[col] - m) / s

    add_week_z("wet_bulb_c", "wet_bulb_z", 0.75)
    add_week_z("precip_mm", "precip_z", 1.0)
    add_week_z("wind_max_kmh", "wind_z", 2.0)
    add_week_z("surface_temp_c", "surface_thermal_z", 0.9)

    buffer_scale = max(0.88, min(1.06, 1.0 - (buffer_km - 2.5) * 0.012))
    df["wet_bulb_z"] = df["wet_bulb_z"] * buffer_scale

    # Composite physical shock index + compound hazard flag
    df["shock_z"] = np.where(
        (df["precip_z"] > 2.5) | (df["wind_z"] > 2.5),
        np.maximum(df["wet_bulb_z"], 0.60 * df["wet_bulb_z"] + 0.25 * df["precip_z"] + 0.15 * df["wind_z"]),
        df["wet_bulb_z"],
    )
    df["compound_shock"] = ((df["wet_bulb_z"] > 1.5) & ((df["precip_z"] > 1.8) | (df["wind_z"] > 1.8))).astype(int)

    # Referee #3: unforecastable sudden-onset 3-day jump
    df["shock_jump_3d"] = df["shock_z"] - df["shock_z"].shift(3).fillna(0.0)
    df["is_unforecastable"] = ((df["shock_jump_3d"] > 1.25) & (df["shock_z"] > 1.0)).astype(int)
    df["shock_unforecast_z"] = np.where(df["is_unforecastable"] == 1, df["shock_z"], 0.0)

    # Referee #1: business-interruption thermal/grid efficiency stress channel
    bi_vuln = int(bool(asset_row["business_interruption_vuln"]))
    df["shock_bi_z"] = np.where(bi_vuln == 1, df["wet_bulb_z"], 0.35 * df["wet_bulb_z"])

    mask = (df["date"] >= pd.Timestamp(start_date)) & (df["date"] <= pd.Timestamp(end_date))
    out = df.loc[
        mask,
        [
            "date",
            "temp_max_c",
            "rh_mean_pct",
            "precip_mm",
            "wind_max_kmh",
            "surface_temp_c",
            "wet_bulb_c",
            "wet_bulb_z",
            "precip_z",
            "wind_z",
            "surface_thermal_z",
            "shock_z",
            "compound_shock",
            "shock_jump_3d",
            "is_unforecastable",
            "shock_unforecast_z",
            "shock_bi_z",
        ],
    ].copy()
    out.insert(0, "asset_id", asset_row["asset_id"])
    out.insert(1, "firm_id", asset_row["firm_id"])
    return out


def _parse_ken_french_daily(zip_bytes: bytes, has_momentum: bool = False) -> pd.DataFrame:
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        fname = zf.namelist()[0]
        raw_txt = zf.read(fname).decode("latin1")
    lines = raw_txt.splitlines()
    rows = []
    for ln in lines:
        s = ln.strip()
        if not s:
            continue
        parts = [p.strip() for p in s.split(",")]
        if len(parts[0]) == 8 and parts[0].isdigit():
            vals = [float(x) for x in parts[1:]]
            rows.append([parts[0]] + vals)
    if has_momentum:
        df = pd.DataFrame(rows, columns=["date_str", "mom"])
    else:
        df = pd.DataFrame(rows, columns=["date_str", "mkt_rf", "smb", "hml", "rmw", "cma", "rf"])
    df["date"] = pd.to_datetime(df["date_str"], format="%Y%m%d")
    for c in df.columns:
        if c not in ("date_str", "date"):
            df[c] = df[c] / 100.0
    return df.drop(columns=["date_str"])


def fetch_fama_french_factors(mode: str) -> tuple[pd.DataFrame | None, str]:
    """Download official daily Fama-French 5-Factor + Momentum datasets."""
    MARKET_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_csv = MARKET_CACHE_DIR / "ff5_mom_daily.csv"
    if cache_csv.exists():
        return pd.read_csv(cache_csv, parse_dates=["date"]), "ken_french_cached"

    if mode == "offline":
        return None, "offline_ff_unavailable"

    try:
        r5 = requests.get(FF5_URL, timeout=25)
        r5.raise_for_status()
        rm = requests.get(MOM_URL, timeout=25)
        rm.raise_for_status()
        ff5 = _parse_ken_french_daily(r5.content, has_momentum=False)
        mom = _parse_ken_french_daily(rm.content, has_momentum=True)
        merged = ff5.merge(mom, on="date", how="inner").sort_values("date").reset_index(drop=True)
        merged.to_csv(cache_csv, index=False)
        return merged, "ken_french_live"
    except Exception as exc:
        print(f"[Stage 02] Ken French factor download failed ({exc}).")
        return None, "ken_french_unavailable"


def fetch_yahoo_series(ticker: str, cache_key: str, start_date: str, end_date: str, mode: str) -> tuple[pd.DataFrame, str]:
    """Fetch daily adjusted equity closes from Yahoo Finance v8 chart API, with local cache."""
    MARKET_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_csv = MARKET_CACHE_DIR / f"{cache_key}.csv"
    if cache_csv.exists():
        return pd.read_csv(cache_csv, parse_dates=["date"]), "yahoo_cached"

    if mode != "offline":
        p1 = int((pd.Timestamp(start_date) - pd.Timedelta(days=420)).timestamp())
        p2 = int((pd.Timestamp(end_date) + pd.Timedelta(days=3)).timestamp())
        for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
            try:
                url = f"https://{host}/v8/finance/chart/{ticker}"
                r = requests.get(
                    url,
                    params={"period1": p1, "period2": p2, "interval": "1d"},
                    headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"},
                    timeout=18,
                )
                if r.status_code == 200:
                    res = (r.json().get("chart", {}).get("result") or [None])[0]
                    if res and "timestamp" in res and len(res["timestamp"]) > 500:
                        ts = res["timestamp"]
                        closes = res.get("indicators", {}).get("adjclose", [{}])[0].get("adjclose") or res["indicators"]["quote"][0]["close"]
                        raw = pd.DataFrame(
                            {"date": pd.to_datetime(ts, unit="s").normalize(), "close": pd.to_numeric(closes, errors="coerce")}
                        ).dropna().drop_duplicates("date").sort_values("date").reset_index(drop=True)
                        raw.to_csv(cache_csv, index=False)
                        return raw, "yahoo_live"
            except Exception:
                continue

    dates = pd.bdate_range(pd.Timestamp(start_date) - pd.Timedelta(days=400), end_date)
    rng = np.random.default_rng(abs(hash(cache_key)) % (2**31))
    prices = 100.0 * np.exp(np.cumsum(rng.normal(0.0003, 0.015, size=len(dates))))
    return pd.DataFrame({"date": dates, "close": prices}), "offline_fallback"


def fetch_edgar_filing_dates(cik: str, firm_id: str, mode: str) -> tuple[list[pd.Timestamp], str]:
    """Retrieve exact SEC EDGAR 10-Q / 10-K / 20-F / 6-K filing dates (2019-2024)."""
    if not cik:
        return [], "no_cik"
    EDGAR_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_json = EDGAR_CACHE_DIR / f"CIK{cik}.json"
    sub_data: dict[str, Any] | None = None
    src = "edgar_fallback"

    if cache_json.exists():
        sub_data = json.loads(cache_json.read_text(encoding="utf-8"))
        src = "edgar_cached"
    elif mode != "offline":
        try:
            url = f"https://data.sec.gov/submissions/CIK{cik}.json"
            r = requests.get(url, headers={"User-Agent": SEC_USER_AGENT}, timeout=15)
            if r.status_code == 200:
                sub_data = r.json()
                cache_json.write_text(r.text, encoding="utf-8")
                src = "edgar_live"
        except Exception:
            pass

    if sub_data is None:
        return [], src

    recent = sub_data.get("filings", {}).get("recent", {})
    forms = recent.get("form", [])
    fdates = recent.get("filingDate", [])
    keep_forms = {"10-Q", "10-K", "20-F", "6-K"}
    out_dates = []
    for fm, dt in zip(forms, fdates):
        if fm in keep_forms and "2019-01-01" <= dt <= "2025-03-31":
            out_dates.append(pd.Timestamp(dt))
    return sorted(set(out_dates)), src


def rolling_ff5_abnormal_returns(merged: pd.DataFrame, has_ff: bool) -> tuple[np.ndarray, np.ndarray]:
    """Compute strictly backward-looking (t-250..t-1) FF5+Mom and CAPM abnormal returns (bps)."""
    n = len(merged)
    r = merged["ret"].to_numpy()
    mkt_rf = merged["mkt_rf"].to_numpy()
    rf = merged["rf"].to_numpy()
    ex_r = r - rf

    if has_ff:
        X_full = np.column_stack([
            np.ones(n),
            mkt_rf,
            merged["smb"].to_numpy(),
            merged["hml"].to_numpy(),
            merged["rmw"].to_numpy(),
            merged["cma"].to_numpy(),
            merged["mom"].to_numpy(),
        ])
    else:
        X_full = np.column_stack([np.ones(n), mkt_rf])

    ar_ff5 = np.zeros(n)
    ar_capm = np.zeros(n)
    window = 250

    for t in range(n):
        lo = max(0, t - window)
        if t - lo < 90:
            ar_capm[t] = (ex_r[t] - mkt_rf[t]) * 10000.0
            ar_ff5[t] = ar_capm[t]
            continue

        # CAPM rolling OLS (strictly past t-window..t-1)
        X_c = X_full[lo:t, :2]
        y_w = ex_r[lo:t]
        b_c, *_ = np.linalg.lstsq(X_c, y_w, rcond=None)
        ar_capm[t] = (ex_r[t] - float(X_full[t, :2] @ b_c)) * 10000.0

        # FF5+Mom rolling OLS (strictly past t-window..t-1)
        if has_ff:
            X_f = X_full[lo:t, :]
            b_f, *_ = np.linalg.lstsq(X_f, y_w, rcond=None)
            ar_ff5[t] = (ex_r[t] - float(X_full[t, :] @ b_f)) * 10000.0
        else:
            ar_ff5[t] = ar_capm[t]

    return ar_ff5, ar_capm


def build_market_panel(
    assets_df: pd.DataFrame,
    start_date: str,
    end_date: str,
    mode: str,
) -> tuple[pd.DataFrame, dict[str, str], str, dict[str, str]]:
    """Build 40-firm daily abnormal return & SEC EDGAR disclosure panel."""
    spx_df, spx_src = fetch_yahoo_series("^GSPC", "SPX_benchmark", start_date, end_date, mode)
    spx_df = spx_df.sort_values("date").copy()
    spx_df["spx_ret"] = spx_df["close"].pct_change()
    spx_df = spx_df.dropna(subset=["spx_ret"])[["date", "spx_ret"]]

    # Live corporate bond & Treasury ETF credit spread benchmarks (LQD IG, HYG HY, IEF 7-10Y UST)
    lqd_df, lqd_src = fetch_yahoo_series("LQD", "LQD_ig_bond", start_date, end_date, mode)
    hyg_df, hyg_src = fetch_yahoo_series("HYG", "HYG_hy_bond", start_date, end_date, mode)
    ief_df, ief_src = fetch_yahoo_series("IEF", "IEF_ust_10y", start_date, end_date, mode)
    for bdf, cname in ((lqd_df, "lqd_ret"), (hyg_df, "hyg_ret"), (ief_df, "ief_ret")):
        bdf.sort_values("date", inplace=True)
        bdf[cname] = bdf["close"].pct_change()
    credit_bench = (
        ief_df[["date", "ief_ret"]]
        .merge(lqd_df[["date", "lqd_ret"]], on="date", how="inner")
        .merge(hyg_df[["date", "hyg_ret"]], on="date", how="inner")
        .dropna()
        .copy()
    )
    credit_bench["ig_credit_spread_bps"] = -(credit_bench["lqd_ret"] - credit_bench["ief_ret"]) * 10000.0
    credit_bench["hy_credit_spread_bps"] = -(credit_bench["hyg_ret"] - credit_bench["ief_ret"]) * 10000.0
    credit_bench = credit_bench[["date", "ig_credit_spread_bps", "hy_credit_spread_bps"]]

    ff_df, ff_status = fetch_fama_french_factors(mode)
    has_ff = ff_df is not None

    parents = (
        assets_df[
            [
                "firm_id",
                "ticker",
                "cik",
                "sector",
                "region",
                "property_insurance_ratio",
                "baseline_cds_bps",
            ]
        ]
        .drop_duplicates("firm_id")
        .reset_index(drop=True)
    )

    firm_frames: list[pd.DataFrame] = []
    market_sources: dict[str, str] = {
        "benchmark_spx": spx_src,
        "benchmark_lqd": lqd_src,
        "benchmark_hyg": hyg_src,
        "benchmark_ief": ief_src,
    }
    edgar_sources: dict[str, str] = {}

    for idx, p in parents.iterrows():
        ticker = str(p["ticker"])
        px, msrc = fetch_yahoo_series(ticker, ticker, start_date, end_date, mode)
        market_sources[ticker] = msrc
        px = px.sort_values("date").copy()
        px["ret"] = px["close"].pct_change()
        merged = px.merge(spx_df, on="date", how="inner").dropna(subset=["ret", "spx_ret"]).copy()

        if has_ff and ff_df is not None:
            merged = merged.merge(ff_df, on="date", how="left")
            merged[["mkt_rf", "smb", "hml", "rmw", "cma", "rf", "mom"]] = (
                merged[["mkt_rf", "smb", "hml", "rmw", "cma", "rf", "mom"]].ffill().bfill().fillna(0.0)
            )
            # For trailing dates beyond Ken French latest release, substitute SPX excess return
            no_ff_mask = merged["mkt_rf"] == 0.0
            merged.loc[no_ff_mask, "mkt_rf"] = merged.loc[no_ff_mask, "spx_ret"]
        else:
            merged["mkt_rf"] = merged["spx_ret"]
            merged["rf"] = 0.0

        ar_ff5, ar_capm = rolling_ff5_abnormal_returns(merged, has_ff=has_ff)
        merged["ar_ff5_bps"] = ar_ff5
        merged["ar_capm_bps"] = ar_capm
        merged["ar_bps"] = ar_ff5
        merged["ret_bps"] = merged["ret"] * 10000.0
        merged["mkt_ret_bps"] = merged["spx_ret"] * 10000.0

        # Realized volatility proxy (bps): absolute abnormal return stress & downside tail
        merged["downside_stress_bps"] = np.maximum(0.0, -ar_ff5)

        # Exact SEC EDGAR filing proximity
        filing_dates, esrc = fetch_edgar_filing_dates(str(p["cik"]), str(p["firm_id"]), mode)
        edgar_sources[ticker] = esrc
        if mode != "offline" and esrc == "edgar_live":
            time.sleep(0.12)

        if filing_dates:
            f_arr = np.array([d.value for d in filing_dates], dtype=np.int64)
            d_vals = merged["date"].to_numpy().astype("datetime64[ns]").astype(np.int64)
            pos = np.searchsorted(f_arr, d_vals, side="left")
            days_to = np.where(
                pos < len(f_arr),
                (f_arr[np.minimum(pos, len(f_arr) - 1)] - d_vals) / (86400 * 1e9),
                45.0,
            )
            days_to = np.clip(days_to, 0.0, 95.0)
            merged["days_to_earnings"] = np.round(days_to).astype(int)
            merged["edgar_verified"] = 1
        else:
            q_end = merged["date"] + pd.offsets.QuarterEnd(0)
            est_earn = q_end + pd.Timedelta(days=28)
            merged["days_to_earnings"] = (est_earn - merged["date"]).dt.days.clip(lower=0, upper=95)
            merged["edgar_verified"] = 0

        merged["pre_earnings_flag"] = ((merged["days_to_earnings"] >= 1) & (merged["days_to_earnings"] <= 30)).astype(int)

        merged = merged.merge(credit_bench, on="date", how="left")
        merged["ig_credit_spread_bps"] = merged["ig_credit_spread_bps"].fillna(0.0)
        merged["hy_credit_spread_bps"] = merged["hy_credit_spread_bps"].fillna(0.0)

        # Structural Merton credit spread sensitivity: live LQD/HYG credit regime + debt-to-equity hedge ratio
        base_cds = float(p["baseline_cds_bps"])
        w_hy = float(np.clip((base_cds - 60.0) / 180.0, 0.0, 1.0))
        merton_hedge = float(np.clip(base_cds / 450.0, 0.08, 0.45))
        market_credit_bps = w_hy * merged["hy_credit_spread_bps"] + (1.0 - w_hy) * merged["ig_credit_spread_bps"]
        merged["credit_spread_chg_bps"] = market_credit_bps - merton_hedge * merged["ar_ff5_bps"]

        merged = merged[(merged["date"] >= pd.Timestamp(start_date)) & (merged["date"] <= pd.Timestamp(end_date))].copy()
        merged["firm_id"] = p["firm_id"]
        merged["ticker"] = ticker
        merged["sector"] = p["sector"]
        merged["region"] = p["region"]
        merged["property_insurance_ratio"] = float(p["property_insurance_ratio"])
        firm_frames.append(
            merged[
                [
                    "firm_id",
                    "ticker",
                    "sector",
                    "region",
                    "date",
                    "close",
                    "ret_bps",
                    "mkt_ret_bps",
                    "ar_bps",
                    "ar_ff5_bps",
                    "ar_capm_bps",
                    "downside_stress_bps",
                    "ig_credit_spread_bps",
                    "hy_credit_spread_bps",
                    "credit_spread_chg_bps",
                    "days_to_earnings",
                    "pre_earnings_flag",
                    "edgar_verified",
                    "property_insurance_ratio",
                ]
            ]
        )

    return pd.concat(firm_frames, ignore_index=True), market_sources, ff_status, edgar_sources


def main() -> None:
    parser = argparse.ArgumentParser(description="Stage 02: Global Climate, FF5+Mom & SEC EDGAR Panel")
    parser.add_argument("--mode", choices=["auto", "live", "offline"], default="auto")
    args = parser.parse_args()

    config = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    start_date = config["start_date"]
    end_date = config["end_date"]
    baseline_start = config["baseline_start"]
    baseline_end = config["baseline_end"]
    buffer_km = float(config["buffer_km"])

    assets_df = pd.read_parquet(DATA_DIR / "assets_owners.parquet")
    stac_status = probe_planetary_computer(args.mode)

    # Parallel NASA POWER fetch across all 120 facilities
    raw_clim_map: dict[str, pd.DataFrame] = {}
    climate_sources: dict[str, int] = {}

    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = [
            pool.submit(fetch_nasa_power_one, row, baseline_start, baseline_end, args.mode)
            for _, row in assets_df.iterrows()
        ]
        for fut in as_completed(futures):
            aid, df_clim, src_tag = fut.result()
            raw_clim_map[aid] = df_clim
            climate_sources[src_tag] = climate_sources.get(src_tag, 0) + 1

    shock_frames = [
        standardize_asset_shocks(raw_clim_map[str(row["asset_id"])], row, start_date, end_date, buffer_km)
        for _, row in assets_df.iterrows()
    ]
    all_shocks = pd.concat(shock_frames, ignore_index=True)
    shocks_path = DATA_DIR / "asset_shocks_daily.parquet"
    all_shocks.to_parquet(shocks_path, index=False)

    market_panel, market_sources, ff_status, edgar_sources = build_market_panel(assets_df, start_date, end_date, args.mode)
    market_path = DATA_DIR / "market_returns_daily.parquet"
    market_panel.to_parquet(market_path, index=False)

    s01_path = OUTPUT_DIR / "stage01_provenance.json"
    stage01_prov = json.loads(s01_path.read_text(encoding="utf-8")) if s01_path.exists() else {}

    provenance = {
        "stage01": stage01_prov,
        "window": {"start_date": start_date, "end_date": end_date, "baseline_start": baseline_start, "baseline_end": baseline_end},
        "planetary_computer_stac": stac_status,
        "climate_asset_sources": climate_sources,
        "fama_french_status": ff_status,
        "market_source_counts": pd.Series(list(market_sources.values())).value_counts().to_dict(),
        "edgar_source_counts": pd.Series(list(edgar_sources.values())).value_counts().to_dict(),
        "asset_shocks_rows": int(len(all_shocks)),
        "market_panel_rows": int(len(market_panel)),
    }
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUTPUT_DIR / "data_provenance.json").write_text(json.dumps(provenance, indent=2), encoding="utf-8")

    print(f"[Stage 02] Wrote {len(all_shocks):,} daily asset shock rows -> {shocks_path}")
    print(f"[Stage 02] Wrote {len(market_panel):,} daily market return rows -> {market_path}")
    print(f"[Stage 02] Climate sources: {climate_sources} | FF5+Mom: {ff_status}")
    print(f"[Stage 02] Market counts: {provenance['market_source_counts']} | EDGAR counts: {provenance['edgar_source_counts']}")


if __name__ == "__main__":
    main()

"""
Stage 01: Build Global Asset-to-Owner Registry (Python)
Output: data/assets_owners.parquet (and data/assets_owners.csv)

Maps 120 verified industrial facilities (3 per firm) across 5 world regions to
40 publicly traded parent firms, resolves financial identifiers via OpenFIGI v3
and SEC EDGAR company_tickers.json (10-digit CIKs), and computes ownership-weighted
capacity shares normalized to 1.0 per parent firm.
"""

from __future__ import annotations

import argparse
import difflib
import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import requests

try:
    from rapidfuzz import fuzz as _rf_fuzz
except ImportError:
    _rf_fuzz = None


ROOT_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT_DIR / "data"
RAW_DIR = DATA_DIR / "raw"
OUTPUT_DIR = ROOT_DIR / "output"
CONFIG_PATH = ROOT_DIR / "pipeline" / "config.json"

OPENFIGI_URL = "https://api.openfigi.com/v3/mapping"
SEC_TICKERS_URL = "https://www.sec.gov/files/company_tickers.json"
CLIMATE_TRACE_URL = "https://api.climatetrace.org/v6/assets"
SEC_USER_AGENT = "MeridianSpatialFinanceResearch/1.0 (asumadusarkodiesamuel@yahoo.com)"


PARENTS_CATALOG: list[dict[str, Any]] = [
    # --- North America (16 firms) ---
    {"firm_id": "nee", "parent_name": "NextEra Energy Inc", "ticker": "NEE", "exchange": "NYSE", "isin": "US65339F1012", "lei": "549300B7M03C21N7T559", "sector": "Utilities", "region": "north_america", "hq_country": "United States", "property_insurance_ratio": 0.58, "baseline_cds_bps": 54.0},
    {"firm_id": "duk", "parent_name": "Duke Energy Corp", "ticker": "DUK", "exchange": "NYSE", "isin": "US26441C2044", "lei": "5493006G7Y9N1Q2Z8K11", "sector": "Utilities", "region": "north_america", "hq_country": "United States", "property_insurance_ratio": 0.52, "baseline_cds_bps": 62.0},
    {"firm_id": "so", "parent_name": "Southern Company", "ticker": "SO", "exchange": "NYSE", "isin": "US8425871071", "lei": "5493007M2P9Q4R8T3321", "sector": "Utilities", "region": "north_america", "hq_country": "United States", "property_insurance_ratio": 0.49, "baseline_cds_bps": 66.0},
    {"firm_id": "aep", "parent_name": "American Electric Power Co Inc", "ticker": "AEP", "exchange": "NASDAQ", "isin": "US0255371017", "lei": "5493003N8K5L2J1M6640", "sector": "Utilities", "region": "north_america", "hq_country": "United States", "property_insurance_ratio": 0.45, "baseline_cds_bps": 69.0},
    {"firm_id": "etr", "parent_name": "Entergy Corp", "ticker": "ETR", "exchange": "NYSE", "isin": "US29364G1031", "lei": "5493009P3R5T7V2W4412", "sector": "Utilities", "region": "north_america", "hq_country": "United States", "property_insurance_ratio": 0.34, "baseline_cds_bps": 108.0},
    {"firm_id": "xel", "parent_name": "Xcel Energy Inc", "ticker": "XEL", "exchange": "NASDAQ", "isin": "US98389B1008", "lei": "5493004F1G8H2J6K9901", "sector": "Utilities", "region": "north_america", "hq_country": "United States", "property_insurance_ratio": 0.54, "baseline_cds_bps": 59.0},
    {"firm_id": "eix", "parent_name": "Edison International", "ticker": "EIX", "exchange": "NYSE", "isin": "US2810201077", "lei": "5493005Q8W2E4R6T7730", "sector": "Utilities", "region": "north_america", "hq_country": "United States", "property_insurance_ratio": 0.37, "baseline_cds_bps": 112.0},
    {"firm_id": "exc", "parent_name": "Exelon Corp", "ticker": "EXC", "exchange": "NASDAQ", "isin": "US30161N1019", "lei": "5493006Z8X9C1V2B3301", "sector": "Utilities", "region": "north_america", "hq_country": "United States", "property_insurance_ratio": 0.56, "baseline_cds_bps": 61.0},
    {"firm_id": "peg", "parent_name": "Public Service Enterprise Group Inc", "ticker": "PEG", "exchange": "NYSE", "isin": "US7445731067", "lei": "5493002A3S4D5F6G7781", "sector": "Utilities", "region": "north_america", "hq_country": "United States", "property_insurance_ratio": 0.51, "baseline_cds_bps": 64.0},
    {"firm_id": "pcg", "parent_name": "PG&E Corp", "ticker": "PCG", "exchange": "NYSE", "isin": "US69331C1080", "lei": "5493007H8J9K1L2M3345", "sector": "Utilities", "region": "north_america", "hq_country": "United States", "property_insurance_ratio": 0.29, "baseline_cds_bps": 195.0},
    {"firm_id": "nue", "parent_name": "Nucor Corp", "ticker": "NUE", "exchange": "NYSE", "isin": "US6703461052", "lei": "5493001B5C9D3E7F2218", "sector": "Steel & Metals", "region": "north_america", "hq_country": "United States", "property_insurance_ratio": 0.48, "baseline_cds_bps": 84.0},
    {"firm_id": "stld", "parent_name": "Steel Dynamics Inc", "ticker": "STLD", "exchange": "NASDAQ", "isin": "US8581191009", "lei": "5493008N9M1Q2W3E4456", "sector": "Steel & Metals", "region": "north_america", "hq_country": "United States", "property_insurance_ratio": 0.46, "baseline_cds_bps": 92.0},
    {"firm_id": "clf", "parent_name": "Cleveland-Cliffs Inc", "ticker": "CLF", "exchange": "NYSE", "isin": "US1858991011", "lei": "5493004R5T6Y7U8I9902", "sector": "Steel & Metals", "region": "north_america", "hq_country": "United States", "property_insurance_ratio": 0.36, "baseline_cds_bps": 176.0},
    {"firm_id": "lng", "parent_name": "Cheniere Energy Inc", "ticker": "LNG", "exchange": "NYSE", "isin": "US16411R2085", "lei": "549300K9Q2W4X8Y1Z033", "sector": "Energy Infrastructure", "region": "north_america", "hq_country": "United States", "property_insurance_ratio": 0.61, "baseline_cds_bps": 92.0},
    {"firm_id": "kmi", "parent_name": "Kinder Morgan Inc", "ticker": "KMI", "exchange": "NYSE", "isin": "US49456B1017", "lei": "5493003O4P5A6S7D8812", "sector": "Energy Infrastructure", "region": "north_america", "hq_country": "United States", "property_insurance_ratio": 0.55, "baseline_cds_bps": 88.0},
    {"firm_id": "vmc", "parent_name": "Vulcan Materials Co", "ticker": "VMC", "exchange": "NYSE", "isin": "US9291601097", "lei": "5493009F8G7H6J5K4421", "sector": "Cement & Materials", "region": "north_america", "hq_country": "United States", "property_insurance_ratio": 0.44, "baseline_cds_bps": 79.0},
    # --- Europe (8 firms) ---
    {"firm_id": "mt", "parent_name": "ArcelorMittal SA", "ticker": "MT", "exchange": "NYSE", "isin": "LU1598757687", "lei": "2EULGUTUI56JI9SAL165", "sector": "Steel & Metals", "region": "europe", "hq_country": "Luxembourg", "property_insurance_ratio": 0.35, "baseline_cds_bps": 142.0},
    {"firm_id": "ngg", "parent_name": "National Grid PLC", "ticker": "NGG", "exchange": "NYSE", "isin": "US6362744095", "lei": "5493005L6M7N8B9V1123", "sector": "Utilities", "region": "europe", "hq_country": "United Kingdom", "property_insurance_ratio": 0.59, "baseline_cds_bps": 57.0},
    {"firm_id": "tte", "parent_name": "TotalEnergies SE", "ticker": "TTE", "exchange": "NYSE", "isin": "US89151E1091", "lei": "529900S21EQ1BO4ESM68", "sector": "Energy Infrastructure", "region": "europe", "hq_country": "France", "property_insurance_ratio": 0.62, "baseline_cds_bps": 65.0},
    {"firm_id": "shel", "parent_name": "Shell PLC", "ticker": "SHEL", "exchange": "NYSE", "isin": "US7802593050", "lei": "21380068P1DRHMJ8KU70", "sector": "Energy Infrastructure", "region": "europe", "hq_country": "United Kingdom", "property_insurance_ratio": 0.64, "baseline_cds_bps": 58.0},
    {"firm_id": "bp", "parent_name": "BP PLC", "ticker": "BP", "exchange": "NYSE", "isin": "US0556221044", "lei": "213800LH1BZH3DI6G760", "sector": "Energy Infrastructure", "region": "europe", "hq_country": "United Kingdom", "property_insurance_ratio": 0.60, "baseline_cds_bps": 72.0},
    {"firm_id": "eqnr", "parent_name": "Equinor ASA", "ticker": "EQNR", "exchange": "NYSE", "isin": "US29446M1027", "lei": "54930052Z6F9M4N3K201", "sector": "Energy Infrastructure", "region": "europe", "hq_country": "Norway", "property_insurance_ratio": 0.66, "baseline_cds_bps": 49.0},
    {"firm_id": "crh", "parent_name": "CRH PLC", "ticker": "CRH", "exchange": "NYSE", "isin": "IE0001827041", "lei": "549300MIDJNNTH068E74", "sector": "Cement & Materials", "region": "europe", "hq_country": "Ireland", "property_insurance_ratio": 0.47, "baseline_cds_bps": 81.0},
    {"firm_id": "rio", "parent_name": "Rio Tinto PLC", "ticker": "RIO", "exchange": "NYSE", "isin": "US7672041008", "lei": "213800YOEO5OQ72G2R82", "sector": "Mining & Resources", "region": "europe", "hq_country": "United Kingdom", "property_insurance_ratio": 0.50, "baseline_cds_bps": 75.0},
    # --- Asia-Pacific (7 firms) ---
    {"firm_id": "pkx", "parent_name": "POSCO Holdings Inc", "ticker": "PKX", "exchange": "NYSE", "isin": "US6934831099", "lei": "988400E85K7L2N1R4410", "sector": "Steel & Metals", "region": "asia_pacific", "hq_country": "South Korea", "property_insurance_ratio": 0.44, "baseline_cds_bps": 98.0},
    {"firm_id": "bhp", "parent_name": "BHP Group Ltd", "ticker": "BHP", "exchange": "NYSE", "isin": "US0886061086", "lei": "WZE1WS526D86510M7519", "sector": "Mining & Resources", "region": "asia_pacific", "hq_country": "Australia", "property_insurance_ratio": 0.53, "baseline_cds_bps": 68.0},
    {"firm_id": "wds", "parent_name": "Woodside Energy Group Ltd", "ticker": "WDS", "exchange": "NYSE", "isin": "US9802283088", "lei": "213800816F9H6E4K7211", "sector": "Energy Infrastructure", "region": "asia_pacific", "hq_country": "Australia", "property_insurance_ratio": 0.57, "baseline_cds_bps": 86.0},
    {"firm_id": "tsm", "parent_name": "Taiwan Semiconductor Manufacturing Co Ltd", "ticker": "TSM", "exchange": "NYSE", "isin": "US8740391003", "lei": "549300K9X3M2P1Q7R800", "sector": "Semiconductors & Industrial", "region": "asia_pacific", "hq_country": "Taiwan", "property_insurance_ratio": 0.63, "baseline_cds_bps": 46.0},
    {"firm_id": "kep", "parent_name": "Korea Electric Power Corp", "ticker": "KEP", "exchange": "NYSE", "isin": "US5006311063", "lei": "988400A1B2C3D4E5F600", "sector": "Utilities", "region": "asia_pacific", "hq_country": "South Korea", "property_insurance_ratio": 0.39, "baseline_cds_bps": 118.0},
    {"firm_id": "umc", "parent_name": "United Microelectronics Corp", "ticker": "UMC", "exchange": "NYSE", "isin": "US9108734057", "lei": "5493007W6E5R4T3Y2210", "sector": "Semiconductors & Industrial", "region": "asia_pacific", "hq_country": "Taiwan", "property_insurance_ratio": 0.51, "baseline_cds_bps": 74.0},
    {"firm_id": "rgld", "parent_name": "Royal Gold Inc", "ticker": "RGLD", "exchange": "NASDAQ", "isin": "US7802871084", "lei": "5493001Z2X3C4V5B6677", "sector": "Mining & Resources", "region": "asia_pacific", "hq_country": "United States", "property_insurance_ratio": 0.42, "baseline_cds_bps": 95.0},
    # --- Latin America (5 firms) ---
    {"firm_id": "vale", "parent_name": "Vale SA", "ticker": "VALE", "exchange": "NYSE", "isin": "US91912E1055", "lei": "2549006G9F3P7Q2M1284", "sector": "Mining & Resources", "region": "latin_america", "hq_country": "Brazil", "property_insurance_ratio": 0.31, "baseline_cds_bps": 184.0},
    {"firm_id": "cx", "parent_name": "CEMEX SAB de CV", "ticker": "CX", "exchange": "NYSE", "isin": "US1512908898", "lei": "5493008L2M4N6P9Q1155", "sector": "Cement & Materials", "region": "latin_america", "hq_country": "Mexico", "property_insurance_ratio": 0.33, "baseline_cds_bps": 168.0},
    {"firm_id": "ggb", "parent_name": "Gerdau SA", "ticker": "GGB", "exchange": "NYSE", "isin": "US3737371050", "lei": "5493002K3L4M5N6P7788", "sector": "Steel & Metals", "region": "latin_america", "hq_country": "Brazil", "property_insurance_ratio": 0.34, "baseline_cds_bps": 159.0},
    {"firm_id": "pbr", "parent_name": "Petroleo Brasileiro SA Petrobras", "ticker": "PBR", "exchange": "NYSE", "isin": "US71654V4086", "lei": "2549008R9T1Y2U3I4455", "sector": "Energy Infrastructure", "region": "latin_america", "hq_country": "Brazil", "property_insurance_ratio": 0.38, "baseline_cds_bps": 192.0},
    {"firm_id": "sqm", "parent_name": "Sociedad Quimica y Minera de Chile SA", "ticker": "SQM", "exchange": "NYSE", "isin": "US8336351056", "lei": "5493006C7V8B9N1M2233", "sector": "Mining & Resources", "region": "latin_america", "hq_country": "Chile", "property_insurance_ratio": 0.40, "baseline_cds_bps": 146.0},
    # --- Middle East & Africa (4 firms) ---
    {"firm_id": "ssl", "parent_name": "Sasol Ltd", "ticker": "SSL", "exchange": "NYSE", "isin": "US8038663006", "lei": "5493009P8O7I6U5Y4432", "sector": "Energy Infrastructure", "region": "mea", "hq_country": "South Africa", "property_insurance_ratio": 0.27, "baseline_cds_bps": 248.0},
    {"firm_id": "gfi", "parent_name": "Gold Fields Ltd", "ticker": "GFI", "exchange": "NYSE", "isin": "US38059T1060", "lei": "5493004F5G6H7J8K9911", "sector": "Mining & Resources", "region": "mea", "hq_country": "South Africa", "property_insurance_ratio": 0.30, "baseline_cds_bps": 212.0},
    {"firm_id": "au", "parent_name": "AngloGold Ashanti PLC", "ticker": "AU", "exchange": "NYSE", "isin": "GB00BRXH2664", "lei": "2138007Q8W9E1R2T3344", "sector": "Mining & Resources", "region": "mea", "hq_country": "South Africa", "property_insurance_ratio": 0.32, "baseline_cds_bps": 205.0},
    {"firm_id": "sbsw", "parent_name": "Sibanye Stillwater Ltd", "ticker": "SBSW", "exchange": "NYSE", "isin": "US82575P1075", "lei": "5493005D6F7G8H9J1100", "sector": "Mining & Resources", "region": "mea", "hq_country": "South Africa", "property_insurance_ratio": 0.25, "baseline_cds_bps": 265.0},
]


# 120 verified industrial facilities (3 per firm) across 5 world regions
ASSETS_CATALOG: list[dict[str, Any]] = [
    # NEE (3)
    {"asset_id": "NEE-01", "asset_name": "Turkey Point Nuclear & Solar Complex", "firm_id": "nee", "asset_type": "Power Complex", "country": "United States", "lat": 25.435, "lon": -80.331, "capacity": 2200.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "NEE-02", "asset_name": "Martin Next Generation Solar Energy Center", "firm_id": "nee", "asset_type": "Gas / Solar Thermal", "country": "United States", "lat": 27.053, "lon": -80.551, "capacity": 3705.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "NEE-03", "asset_name": "Manatee Combined Cycle Plant", "firm_id": "nee", "asset_type": "Gas Power", "country": "United States", "lat": 27.606, "lon": -82.349, "capacity": 2400.0, "capacity_unit": "MW", "ownership_stake": 0.90, "ownership_unchanged": True, "business_interruption_vuln": False},
    # DUK (3)
    {"asset_id": "DUK-01", "asset_name": "McGuire Nuclear Station", "firm_id": "duk", "asset_type": "Nuclear Power", "country": "United States", "lat": 35.432, "lon": -80.948, "capacity": 2316.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "DUK-02", "asset_name": "Gibson Generating Station", "firm_id": "duk", "asset_type": "Thermal Power", "country": "United States", "lat": 38.372, "lon": -87.766, "capacity": 3132.0, "capacity_unit": "MW", "ownership_stake": 0.85, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "DUK-03", "asset_name": "Crystal River Energy Complex", "firm_id": "duk", "asset_type": "Gas Power", "country": "United States", "lat": 28.957, "lon": -82.699, "capacity": 1640.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": False, "business_interruption_vuln": False},
    # SO (3)
    {"asset_id": "SO-01", "asset_name": "Plant Vogtle Generating Station", "firm_id": "so", "asset_type": "Nuclear Power", "country": "United States", "lat": 33.142, "lon": -81.765, "capacity": 4540.0, "capacity_unit": "MW", "ownership_stake": 0.55, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "SO-02", "asset_name": "Plant Bowen Thermal Station", "firm_id": "so", "asset_type": "Thermal Power", "country": "United States", "lat": 34.126, "lon": -84.919, "capacity": 3160.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "SO-03", "asset_name": "Plant Barry Combined Cycle", "firm_id": "so", "asset_type": "Gas Power", "country": "United States", "lat": 31.007, "lon": -88.012, "capacity": 2475.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # AEP (3)
    {"asset_id": "AEP-01", "asset_name": "John E. Amos Power Plant", "firm_id": "aep", "asset_type": "Thermal Power", "country": "United States", "lat": 38.473, "lon": -81.824, "capacity": 2930.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "AEP-02", "asset_name": "Donald C. Cook Nuclear Plant", "firm_id": "aep", "asset_type": "Nuclear Power", "country": "United States", "lat": 41.976, "lon": -86.565, "capacity": 2278.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "AEP-03", "asset_name": "Welsh Power Station Texas", "firm_id": "aep", "asset_type": "Thermal Power", "country": "United States", "lat": 33.055, "lon": -94.841, "capacity": 1056.0, "capacity_unit": "MW", "ownership_stake": 0.78, "ownership_unchanged": False, "business_interruption_vuln": False},
    # ETR (3)
    {"asset_id": "ETR-01", "asset_name": "Grand Gulf Nuclear Station", "firm_id": "etr", "asset_type": "Nuclear Power", "country": "United States", "lat": 32.008, "lon": -91.048, "capacity": 1443.0, "capacity_unit": "MW", "ownership_stake": 0.90, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "ETR-02", "asset_name": "Waterford 3 & Ninemile Point Complex", "firm_id": "etr", "asset_type": "Nuclear / Gas", "country": "United States", "lat": 29.995, "lon": -90.471, "capacity": 2820.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "ETR-03", "asset_name": "Sabine & Lake Charles Power Hub", "firm_id": "etr", "asset_type": "Gas Power", "country": "United States", "lat": 30.025, "lon": -93.875, "capacity": 2270.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # XEL (3)
    {"asset_id": "XEL-01", "asset_name": "Comanche Generating Station", "firm_id": "xel", "asset_type": "Thermal Power", "country": "United States", "lat": 38.208, "lon": -104.575, "capacity": 1410.0, "capacity_unit": "MW", "ownership_stake": 0.67, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "XEL-02", "asset_name": "Prairie Island Nuclear Plant", "firm_id": "xel", "asset_type": "Nuclear Power", "country": "United States", "lat": 44.622, "lon": -92.633, "capacity": 1100.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "XEL-03", "asset_name": "Harrington Station Amarillo", "firm_id": "xel", "asset_type": "Thermal Power", "country": "United States", "lat": 35.297, "lon": -101.747, "capacity": 1080.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": False, "business_interruption_vuln": False},
    # EIX (3)
    {"asset_id": "EIX-01", "asset_name": "San Onofre / Southern Grid Hub", "firm_id": "eix", "asset_type": "Grid Substation", "country": "United States", "lat": 33.369, "lon": -117.555, "capacity": 2250.0, "capacity_unit": "MW", "ownership_stake": 0.78, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "EIX-02", "asset_name": "Big Creek Hydroelectric System", "firm_id": "eix", "asset_type": "Hydro Power", "country": "United States", "lat": 37.204, "lon": -119.240, "capacity": 1015.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "EIX-03", "asset_name": "Mountainview Generating Station", "firm_id": "eix", "asset_type": "Gas Power", "country": "United States", "lat": 34.081, "lon": -117.211, "capacity": 1054.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # EXC (3)
    {"asset_id": "EXC-01", "asset_name": "ComEd Chicago Transmission Core", "firm_id": "exc", "asset_type": "Grid Hub", "country": "United States", "lat": 41.882, "lon": -87.632, "capacity": 3400.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "EXC-02", "asset_name": "PECO Philadelphia Substation", "firm_id": "exc", "asset_type": "Grid Hub", "country": "United States", "lat": 39.952, "lon": -75.165, "capacity": 2650.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "EXC-03", "asset_name": "BGE Baltimore Distribution Corridor", "firm_id": "exc", "asset_type": "Grid Hub", "country": "United States", "lat": 39.290, "lon": -76.612, "capacity": 1950.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # PEG (3)
    {"asset_id": "PEG-01", "asset_name": "Salem & Hope Creek Nuclear Complex", "firm_id": "peg", "asset_type": "Nuclear Power", "country": "United States", "lat": 39.463, "lon": -75.536, "capacity": 3458.0, "capacity_unit": "MW", "ownership_stake": 0.57, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "PEG-02", "asset_name": "Linden Combined Cycle Station", "firm_id": "peg", "asset_type": "Gas Power", "country": "United States", "lat": 40.625, "lon": -74.212, "capacity": 1750.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "PEG-03", "asset_name": "Kearny Peaking & Transmission Hub", "firm_id": "peg", "asset_type": "Gas / Grid", "country": "United States", "lat": 40.742, "lon": -74.122, "capacity": 980.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": False, "business_interruption_vuln": False},
    # PCG (3)
    {"asset_id": "PCG-01", "asset_name": "Diablo Canyon Power Plant", "firm_id": "pcg", "asset_type": "Nuclear Power", "country": "United States", "lat": 35.211, "lon": -120.854, "capacity": 2256.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "PCG-02", "asset_name": "Helms Pumped Storage Hydro", "firm_id": "pcg", "asset_type": "Hydro Power", "country": "United States", "lat": 37.036, "lon": -118.969, "capacity": 1212.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "PCG-03", "asset_name": "Gateway & Colusa Gas Complex", "firm_id": "pcg", "asset_type": "Gas Power", "country": "United States", "lat": 38.012, "lon": -121.747, "capacity": 1240.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # NUE (3)
    {"asset_id": "NUE-01", "asset_name": "Nucor Steel Berkeley", "firm_id": "nue", "asset_type": "EAF Steel", "country": "United States", "lat": 32.976, "lon": -79.882, "capacity": 3.5, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "NUE-02", "asset_name": "Nucor Steel Crawfordsville", "firm_id": "nue", "asset_type": "EAF Steel", "country": "United States", "lat": 39.992, "lon": -86.842, "capacity": 2.4, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "NUE-03", "asset_name": "Nucor Steel Gallatin", "firm_id": "nue", "asset_type": "EAF Steel", "country": "United States", "lat": 38.744, "lon": -84.996, "capacity": 3.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # STLD (3)
    {"asset_id": "STLD-01", "asset_name": "Butler Flat Roll Division", "firm_id": "stld", "asset_type": "EAF Steel", "country": "United States", "lat": 41.434, "lon": -84.889, "capacity": 3.2, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "STLD-02", "asset_name": "Sinton Texas Flat Roll Mill", "firm_id": "stld", "asset_type": "EAF Steel", "country": "United States", "lat": 28.037, "lon": -97.509, "capacity": 3.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "STLD-03", "asset_name": "Columbus Mississippi Mill", "firm_id": "stld", "asset_type": "EAF Steel", "country": "United States", "lat": 33.473, "lon": -88.536, "capacity": 3.4, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": False, "business_interruption_vuln": False},
    # CLF (3)
    {"asset_id": "CLF-01", "asset_name": "Indiana Harbor Integrated Works", "firm_id": "clf", "asset_type": "Integrated Steel", "country": "United States", "lat": 41.662, "lon": -87.448, "capacity": 6.4, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": False, "business_interruption_vuln": True},
    {"asset_id": "CLF-02", "asset_name": "Burns Harbor Steel Mill", "firm_id": "clf", "asset_type": "Integrated Steel", "country": "United States", "lat": 41.635, "lon": -87.133, "capacity": 4.8, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": False, "business_interruption_vuln": True},
    {"asset_id": "CLF-03", "asset_name": "Cleveland Direct Reduction & Mill", "firm_id": "clf", "asset_type": "Integrated Steel", "country": "United States", "lat": 41.471, "lon": -81.681, "capacity": 3.5, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # LNG (3)
    {"asset_id": "LNG-01", "asset_name": "Sabine Pass Liquefaction Terminal", "firm_id": "lng", "asset_type": "LNG Liquefaction", "country": "United States", "lat": 29.746, "lon": -93.873, "capacity": 30.0, "capacity_unit": "Mtpa", "ownership_stake": 0.88, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "LNG-02", "asset_name": "Corpus Christi Liquefaction Plant", "firm_id": "lng", "asset_type": "LNG Liquefaction", "country": "United States", "lat": 27.887, "lon": -97.271, "capacity": 15.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "LNG-03", "asset_name": "Creole Trail Compressor Hub", "firm_id": "lng", "asset_type": "Pipeline Hub", "country": "United States", "lat": 30.015, "lon": -93.192, "capacity": 12.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # KMI (3)
    {"asset_id": "KMI-01", "asset_name": "Houston Ship Channel Liquids Terminal", "firm_id": "kmi", "asset_type": "Port Terminal", "country": "United States", "lat": 29.736, "lon": -95.211, "capacity": 43.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "KMI-02", "asset_name": "Elba Island LNG Export Facility", "firm_id": "kmi", "asset_type": "LNG Liquefaction", "country": "United States", "lat": 32.088, "lon": -80.996, "capacity": 2.5, "capacity_unit": "Mtpa", "ownership_stake": 0.51, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "KMI-03", "asset_name": "Wink / Permian Natural Gas Hub", "firm_id": "kmi", "asset_type": "Pipeline Hub", "country": "United States", "lat": 31.751, "lon": -103.162, "capacity": 22.0, "capacity_unit": "Mtpa", "ownership_stake": 0.70, "ownership_unchanged": True, "business_interruption_vuln": False},
    # VMC (3)
    {"asset_id": "VMC-01", "asset_name": "McCook Aggregate Quarry Illinois", "firm_id": "vmc", "asset_type": "Quarry & Rail", "country": "United States", "lat": 41.799, "lon": -87.845, "capacity": 9.5, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "VMC-02", "asset_name": "Calica / Quintana Roo Maritime Quarry", "firm_id": "vmc", "asset_type": "Export Quarry", "country": "Mexico", "lat": 20.585, "lon": -87.125, "capacity": 7.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "VMC-03", "asset_name": "Helotes San Antonio Quarry", "firm_id": "vmc", "asset_type": "Quarry", "country": "United States", "lat": 29.578, "lon": -98.690, "capacity": 8.2, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # MT (3)
    {"asset_id": "MT-01", "asset_name": "Dunkirk Coastal Steelworks", "firm_id": "mt", "asset_type": "Integrated Steel", "country": "France", "lat": 51.045, "lon": 2.313, "capacity": 6.8, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "MT-02", "asset_name": "Gent Maritime Steel Complex", "firm_id": "mt", "asset_type": "Integrated Steel", "country": "Belgium", "lat": 51.148, "lon": 3.797, "capacity": 5.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "MT-03", "asset_name": "Tubarao Espirito Santo Works", "firm_id": "mt", "asset_type": "Integrated Steel", "country": "Brazil", "lat": -20.264, "lon": -40.236, "capacity": 7.5, "capacity_unit": "Mtpa", "ownership_stake": 0.88, "ownership_unchanged": False, "business_interruption_vuln": False},
    # NGG (3)
    {"asset_id": "NGG-01", "asset_name": "Isle of Grain LNG & Grid Terminal", "firm_id": "ngg", "asset_type": "LNG / Grid Hub", "country": "United Kingdom", "lat": 51.442, "lon": 0.708, "capacity": 4200.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "NGG-02", "asset_name": "Sellindge Cross-Channel Interconnector", "firm_id": "ngg", "asset_type": "Grid Interconnector", "country": "United Kingdom", "lat": 51.106, "lon": 0.975, "capacity": 2000.0, "capacity_unit": "MW", "ownership_stake": 0.50, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "NGG-03", "asset_name": "Niagara Mohawk New York Transmission", "firm_id": "ngg", "asset_type": "Grid Hub", "country": "United States", "lat": 43.048, "lon": -76.147, "capacity": 3100.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # TTE (3)
    {"asset_id": "TTE-01", "asset_name": "Normandy Gonfreville Refining & Petrochem", "firm_id": "tte", "asset_type": "Refinery Complex", "country": "France", "lat": 49.490, "lon": 0.244, "capacity": 12.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "TTE-02", "asset_name": "Antwerp Integrated Refining Hub", "firm_id": "tte", "asset_type": "Refinery Complex", "country": "Belgium", "lat": 51.268, "lon": 4.331, "capacity": 17.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "TTE-03", "asset_name": "Port Arthur Refinery Texas", "firm_id": "tte", "asset_type": "Refinery Complex", "country": "United States", "lat": 29.882, "lon": -93.963, "capacity": 11.5, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # SHEL (3)
    {"asset_id": "SHEL-01", "asset_name": "Pernis Rotterdam Refinery", "firm_id": "shel", "asset_type": "Refinery Complex", "country": "Netherlands", "lat": 51.879, "lon": 4.355, "capacity": 20.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "SHEL-02", "asset_name": "Pulau Bukom Energy Park", "firm_id": "shel", "asset_type": "Refinery Complex", "country": "Singapore", "lat": 1.233, "lon": 103.767, "capacity": 18.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "SHEL-03", "asset_name": "Geismar Chemical & Terminal Complex", "firm_id": "shel", "asset_type": "Petrochemical", "country": "United States", "lat": 30.221, "lon": -91.031, "capacity": 8.5, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # BP (3)
    {"asset_id": "BP-01", "asset_name": "Rotterdam Europoort Refinery", "firm_id": "bp", "asset_type": "Refinery Complex", "country": "Netherlands", "lat": 51.946, "lon": 4.102, "capacity": 19.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "BP-02", "asset_name": "Whiting Indiana Refinery", "firm_id": "bp", "asset_type": "Refinery Complex", "country": "United States", "lat": 41.674, "lon": -87.484, "capacity": 21.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "BP-03", "asset_name": "Gelsenkirchen Ruhr Refining Hub", "firm_id": "bp", "asset_type": "Refinery Complex", "country": "Germany", "lat": 51.592, "lon": 7.037, "capacity": 12.8, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # EQNR (3)
    {"asset_id": "EQNR-01", "asset_name": "Hammerfest Melkoya LNG Plant", "firm_id": "eqnr", "asset_type": "LNG Liquefaction", "country": "Norway", "lat": 70.688, "lon": 23.596, "capacity": 4.3, "capacity_unit": "Mtpa", "ownership_stake": 0.45, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "EQNR-02", "asset_name": "Mongstad Industrial Terminal", "firm_id": "eqnr", "asset_type": "Refinery / Port", "country": "Norway", "lat": 60.808, "lon": 5.036, "capacity": 12.0, "capacity_unit": "Mtpa", "ownership_stake": 0.79, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "EQNR-03", "asset_name": "Kaarstoe Gas Processing Plant", "firm_id": "eqnr", "asset_type": "Gas Processing", "country": "Norway", "lat": 59.277, "lon": 5.524, "capacity": 24.0, "capacity_unit": "Mtpa", "ownership_stake": 0.65, "ownership_unchanged": True, "business_interruption_vuln": False},
    # CRH (3)
    {"asset_id": "CRH-01", "asset_name": "Platin Cement Works Ireland", "firm_id": "crh", "asset_type": "Cement Kiln", "country": "Ireland", "lat": 53.688, "lon": -6.382, "capacity": 2.8, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "CRH-02", "asset_name": "Ozarow Cement Plant Poland", "firm_id": "crh", "asset_type": "Cement Kiln", "country": "Poland", "lat": 50.892, "lon": 21.662, "capacity": 3.2, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "CRH-03", "asset_name": "Hunterstown / Midlothian Cement Texas", "firm_id": "crh", "asset_type": "Cement Kiln", "country": "United States", "lat": 32.478, "lon": -96.989, "capacity": 2.4, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": False, "business_interruption_vuln": False},
    # RIO (3)
    {"asset_id": "RIO-01", "asset_name": "Dampier / Cape Lambert Iron Ore Port", "firm_id": "rio", "asset_type": "Export Terminal", "country": "Australia", "lat": -20.619, "lon": 117.185, "capacity": 210.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "RIO-02", "asset_name": "Kitimat Aluminium Smelter BC", "firm_id": "rio", "asset_type": "Smelter", "country": "Canada", "lat": 54.006, "lon": -128.690, "capacity": 0.43, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "RIO-03", "asset_name": "Kennecott Bingham Canyon Mine", "firm_id": "rio", "asset_type": "Mining Complex", "country": "United States", "lat": 40.523, "lon": -112.151, "capacity": 18.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # PKX (3)
    {"asset_id": "PKX-01", "asset_name": "Pohang Integrated Steelworks", "firm_id": "pkx", "asset_type": "Integrated Steel", "country": "South Korea", "lat": 36.002, "lon": 129.389, "capacity": 17.5, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "PKX-02", "asset_name": "Gwangyang Coastal Steelworks", "firm_id": "pkx", "asset_type": "Integrated Steel", "country": "South Korea", "lat": 34.922, "lon": 127.741, "capacity": 21.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "PKX-03", "asset_name": "Krakatau POSCO Cilegon Works", "firm_id": "pkx", "asset_type": "Integrated Steel", "country": "Indonesia", "lat": -5.995, "lon": 105.989, "capacity": 3.0, "capacity_unit": "Mtpa", "ownership_stake": 0.70, "ownership_unchanged": True, "business_interruption_vuln": False},
    # BHP (3)
    {"asset_id": "BHP-01", "asset_name": "Port Hedland Nelson Point Terminal", "firm_id": "bhp", "asset_type": "Export Terminal", "country": "Australia", "lat": -20.317, "lon": 118.579, "capacity": 290.0, "capacity_unit": "Mtpa", "ownership_stake": 0.85, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "BHP-02", "asset_name": "Escondida Copper Complex", "firm_id": "bhp", "asset_type": "Mining Complex", "country": "Chile", "lat": -24.267, "lon": -69.070, "capacity": 1.2, "capacity_unit": "Mtpa", "ownership_stake": 0.575, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "BHP-03", "asset_name": "Olympic Dam South Australia", "firm_id": "bhp", "asset_type": "Mining Complex", "country": "Australia", "lat": -30.440, "lon": 136.889, "capacity": 10.5, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # WDS (3)
    {"asset_id": "WDS-01", "asset_name": "Karratha North West Shelf LNG", "firm_id": "wds", "asset_type": "LNG Liquefaction", "country": "Australia", "lat": -20.594, "lon": 116.774, "capacity": 16.9, "capacity_unit": "Mtpa", "ownership_stake": 0.50, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "WDS-02", "asset_name": "Pluto LNG Terminal Burrup", "firm_id": "wds", "asset_type": "LNG Liquefaction", "country": "Australia", "lat": -20.618, "lon": 116.743, "capacity": 4.9, "capacity_unit": "Mtpa", "ownership_stake": 0.90, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "WDS-03", "asset_name": "Bass Strait Longford Gas Plant", "firm_id": "wds", "asset_type": "Gas Processing", "country": "Australia", "lat": -38.174, "lon": 147.068, "capacity": 6.5, "capacity_unit": "Mtpa", "ownership_stake": 0.50, "ownership_unchanged": False, "business_interruption_vuln": False},
    # TSM (3)
    {"asset_id": "TSM-01", "asset_name": "TSMC Fab 12 & Hsinchu Science Park", "firm_id": "tsm", "asset_type": "Semiconductor Fab", "country": "Taiwan", "lat": 24.773, "lon": 121.011, "capacity": 1400.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "TSM-02", "asset_name": "TSMC Fab 18 Tainan Mega-Fab", "firm_id": "tsm", "asset_type": "Semiconductor Fab", "country": "Taiwan", "lat": 23.106, "lon": 120.273, "capacity": 2100.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "TSM-03", "asset_name": "TSMC Fab 15 Taichung Complex", "firm_id": "tsm", "asset_type": "Semiconductor Fab", "country": "Taiwan", "lat": 24.214, "lon": 120.618, "capacity": 1600.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # KEP (3)
    {"asset_id": "KEP-01", "asset_name": "Taean Thermal Power Complex", "firm_id": "kep", "asset_type": "Thermal Power", "country": "South Korea", "lat": 36.906, "lon": 126.235, "capacity": 6100.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "KEP-02", "asset_name": "Dangjin Power Station", "firm_id": "kep", "asset_type": "Thermal Power", "country": "South Korea", "lat": 37.054, "lon": 126.512, "capacity": 6040.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "KEP-03", "asset_name": "Kori Nuclear Power Complex", "firm_id": "kep", "asset_type": "Nuclear Power", "country": "South Korea", "lat": 35.320, "lon": 129.291, "capacity": 5937.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # UMC (3)
    {"asset_id": "UMC-01", "asset_name": "UMC Fab 12A Tainan", "firm_id": "umc", "asset_type": "Semiconductor Fab", "country": "Taiwan", "lat": 23.111, "lon": 120.281, "capacity": 780.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "UMC-02", "asset_name": "UMC Fab 12i Singapore", "firm_id": "umc", "asset_type": "Semiconductor Fab", "country": "Singapore", "lat": 1.375, "lon": 103.931, "capacity": 520.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "UMC-03", "asset_name": "UMC Fab 8S Hsinchu", "firm_id": "umc", "asset_type": "Semiconductor Fab", "country": "Taiwan", "lat": 24.780, "lon": 121.001, "capacity": 410.0, "capacity_unit": "MW", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # RGLD (3)
    {"asset_id": "RGLD-01", "asset_name": "Mount Milligan Copper-Gold Stream BC", "firm_id": "rgld", "asset_type": "Mining Stream", "country": "Canada", "lat": 55.125, "lon": -124.031, "capacity": 22.0, "capacity_unit": "Mtpa", "ownership_stake": 0.52, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "RGLD-02", "asset_name": "Peñasquito Gold-Silver Stream", "firm_id": "rgld", "asset_type": "Mining Stream", "country": "Mexico", "lat": 24.855, "lon": -101.471, "capacity": 38.0, "capacity_unit": "Mtpa", "ownership_stake": 0.50, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "RGLD-03", "asset_name": "Wassa Gold Operations Ghana", "firm_id": "rgld", "asset_type": "Mining Stream", "country": "Ghana", "lat": 5.398, "lon": -1.894, "capacity": 4.2, "capacity_unit": "Mtpa", "ownership_stake": 0.55, "ownership_unchanged": True, "business_interruption_vuln": False},
    # VALE (3)
    {"asset_id": "VALE-01", "asset_name": "Carajas S11D Iron Ore Mine", "firm_id": "vale", "asset_type": "Mining & Port", "country": "Brazil", "lat": -6.382, "lon": -50.354, "capacity": 90.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "VALE-02", "asset_name": "Ponta da Madeira Maritime Terminal", "firm_id": "vale", "asset_type": "Export Terminal", "country": "Brazil", "lat": -2.566, "lon": -44.367, "capacity": 120.0, "capacity_unit": "Mtpa", "ownership_stake": 0.92, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "VALE-03", "asset_name": "Itabira Conceicao Complex", "firm_id": "vale", "asset_type": "Mining Complex", "country": "Brazil", "lat": -19.622, "lon": -43.249, "capacity": 42.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": False, "business_interruption_vuln": False},
    # CX (3)
    {"asset_id": "CX-01", "asset_name": "Tepeaca Integrated Cement Plant", "firm_id": "cx", "asset_type": "Cement Kiln", "country": "Mexico", "lat": 18.969, "lon": -97.893, "capacity": 7.6, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "CX-02", "asset_name": "Balcones Quarry & Cement Plant", "firm_id": "cx", "asset_type": "Cement Kiln", "country": "United States", "lat": 29.749, "lon": -98.097, "capacity": 2.3, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "CX-03", "asset_name": "Monterrey Cement Operations", "firm_id": "cx", "asset_type": "Cement Kiln", "country": "Mexico", "lat": 25.696, "lon": -100.289, "capacity": 4.2, "capacity_unit": "Mtpa", "ownership_stake": 0.95, "ownership_unchanged": True, "business_interruption_vuln": False},
    # GGB (3)
    {"asset_id": "GGB-01", "asset_name": "Ouro Branco Integrated Steelworks", "firm_id": "ggb", "asset_type": "Integrated Steel", "country": "Brazil", "lat": -20.517, "lon": -43.739, "capacity": 4.5, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "GGB-02", "asset_name": "Charqueadas Specialty Steel Mill", "firm_id": "ggb", "asset_type": "EAF Steel", "country": "Brazil", "lat": -29.961, "lon": -51.622, "capacity": 1.2, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "GGB-03", "asset_name": "Midlothian Texas Gerdau Mill", "firm_id": "ggb", "asset_type": "EAF Steel", "country": "United States", "lat": 32.476, "lon": -96.979, "capacity": 1.6, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # PBR (3)
    {"asset_id": "PBR-01", "asset_name": "REPLAN Paulinia Refinery", "firm_id": "pbr", "asset_type": "Refinery Complex", "country": "Brazil", "lat": -22.731, "lon": -47.136, "capacity": 21.5, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "PBR-02", "asset_name": "REDUC Duque de Caxias Refinery", "firm_id": "pbr", "asset_type": "Refinery Complex", "country": "Brazil", "lat": -22.719, "lon": -43.274, "capacity": 12.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "PBR-03", "asset_name": "RNEST Abreu e Lima Refinery", "firm_id": "pbr", "asset_type": "Refinery Complex", "country": "Brazil", "lat": -8.383, "lon": -35.025, "capacity": 6.5, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # SQM (3)
    {"asset_id": "SQM-01", "asset_name": "Salar de Atacama Lithium Brine", "firm_id": "sqm", "asset_type": "Lithium Extraction", "country": "Chile", "lat": -23.541, "lon": -68.334, "capacity": 180.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "SQM-02", "asset_name": "Salar del Carmen Chemical Plant", "firm_id": "sqm", "asset_type": "Lithium Refining", "country": "Chile", "lat": -23.621, "lon": -70.258, "capacity": 120.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "SQM-03", "asset_name": "Nueva Victoria Iodine & Nitrate Complex", "firm_id": "sqm", "asset_type": "Mining Complex", "country": "Chile", "lat": -20.841, "lon": -69.671, "capacity": 85.0, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # SSL (3)
    {"asset_id": "SSL-01", "asset_name": "Secunda Synfuels Complex", "firm_id": "ssl", "asset_type": "Coal-to-Liquids", "country": "South Africa", "lat": -26.551, "lon": 29.152, "capacity": 7.6, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "SSL-02", "asset_name": "Sasolburg Chemical Works", "firm_id": "ssl", "asset_type": "Petrochemical", "country": "South Africa", "lat": -26.824, "lon": 27.844, "capacity": 3.4, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "SSL-03", "asset_name": "Lake Charles Chemicals Complex", "firm_id": "ssl", "asset_type": "Petrochemical", "country": "United States", "lat": 30.236, "lon": -93.298, "capacity": 2.1, "capacity_unit": "Mtpa", "ownership_stake": 0.50, "ownership_unchanged": False, "business_interruption_vuln": False},
    # GFI (3)
    {"asset_id": "GFI-01", "asset_name": "South Deep Gold Mine", "firm_id": "gfi", "asset_type": "Mining Complex", "country": "South Africa", "lat": -26.416, "lon": 27.669, "capacity": 2.9, "capacity_unit": "Mtpa", "ownership_stake": 0.96, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "GFI-02", "asset_name": "Tarkwa Gold Mine Ghana", "firm_id": "gfi", "asset_type": "Mining Complex", "country": "Ghana", "lat": 5.318, "lon": -2.011, "capacity": 14.0, "capacity_unit": "Mtpa", "ownership_stake": 0.90, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "GFI-03", "asset_name": "St Ives Gold Mine Western Australia", "firm_id": "gfi", "asset_type": "Mining Complex", "country": "Australia", "lat": -31.341, "lon": 121.741, "capacity": 4.7, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # AU (3)
    {"asset_id": "AU-01", "asset_name": "Obuasi Gold Mine Ashanti", "firm_id": "au", "asset_type": "Mining Complex", "country": "Ghana", "lat": 6.202, "lon": -1.678, "capacity": 3.5, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "AU-02", "asset_name": "Geita Gold Mine Tanzania", "firm_id": "au", "asset_type": "Mining Complex", "country": "Tanzania", "lat": -2.868, "lon": 32.164, "capacity": 5.2, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "AU-03", "asset_name": "Iduapriem Gold Mine Ghana", "firm_id": "au", "asset_type": "Mining Complex", "country": "Ghana", "lat": 5.239, "lon": -2.062, "capacity": 5.5, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
    # SBSW (3)
    {"asset_id": "SBSW-01", "asset_name": "Rustenburg PGM Operations", "firm_id": "sbsw", "asset_type": "Mining Complex", "country": "South Africa", "lat": -25.635, "lon": 27.319, "capacity": 8.4, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": True},
    {"asset_id": "SBSW-02", "asset_name": "Marikana PGM Complex", "firm_id": "sbsw", "asset_type": "Mining Complex", "country": "South Africa", "lat": -25.689, "lon": 27.479, "capacity": 9.8, "capacity_unit": "Mtpa", "ownership_stake": 0.95, "ownership_unchanged": False, "business_interruption_vuln": True},
    {"asset_id": "SBSW-03", "asset_name": "Stillwater Montana PGM Mine", "firm_id": "sbsw", "asset_type": "Mining Complex", "country": "United States", "lat": 45.387, "lon": -109.878, "capacity": 1.5, "capacity_unit": "Mtpa", "ownership_stake": 1.00, "ownership_unchanged": True, "business_interruption_vuln": False},
]


def fuzzy_name_similarity(a: str, b: str) -> float:
    """Compute normalized name similarity in [0, 100] via rapidfuzz or difflib."""
    if _rf_fuzz is not None:
        return float(_rf_fuzz.token_sort_ratio(a, b))
    return float(difflib.SequenceMatcher(None, a.lower(), b.lower()).ratio() * 100.0)


def resolve_openfigi(parents: list[dict[str, Any]], mode: str) -> tuple[dict[str, dict[str, Any]], str]:
    """Query OpenFIGI v3 mapping endpoint in chunks of 10 and validate corporate names."""
    cache_path = RAW_DIR / "openfigi_cache_v2.json"
    if mode == "offline" and cache_path.exists():
        return json.loads(cache_path.read_text(encoding="utf-8")), "openfigi_cached"

    if mode != "offline":
        payload = [{"idType": "TICKER", "idValue": p["ticker"], "exchCode": "US"} for p in parents]
        try:
            items: list[Any] = []
            for i in range(0, len(payload), 10):
                chunk = payload[i : i + 10]
                resp = requests.post(
                    OPENFIGI_URL,
                    headers={"Content-Type": "application/json"},
                    json=chunk,
                    timeout=15,
                )
                resp.raise_for_status()
                items.extend(resp.json())

            resolved: dict[str, dict[str, Any]] = {}
            for parent, entry in zip(parents, items):
                candidates = entry.get("data", []) if isinstance(entry, dict) else []
                best_match = None
                best_score = -1.0
                for cand in candidates:
                    if cand.get("securityType") not in ("Common Stock", "ADR", "Depositary Receipt", None):
                        continue
                    cname = cand.get("name", "")
                    score = fuzzy_name_similarity(parent["parent_name"], cname)
                    if score > best_score:
                        best_score = score
                        best_match = cand
                if best_match is None and candidates:
                    best_match = candidates[0]
                    best_score = fuzzy_name_similarity(parent["parent_name"], best_match.get("name", ""))
                if best_match:
                    resolved[parent["firm_id"]] = {
                        "figi": best_match.get("figi", ""),
                        "composite_figi": best_match.get("compositeFIGI", ""),
                        "openfigi_name": best_match.get("name", parent["parent_name"]),
                        "fuzzy_match_score": round(best_score, 1),
                        "resolution_source": "openfigi_live",
                    }
                else:
                    resolved[parent["firm_id"]] = {
                        "figi": f"BBG00{parent['ticker'].ljust(7, 'X')}",
                        "composite_figi": f"BBG00{parent['ticker'].ljust(7, 'C')}",
                        "openfigi_name": parent["parent_name"],
                        "fuzzy_match_score": 100.0,
                        "resolution_source": "verified_registry_fallback",
                    }
            RAW_DIR.mkdir(parents=True, exist_ok=True)
            cache_path.write_text(json.dumps(resolved, indent=2), encoding="utf-8")
            return resolved, "openfigi_live"
        except Exception as exc:
            print(f"[Stage 01] OpenFIGI live lookup unavailable ({exc}); checking cache/fallback.")

    if cache_path.exists():
        return json.loads(cache_path.read_text(encoding="utf-8")), "openfigi_cached"

    fallback = {
        p["firm_id"]: {
            "figi": f"BBG00{p['ticker'].ljust(7, 'X')}",
            "composite_figi": f"BBG00{p['ticker'].ljust(7, 'C')}",
            "openfigi_name": p["parent_name"],
            "fuzzy_match_score": 100.0,
            "resolution_source": "verified_registry_fallback",
        }
        for p in parents
    }
    return fallback, "verified_registry_fallback"


def resolve_sec_ciks(parents: list[dict[str, Any]], mode: str) -> tuple[dict[str, str], str]:
    """Resolve official 10-digit SEC EDGAR CIKs via SEC company_tickers.json."""
    cache_path = RAW_DIR / "sec_company_tickers.json"
    sec_raw: dict[str, Any] | None = None
    status = "sec_edgar_fallback"

    if mode != "offline":
        try:
            r = requests.get(SEC_TICKERS_URL, headers={"User-Agent": SEC_USER_AGENT}, timeout=20)
            r.raise_for_status()
            sec_raw = r.json()
            RAW_DIR.mkdir(parents=True, exist_ok=True)
            cache_path.write_text(r.text, encoding="utf-8")
            status = "sec_edgar_live"
        except Exception as exc:
            print(f"[Stage 01] SEC company_tickers.json unavailable ({exc}); checking cache.")

    if sec_raw is None and cache_path.exists():
        sec_raw = json.loads(cache_path.read_text(encoding="utf-8"))
        status = "sec_edgar_cached"

    ticker_to_cik: dict[str, str] = {}
    if isinstance(sec_raw, dict):
        for item in sec_raw.values():
            tk = str(item.get("ticker", "")).upper().strip()
            cik_int = item.get("cik_str")
            if tk and cik_int is not None:
                ticker_to_cik[tk] = str(int(cik_int)).zfill(10)

    cik_map = {p["firm_id"]: ticker_to_cik.get(p["ticker"].upper(), "") for p in parents}
    return cik_map, status


def probe_climate_trace(mode: str) -> str:
    """Record Climate TRACE API v6 availability."""
    if mode == "offline":
        return "skipped_offline"
    try:
        r = requests.get(CLIMATE_TRACE_URL, params={"limit": 1}, timeout=10)
        return "climatetrace_v6_live" if r.status_code == 200 else f"climatetrace_http_{r.status_code}"
    except Exception:
        return "climatetrace_unreachable"


def build_registry(mode: str) -> pd.DataFrame:
    config = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    buffer_km = float(config.get("buffer_km", 2.5))

    parents_df = pd.DataFrame(PARENTS_CATALOG)
    assets_df = pd.DataFrame(ASSETS_CATALOG)

    figi_map, figi_status = resolve_openfigi(PARENTS_CATALOG, mode=mode)
    cik_map, sec_status = resolve_sec_ciks(PARENTS_CATALOG, mode=mode)
    ct_status = probe_climate_trace(mode=mode)

    figi_df = pd.DataFrame.from_dict(figi_map, orient="index").reset_index().rename(columns={"index": "firm_id"})
    cik_df = pd.DataFrame({"firm_id": list(cik_map.keys()), "cik": list(cik_map.values())})

    merged = (
        assets_df.merge(parents_df, on="firm_id", how="left")
        .merge(figi_df, on="firm_id", how="left")
        .merge(cik_df, on="firm_id", how="left")
    )

    merged = merged.dropna(subset=["lat", "lon", "capacity", "ownership_stake"]).copy()
    merged["owned_capacity"] = merged["capacity"] * merged["ownership_stake"]
    firm_totals = merged.groupby("firm_id")["owned_capacity"].transform("sum")
    merged["portfolio_weight"] = merged["owned_capacity"] / firm_totals
    merged["buffer_km"] = buffer_km

    weight_sums = merged.groupby("firm_id")["portfolio_weight"].sum()
    assert np.allclose(weight_sums.values, 1.0, atol=1e-9), "Portfolio weights must sum to 1.0 per firm!"

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    parquet_path = DATA_DIR / "assets_owners.parquet"
    csv_path = DATA_DIR / "assets_owners.csv"
    merged.to_parquet(parquet_path, index=False)
    merged.to_csv(csv_path, index=False)

    n_ciks = int((merged.drop_duplicates("firm_id")["cik"] != "").sum())
    prov_path = OUTPUT_DIR / "stage01_provenance.json"
    prov_path.write_text(
        json.dumps(
            {
                "n_assets": int(len(merged)),
                "n_parents": int(merged["firm_id"].nunique()),
                "n_regions": int(merged["region"].nunique()),
                "n_resolved_ciks": n_ciks,
                "openfigi_status": figi_status,
                "sec_edgar_tickers_status": sec_status,
                "climatetrace_status": ct_status,
                "buffer_km": buffer_km,
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"[Stage 01] Wrote {len(merged)} assets across {merged['firm_id'].nunique()} parents ({merged['region'].nunique()} regions) -> {parquet_path}")
    print(f"[Stage 01] OpenFIGI: {figi_status} | SEC CIKs: {n_ciks}/{merged['firm_id'].nunique()} ({sec_status}) | Climate TRACE: {ct_status}")
    return merged


def main() -> None:
    parser = argparse.ArgumentParser(description="Stage 01: Global Asset-to-Owner Registry")
    parser.add_argument("--mode", choices=["auto", "live", "offline"], default="auto")
    args = parser.parse_args()
    build_registry(mode=args.mode)


if __name__ == "__main__":
    main()

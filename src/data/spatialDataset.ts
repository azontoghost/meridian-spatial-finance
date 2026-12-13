export type HazardFeed = 'era5_wetbulb' | 'sentinel1_sar' | 'modis_thermal';
export type AnticipationFilter = 'all' | 'unforecastable' | 'forecastable';
export type DependentVar = 'equity_car' | 'bond_spread' | 'cds_spread';
export type StandardErrorMode = 'twoway_cluster' | 'driscoll_kraay' | 'conley_hac';
export type FixedEffectsMode = 'firm_date' | 'firm_ym_sector_date';
export type MapRegion =
  | 'global'
  | 'europe'
  | 'north_america'
  | 'asia_pacific'
  | 'latin_america'
  | 'mea';

export interface WorkbenchConfig {
  hazardFeed: HazardFeed;
  bufferKm: number;
  spatialCutoffKm: number;
  showSpatialWeights: boolean;
  anticipationFilter: AnticipationFilter;
  strictUnchangedOwnership: boolean;
  businessInterruptionOnly: boolean;
  gpdThresholdPercentile: number;
  dependentVar: DependentVar;
  seMode: StandardErrorMode;
  feMode: FixedEffectsMode;
  tailInteraction: boolean;
}

export interface CorporateParent {
  id: string;
  name: string;
  ticker: string;
  exchange: string;
  isin: string;
  lei: string;
  sector:
    | 'Utilities'
    | 'Steel & Metals'
    | 'Cement & Materials'
    | 'Energy Infrastructure'
    | 'Mining & Resources'
    | 'Semiconductors & Industrial';
  hqCountry: string;
  marketCapUsdBn: number;
  propertyInsuranceRatio: number; // 0 to 1
  baselineCdsBps: number;
  nextEarningsDays: number;
}

export interface PhysicalAsset {
  id: string;
  gemId: string;
  name: string;
  parentId: string;
  country: string;
  region: Exclude<MapRegion, 'global'>;
  lat: number;
  lon: number;
  facilityType: string;
  capacityValue: number;
  capacityUnit: 'MW' | 'Mtpa' | 'Mt/yr';
  ownershipStakePct: number; // 5% to 100%
  ownershipUnchangedWindow: boolean; // Referee Objection #2
  isBusinessInterruption: boolean; // Referee Objection #1 (uninsured efficiency/grid shock)
  anticipation: 'unforecastable' | 'forecastable'; // Referee Objection #3
  shocks: {
    era5_wetbulb: number; // z-score relative to 20yr weekly baseline
    sentinel1_sar: number; // z-score of flood inundation extent
    modis_thermal: number; // z-score of thermal outage anomaly
  };
  weeklySeries: {
    era5_wetbulb: number[]; // 16 weeks leading to observation
    sentinel1_sar: number[];
    modis_thermal: number[];
  };
  rawPhysicalReading: {
    era5_wetbulb: string;
    sentinel1_sar: string;
    modis_thermal: string;
  };
  lastObservedDate: string;
}

export const HAZARD_METADATA: Record<
  HazardFeed,
  {
    label: string;
    shortLabel: string;
    satellite: string;
    metricName: string;
    unit: string;
    cadence: string;
    resolution: string;
    description: string;
  }
> = {
  era5_wetbulb: {
    label: 'ERA5-Land Wet-Bulb Anomaly',
    shortLabel: 'ERA5-Land',
    satellite: 'ECMWF Copernicus ERA5-Land',
    metricName: 'Wet-Bulb Temperature Z-Score',
    unit: 'σ (vs. 20-yr week)',
    cadence: 'Hourly -> Daily Max',
    resolution: '9 km -> 1–5 km downscaled',
    description:
      'Captures acute thermal stress reducing turbine efficiency, cooling-water intake, and outdoor labor productivity—typically excluded from property insurance.',
  },
  sentinel1_sar: {
    label: 'Sentinel-1 SAR Flood Extent',
    shortLabel: 'Sentinel-1 SAR',
    satellite: 'ESA Copernicus Sentinel-1 C-Band SAR',
    metricName: 'Footprint Inundation Z-Score',
    unit: 'σ (SAR backscatter)',
    cadence: '6-day revisit (cloud-penetrating)',
    resolution: '10 m pixel',
    description:
      'Synthetic aperture radar detects standing floodwater through dense storm clouds across industrial footprints, rail spurs, and port terminals.',
  },
  modis_thermal: {
    label: 'MODIS / VIIRS Thermal Outage',
    shortLabel: 'MODIS / VIIRS',
    satellite: 'NASA Terra/Aqua MODIS & Suomi-NPP VIIRS',
    metricName: 'Radiative Heat Drop Z-Score',
    unit: 'σ (thermal deficit)',
    cadence: 'Daily overpass',
    resolution: '375 m – 1 km',
    description:
      'Measures abrupt disappearance of industrial stack or kiln radiative heat signatures indicating unplanned shutdowns prior to corporate 8-K disclosure.',
  },
};

export const CORPORATE_PARENTS: CorporateParent[] = [
  {
    id: 'rwe',
    name: 'RWE AG',
    ticker: 'RWE.DE',
    exchange: 'XETRA',
    isin: 'DE0007037129',
    lei: '529900GB7KCA94ACC940',
    sector: 'Utilities',
    hqCountry: 'Germany',
    marketCapUsdBn: 24.8,
    propertyInsuranceRatio: 0.42,
    baselineCdsBps: 68,
    nextEarningsDays: 17,
  },
  {
    id: 'duke',
    name: 'Duke Energy Corp.',
    ticker: 'DUK',
    exchange: 'NYSE',
    isin: 'US26441C2044',
    lei: '549300B7M03C21N7T559',
    sector: 'Utilities',
    hqCountry: 'United States',
    marketCapUsdBn: 82.4,
    propertyInsuranceRatio: 0.58,
    baselineCdsBps: 54,
    nextEarningsDays: 14,
  },
  {
    id: 'arcelor',
    name: 'ArcelorMittal S.A.',
    ticker: 'MT.AS',
    exchange: 'Euronext',
    isin: 'LU1598757687',
    lei: '2EULGUTUI56JI9SAL165',
    sector: 'Steel & Metals',
    hqCountry: 'Luxembourg',
    marketCapUsdBn: 22.1,
    propertyInsuranceRatio: 0.35,
    baselineCdsBps: 142,
    nextEarningsDays: 19,
  },
  {
    id: 'holcim',
    name: 'Holcim Ltd.',
    ticker: 'HOLN.SW',
    exchange: 'SIX',
    isin: 'CH0012214059',
    lei: '529900EHPFPYHV6IQO98',
    sector: 'Cement & Materials',
    hqCountry: 'Switzerland',
    marketCapUsdBn: 51.3,
    propertyInsuranceRatio: 0.49,
    baselineCdsBps: 74,
    nextEarningsDays: 16,
  },
  {
    id: 'tatapower',
    name: 'Tata Power Co. Ltd.',
    ticker: 'TATAPOWER.NS',
    exchange: 'NSE',
    isin: 'INE245A01021',
    lei: '3358004J4T11Z9M3Q612',
    sector: 'Utilities',
    hqCountry: 'India',
    marketCapUsdBn: 16.2,
    propertyInsuranceRatio: 0.28,
    baselineCdsBps: 165,
    nextEarningsDays: 12,
  },
  {
    id: 'posco',
    name: 'POSCO Holdings Inc.',
    ticker: '005490.KS',
    exchange: 'KRX',
    isin: 'KR7005490008',
    lei: '988400E85K7L2N1R4410',
    sector: 'Steel & Metals',
    hqCountry: 'South Korea',
    marketCapUsdBn: 23.6,
    propertyInsuranceRatio: 0.44,
    baselineCdsBps: 98,
    nextEarningsDays: 18,
  },
  {
    id: 'vale',
    name: 'Vale S.A.',
    ticker: 'VALE3.SA',
    exchange: 'B3',
    isin: 'BRVALEACNOR0',
    lei: '2549006G9F3P7Q2M1284',
    sector: 'Steel & Metals',
    hqCountry: 'Brazil',
    marketCapUsdBn: 49.5,
    propertyInsuranceRatio: 0.31,
    baselineCdsBps: 184,
    nextEarningsDays: 15,
  },
  {
    id: 'enel',
    name: 'Enel S.p.A.',
    ticker: 'ENEL.MI',
    exchange: 'Borsa Italiana',
    isin: 'IT0003128367',
    lei: 'WOCMU654321098765432',
    sector: 'Utilities',
    hqCountry: 'Italy',
    marketCapUsdBn: 74.9,
    propertyInsuranceRatio: 0.46,
    baselineCdsBps: 81,
    nextEarningsDays: 20,
  },
  {
    id: 'cheniere',
    name: 'Cheniere Energy Inc.',
    ticker: 'LNG',
    exchange: 'NYSE',
    isin: 'US16411R2085',
    lei: '549300K9Q2W4X8Y1Z033',
    sector: 'Energy Infrastructure',
    hqCountry: 'United States',
    marketCapUsdBn: 41.2,
    propertyInsuranceRatio: 0.61,
    baselineCdsBps: 92,
    nextEarningsDays: 13,
  },
  {
    id: 'tepco',
    name: 'JERA / TEPCO Holdings',
    ticker: '9501.T',
    exchange: 'TSE',
    isin: 'JP3585800000',
    lei: '353800J4K8L9M2N5P601',
    sector: 'Utilities',
    hqCountry: 'Japan',
    marketCapUsdBn: 11.4,
    propertyInsuranceRatio: 0.38,
    baselineCdsBps: 118,
    nextEarningsDays: 16,
  },
];

function makeWeeklySeries(finalZ: number, seed: number): number[] {
  const arr: number[] = [];
  for (let i = 0; i < 15; i++) {
    const wave = Math.sin((i + seed) * 1.17) * 0.55 + Math.cos((i * 2.1 + seed) * 0.8) * 0.32;
    const ramp = i >= 12 ? (i - 11) * (finalZ * 0.14) : 0;
    arr.push(Number((wave + ramp).toFixed(2)));
  }
  arr.push(Number(finalZ.toFixed(2)));
  return arr;
}

export const PHYSICAL_ASSETS: PhysicalAsset[] = [
  // RWE AG (Germany / Europe)
  {
    id: 'rwe-neurath',
    gemId: 'GEM-G100000104821',
    name: 'Neurath Thermal Complex',
    parentId: 'rwe',
    country: 'Germany',
    region: 'europe',
    lat: 51.038,
    lon: 6.612,
    facilityType: 'Lignite Thermal Power',
    capacityValue: 4400,
    capacityUnit: 'MW',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 3.18, sentinel1_sar: 1.42, modis_thermal: 2.94 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(3.18, 1),
      sentinel1_sar: makeWeeklySeries(1.42, 11),
      modis_thermal: makeWeeklySeries(2.94, 21),
    },
    rawPhysicalReading: {
      era5_wetbulb: '29.4 °C wet-bulb (+5.1 °C anomaly)',
      sentinel1_sar: '4.2% perimeter ponding',
      modis_thermal: '-41.8 MW/sr radiative drop',
    },
    lastObservedDate: '2026-07-18',
  },
  {
    id: 'rwe-niederau',
    gemId: 'GEM-G100000104829',
    name: 'Niederaussem Station',
    parentId: 'rwe',
    country: 'Germany',
    region: 'europe',
    lat: 50.996,
    lon: 6.671,
    facilityType: 'Thermal Cooling Plant',
    capacityValue: 2800,
    capacityUnit: 'MW',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 3.04, sentinel1_sar: 1.65, modis_thermal: 2.41 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(3.04, 2),
      sentinel1_sar: makeWeeklySeries(1.65, 12),
      modis_thermal: makeWeeklySeries(2.41, 22),
    },
    rawPhysicalReading: {
      era5_wetbulb: '29.1 °C wet-bulb (+4.8 °C anomaly)',
      sentinel1_sar: '5.8% perimeter ponding',
      modis_thermal: '-32.4 MW/sr radiative drop',
    },
    lastObservedDate: '2026-07-18',
  },
  {
    id: 'rwe-emsland',
    gemId: 'GEM-G100000105112',
    name: 'Emsland CCGT Facility',
    parentId: 'rwe',
    country: 'Germany',
    region: 'europe',
    lat: 52.474,
    lon: 7.319,
    facilityType: 'CCGT Gas Turbine',
    capacityValue: 1750,
    capacityUnit: 'MW',
    ownershipStakePct: 87.5,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 2.34, sentinel1_sar: 0.91, modis_thermal: 1.72 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(2.34, 3),
      sentinel1_sar: makeWeeklySeries(0.91, 13),
      modis_thermal: makeWeeklySeries(1.72, 23),
    },
    rawPhysicalReading: {
      era5_wetbulb: '27.8 °C wet-bulb (+3.9 °C anomaly)',
      sentinel1_sar: '1.1% river margin rise',
      modis_thermal: '-18.2 MW/sr radiative drop',
    },
    lastObservedDate: '2026-07-18',
  },
  // Duke Energy (North America)
  {
    id: 'duke-belews',
    gemId: 'GEM-G100000201445',
    name: 'Belews Creek Station',
    parentId: 'duke',
    country: 'United States',
    region: 'north_america',
    lat: 36.281,
    lon: -80.06,
    facilityType: 'Dual-Fuel Thermal',
    capacityValue: 2220,
    capacityUnit: 'MW',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 2.91, sentinel1_sar: 2.15, modis_thermal: 2.58 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(2.91, 4),
      sentinel1_sar: makeWeeklySeries(2.15, 14),
      modis_thermal: makeWeeklySeries(2.58, 24),
    },
    rawPhysicalReading: {
      era5_wetbulb: '30.2 °C wet-bulb (+4.6 °C anomaly)',
      sentinel1_sar: '11.4% cooling basin surge',
      modis_thermal: '-36.1 MW/sr radiative drop',
    },
    lastObservedDate: '2026-08-04',
  },
  {
    id: 'duke-crystal',
    gemId: 'GEM-G100000201891',
    name: 'Crystal River Complex',
    parentId: 'duke',
    country: 'United States',
    region: 'north_america',
    lat: 28.957,
    lon: -82.699,
    facilityType: 'Coastal CCGT & Coal',
    capacityValue: 3100,
    capacityUnit: 'MW',
    ownershipStakePct: 92,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: false,
    anticipation: 'forecastable',
    shocks: { era5_wetbulb: 2.45, sentinel1_sar: 3.68, modis_thermal: 3.12 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(2.45, 5),
      sentinel1_sar: makeWeeklySeries(3.68, 15),
      modis_thermal: makeWeeklySeries(3.12, 25),
    },
    rawPhysicalReading: {
      era5_wetbulb: '30.8 °C wet-bulb (+3.4 °C anomaly)',
      sentinel1_sar: '34.6% storm surge inundation',
      modis_thermal: '-54.9 MW/sr forced offline',
    },
    lastObservedDate: '2026-08-04',
  },
  {
    id: 'duke-gibson',
    gemId: 'GEM-G100000201902',
    name: 'Gibson Generating Station',
    parentId: 'duke',
    country: 'United States',
    region: 'north_america',
    lat: 38.372,
    lon: -87.766,
    facilityType: 'Baseload Thermal',
    capacityValue: 3132,
    capacityUnit: 'MW',
    ownershipStakePct: 90,
    ownershipUnchangedWindow: false,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 2.74, sentinel1_sar: 2.88, modis_thermal: 1.95 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(2.74, 6),
      sentinel1_sar: makeWeeklySeries(2.88, 16),
      modis_thermal: makeWeeklySeries(1.95, 26),
    },
    rawPhysicalReading: {
      era5_wetbulb: '29.6 °C wet-bulb (+4.3 °C anomaly)',
      sentinel1_sar: '19.2% Wabash floodplain cover',
      modis_thermal: '-22.8 MW/sr load curtailment',
    },
    lastObservedDate: '2026-08-04',
  },
  // ArcelorMittal (Europe & Americas)
  {
    id: 'mt-dunkirk',
    gemId: 'GEM-S200000441201',
    name: 'Dunkirk Integrated Works',
    parentId: 'arcelor',
    country: 'France',
    region: 'europe',
    lat: 51.044,
    lon: 2.318,
    facilityType: 'Blast Furnace Steel',
    capacityValue: 6.7,
    capacityUnit: 'Mtpa',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 2.61, sentinel1_sar: 2.95, modis_thermal: 3.42 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(2.61, 7),
      sentinel1_sar: makeWeeklySeries(2.95, 17),
      modis_thermal: makeWeeklySeries(3.42, 27),
    },
    rawPhysicalReading: {
      era5_wetbulb: '27.9 °C wet-bulb (+4.2 °C anomaly)',
      sentinel1_sar: '18.7% port quay flooding',
      modis_thermal: '-68.4 MW/sr furnace banking',
    },
    lastObservedDate: '2026-07-22',
  },
  {
    id: 'mt-ghent',
    gemId: 'GEM-S200000441219',
    name: 'Ghent Steel Plant',
    parentId: 'arcelor',
    country: 'Belgium',
    region: 'europe',
    lat: 51.161,
    lon: 3.792,
    facilityType: 'Integrated Steel Mill',
    capacityValue: 5.0,
    capacityUnit: 'Mtpa',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 2.52, sentinel1_sar: 2.71, modis_thermal: 2.86 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(2.52, 8),
      sentinel1_sar: makeWeeklySeries(2.71, 18),
      modis_thermal: makeWeeklySeries(2.86, 28),
    },
    rawPhysicalReading: {
      era5_wetbulb: '27.6 °C wet-bulb (+4.0 °C anomaly)',
      sentinel1_sar: '14.5% canal lock overflow',
      modis_thermal: '-44.0 MW/sr sinter slowdown',
    },
    lastObservedDate: '2026-07-22',
  },
  {
    id: 'mt-tubarao',
    gemId: 'GEM-S200000449812',
    name: 'Tubarão Slab Complex',
    parentId: 'arcelor',
    country: 'Brazil',
    region: 'latin_america',
    lat: -20.244,
    lon: -40.236,
    facilityType: 'Integrated Steel & Port',
    capacityValue: 7.5,
    capacityUnit: 'Mtpa',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: false,
    anticipation: 'forecastable',
    shocks: { era5_wetbulb: 1.94, sentinel1_sar: 2.63, modis_thermal: 2.11 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(1.94, 9),
      sentinel1_sar: makeWeeklySeries(2.63, 19),
      modis_thermal: makeWeeklySeries(2.11, 29),
    },
    rawPhysicalReading: {
      era5_wetbulb: '28.2 °C wet-bulb (+2.7 °C anomaly)',
      sentinel1_sar: '16.1% rail yard standing water',
      modis_thermal: '-26.3 MW/sr caster pause',
    },
    lastObservedDate: '2026-07-22',
  },
  // Holcim Ltd (Global Cement)
  {
    id: 'holcim-ste-genevieve',
    gemId: 'GEM-C300000812004',
    name: 'Ste. Genevieve Kiln',
    parentId: 'holcim',
    country: 'United States',
    region: 'north_america',
    lat: 38.079,
    lon: -90.244,
    facilityType: 'Clinker Cement Kiln',
    capacityValue: 4.5,
    capacityUnit: 'Mtpa',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 2.83, sentinel1_sar: 3.14, modis_thermal: 2.79 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(2.83, 10),
      sentinel1_sar: makeWeeklySeries(3.14, 20),
      modis_thermal: makeWeeklySeries(2.79, 30),
    },
    rawPhysicalReading: {
      era5_wetbulb: '29.9 °C wet-bulb (+4.4 °C anomaly)',
      sentinel1_sar: '24.8% Mississippi barge dock flood',
      modis_thermal: '-39.5 MW/sr rotary kiln cool-down',
    },
    lastObservedDate: '2026-07-29',
  },
  {
    id: 'holcim-lagerdorf',
    gemId: 'GEM-C300000812390',
    name: 'Lägerdorf Cement Plant',
    parentId: 'holcim',
    country: 'Germany',
    region: 'europe',
    lat: 53.882,
    lon: 9.575,
    facilityType: 'Cement Manufacturing',
    capacityValue: 2.1,
    capacityUnit: 'Mtpa',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 1.88, sentinel1_sar: 1.54, modis_thermal: 1.63 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(1.88, 11),
      sentinel1_sar: makeWeeklySeries(1.54, 21),
      modis_thermal: makeWeeklySeries(1.63, 31),
    },
    rawPhysicalReading: {
      era5_wetbulb: '26.1 °C wet-bulb (+3.1 °C anomaly)',
      sentinel1_sar: '6.3% quarry floor saturation',
      modis_thermal: '-14.2 MW/sr throughput dip',
    },
    lastObservedDate: '2026-07-29',
  },
  {
    id: 'holcim-apazapan',
    gemId: 'GEM-C300000812811',
    name: 'Apazapan Clinker Works',
    parentId: 'holcim',
    country: 'Mexico',
    region: 'latin_america',
    lat: 19.327,
    lon: -96.718,
    facilityType: 'Cement Kiln',
    capacityValue: 2.6,
    capacityUnit: 'Mtpa',
    ownershipStakePct: 85,
    ownershipUnchangedWindow: false,
    isBusinessInterruption: false,
    anticipation: 'forecastable',
    shocks: { era5_wetbulb: 2.29, sentinel1_sar: 3.31, modis_thermal: 2.44 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(2.29, 12),
      sentinel1_sar: makeWeeklySeries(3.31, 22),
      modis_thermal: makeWeeklySeries(2.44, 32),
    },
    rawPhysicalReading: {
      era5_wetbulb: '30.1 °C wet-bulb (+3.3 °C anomaly)',
      sentinel1_sar: '27.4% Gulf depression runoff',
      modis_thermal: '-31.1 MW/sr kiln halt',
    },
    lastObservedDate: '2026-07-29',
  },
  // Tata Power (India / Asia-Pacific)
  {
    id: 'tata-mundra',
    gemId: 'GEM-G100000559102',
    name: 'Mundra Ultra Mega Power',
    parentId: 'tatapower',
    country: 'India',
    region: 'asia_pacific',
    lat: 22.816,
    lon: 69.553,
    facilityType: 'Supercritical Coal',
    capacityValue: 4150,
    capacityUnit: 'MW',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 3.84, sentinel1_sar: 2.24, modis_thermal: 3.51 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(3.84, 13),
      sentinel1_sar: makeWeeklySeries(2.24, 23),
      modis_thermal: makeWeeklySeries(3.51, 33),
    },
    rawPhysicalReading: {
      era5_wetbulb: '33.6 °C wet-bulb (+5.8 °C anomaly)',
      sentinel1_sar: '12.9% coastal intake siltation',
      modis_thermal: '-71.2 MW/sr unit-3 derating',
    },
    lastObservedDate: '2026-06-14',
  },
  {
    id: 'tata-trombay',
    gemId: 'GEM-G100000559188',
    name: 'Trombay Thermal Station',
    parentId: 'tatapower',
    country: 'India',
    region: 'asia_pacific',
    lat: 19.003,
    lon: 72.898,
    facilityType: 'Multi-Fuel Thermal',
    capacityValue: 1430,
    capacityUnit: 'MW',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 3.22, sentinel1_sar: 3.49, modis_thermal: 2.67 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(3.22, 14),
      sentinel1_sar: makeWeeklySeries(3.49, 24),
      modis_thermal: makeWeeklySeries(2.67, 34),
    },
    rawPhysicalReading: {
      era5_wetbulb: '32.1 °C wet-bulb (+4.9 °C anomaly)',
      sentinel1_sar: '31.5% monsoon cloudburst flood',
      modis_thermal: '-38.9 MW/sr turbine trip',
    },
    lastObservedDate: '2026-06-14',
  },
  {
    id: 'tata-maithon',
    gemId: 'GEM-G100000559301',
    name: 'Maithon Right Bank Plant',
    parentId: 'tatapower',
    country: 'India',
    region: 'asia_pacific',
    lat: 23.821,
    lon: 86.762,
    facilityType: 'Coal Thermal',
    capacityValue: 1050,
    capacityUnit: 'MW',
    ownershipStakePct: 74,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 3.46, sentinel1_sar: 1.82, modis_thermal: 2.18 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(3.46, 15),
      sentinel1_sar: makeWeeklySeries(1.82, 25),
      modis_thermal: makeWeeklySeries(2.18, 35),
    },
    rawPhysicalReading: {
      era5_wetbulb: '32.9 °C wet-bulb (+5.3 °C anomaly)',
      sentinel1_sar: '8.7% ash dyke runoff',
      modis_thermal: '-24.6 MW/sr forced curtailment',
    },
    lastObservedDate: '2026-06-14',
  },
  // POSCO Holdings (South Korea / Asia-Pacific)
  {
    id: 'posco-pohang',
    gemId: 'GEM-S200000771010',
    name: 'Pohang Steelworks',
    parentId: 'posco',
    country: 'South Korea',
    region: 'asia_pacific',
    lat: 36.012,
    lon: 129.389,
    facilityType: 'Integrated Steel Complex',
    capacityValue: 18.5,
    capacityUnit: 'Mtpa',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: false,
    anticipation: 'forecastable',
    shocks: { era5_wetbulb: 2.41, sentinel1_sar: 3.92, modis_thermal: 3.74 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(2.41, 16),
      sentinel1_sar: makeWeeklySeries(3.92, 26),
      modis_thermal: makeWeeklySeries(3.74, 36),
    },
    rawPhysicalReading: {
      era5_wetbulb: '29.2 °C wet-bulb (+3.7 °C anomaly)',
      sentinel1_sar: '42.8% Naengcheon river breach',
      modis_thermal: '-88.4 MW/sr rolling mill outage',
    },
    lastObservedDate: '2026-09-06',
  },
  {
    id: 'posco-gwangyang',
    gemId: 'GEM-S200000771014',
    name: 'Gwangyang Steelworks',
    parentId: 'posco',
    country: 'South Korea',
    region: 'asia_pacific',
    lat: 34.922,
    lon: 127.741,
    facilityType: 'Coastal Steel Mill',
    capacityValue: 21.0,
    capacityUnit: 'Mtpa',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 2.68, sentinel1_sar: 2.44, modis_thermal: 2.29 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(2.68, 17),
      sentinel1_sar: makeWeeklySeries(2.44, 27),
      modis_thermal: makeWeeklySeries(2.29, 37),
    },
    rawPhysicalReading: {
      era5_wetbulb: '29.8 °C wet-bulb (+4.1 °C anomaly)',
      sentinel1_sar: '15.2% bay tidal surge',
      modis_thermal: '-28.7 MW/sr blast furnace trim',
    },
    lastObservedDate: '2026-09-06',
  },
  {
    id: 'posco-krakatau',
    gemId: 'GEM-S200000771392',
    name: 'Cilegon JV Steel Plant',
    parentId: 'posco',
    country: 'Indonesia',
    region: 'asia_pacific',
    lat: -5.997,
    lon: 105.996,
    facilityType: 'Joint-Venture Steel Mill',
    capacityValue: 3.0,
    capacityUnit: 'Mtpa',
    ownershipStakePct: 70,
    ownershipUnchangedWindow: false,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 2.95, sentinel1_sar: 2.57, modis_thermal: 1.88 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(2.95, 18),
      sentinel1_sar: makeWeeklySeries(2.57, 28),
      modis_thermal: makeWeeklySeries(1.88, 38),
    },
    rawPhysicalReading: {
      era5_wetbulb: '31.4 °C wet-bulb (+4.5 °C anomaly)',
      sentinel1_sar: '17.3% Sunda Strait storm flood',
      modis_thermal: '-19.4 MW/sr plate mill slowdown',
    },
    lastObservedDate: '2026-09-06',
  },
  // Vale S.A. (Brazil / Latin America)
  {
    id: 'vale-carajas',
    gemId: 'GEM-M400000901100',
    name: 'Carajás S11D Iron Complex',
    parentId: 'vale',
    country: 'Brazil',
    region: 'latin_america',
    lat: -6.397,
    lon: -50.354,
    facilityType: 'Open-Pit Ore & Rail',
    capacityValue: 90,
    capacityUnit: 'Mt/yr',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 3.11, sentinel1_sar: 3.28, modis_thermal: 1.94 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(3.11, 19),
      sentinel1_sar: makeWeeklySeries(3.28, 29),
      modis_thermal: makeWeeklySeries(1.94, 39),
    },
    rawPhysicalReading: {
      era5_wetbulb: '31.7 °C wet-bulb (+4.7 °C anomaly)',
      sentinel1_sar: '26.4% pit-haulage flash flood',
      modis_thermal: '-21.0 MW/sr crusher halt',
    },
    lastObservedDate: '2026-03-19',
  },
  {
    id: 'vale-ponta-madeira',
    gemId: 'GEM-M400000901148',
    name: 'Ponta da Madeira Terminal',
    parentId: 'vale',
    country: 'Brazil',
    region: 'latin_america',
    lat: -2.567,
    lon: -44.374,
    facilityType: 'Bulk Export Maritime Port',
    capacityValue: 185,
    capacityUnit: 'Mt/yr',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 2.38, sentinel1_sar: 3.55, modis_thermal: 2.31 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(2.38, 20),
      sentinel1_sar: makeWeeklySeries(3.55, 30),
      modis_thermal: makeWeeklySeries(2.31, 40),
    },
    rawPhysicalReading: {
      era5_wetbulb: '30.5 °C wet-bulb (+3.2 °C anomaly)',
      sentinel1_sar: '33.1% berth conveyor inundation',
      modis_thermal: '-29.4 MW/sr loader stoppage',
    },
    lastObservedDate: '2026-03-19',
  },
  {
    id: 'vale-itabira',
    gemId: 'GEM-M400000901221',
    name: 'Itabira Mining Hub',
    parentId: 'vale',
    country: 'Brazil',
    region: 'latin_america',
    lat: -19.622,
    lon: -43.226,
    facilityType: 'Iron Ore Beneficiation',
    capacityValue: 42,
    capacityUnit: 'Mt/yr',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 2.12, sentinel1_sar: 2.91, modis_thermal: 1.76 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(2.12, 21),
      sentinel1_sar: makeWeeklySeries(2.91, 31),
      modis_thermal: makeWeeklySeries(1.76, 41),
    },
    rawPhysicalReading: {
      era5_wetbulb: '28.0 °C wet-bulb (+3.0 °C anomaly)',
      sentinel1_sar: '21.8% Minas Gerais flash runoff',
      modis_thermal: '-16.5 MW/sr screening pause',
    },
    lastObservedDate: '2026-03-19',
  },
  // Enel S.p.A. (Italy / Spain / LatAm)
  {
    id: 'enel-torrevaldaliga',
    gemId: 'GEM-G100000319002',
    name: 'Torrevaldaliga Nord Plant',
    parentId: 'enel',
    country: 'Italy',
    region: 'europe',
    lat: 42.126,
    lon: 11.763,
    facilityType: 'Coastal Thermal Power',
    capacityValue: 1980,
    capacityUnit: 'MW',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 3.39, sentinel1_sar: 1.28, modis_thermal: 2.84 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(3.39, 22),
      sentinel1_sar: makeWeeklySeries(1.28, 32),
      modis_thermal: makeWeeklySeries(2.84, 42),
    },
    rawPhysicalReading: {
      era5_wetbulb: '30.9 °C wet-bulb (+5.2 °C anomaly)',
      sentinel1_sar: '3.4% Mediterranean swell',
      modis_thermal: '-45.1 MW/sr thermal derating',
    },
    lastObservedDate: '2026-07-24',
  },
  {
    id: 'enel-brindisi',
    gemId: 'GEM-G100000319044',
    name: 'Federico II Brindisi',
    parentId: 'enel',
    country: 'Italy',
    region: 'europe',
    lat: 40.562,
    lon: 18.031,
    facilityType: 'Baseload Thermal',
    capacityValue: 2640,
    capacityUnit: 'MW',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 3.52, sentinel1_sar: 1.15, modis_thermal: 3.05 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(3.52, 23),
      sentinel1_sar: makeWeeklySeries(1.15, 33),
      modis_thermal: makeWeeklySeries(3.05, 43),
    },
    rawPhysicalReading: {
      era5_wetbulb: '31.4 °C wet-bulb (+5.5 °C anomaly)',
      sentinel1_sar: '2.1% Adriatic coastal surge',
      modis_thermal: '-52.6 MW/sr cooling cap hit',
    },
    lastObservedDate: '2026-07-24',
  },
  {
    id: 'enel-atacama',
    gemId: 'GEM-G100000319612',
    name: 'Atacama CCGT & Solar Hub',
    parentId: 'enel',
    country: 'Chile',
    region: 'latin_america',
    lat: -23.091,
    lon: -70.448,
    facilityType: 'Hybrid Gas & PV',
    capacityValue: 1120,
    capacityUnit: 'MW',
    ownershipStakePct: 64.9,
    ownershipUnchangedWindow: false,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 2.18, sentinel1_sar: 0.74, modis_thermal: 1.59 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(2.18, 24),
      sentinel1_sar: makeWeeklySeries(0.74, 34),
      modis_thermal: makeWeeklySeries(1.59, 44),
    },
    rawPhysicalReading: {
      era5_wetbulb: '26.4 °C wet-bulb (+3.6 °C anomaly)',
      sentinel1_sar: '0.8% dry-wash runoff',
      modis_thermal: '-15.3 MW/sr inverter thermal limit',
    },
    lastObservedDate: '2026-07-24',
  },
  // Cheniere Energy (US Gulf Coast LNG)
  {
    id: 'lng-sabine',
    gemId: 'GEM-L500000601001',
    name: 'Sabine Pass LNG Terminal',
    parentId: 'cheniere',
    country: 'United States',
    region: 'north_america',
    lat: 29.744,
    lon: -93.873,
    facilityType: 'LNG Liquefaction Trains',
    capacityValue: 30.0,
    capacityUnit: 'Mtpa',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: false,
    anticipation: 'forecastable',
    shocks: { era5_wetbulb: 3.08, sentinel1_sar: 3.79, modis_thermal: 3.62 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(3.08, 25),
      sentinel1_sar: makeWeeklySeries(3.79, 35),
      modis_thermal: makeWeeklySeries(3.62, 45),
    },
    rawPhysicalReading: {
      era5_wetbulb: '31.9 °C wet-bulb (+4.2 °C anomaly)',
      sentinel1_sar: '38.4% Gulf surge channel closure',
      modis_thermal: '-78.6 MW/sr flare-to-standby',
    },
    lastObservedDate: '2026-08-27',
  },
  {
    id: 'lng-corpus',
    gemId: 'GEM-L500000601009',
    name: 'Corpus Christi Liquefaction',
    parentId: 'cheniere',
    country: 'United States',
    region: 'north_america',
    lat: 27.882,
    lon: -97.274,
    facilityType: 'LNG Export Facility',
    capacityValue: 15.0,
    capacityUnit: 'Mtpa',
    ownershipStakePct: 100,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 3.27, sentinel1_sar: 2.34, modis_thermal: 2.48 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(3.27, 26),
      sentinel1_sar: makeWeeklySeries(2.34, 36),
      modis_thermal: makeWeeklySeries(2.48, 46),
    },
    rawPhysicalReading: {
      era5_wetbulb: '32.4 °C wet-bulb (+4.8 °C anomaly)',
      sentinel1_sar: '13.6% berth wave overtopping',
      modis_thermal: '-34.0 MW/sr compressor derate',
    },
    lastObservedDate: '2026-08-27',
  },
  // JERA / TEPCO (Japan)
  {
    id: 'tepco-futtsu',
    gemId: 'GEM-G100000881012',
    name: 'Futtsu LNG Power Station',
    parentId: 'tepco',
    country: 'Japan',
    region: 'asia_pacific',
    lat: 35.342,
    lon: 139.835,
    facilityType: 'Combined-Cycle LNG',
    capacityValue: 5160,
    capacityUnit: 'MW',
    ownershipStakePct: 50,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: true,
    anticipation: 'unforecastable',
    shocks: { era5_wetbulb: 3.31, sentinel1_sar: 2.08, modis_thermal: 2.73 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(3.31, 27),
      sentinel1_sar: makeWeeklySeries(2.08, 37),
      modis_thermal: makeWeeklySeries(2.73, 47),
    },
    rawPhysicalReading: {
      era5_wetbulb: '31.5 °C wet-bulb (+5.0 °C anomaly)',
      sentinel1_sar: '10.1% Tokyo Bay storm tide',
      modis_thermal: '-42.3 MW/sr turbine intake limit',
    },
    lastObservedDate: '2026-08-11',
  },
  {
    id: 'tepco-hekinan',
    gemId: 'GEM-G100000881045',
    name: 'Hekinan Thermal Station',
    parentId: 'tepco',
    country: 'Japan',
    region: 'asia_pacific',
    lat: 34.836,
    lon: 136.961,
    facilityType: 'Coal & Ammonia Co-fire',
    capacityValue: 4100,
    capacityUnit: 'MW',
    ownershipStakePct: 50,
    ownershipUnchangedWindow: true,
    isBusinessInterruption: false,
    anticipation: 'forecastable',
    shocks: { era5_wetbulb: 2.89, sentinel1_sar: 3.12, modis_thermal: 2.91 },
    weeklySeries: {
      era5_wetbulb: makeWeeklySeries(2.89, 28),
      sentinel1_sar: makeWeeklySeries(3.12, 38),
      modis_thermal: makeWeeklySeries(2.91, 48),
    },
    rawPhysicalReading: {
      era5_wetbulb: '30.6 °C wet-bulb (+4.3 °C anomaly)',
      sentinel1_sar: '23.9% Ise Bay typhoon surge',
      modis_thermal: '-47.8 MW/sr coal yard shutdown',
    },
    lastObservedDate: '2026-08-11',
  },
];

// Data for the 5 Climate Finance Frontier Models view
export interface SovereignRiskProfile {
  country: string;
  iso3: string;
  hydroPowerSharePct: number;
  fossilImportElasticity: number; // % GDP import bill per 10% hydro drop
  baselineSpreadBps: number;
  debtToGdpPct: number;
  fxReserveMonths: number;
}

export const SOVEREIGN_PROFILES: SovereignRiskProfile[] = [
  {
    country: 'Brazil',
    iso3: 'BRA',
    hydroPowerSharePct: 62,
    fossilImportElasticity: 0.48,
    baselineSpreadBps: 218,
    debtToGdpPct: 76.4,
    fxReserveMonths: 14.2,
  },
  {
    country: 'Colombia',
    iso3: 'COL',
    hydroPowerSharePct: 68,
    fossilImportElasticity: 0.61,
    baselineSpreadBps: 312,
    debtToGdpPct: 58.9,
    fxReserveMonths: 8.6,
  },
  {
    country: 'Zambia',
    iso3: 'ZMB',
    hydroPowerSharePct: 83,
    fossilImportElasticity: 1.12,
    baselineSpreadBps: 640,
    debtToGdpPct: 112.5,
    fxReserveMonths: 3.4,
  },
  {
    country: 'Vietnam',
    iso3: 'VNM',
    hydroPowerSharePct: 31,
    fossilImportElasticity: 0.54,
    baselineSpreadBps: 185,
    debtToGdpPct: 37.8,
    fxReserveMonths: 4.1,
  },
  {
    country: 'Kenya',
    iso3: 'KEN',
    hydroPowerSharePct: 39,
    fossilImportElasticity: 0.78,
    baselineSpreadBps: 525,
    debtToGdpPct: 71.2,
    fxReserveMonths: 4.0,
  },
];

export interface GreenwashingFirmRecord {
  ticker: string;
  company: string;
  sector: string;
  rhetoricIndex: number; // 0-100 from 10-K & earnings calls
  verifiedGreenCapexPct: number; // 0-100 actual CapEx
  greenPatentSharePct: number;
  talkActionGap: number; // rhetoricIndex - weighted action
  subsequent12mAlphaBps: number; // future abnormal drawdown
  regulatoryEvents: number;
}

export const GREENWASHING_RECORDS: GreenwashingFirmRecord[] = [
  {
    ticker: 'XOM',
    company: 'Global Integrated Oil A',
    sector: 'Oil & Gas',
    rhetoricIndex: 78,
    verifiedGreenCapexPct: 11,
    greenPatentSharePct: 9,
    talkActionGap: 68,
    subsequent12mAlphaBps: -412,
    regulatoryEvents: 3,
  },
  {
    ticker: 'AAL',
    company: 'Transcontinental Air Group',
    sector: 'Aviation',
    rhetoricIndex: 82,
    verifiedGreenCapexPct: 14,
    greenPatentSharePct: 6,
    talkActionGap: 72,
    subsequent12mAlphaBps: -485,
    regulatoryEvents: 2,
  },
  {
    ticker: 'ORSTED',
    company: 'Nordic Offshore Renewables',
    sector: 'Utilities',
    rhetoricIndex: 86,
    verifiedGreenCapexPct: 89,
    greenPatentSharePct: 74,
    talkActionGap: 4,
    subsequent12mAlphaBps: +215,
    regulatoryEvents: 0,
  },
  {
    ticker: 'HOLN',
    company: 'Alpine Cement Holdings',
    sector: 'Materials',
    rhetoricIndex: 71,
    verifiedGreenCapexPct: 38,
    greenPatentSharePct: 31,
    talkActionGap: 36,
    subsequent12mAlphaBps: -148,
    regulatoryEvents: 1,
  },
  {
    ticker: 'IBE',
    company: 'Iberian Grid & Wind Corp',
    sector: 'Utilities',
    rhetoricIndex: 79,
    verifiedGreenCapexPct: 76,
    greenPatentSharePct: 62,
    talkActionGap: 10,
    subsequent12mAlphaBps: +164,
    regulatoryEvents: 0,
  },
  {
    ticker: 'SHEL-P',
    company: 'Atlantic Petrochemicals',
    sector: 'Chemicals',
    rhetoricIndex: 84,
    verifiedGreenCapexPct: 19,
    greenPatentSharePct: 16,
    talkActionGap: 66,
    subsequent12mAlphaBps: -360,
    regulatoryEvents: 2,
  },
];

export interface SupplyChainNode {
  id: string;
  label: string;
  tier: 3 | 2 | 1 | 0; // 0 = Downstream Multinational
  region: string;
  cbamExposure: number; // tCO2 / $M revenue
  baselineCdsBps: number;
  x: number;
  y: number;
}

export interface SupplyChainEdge {
  from: string;
  to: string;
  tradeFlowWeight: number; // 0-1 cost share
}

export const SUPPLY_CHAIN_NODES: SupplyChainNode[] = [
  { id: 't3-ore', label: 'Carajás Ore Basin', tier: 3, region: 'Brazil', cbamExposure: 145, baselineCdsBps: 184, x: 75, y: 75 },
  { id: 't3-coal', label: 'Kalimantan Met-Coal', tier: 3, region: 'Indonesia', cbamExposure: 210, baselineCdsBps: 225, x: 75, y: 215 },
  { id: 't2-steel', label: 'Pohang Blast Furnace', tier: 2, region: 'South Korea', cbamExposure: 188, baselineCdsBps: 98, x: 265, y: 80 },
  { id: 't2-chem', label: 'Gujarat Specialty Resins', tier: 2, region: 'India', cbamExposure: 132, baselineCdsBps: 162, x: 265, y: 210 },
  { id: 't1-chassis', label: 'Stuttgart Stamping Tier-1', tier: 1, region: 'Germany', cbamExposure: 64, baselineCdsBps: 88, x: 465, y: 95 },
  { id: 't1-power', label: 'Lombardy Inverter Tier-1', tier: 1, region: 'Italy', cbamExposure: 48, baselineCdsBps: 104, x: 465, y: 200 },
  { id: 't0-oem', label: 'EuroAuto OEM (CDS)', tier: 0, region: 'EU-27', cbamExposure: 29, baselineCdsBps: 76, x: 665, y: 148 },
];

export const SUPPLY_CHAIN_EDGES: SupplyChainEdge[] = [
  { from: 't3-ore', to: 't2-steel', tradeFlowWeight: 0.58 },
  { from: 't3-coal', to: 't2-steel', tradeFlowWeight: 0.34 },
  { from: 't3-coal', to: 't2-chem', tradeFlowWeight: 0.42 },
  { from: 't2-steel', to: 't1-chassis', tradeFlowWeight: 0.66 },
  { from: 't2-chem', to: 't1-chassis', tradeFlowWeight: 0.24 },
  { from: 't2-chem', to: 't1-power', tradeFlowWeight: 0.52 },
  { from: 't1-chassis', to: 't0-oem', tradeFlowWeight: 0.55 },
  { from: 't1-power', to: 't0-oem', tradeFlowWeight: 0.38 },
];

export interface StructuralPanelMetric {
  economyType: 'Fossil-Dependent' | 'Agrarian / Emerging';
  financeChannel: 'Adaptation Finance' | 'Mitigation Finance';
  youthEmploymentDeltaPct: number;
  firmCreationDeltaPct: number;
  greenTechAdoptionPct: number;
  gdpMultiplier3Yr: number;
  crossSectionalPVal: string;
}

export const STRUCTURAL_PANEL_DATA: StructuralPanelMetric[] = [
  {
    economyType: 'Fossil-Dependent',
    financeChannel: 'Mitigation Finance',
    youthEmploymentDeltaPct: 1.4,
    firmCreationDeltaPct: 2.1,
    greenTechAdoptionPct: 6.8,
    gdpMultiplier3Yr: 1.18,
    crossSectionalPVal: '0.014',
  },
  {
    economyType: 'Fossil-Dependent',
    financeChannel: 'Adaptation Finance',
    youthEmploymentDeltaPct: 2.6,
    firmCreationDeltaPct: 1.9,
    greenTechAdoptionPct: 3.1,
    gdpMultiplier3Yr: 1.32,
    crossSectionalPVal: '0.008',
  },
  {
    economyType: 'Agrarian / Emerging',
    financeChannel: 'Mitigation Finance',
    youthEmploymentDeltaPct: 1.8,
    firmCreationDeltaPct: 3.4,
    greenTechAdoptionPct: 5.2,
    gdpMultiplier3Yr: 1.24,
    crossSectionalPVal: '0.021',
  },
  {
    economyType: 'Agrarian / Emerging',
    financeChannel: 'Adaptation Finance',
    youthEmploymentDeltaPct: 4.9,
    firmCreationDeltaPct: 5.7,
    greenTechAdoptionPct: 7.4,
    gdpMultiplier3Yr: 1.79,
    crossSectionalPVal: '0.001',
  },
];

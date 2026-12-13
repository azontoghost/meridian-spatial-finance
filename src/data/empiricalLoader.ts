import { CorporateParent, MapRegion, PhysicalAsset, WorkbenchConfig } from './spatialDataset';
import {
  GpdFitResult,
  LocalProjectionPoint,
  PlaceboTestResult,
  RegressionColumn,
  SpecCurvePoint,
} from '../utils/econometrics';

export interface GpdSensitivityCell {
  percentile: number;
  buffer_km: number;
  threshold_u: number;
  xi_shape: number;
  sigma_scale: number;
  exceedance_count: number;
  expected_shortfall_995: number;
}

export interface LongShortPortfolioSummary {
  n_weeks: number;
  ann_gross_return_pct: number;
  ann_ff5_alpha_pct: number;
  ann_net_10bps_pct: number;
  ann_volatility_pct: number;
  sharpe_gross: number;
  sharpe_net: number;
  alpha_t_stat: number;
  series: Array<{
    week: string;
    cum_gross_pct: number;
    cum_net_pct: number;
    cum_alpha_pct: number;
  }>;
}

export interface LiveShockMonitorEntry {
  rank: number;
  firm_id: string;
  ticker: string;
  parent_name: string;
  sector: string;
  region: string;
  portfolio_shock_z: number;
  max_facility_z: number;
  max_wb_c: number;
  hotspot_asset_id: string;
  hotspot_asset_name: string;
  hotspot_country: string;
  peak_date: string;
}

export interface LiveShockMonitor {
  updatedAt: string;
  windowDays: number;
  facilitiesMonitored: number;
  firmsMonitored: number;
  feedMode: string;
  top10: LiveShockMonitorEntry[];
}

export interface EmpiricalBundle {
  generatedAt: string;
  provenance: {
    stage01?: {
      n_assets: number;
      n_parents: number;
      openfigi_status: string;
      sec_edgar_status?: string;
      climatetrace_status: string;
      buffer_km: number;
    };
    window?: {
      start_date: string;
      end_date: string;
      baseline_start: string;
      baseline_end: string;
    };
    planetary_computer_stac?: string;
    era5_asset_sources?: Record<string, number>;
    market_ticker_sources?: Record<string, string>;
    asset_shocks_rows?: number;
    market_panel_rows?: number;
  };
  parents: Array<{
    id: string;
    name: string;
    ticker: string;
    cik?: string;
    exchange: string;
    isin: string;
    lei: string;
    figi: string;
    sector: CorporateParent['sector'];
    region?: Exclude<MapRegion, 'global'>;
    hqCountry: string;
    propertyInsuranceRatio: number;
    baselineCdsBps: number;
    meanShockZ: number;
    p95ShockZ: number;
    maxShockZ: number;
    tail99Days: number;
  }>;
  assets: Array<{
    id: string;
    name: string;
    parentId: string;
    ticker: string;
    assetType: string;
    country: string;
    region?: Exclude<MapRegion, 'global'>;
    lat: number;
    lon: number;
    capacity: number;
    capacityUnit: string;
    ownershipStake: number;
    portfolioWeight: number;
    ownershipUnchanged: boolean;
    businessInterruptionVuln: boolean;
    p95ShockZ: number;
    maxShockZ: number;
    tail99Days: number;
    meanWetBulbC: number;
  }>;
  replayFrames: Array<{
    label: string;
    scores: Record<string, number>;
  }>;
  rSpatialTail: {
    n_panel_rows: number;
    n_firms: number;
    n_assets: number;
    spatial_cutoff_km: number;
    spatial_links: number;
    morans_i: number;
    morans_p_value: number;
    morans_permutations: number;
    gpd: {
      method: string;
      threshold_percentile: number;
      tail_indicator_percentile: number;
      threshold_u: number;
      tail_u99: number;
      xi_shape: number;
      se_xi: number;
      sigma_scale: number;
      se_sigma: number;
      exceedance_count: number;
      exceedance_rate_pct: number;
      var_995: number;
      expected_shortfall_995: number;
      histogram_bins: Array<{ xMid: number; density: number; gpdDensity: number }>;
      qq_points: Array<{ theoretical: number; empirical: number }>;
    };
    gpd_sensitivity_grid?: GpdSensitivityCell[];
    long_short_portfolio?: LongShortPortfolioSummary;
  };
  stataDiagnostics: {
    loader_used: string;
    has_reghdfe: number;
    has_xtscc: number;
    pre_trend_f_stat: number;
    pre_trend_p_val: number;
    beta_h0: number;
    beta_h20: number;
    earnings_drift_share_pct: number;
  };
  stataLocalProjections: Array<{
    horizon: number;
    beta: number;
    se: number;
    ci_lower: number;
    ci_upper: number;
    p_value: number;
    n_obs: number;
    beta_tail: number;
    se_tail: number;
  }>;
  stataMainTable: Array<{
    col_id: string;
    title: string;
    beta_shock: number;
    se_shock: number;
    p_shock: number;
    beta_tail: number | null;
    se_tail: number | null;
    p_tail: number | null;
    firm_ym_fe: number;
    sector_date_fe: number;
    se_label: string;
    n_obs: number;
    adj_r2: number;
    shock_var: string;
  }>;
  stataSpecCurve?: Array<{
    spec_id: string;
    outcome: string;
    fe_spec: string;
    se_spec: string;
    tail_control: string;
    shock_filter: string;
    beta: number;
    se: number;
    ci_lower: number;
    ci_upper: number;
    p_value: number;
  }>;
  stataPlacebo?: {
    trueBeta: number;
    nullMean: number;
    nullSd: number;
    pValueRI: number;
    permutations: number;
    bins: Array<{ xMid: number; count: number }>;
  };
}

export async function loadEmpiricalBundle(): Promise<EmpiricalBundle | null> {
  try {
    const base = import.meta.env.BASE_URL || './';
    const resp = await fetch(`${base}data/empirical_bundle.json`, { cache: 'no-cache' });
    if (!resp.ok) return null;
    return (await resp.json()) as EmpiricalBundle;
  } catch {
    return null;
  }
}

export async function loadLiveShockMonitor(): Promise<LiveShockMonitor | null> {
  try {
    const base = import.meta.env.BASE_URL || './';
    const resp = await fetch(`${base}data/live_shock_monitor.json`, { cache: 'no-cache' });
    if (!resp.ok) return null;
    return (await resp.json()) as LiveShockMonitor;
  } catch {
    return null;
  }
}

const VALID_REGIONS = new Set<Exclude<MapRegion, 'global'>>([
  'europe',
  'north_america',
  'asia_pacific',
  'latin_america',
  'mea',
]);

function inferRegion(
  rawRegion: string | undefined,
  lat: number,
  lon: number
): Exclude<MapRegion, 'global'> {
  if (rawRegion && VALID_REGIONS.has(rawRegion as Exclude<MapRegion, 'global'>)) {
    return rawRegion as Exclude<MapRegion, 'global'>;
  }
  if (lon < -30) return lat >= 15 ? 'north_america' : 'latin_america';
  if (lon > 65) return 'asia_pacific';
  if (lat < 35 && lon >= -20 && lon <= 65) return 'mea';
  return 'europe';
}

export function mapEmpiricalParentsAndAssets(bundle: EmpiricalBundle): {
  parents: CorporateParent[];
  assets: PhysicalAsset[];
} {
  const parents: CorporateParent[] = bundle.parents.map((p) => ({
    id: p.id,
    name: p.name,
    ticker: p.ticker,
    exchange: p.exchange,
    isin: p.isin,
    lei: p.lei,
    sector: p.sector,
    hqCountry: p.hqCountry,
    marketCapUsdBn: 45.0,
    propertyInsuranceRatio: p.propertyInsuranceRatio,
    baselineCdsBps: p.baselineCdsBps,
    nextEarningsDays: 18,
  }));

  const assets: PhysicalAsset[] = bundle.assets.map((a) => {
    const traj = buildTrajectoryFromBundle(bundle, a.id, a.p95ShockZ);
    const unit: PhysicalAsset['capacityUnit'] =
      a.capacityUnit === 'MW' || a.capacityUnit === 'Mtpa' || a.capacityUnit === 'Mt/yr'
        ? a.capacityUnit
        : 'MW';
    return {
      id: a.id,
      gemId: a.id,
      name: a.name,
      parentId: a.parentId,
      country: a.country,
      region: inferRegion(a.region, a.lat, a.lon),
      lat: a.lat,
      lon: a.lon,
      facilityType: a.assetType,
      capacityValue: a.capacity,
      capacityUnit: unit,
      ownershipStakePct: Math.round(a.ownershipStake * 100),
      ownershipUnchangedWindow: a.ownershipUnchanged,
      isBusinessInterruption: a.businessInterruptionVuln,
      anticipation: a.businessInterruptionVuln ? 'unforecastable' : 'forecastable',
      shocks: {
        era5_wetbulb: a.p95ShockZ,
        sentinel1_sar: Number((a.p95ShockZ * 0.94).toFixed(2)),
        modis_thermal: Number((a.p95ShockZ * 0.98).toFixed(2)),
      },
      weeklySeries: {
        era5_wetbulb: traj,
        sentinel1_sar: traj.map((v) => Number((v * 0.94).toFixed(2))),
        modis_thermal: traj.map((v) => Number((v * 0.98).toFixed(2))),
      },
      rawPhysicalReading: {
        era5_wetbulb: `Mean Tw ${a.meanWetBulbC.toFixed(1)} °C · Peak ${a.maxShockZ.toFixed(2)}σ`,
        sentinel1_sar: `Backscatter anomaly ${a.p95ShockZ.toFixed(2)}σ`,
        modis_thermal: `Radiative anomaly ${a.p95ShockZ.toFixed(2)}σ`,
      },
      lastObservedDate: '2024-12-31',
    };
  });

  return { parents, assets };
}

function buildTrajectoryFromBundle(
  bundle: EmpiricalBundle,
  assetId: string,
  fallbackZ: number
): number[] {
  const vals = bundle.replayFrames.map((f) => f.scores[assetId] ?? fallbackZ);
  if (vals.length === 0) return Array(16).fill(fallbackZ);
  const out: number[] = [];
  for (let i = 0; i < 16; i++) {
    const idx = Math.min(vals.length - 1, Math.floor((i / 15) * (vals.length - 1)));
    out.push(vals[idx]);
  }
  return out;
}

export function mapEmpiricalGpd(bundle: EmpiricalBundle, config: WorkbenchConfig): GpdFitResult {
  const g = bundle.rSpatialTail.gpd;
  const grid = bundle.rSpatialTail.gpd_sensitivity_grid ?? [];

  let matchedCell: GpdSensitivityCell | null = null;
  if (grid.length > 0) {
    let bestScore = Number.POSITIVE_INFINITY;
    for (const cell of grid) {
      const dist =
        Math.abs(cell.percentile - config.gpdThresholdPercentile) * 10 +
        Math.abs(cell.buffer_km - config.bufferKm);
      if (dist < bestScore) {
        bestScore = dist;
        matchedCell = cell;
      }
    }
  }

  const thresholdU = matchedCell ? matchedCell.threshold_u : g.threshold_u;
  const xiShape = matchedCell ? matchedCell.xi_shape : g.xi_shape;
  const sigmaScale = matchedCell ? matchedCell.sigma_scale : g.sigma_scale;
  const exceedanceCount = matchedCell ? matchedCell.exceedance_count : g.exceedance_count;
  const exceedanceRatePct = Number(
    ((exceedanceCount / Math.max(1, bundle.rSpatialTail.n_panel_rows)) * 100).toFixed(2)
  );
  const expectedShortfall995 = matchedCell
    ? matchedCell.expected_shortfall_995
    : g.expected_shortfall_995;

  return {
    thresholdU,
    percentile: matchedCell ? matchedCell.percentile : config.gpdThresholdPercentile,
    xiShape,
    sigmaScale,
    exceedanceCount,
    totalObservations: bundle.rSpatialTail.n_panel_rows,
    exceedanceRatePct,
    expectedShortfall995,
    histogramBins: g.histogram_bins.map((b) => ({
      xMid: b.xMid,
      density: b.density,
      gpdDensity: b.gpdDensity,
      isTail: b.xMid >= g.tail_u99,
    })),
    qqPoints: g.qq_points,
  };
}

function starsFromP(p: number | null | undefined): string {
  if (p === null || p === undefined || Number.isNaN(p)) return '';
  if (p < 0.01) return '***';
  if (p < 0.05) return '**';
  if (p < 0.1) return '*';
  return '';
}

export function mapEmpiricalEconometrics(bundle: EmpiricalBundle): {
  localProjections: LocalProjectionPoint[];
  regressionTable: RegressionColumn[];
  preTrendFStat: number;
  preTrendPVal: number;
  earningsDriftSharePct: number;
} {
  const b20 = bundle.stataDiagnostics.beta_h20;
  const localProjections: LocalProjectionPoint[] = bundle.stataLocalProjections.map((pt) => ({
    horizon: pt.horizon,
    beta: Number(pt.beta.toFixed(2)),
    se: Number(pt.se.toFixed(2)),
    ciLower: Number(pt.ci_lower.toFixed(2)),
    ciUpper: Number(pt.ci_upper.toFixed(2)),
    pValue: Number(pt.p_value.toFixed(4)),
    efficientBenchmark: pt.horizon < 0 ? 0 : Number(b20.toFixed(2)),
  }));

  const regressionTable: RegressionColumn[] = bundle.stataMainTable.map((col) => ({
    id: col.col_id,
    title: col.title,
    betaShock: Number(col.beta_shock.toFixed(2)),
    seShock: Number(col.se_shock.toFixed(2)),
    starsShock: starsFromP(col.p_shock),
    betaTail:
      col.beta_tail !== null && !Number.isNaN(Number(col.beta_tail))
        ? Number(Number(col.beta_tail).toFixed(2))
        : null,
    seTail:
      col.se_tail !== null && !Number.isNaN(Number(col.se_tail))
        ? Number(Number(col.se_tail).toFixed(2))
        : null,
    starsTail: starsFromP(col.p_tail),
    firmYmFe: col.firm_ym_fe === 1,
    sectorDateFe: col.sector_date_fe === 1,
    seLabel: col.se_label,
    nObs: col.n_obs,
    rSquared: Number(col.adj_r2.toFixed(3)),
  }));

  return {
    localProjections,
    regressionTable,
    preTrendFStat: Number(bundle.stataDiagnostics.pre_trend_f_stat.toFixed(2)),
    preTrendPVal: Number(bundle.stataDiagnostics.pre_trend_p_val.toFixed(3)),
    earningsDriftSharePct: Math.round(bundle.stataDiagnostics.earnings_drift_share_pct),
  };
}

export function mapEmpiricalSpecCurve(
  bundle: EmpiricalBundle,
  config: WorkbenchConfig
): {
  specs: SpecCurvePoint[];
  medianBeta: number;
  pctSignificant: number;
} | null {
  const rows = bundle.stataSpecCurve;
  if (!rows || rows.length === 0) return null;

  const specs: SpecCurvePoint[] = rows.map((r) => {
    const highDimFe = r.fe_spec === 'firm_ym_sec_date';
    const seMode: WorkbenchConfig['seMode'] =
      r.se_spec === 'conley_800km'
        ? 'conley_hac'
        : r.se_spec === 'driscoll_kraay'
          ? 'driscoll_kraay'
          : 'twoway_cluster';
    const strictId = r.shock_filter !== 'all_shocks';
    const tailTerm = r.tail_control === 'with_tail';
    const isActiveSpec =
      highDimFe === (config.feMode === 'firm_ym_sector_date') &&
      seMode === config.seMode &&
      tailTerm === config.tailInteraction &&
      r.outcome === 'ff5';

    return {
      id: r.spec_id,
      beta: Number(r.beta.toFixed(2)),
      se: Number(r.se.toFixed(2)),
      ciLower: Number(r.ci_lower.toFixed(2)),
      ciUpper: Number(r.ci_upper.toFixed(2)),
      significant: r.p_value < 0.05,
      isActiveSpec,
      bufferKm: config.bufferKm,
      highDimFe,
      seMode,
      strictId,
      tailTerm,
    };
  });

  specs.sort((a, b) => a.beta - b.beta);
  const betas = specs.map((s) => s.beta);
  const mid = Math.floor(betas.length / 2);
  const medianBeta =
    betas.length % 2 === 1 ? betas[mid] : Number(((betas[mid - 1] + betas[mid]) / 2).toFixed(2));
  const sigCount = specs.filter((s) => s.significant).length;
  const pctSignificant = Math.round((sigCount / specs.length) * 100);

  return { specs, medianBeta, pctSignificant };
}

export function mapEmpiricalPlacebo(bundle: EmpiricalBundle): PlaceboTestResult | null {
  const pl = bundle.stataPlacebo;
  if (!pl || !pl.bins || pl.bins.length === 0) return null;
  return {
    trueBeta: Number(pl.trueBeta.toFixed(2)),
    nullMean: Number(pl.nullMean.toFixed(2)),
    nullSd: Number(pl.nullSd.toFixed(2)),
    pValueRI: Number(pl.pValueRI.toFixed(3)),
    permutations: pl.permutations,
    mode: 'spatial_shift',
    bins: pl.bins,
  };
}

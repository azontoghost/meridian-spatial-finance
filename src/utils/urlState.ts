import {
  AnticipationFilter,
  DependentVar,
  FixedEffectsMode,
  HazardFeed,
  StandardErrorMode,
  WorkbenchConfig,
} from '../data/spatialDataset';

export type NavView = 'spatial' | 'tail-risk' | 'econometrics' | 'pipeline' | 'frontier';

export const DEFAULT_CONFIG: WorkbenchConfig = {
  hazardFeed: 'era5_wetbulb',
  bufferKm: 2.5,
  spatialCutoffKm: 250,
  showSpatialWeights: true,
  anticipationFilter: 'all',
  strictUnchangedOwnership: false,
  businessInterruptionOnly: false,
  gpdThresholdPercentile: 99.0,
  dependentVar: 'equity_car',
  seMode: 'driscoll_kraay',
  feMode: 'firm_ym_sector_date',
  tailInteraction: true,
};

export interface PaperPreset {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  view: NavView;
  patch: Partial<WorkbenchConfig>;
}

export const PAPER_PRESETS: PaperPreset[] = [
  {
    id: 'baseline-era5',
    label: 'Fig 1: Baseline ERA5 Heatwave',
    shortLabel: 'Baseline ERA5',
    description: 'Standard 2.5 km wet-bulb anomaly with Firm×YM + Sector×Date FE and Driscoll-Kraay SEs.',
    view: 'spatial',
    patch: {
      hazardFeed: 'era5_wetbulb',
      bufferKm: 2.5,
      spatialCutoffKm: 250,
      anticipationFilter: 'all',
      strictUnchangedOwnership: false,
      businessInterruptionOnly: false,
      gpdThresholdPercentile: 99.0,
      dependentVar: 'equity_car',
      seMode: 'driscoll_kraay',
      feMode: 'firm_ym_sector_date',
      tailInteraction: true,
    },
  },
  {
    id: 'sar-flood',
    label: 'Fig 2: Sentinel-1 SAR Cloudburst',
    shortLabel: 'Sentinel-1 Flood',
    description: 'Cloud-penetrating C-band radar flood inundation priced into 5Y CDS spreads.',
    view: 'econometrics',
    patch: {
      hazardFeed: 'sentinel1_sar',
      bufferKm: 2.0,
      spatialCutoffKm: 300,
      anticipationFilter: 'unforecastable',
      strictUnchangedOwnership: true,
      businessInterruptionOnly: false,
      gpdThresholdPercentile: 98.5,
      dependentVar: 'cds_spread',
      seMode: 'conley_hac',
      feMode: 'firm_ym_sector_date',
      tailInteraction: true,
    },
  },
  {
    id: 'modis-outage',
    label: 'Fig 3: MODIS/VIIRS Plant Outage',
    shortLabel: 'MODIS Outage',
    description: 'Tight 1.5 km radiative heat drop detecting unannounced plant shutdowns before earnings.',
    view: 'tail-risk',
    patch: {
      hazardFeed: 'modis_thermal',
      bufferKm: 1.5,
      spatialCutoffKm: 200,
      anticipationFilter: 'unforecastable',
      strictUnchangedOwnership: true,
      businessInterruptionOnly: true,
      gpdThresholdPercentile: 99.0,
      dependentVar: 'equity_car',
      seMode: 'twoway_cluster',
      feMode: 'firm_ym_sector_date',
      tailInteraction: true,
    },
  },
  {
    id: 'strict-referee',
    label: 'Table 1 Col (4): Strict Referee Spec',
    shortLabel: 'Strict Referee',
    description: 'Enforces all three referee defenses: unforecastable + business-interruption + unchanged ownership.',
    view: 'econometrics',
    patch: {
      hazardFeed: 'era5_wetbulb',
      bufferKm: 2.5,
      spatialCutoffKm: 250,
      anticipationFilter: 'unforecastable',
      strictUnchangedOwnership: true,
      businessInterruptionOnly: true,
      gpdThresholdPercentile: 99.0,
      dependentVar: 'equity_car',
      seMode: 'driscoll_kraay',
      feMode: 'firm_ym_sector_date',
      tailInteraction: true,
    },
  },
];

const VALID_VIEWS: NavView[] = ['spatial', 'tail-risk', 'econometrics', 'pipeline', 'frontier'];
const VALID_FEEDS: HazardFeed[] = ['era5_wetbulb', 'sentinel1_sar', 'modis_thermal'];
const VALID_ANT: AnticipationFilter[] = ['all', 'unforecastable', 'forecastable'];
const VALID_DEP: DependentVar[] = ['equity_car', 'bond_spread', 'cds_spread'];
const VALID_SE: StandardErrorMode[] = ['twoway_cluster', 'driscoll_kraay', 'conley_hac'];
const VALID_FE: FixedEffectsMode[] = ['firm_date', 'firm_ym_sector_date'];

export function readInitialUrlState(): { view: NavView; config: WorkbenchConfig } {
  if (typeof window === 'undefined') {
    return { view: 'spatial', config: { ...DEFAULT_CONFIG } };
  }
  const params = new URLSearchParams(window.location.search);
  const viewParam = params.get('view') as NavView | null;
  const view: NavView = viewParam && VALID_VIEWS.includes(viewParam) ? viewParam : 'spatial';

  const config: WorkbenchConfig = { ...DEFAULT_CONFIG };

  const feed = params.get('feed') as HazardFeed | null;
  if (feed && VALID_FEEDS.includes(feed)) config.hazardFeed = feed;

  const buf = Number(params.get('buffer'));
  if (Number.isFinite(buf) && buf >= 1 && buf <= 5) config.bufferKm = buf;

  const cutoff = Number(params.get('w'));
  if (Number.isFinite(cutoff) && cutoff >= 50 && cutoff <= 500) config.spatialCutoffKm = cutoff;

  const ant = params.get('ant') as AnticipationFilter | null;
  if (ant && VALID_ANT.includes(ant)) config.anticipationFilter = ant;

  if (params.get('own') === '1') config.strictUnchangedOwnership = true;
  if (params.get('bi') === '1') config.businessInterruptionOnly = true;

  const gpd = Number(params.get('gpd'));
  if (Number.isFinite(gpd) && gpd >= 90 && gpd <= 99.5) config.gpdThresholdPercentile = gpd;

  const dep = params.get('dep') as DependentVar | null;
  if (dep && VALID_DEP.includes(dep)) config.dependentVar = dep;

  const se = params.get('se') as StandardErrorMode | null;
  if (se && VALID_SE.includes(se)) config.seMode = se;

  const fe = params.get('fe') as FixedEffectsMode | null;
  if (fe && VALID_FE.includes(fe)) config.feMode = fe;

  if (params.get('tail') === '0') config.tailInteraction = false;

  return { view, config };
}

export function buildShareUrl(view: NavView, config: WorkbenchConfig): string {
  const params = new URLSearchParams();
  params.set('view', view);
  params.set('feed', config.hazardFeed);
  params.set('buffer', config.bufferKm.toFixed(1));
  params.set('w', String(config.spatialCutoffKm));
  params.set('ant', config.anticipationFilter);
  if (config.strictUnchangedOwnership) params.set('own', '1');
  if (config.businessInterruptionOnly) params.set('bi', '1');
  params.set('gpd', config.gpdThresholdPercentile.toFixed(1));
  params.set('dep', config.dependentVar);
  params.set('se', config.seMode);
  params.set('fe', config.feMode);
  if (!config.tailInteraction) params.set('tail', '0');

  if (typeof window === 'undefined') return `?${params.toString()}`;
  return `${window.location.origin}${window.location.pathname}?${params.toString()}`;
}

export function syncUrlState(view: NavView, config: WorkbenchConfig): void {
  if (typeof window === 'undefined') return;
  try {
    const currentEmbed = new URLSearchParams(window.location.search).get('embed');
    const url = new URL(buildShareUrl(view, config));
    if (currentEmbed) {
      url.searchParams.set('embed', currentEmbed);
    }
    window.history.replaceState(null, '', url.toString());
  } catch {
    // Ignore history API restrictions in sandboxed iframes
  }
}

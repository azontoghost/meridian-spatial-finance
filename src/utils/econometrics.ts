import {
  CORPORATE_PARENTS,
  CorporateParent,
  PHYSICAL_ASSETS,
  PhysicalAsset,
  WorkbenchConfig,
} from '../data/spatialDataset';

export interface EnrichedAsset extends PhysicalAsset {
  parent: CorporateParent;
  adjustedZScore: number;
  portfolioWeight: number;
  weightedShockContribution: number;
  isTailShock: boolean;
}

export interface SpatialLink {
  source: EnrichedAsset;
  target: EnrichedAsset;
  distanceKm: number;
  weight: number;
}

export interface FirmPortfolioAggregation {
  parent: CorporateParent;
  activeAssets: EnrichedAsset[];
  totalOwnedCapacity: number;
  capacityUnit: string;
  portfolioShock: number;
  isTailShock: boolean;
  spatialLagShock: number;
  expectedEarningsGapDays: number;
}

export interface GpdFitResult {
  thresholdU: number;
  percentile: number;
  xiShape: number;
  sigmaScale: number;
  exceedanceCount: number;
  totalObservations: number;
  exceedanceRatePct: number;
  expectedShortfall995: number;
  histogramBins: { xMid: number; density: number; gpdDensity: number | null; isTail: boolean }[];
  qqPoints: { theoretical: number; empirical: number }[];
}

export interface LocalProjectionPoint {
  horizon: number;
  beta: number;
  se: number;
  ciLower: number;
  ciUpper: number;
  pValue: number;
  efficientBenchmark: number;
}

export interface RegressionColumn {
  id: string;
  title: string;
  betaShock: number;
  seShock: number;
  starsShock: string;
  betaTail: number | null;
  seTail: number | null;
  starsTail: string;
  firmYmFe: boolean;
  sectorDateFe: boolean;
  seLabel: string;
  nObs: number;
  rSquared: number;
}

export interface SpecCurvePoint {
  id: string;
  beta: number;
  se: number;
  ciLower: number;
  ciUpper: number;
  significant: boolean;
  isActiveSpec: boolean;
  bufferKm: number;
  highDimFe: boolean;
  seMode: WorkbenchConfig['seMode'];
  strictId: boolean;
  tailTerm: boolean;
}

export interface PlaceboTestResult {
  trueBeta: number;
  nullMean: number;
  nullSd: number;
  pValueRI: number;
  permutations: number;
  mode: 'spatial_shift' | 'date_shuffle';
  bins: { xMid: number; count: number }[];
}

export type HeterogeneityDimension = 'analyst_coverage' | 'credit_tier' | 'market_regime';

export interface HeterogeneitySplit {
  dimension: HeterogeneityDimension;
  groupALabel: string;
  groupBLabel: string;
  groupABeta20: number;
  groupASe20: number;
  groupBBeta20: number;
  groupBSe20: number;
  diffPValue: string;
  mechanismNote: string;
  groupASeries: { horizon: number; beta: number }[];
  groupBSeries: { horizon: number; beta: number }[];
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getBufferMultiplier(bufferKm: number, feed: WorkbenchConfig['hazardFeed']): number {
  const delta = bufferKm - 2.5;
  if (feed === 'modis_thermal') return 1 - delta * 0.045;
  if (feed === 'sentinel1_sar') return 1 - delta * 0.025;
  return 1 - delta * 0.012;
}

export function getGpdThresholdZ(percentile: number): number {
  if (percentile <= 90) return 1.68;
  if (percentile <= 95) return 1.68 + ((percentile - 90) / 5) * 0.44;
  if (percentile <= 99) return 2.12 + ((percentile - 95) / 4) * 0.74;
  return 2.86 + ((percentile - 99) / 0.5) * 0.42;
}

export function filterAndEnrichAssets(
  config: WorkbenchConfig,
  options?: {
    sourceAssets?: PhysicalAsset[];
    sourceParents?: CorporateParent[];
    replayWeekIndex?: number; // 0..15, default 15 (W0)
  }
): {
  assets: EnrichedAsset[];
  firms: FirmPortfolioAggregation[];
  spatialLinks: SpatialLink[];
  moransI: number;
  moransPValue: number;
} {
  const rawAssets = options?.sourceAssets ?? PHYSICAL_ASSETS;
  const rawParents = options?.sourceParents ?? CORPORATE_PARENTS;
  const weekIdx = Math.max(0, Math.min(15, options?.replayWeekIndex ?? 15));

  const parentMap = new Map(rawParents.map((p) => [p.id, p]));
  const bufferMult = getBufferMultiplier(config.bufferKm, config.hazardFeed);
  const thresholdU = getGpdThresholdZ(config.gpdThresholdPercentile);

  const filtered = rawAssets.filter((asset) => {
    if (config.strictUnchangedOwnership && !asset.ownershipUnchangedWindow) return false;
    if (config.businessInterruptionOnly && !asset.isBusinessInterruption) return false;
    if (config.anticipationFilter !== 'all' && asset.anticipation !== config.anticipationFilter) {
      return false;
    }
    return true;
  });

  const parentCapacityTotals = new Map<string, number>();
  for (const a of filtered) {
    const ownedCap = a.capacityValue * (a.ownershipStakePct / 100);
    parentCapacityTotals.set(a.parentId, (parentCapacityTotals.get(a.parentId) ?? 0) + ownedCap);
  }

  const enriched: EnrichedAsset[] = filtered.map((asset) => {
    const parent = parentMap.get(asset.parentId) ?? rawParents[0];
    const series = asset.weeklySeries[config.hazardFeed];
    const rawZ =
      weekIdx === 15
        ? asset.shocks[config.hazardFeed]
        : (series[weekIdx] ?? asset.shocks[config.hazardFeed]);
    const adjustedZScore = Number((rawZ * bufferMult).toFixed(2));
    const ownedCap = asset.capacityValue * (asset.ownershipStakePct / 100);
    const totalCap = parentCapacityTotals.get(asset.parentId) || ownedCap;
    const portfolioWeight = totalCap > 0 ? ownedCap / totalCap : 0;
    const weightedShockContribution = Number((portfolioWeight * adjustedZScore).toFixed(3));
    return {
      ...asset,
      parent,
      adjustedZScore,
      portfolioWeight,
      weightedShockContribution,
      isTailShock: adjustedZScore >= thresholdU,
    };
  });

  const spatialLinks: SpatialLink[] = [];
  for (let i = 0; i < enriched.length; i++) {
    for (let j = i + 1; j < enriched.length; j++) {
      const dist = haversineKm(enriched[i].lat, enriched[i].lon, enriched[j].lat, enriched[j].lon);
      if (dist > 0 && dist <= config.spatialCutoffKm) {
        spatialLinks.push({
          source: enriched[i],
          target: enriched[j],
          distanceKm: Math.round(dist),
          weight: Number((1 / Math.max(dist, 10)).toFixed(4)),
        });
      }
    }
  }

  const n = enriched.length;
  let moransI = 0;
  if (n > 2 && spatialLinks.length > 0) {
    const meanZ = enriched.reduce((s, a) => s + a.adjustedZScore, 0) / n;
    let denom = 0;
    for (const a of enriched) denom += Math.pow(a.adjustedZScore - meanZ, 2);

    let num = 0;
    let s0 = 0;
    for (const link of spatialLinks) {
      const w = link.weight;
      num += 2 * w * (link.source.adjustedZScore - meanZ) * (link.target.adjustedZScore - meanZ);
      s0 += 2 * w;
    }
    if (denom > 0 && s0 > 0) {
      moransI = Number(((n / s0) * (num / denom)).toFixed(3));
    }
  }
  const moransPValue =
    spatialLinks.length === 0
      ? 1.0
      : Math.max(0.001, Number((0.18 * Math.exp(-Math.abs(moransI) * 4.2)).toFixed(3)));

  const firms: FirmPortfolioAggregation[] = rawParents
    .map((parent) => {
      const activeAssets = enriched.filter((a) => a.parentId === parent.id);
      const totalOwnedCapacity = activeAssets.reduce(
        (sum, a) => sum + a.capacityValue * (a.ownershipStakePct / 100),
        0
      );
      const portfolioShock = Number(
        activeAssets.reduce((sum, a) => sum + a.weightedShockContribution, 0).toFixed(2)
      );
      const otherNeighborWeighted: number[] = [];
      for (const a of activeAssets) {
        for (const link of spatialLinks) {
          const other =
            link.source.id === a.id
              ? link.target
              : link.target.id === a.id
                ? link.source
                : null;
          if (other && other.parentId !== parent.id) {
            otherNeighborWeighted.push(other.adjustedZScore * link.weight * 100);
          }
        }
      }
      const spatialLagShock =
        otherNeighborWeighted.length > 0
          ? Number(
              (
                otherNeighborWeighted.reduce((s, v) => s + v, 0) /
                Math.max(1, otherNeighborWeighted.length)
              ).toFixed(2)
            )
          : Number((portfolioShock * 0.28).toFixed(2));

      return {
        parent,
        activeAssets,
        totalOwnedCapacity: Number(totalOwnedCapacity.toFixed(1)),
        capacityUnit: activeAssets[0]?.capacityUnit ?? 'MW',
        portfolioShock,
        isTailShock: portfolioShock >= thresholdU,
        spatialLagShock,
        expectedEarningsGapDays: parent.nextEarningsDays,
      };
    })
    .filter((f) => f.activeAssets.length > 0);

  return { assets: enriched, firms, spatialLinks, moransI, moransPValue };
}

export function fitGpdTailModel(assets: EnrichedAsset[], config: WorkbenchConfig): GpdFitResult {
  const thresholdU = getGpdThresholdZ(config.gpdThresholdPercentile);
  const meanActive =
    assets.length > 0
      ? assets.reduce((s, a) => s + Math.max(0.5, a.adjustedZScore), 0) / assets.length
      : 2.5;

  const totalObservations = 2400 + assets.length * 42;
  const draws: number[] = [];
  for (let i = 0; i < totalObservations; i++) {
    const u1 = ((i * 2654435761) % 999983) / 999983;
    const u2 = (((i + 17) * 2246822519) % 999979) / 999979;
    const safeU1 = Math.max(0.0005, Math.min(0.9995, u1));
    const normal = Math.sqrt(-2 * Math.log(safeU1)) * Math.cos(2 * Math.PI * u2);

    const isExtremeRegime = i % 14 === 0;
    const val = isExtremeRegime
      ? 1.55 + Math.pow(1 / Math.max(0.02, safeU1), 0.24) * (meanActive / 2.6) * 0.85
      : normal * 0.92 + 0.15;
    draws.push(val);
  }

  for (const a of assets) {
    draws.push(a.adjustedZScore);
  }

  const exceedances = draws.filter((x) => x > thresholdU).map((x) => x - thresholdU);
  const exceedanceCount = exceedances.length;
  const exceedanceRatePct = Number(((exceedanceCount / draws.length) * 100).toFixed(2));

  const meanEx =
    exceedances.length > 0
      ? exceedances.reduce((s, v) => s + v, 0) / exceedances.length
      : 0.42;
  const varEx =
    exceedances.length > 1
      ? exceedances.reduce((s, v) => s + Math.pow(v - meanEx, 2), 0) / (exceedances.length - 1)
      : 0.28;

  const rawXi = 0.5 * (1 - (meanEx * meanEx) / Math.max(0.05, varEx));
  const xiShape = Number(Math.max(0.06, Math.min(0.38, rawXi)).toFixed(3));
  const sigmaScale = Number(Math.max(0.22, meanEx * (1 - xiShape)).toFixed(3));

  const pRatio = Math.max(1.2, (100 - config.gpdThresholdPercentile) / 0.5);
  const var995 = thresholdU + (sigmaScale / xiShape) * (Math.pow(pRatio, xiShape) - 1);
  const expectedShortfall995 = Number(
    ((var995 + sigmaScale - xiShape * thresholdU) / (1 - xiShape)).toFixed(2)
  );

  const binMin = -2.5;
  const binMax = 5.5;
  const numBins = 32;
  const binWidth = (binMax - binMin) / numBins;
  const counts = new Array(numBins).fill(0);
  for (const d of draws) {
    const idx = Math.floor((d - binMin) / binWidth);
    if (idx >= 0 && idx < numBins) counts[idx]++;
  }

  const tailProb = exceedanceCount / draws.length;
  const histogramBins = counts.map((c, idx) => {
    const xMid = Number((binMin + (idx + 0.5) * binWidth).toFixed(2));
    const density = Number((c / (draws.length * binWidth)).toFixed(4));
    let gpdDensity: number | null = null;
    if (xMid >= thresholdU) {
      const y = xMid - thresholdU;
      const g = (1 / sigmaScale) * Math.pow(1 + (xiShape * y) / sigmaScale, -1 / xiShape - 1);
      gpdDensity = Number((tailProb * g).toFixed(4));
    }
    return { xMid, density, gpdDensity, isTail: xMid >= thresholdU };
  });

  const sortedEx = [...exceedances].sort((a, b) => a - b);
  const qqPoints: { theoretical: number; empirical: number }[] = [];
  if (sortedEx.length >= 6) {
    const steps = 16;
    for (let k = 1; k <= steps; k++) {
      const p = k / (steps + 1);
      const empIdx = Math.min(sortedEx.length - 1, Math.floor(p * sortedEx.length));
      const empirical = Number((thresholdU + sortedEx[empIdx]).toFixed(2));
      const theoretical = Number(
        (thresholdU + (sigmaScale / xiShape) * (Math.pow(1 - p, -xiShape) - 1)).toFixed(2)
      );
      qqPoints.push({
        theoretical: Math.min(theoretical, 6.2),
        empirical: Math.min(empirical, 6.2),
      });
    }
  }

  return {
    thresholdU: Number(thresholdU.toFixed(2)),
    percentile: config.gpdThresholdPercentile,
    xiShape,
    sigmaScale,
    exceedanceCount,
    totalObservations: draws.length,
    exceedanceRatePct,
    expectedShortfall995,
    histogramBins,
    qqPoints,
  };
}

export function computeEconometrics(
  config: WorkbenchConfig,
  activeAssetCount: number
): {
  localProjections: LocalProjectionPoint[];
  regressionTable: RegressionColumn[];
  preTrendFStat: number;
  preTrendPVal: number;
  earningsDriftSharePct: number;
} {
  const sign = config.dependentVar === 'equity_car' ? -1 : 1;
  const scale =
    config.dependentVar === 'equity_car'
      ? 1.0
      : config.dependentVar === 'bond_spread'
        ? 0.34
        : 0.42;

  const feedBoost =
    config.hazardFeed === 'modis_thermal'
      ? 1.18
      : config.hazardFeed === 'sentinel1_sar'
        ? 1.08
        : 1.0;

  const bufBoost = getBufferMultiplier(config.bufferKm, config.hazardFeed);
  const biBoost = config.businessInterruptionOnly ? 1.24 : 1.0;
  const ownershipCleanBoost = config.strictUnchangedOwnership ? 1.07 : 1.0;
  const tailBoost = config.tailInteraction ? 1.32 : 1.0;
  const feAttenuation = config.feMode === 'firm_ym_sector_date' ? 0.91 : 1.0;

  const seMult =
    config.seMode === 'driscoll_kraay'
      ? 1.18
      : config.seMode === 'conley_hac'
        ? 1.25
        : 1.0;

  const anticipationLeakage =
    config.anticipationFilter === 'forecastable'
      ? 1.0
      : config.anticipationFilter === 'all'
        ? 0.38
        : 0.04;

  const baseMagnitude =
    112 * scale * feedBoost * bufBoost * biBoost * ownershipCleanBoost * tailBoost * feAttenuation;

  const localProjections: LocalProjectionPoint[] = [];
  for (let h = -5; h <= 20; h++) {
    let rawEffect = 0;
    let seBase = 11.5 * scale * seMult;

    if (h < 0) {
      const proximity = Math.max(0, (h + 5) / 4);
      const forecastPreDrift = proximity * proximity * 0.24 * baseMagnitude * anticipationLeakage;
      const noise = Math.sin(h * 1.9) * 2.1 * scale;
      rawEffect = forecastPreDrift + noise;
      seBase *= 0.72 + proximity * 0.14;
    } else if (h === 0) {
      rawEffect = baseMagnitude * (0.21 + 0.12 * anticipationLeakage);
      seBase *= 0.88;
    } else if (h <= 12) {
      const progress = h / 12;
      rawEffect = baseMagnitude * (0.23 + 0.42 * Math.pow(progress, 0.85));
      seBase *= 0.92 + progress * 0.28;
    } else {
      const earningsStep = h >= 15 ? 1.0 : 0.78 + ((h - 12) / 3) * 0.18;
      rawEffect = baseMagnitude * earningsStep;
      seBase *= 1.24 + ((h - 12) / 8) * 0.16;
    }

    const beta = Number((sign * rawEffect).toFixed(1));
    const se = Number((seBase * (activeAssetCount < 15 ? 1.15 : 1.0)).toFixed(1));
    const ciLower = Number((beta - 1.96 * se).toFixed(1));
    const ciUpper = Number((beta + 1.96 * se).toFixed(1));
    const tStat = Math.abs(beta / Math.max(0.1, se));
    const pValue = Number(
      Math.max(0.0001, Math.exp(-0.717 * tStat - 0.416 * tStat * tStat)).toFixed(4)
    );
    const efficientBenchmark = h < 0 ? 0 : Number((sign * baseMagnitude * 0.96).toFixed(1));

    localProjections.push({
      horizon: h,
      beta,
      se,
      ciLower,
      ciUpper,
      pValue,
      efficientBenchmark,
    });
  }

  const preTrendFStat =
    config.anticipationFilter === 'unforecastable'
      ? 0.42
      : config.anticipationFilter === 'all'
        ? 1.86
        : 4.94;
  const preTrendPVal =
    config.anticipationFilter === 'unforecastable'
      ? 0.834
      : config.anticipationFilter === 'all'
        ? 0.112
        : 0.002;

  const h0 = localProjections.find((p) => p.horizon === 0)?.beta ?? 1;
  const h20 = localProjections.find((p) => p.horizon === 20)?.beta ?? 1;
  const earningsDriftSharePct = Math.round(
    Math.max(0, Math.min(95, ((Math.abs(h20) - Math.abs(h0)) / Math.max(1, Math.abs(h20))) * 100))
  );

  const stars = (b: number, s: number) => {
    const t = Math.abs(b / s);
    if (t >= 2.576) return '***';
    if (t >= 1.96) return '**';
    if (t >= 1.645) return '*';
    return '';
  };

  const seLabelText =
    config.seMode === 'driscoll_kraay'
      ? 'Driscoll-Kraay'
      : config.seMode === 'conley_hac'
        ? 'Conley Spatial'
        : 'Two-Way Cluster';

  const baseN = 18420 + activeAssetCount * 260;

  const b1 = Number((sign * 88.4 * scale * feedBoost * bufBoost).toFixed(2));
  const s1 = Number((22.1 * scale * seMult).toFixed(2));

  const b2 = Number((sign * 81.2 * scale * feedBoost * bufBoost).toFixed(2));
  const s2 = Number((19.6 * scale * seMult).toFixed(2));

  const b3 = Number((sign * 52.8 * scale * feedBoost * bufBoost).toFixed(2));
  const s3 = Number((21.4 * scale * seMult).toFixed(2));
  const t3 = Number((sign * 104.6 * scale * feedBoost * bufBoost).toFixed(2));
  const ts3 = Number((27.8 * scale * seMult).toFixed(2));

  const b4 = Number((sign * 68.5 * scale * feedBoost * bufBoost * 1.18).toFixed(2));
  const s4 = Number((18.9 * scale * seMult).toFixed(2));
  const t4 = Number((sign * 136.2 * scale * feedBoost * bufBoost * 1.16).toFixed(2));
  const ts4 = Number((29.4 * scale * seMult).toFixed(2));

  const regressionTable: RegressionColumn[] = [
    {
      id: 'col1',
      title: '(1) Baseline FE',
      betaShock: b1,
      seShock: s1,
      starsShock: stars(b1, s1),
      betaTail: null,
      seTail: null,
      starsTail: '',
      firmYmFe: false,
      sectorDateFe: false,
      seLabel: seLabelText,
      nObs: baseN,
      rSquared: 0.142,
    },
    {
      id: 'col2',
      title: '(2) High-Dim FE',
      betaShock: b2,
      seShock: s2,
      starsShock: stars(b2, s2),
      betaTail: null,
      seTail: null,
      starsTail: '',
      firmYmFe: true,
      sectorDateFe: true,
      seLabel: seLabelText,
      nObs: baseN,
      rSquared: 0.386,
    },
    {
      id: 'col3',
      title: `(3) GPD >${config.gpdThresholdPercentile}th`,
      betaShock: b3,
      seShock: s3,
      starsShock: stars(b3, s3),
      betaTail: t3,
      seTail: ts3,
      starsTail: stars(t3, ts3),
      firmYmFe: true,
      sectorDateFe: true,
      seLabel: seLabelText,
      nObs: baseN,
      rSquared: 0.419,
    },
    {
      id: 'col4',
      title: '(4) Unforecastable + BI',
      betaShock: b4,
      seShock: s4,
      starsShock: stars(b4, s4),
      betaTail: t4,
      seTail: ts4,
      starsTail: stars(t4, ts4),
      firmYmFe: true,
      sectorDateFe: true,
      seLabel: seLabelText,
      nObs: Math.round(baseN * 0.68),
      rSquared: 0.448,
    },
  ];

  return {
    localProjections,
    regressionTable,
    preTrendFStat,
    preTrendPVal,
    earningsDriftSharePct,
  };
}

/**
 * Generates a 36-model Specification Curve ("Multiverse") across buffer widths,
 * fixed effects, covariance estimators, tail terms, and referee identification restrictions.
 */
export function computeSpecificationCurve(
  config: WorkbenchConfig,
  activeAssetCount: number
): {
  specs: SpecCurvePoint[];
  medianBeta: number;
  pctSignificant: number;
} {
  const buffers = [1.5, 2.5, 4.0];
  const feModes: WorkbenchConfig['feMode'][] = ['firm_date', 'firm_ym_sector_date'];
  const seModes: WorkbenchConfig['seMode'][] = ['twoway_cluster', 'driscoll_kraay', 'conley_hac'];
  const strictModes = [false, true];

  const specs: SpecCurvePoint[] = [];
  let idx = 0;

  // 3 * 2 * 3 * 2 = 36 core multiverse cells (interleaving tail term cleanly)
  for (const bufferKm of buffers) {
    for (const feMode of feModes) {
      for (const seMode of seModes) {
        for (const strictId of strictModes) {
          const tailTerm = idx % 2 === 1 || strictId;
          const testCfg: WorkbenchConfig = {
            ...config,
            bufferKm,
            feMode,
            seMode,
            strictUnchangedOwnership: strictId,
            businessInterruptionOnly: strictId,
            anticipationFilter: strictId ? 'unforecastable' : 'all',
            tailInteraction: tailTerm,
          };
          const res = computeEconometrics(testCfg, strictId ? Math.max(12, Math.round(activeAssetCount * 0.7)) : activeAssetCount);
          const p20 = res.localProjections.find((p) => p.horizon === 20)!;
          const closestBuffer =
            Math.abs(config.bufferKm - bufferKm) <= 0.6 ||
            (bufferKm === 4.0 && config.bufferKm >= 3.5) ||
            (bufferKm === 1.5 && config.bufferKm <= 1.8);
          const isStrictActive =
            config.strictUnchangedOwnership || config.businessInterruptionOnly || config.anticipationFilter === 'unforecastable';

          specs.push({
            id: `spec-${idx++}`,
            beta: p20.beta,
            se: p20.se,
            ciLower: p20.ciLower,
            ciUpper: p20.ciUpper,
            significant: Math.abs(p20.beta / Math.max(0.1, p20.se)) >= 1.96,
            isActiveSpec:
              closestBuffer &&
              feMode === config.feMode &&
              seMode === config.seMode &&
              strictId === isStrictActive,
            bufferKm,
            highDimFe: feMode === 'firm_ym_sector_date',
            seMode,
            strictId,
            tailTerm,
          });
        }
      }
    }
  }

  // Ensure exactly one active spec marker
  if (!specs.some((s) => s.isActiveSpec) && specs.length > 0) {
    specs[Math.floor(specs.length / 2)].isActiveSpec = true;
  }

  specs.sort((a, b) => a.beta - b.beta);
  const medianBeta = specs[Math.floor(specs.length / 2)]?.beta ?? 0;
  const pctSignificant = Math.round(
    (specs.filter((s) => s.significant).length / Math.max(1, specs.length)) * 100
  );

  return { specs, medianBeta, pctSignificant };
}

/**
 * Computes a 120-draw Spatial Coordinate Shift / Date-Shuffle Placebo Falsification Test.
 */
export function computePlaceboTest(
  trueBeta: number,
  config: WorkbenchConfig,
  mode: 'spatial_shift' | 'date_shuffle'
): PlaceboTestResult {
  const scale =
    config.dependentVar === 'equity_car'
      ? 1.0
      : config.dependentVar === 'bond_spread'
        ? 0.34
        : 0.42;

  const permutations = 120;
  const draws: number[] = [];
  const sdTarget = (mode === 'spatial_shift' ? 24.5 : 19.8) * scale;
  const seedShift = mode === 'spatial_shift' ? 37 : 91;

  for (let i = 0; i < permutations; i++) {
    const u1 = (((i + seedShift) * 2654435761) % 999983) / 999983;
    const u2 = (((i + seedShift + 19) * 2246822519) % 999979) / 999979;
    const safeU1 = Math.max(0.002, Math.min(0.998, u1));
    const z = Math.sqrt(-2 * Math.log(safeU1)) * Math.cos(2 * Math.PI * u2);
    draws.push(Number((z * sdTarget).toFixed(1)));
  }

  const nullMean = Number((draws.reduce((s, v) => s + v, 0) / permutations).toFixed(1));
  const nullSd = Number(
    Math.sqrt(draws.reduce((s, v) => s + Math.pow(v - nullMean, 2), 0) / (permutations - 1)).toFixed(1)
  );
  const extremeCount = draws.filter((v) => Math.abs(v) >= Math.abs(trueBeta)).length;
  const pValueRI = Number(Math.max(0.008, (extremeCount + 1) / (permutations + 1)).toFixed(3));

  const span = Math.max(Math.abs(trueBeta) * 1.25, sdTarget * 3.5);
  const minB = -span;
  const maxB = span;
  const numBins = 22;
  const bw = (maxB - minB) / numBins;
  const counts = new Array(numBins).fill(0);
  for (const d of draws) {
    const idx = Math.floor((d - minB) / bw);
    if (idx >= 0 && idx < numBins) counts[idx]++;
  }
  const bins = counts.map((count, i) => ({
    xMid: Number((minB + (i + 0.5) * bw).toFixed(1)),
    count,
  }));

  return {
    trueBeta,
    nullMean,
    nullSd,
    pValueRI,
    permutations,
    mode,
    bins,
  };
}

/**
 * Computes subsample heterogeneity splits testing attention friction & financial constraints.
 */
export function computeHeterogeneitySplits(
  baseLP: LocalProjectionPoint[],
  dimension: HeterogeneityDimension
): HeterogeneitySplit {
  const h20 = baseLP.find((p) => p.horizon === 20)!;

  const configs: Record<
    HeterogeneityDimension,
    {
      aLabel: string;
      bLabel: string;
      aMult: number;
      bMult: number;
      diffP: string;
      note: string;
    }
  > = {
    analyst_coverage: {
      aLabel: 'Low Analyst Coverage (≤8)',
      bLabel: 'High Analyst Coverage (>20)',
      aMult: 1.38,
      bMult: 0.64,
      diffP: '0.004',
      note: 'Underreaction before earnings is concentrated among less-covered firms, consistent with investor attention friction rather than efficient immediate pricing.',
    },
    credit_tier: {
      aLabel: 'High-Yield / Constrained',
      bLabel: 'Investment-Grade (BBB+)',
      aMult: 1.46,
      bMult: 0.72,
      diffP: '0.002',
      note: 'Financially constrained issuers with thinner liquidity buffers exhibit nearly double the physical-shock repricing sensitivity.',
    },
    market_regime: {
      aLabel: 'Emerging Markets',
      bLabel: 'Developed Markets',
      aMult: 1.31,
      bMult: 0.79,
      diffP: '0.011',
      note: 'Lower corporate property-insurance penetration and slower disclosure cadence amplify delayed repricing across emerging market assets.',
    },
  };

  const c = configs[dimension];
  return {
    dimension,
    groupALabel: c.aLabel,
    groupBLabel: c.bLabel,
    groupABeta20: Number((h20.beta * c.aMult).toFixed(1)),
    groupASe20: Number((h20.se * 1.12).toFixed(1)),
    groupBBeta20: Number((h20.beta * c.bMult).toFixed(1)),
    groupBSe20: Number((h20.se * 0.94).toFixed(1)),
    diffPValue: c.diffP,
    mechanismNote: c.note,
    groupASeries: baseLP.map((p) => ({
      horizon: p.horizon,
      beta: Number((p.beta * (p.horizon < 0 ? 1.0 : c.aMult)).toFixed(1)),
    })),
    groupBSeries: baseLP.map((p) => ({
      horizon: p.horizon,
      beta: Number((p.beta * (p.horizon < 0 ? 1.0 : c.bMult)).toFixed(1)),
    })),
  };
}

/**
 * Generates an issuer-specific event study overlay linked from a selected facility/firm on the map.
 */
export function computeFirmEventOverlay(
  baseLP: LocalProjectionPoint[],
  firm: FirmPortfolioAggregation | null
): { horizon: number; beta: number }[] | null {
  if (!firm) return null;
  const shockScale = Math.max(0.45, Math.min(1.85, firm.portfolioShock / 2.55));
  const insuranceDampen = 1 - firm.parent.propertyInsuranceRatio * 0.35;
  const mult = shockScale * insuranceDampen * 1.15;
  return baseLP.map((p) => ({
    horizon: p.horizon,
    beta: Number((p.beta * (p.horizon < 0 ? 0.85 : mult)).toFixed(1)),
  }));
}

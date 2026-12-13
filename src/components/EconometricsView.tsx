import React, { useMemo, useRef, useState } from 'react';
import { Check, Copy, Pin, PinOff } from 'lucide-react';
import {
  DependentVar,
  FixedEffectsMode,
  HAZARD_METADATA,
  StandardErrorMode,
  WorkbenchConfig,
} from '../data/spatialDataset';
import {
  computeFirmEventOverlay,
  computeHeterogeneitySplits,
  computePlaceboTest,
  FirmPortfolioAggregation,
  HeterogeneityDimension,
  LocalProjectionPoint,
  PlaceboTestResult,
  RegressionColumn,
  SpecCurvePoint,
} from '../utils/econometrics';
import { LongShortPortfolioSummary } from '../data/empiricalLoader';
import { generateLatexTable } from '../utils/codeGenerators';
import { EDITORIAL } from '../utils/editorialSystem';
import {
  EditorialFigureFrame,
  EditorialSvgFooter,
  EditorialSvgHeader,
} from './EditorialPlate';

export type EconometricsPanel = 'lp' | 'multiverse' | 'placebo' | 'heterogeneity';

interface EconometricsViewProps {
  config: WorkbenchConfig;
  onUpdateConfig: (patch: Partial<WorkbenchConfig>) => void;
  localProjections: LocalProjectionPoint[];
  regressionTable: RegressionColumn[];
  preTrendFStat: number;
  preTrendPVal: number;
  earningsDriftSharePct: number;
  activePanel: EconometricsPanel;
  onChangePanel: (panel: EconometricsPanel) => void;
  specCurve: {
    specs: SpecCurvePoint[];
    medianBeta: number;
    pctSignificant: number;
  };
  selectedFirm: FirmPortfolioAggregation | null;
  pinnedLP: { label: string; points: LocalProjectionPoint[] } | null;
  onPinBaseline: () => void;
  onClearPinned: () => void;
  livePlacebo?: PlaceboTestResult | null;
  livePortfolio?: LongShortPortfolioSummary | null;
}

const LP_W = 1040;
const LP_H = 490;
const SPEC_H = 560;

export const EconometricsView: React.FC<EconometricsViewProps> = ({
  config,
  onUpdateConfig,
  localProjections,
  regressionTable,
  preTrendFStat,
  preTrendPVal,
  earningsDriftSharePct,
  activePanel,
  onChangePanel,
  specCurve,
  selectedFirm,
  pinnedLP,
  onPinBaseline,
  onClearPinned,
  livePlacebo,
  livePortfolio,
}) => {
  const lpSvgRef = useRef<SVGSVGElement | null>(null);
  const specSvgRef = useRef<SVGSVGElement | null>(null);
  const placeboSvgRef = useRef<SVGSVGElement | null>(null);
  const hetSvgRef = useRef<SVGSVGElement | null>(null);

  const [hoveredH, setHoveredH] = useState<number | null>(null);
  const [hoveredSpecIdx, setHoveredSpecIdx] = useState<number | null>(null);
  const [showFirmOverlay, setShowFirmOverlay] = useState<boolean>(true);
  const [placeboMode, setPlaceboMode] = useState<'spatial_shift' | 'date_shuffle'>('spatial_shift');
  const [hetDimension, setHetDimension] = useState<HeterogeneityDimension>('analyst_coverage');
  const [copiedLatex, setCopiedLatex] = useState(false);

  const depUnit =
    config.dependentVar === 'equity_car'
      ? 'Cumulative Abnormal Return (bps)'
      : config.dependentVar === 'bond_spread'
        ? 'Corporate Bond Spread Change (bps)'
        : '5Y CDS Spread Change (bps)';

  const h0Point = localProjections.find((p) => p.horizon === 0);
  const h20Point = localProjections.find((p) => p.horizon === 20);
  const activePoint =
    hoveredH !== null
      ? localProjections.find((p) => p.horizon === hoveredH) ?? h20Point
      : h20Point;

  const firmOverlay = useMemo(
    () => (showFirmOverlay ? computeFirmEventOverlay(localProjections, selectedFirm) : null),
    [showFirmOverlay, localProjections, selectedFirm]
  );

  const placebo = useMemo(() => {
    if (livePlacebo && placeboMode === 'spatial_shift') {
      return livePlacebo;
    }
    return computePlaceboTest(h20Point?.beta ?? -110, config, placeboMode);
  }, [h20Point, config, placeboMode, livePlacebo]);

  const hetSplit = useMemo(
    () => computeHeterogeneitySplits(localProjections, hetDimension),
    [localProjections, hetDimension]
  );

  const handleCopyLatex = () => {
    const tex = generateLatexTable(regressionTable, config);
    navigator.clipboard?.writeText(tex);
    setCopiedLatex(true);
    setTimeout(() => setCopiedLatex(false), 2000);
  };

  // =========================================================================
  // Panel A: Local Projections SVG Geometry (with Pinned Diff & Firm Overlay)
  // =========================================================================
  const padL = 74;
  const padR = 44;
  const padT = 148;
  const padB = 414;

  const allVals = [
    ...localProjections.flatMap((p) => [p.ciLower, p.ciUpper, p.efficientBenchmark, 0]),
    ...(pinnedLP ? pinnedLP.points.map((p) => p.beta) : []),
    ...(firmOverlay ? firmOverlay.map((p) => p.beta) : []),
  ];
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const margin = Math.max(10, (rawMax - rawMin) * 0.16);
  const minY = rawMin - margin;
  const maxY = rawMax + margin;

  const xScale = (horizon: number) => padL + ((horizon + 5) / 25) * (LP_W - padL - padR);
  const yScale = (val: number) => padT + ((maxY - val) / (maxY - minY)) * (padB - padT);

  const upperPts = localProjections.map(
    (p) => `${xScale(p.horizon).toFixed(1)},${yScale(p.ciUpper).toFixed(1)}`
  );
  const lowerPts = [...localProjections]
    .reverse()
    .map((p) => `${xScale(p.horizon).toFixed(1)},${yScale(p.ciLower).toFixed(1)}`);
  const ciPolygon = [...upperPts, ...lowerPts].join(' ');

  const betaPath = localProjections
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${xScale(p.horizon).toFixed(1)} ${yScale(p.beta).toFixed(1)}`
    )
    .join(' ');

  const effPath = localProjections
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${xScale(p.horizon).toFixed(1)} ${yScale(p.efficientBenchmark).toFixed(1)}`
    )
    .join(' ');

  const pinnedPath = pinnedLP
    ? pinnedLP.points
        .map(
          (p, i) =>
            `${i === 0 ? 'M' : 'L'} ${xScale(p.horizon).toFixed(1)} ${yScale(p.beta).toFixed(1)}`
        )
        .join(' ')
    : '';

  const firmPath = firmOverlay
    ? firmOverlay
        .map(
          (p, i) =>
            `${i === 0 ? 'M' : 'L'} ${xScale(p.horizon).toFixed(1)} ${yScale(p.beta).toFixed(1)}`
        )
        .join(' ')
    : '';

  const zeroY = yScale(0);
  const h0X = xScale(0);
  const h15X = xScale(15);
  const isNegative = config.dependentVar === 'equity_car';

  const yTicks = [minY, minY + (maxY - minY) * 0.25, 0, minY + (maxY - minY) * 0.75, maxY].filter(
    (v, idx, arr) => idx === 0 || Math.abs(v - arr[idx - 1]) > (maxY - minY) * 0.12
  );

  const h20X = xScale(20);
  const h20Y = yScale(h20Point?.beta ?? 0);
  const calloutX = h20X - 246;
  const calloutY = isNegative ? Math.max(padT + 20, h20Y - 76) : Math.min(padB - 62, h20Y + 26);

  const pinnedH20 = pinnedLP?.points.find((p) => p.horizon === 20);
  const diffVsPinned =
    pinnedH20 && h20Point ? Number((h20Point.beta - pinnedH20.beta).toFixed(1)) : null;

  // =========================================================================
  // Panel B: 36-Model Specification Curve Geometry
  // =========================================================================
  const scPadL = 166;
  const scPadR = 44;
  const scTop = 136;
  const scMid = 320;
  const scMatTop = 346;
  const scMatBot = 504;

  const scAllY = specCurve.specs.flatMap((s) => [s.ciLower, s.ciUpper, 0]);
  const scRawMin = Math.min(...scAllY);
  const scRawMax = Math.max(...scAllY);
  const scMargin = Math.max(10, (scRawMax - scRawMin) * 0.14);
  const scMinY = scRawMin - scMargin;
  const scMaxY = scRawMax + scMargin;

  const scX = (idx: number) =>
    scPadL + ((idx + 0.5) / Math.max(1, specCurve.specs.length)) * (LP_W - scPadL - scPadR);
  const scY = (val: number) => scTop + ((scMaxY - val) / (scMaxY - scMinY)) * (scMid - scTop);

  const specRows: { label: string; test: (s: SpecCurvePoint) => boolean }[] = [
    { label: 'Buffer 1.5 km', test: (s) => s.bufferKm === 1.5 },
    { label: 'Buffer 2.5 km', test: (s) => s.bufferKm === 2.5 },
    { label: 'Buffer 4.0 km', test: (s) => s.bufferKm === 4.0 },
    { label: 'Firm×YM + Sec×Date FE', test: (s) => s.highDimFe },
    { label: 'Driscoll-Kraay SE', test: (s) => s.seMode === 'driscoll_kraay' },
    { label: 'Conley Spatial HAC', test: (s) => s.seMode === 'conley_hac' },
    { label: 'Strict Referee ID', test: (s) => s.strictId },
    { label: 'GPD Tail Interaction', test: (s) => s.tailTerm },
  ];

  const activeSpecIdx = Math.max(
    0,
    specCurve.specs.findIndex((s) => s.isActiveSpec)
  );
  const inspectedSpec =
    hoveredSpecIdx !== null
      ? specCurve.specs[hoveredSpecIdx] ?? specCurve.specs[activeSpecIdx]
      : specCurve.specs[activeSpecIdx];

  // =========================================================================
  // Panel C: Placebo Falsification Geometry
  // =========================================================================
  const plPadL = 74;
  const plPadR = 44;
  const plPadT = 148;
  const plPadB = 414;
  const plMinX = Math.min(placebo.trueBeta * 1.15, placebo.bins[0]?.xMid ?? -150);
  const plMaxX = Math.max(placebo.trueBeta * 1.15, placebo.bins[placebo.bins.length - 1]?.xMid ?? 150);
  const plSpanMin = Math.min(plMinX, -Math.abs(plMaxX) * 0.25);
  const plSpanMax = Math.max(plMaxX, Math.abs(plMinX) * 0.25);
  const plMaxCount = Math.max(12, ...placebo.bins.map((b) => b.count)) * 1.2;
  const plX = (val: number) =>
    plPadL + ((val - plSpanMin) / Math.max(1, plSpanMax - plSpanMin)) * (LP_W - plPadL - plPadR);
  const plY = (count: number) =>
    plPadT + ((plMaxCount - count) / plMaxCount) * (plPadB - plPadT);
  const plBarW = Math.max(8, ((LP_W - plPadL - plPadR) / Math.max(1, placebo.bins.length)) * 0.72);

  // =========================================================================
  // Panel D: Heterogeneity Subsample Geometry (Two-Panel Plate)
  // =========================================================================
  const hetAL = 70;
  const hetAR = 640;
  const hetBL = 716;
  const hetBR = 996;
  const hetTop = 152;
  const hetBot = 414;

  const hetAllY = [
    ...hetSplit.groupASeries.map((p) => p.beta),
    ...hetSplit.groupBSeries.map((p) => p.beta),
    hetSplit.groupABeta20 + 1.96 * hetSplit.groupASe20,
    hetSplit.groupABeta20 - 1.96 * hetSplit.groupASe20,
    hetSplit.groupBBeta20 + 1.96 * hetSplit.groupBSe20,
    hetSplit.groupBBeta20 - 1.96 * hetSplit.groupBSe20,
    0,
  ];
  const hetRawMin = Math.min(...hetAllY);
  const hetRawMax = Math.max(...hetAllY);
  const hetMargin = Math.max(10, (hetRawMax - hetRawMin) * 0.15);
  const hetMinY = hetRawMin - hetMargin;
  const hetMaxY = hetRawMax + hetMargin;

  const hetAX = (h: number) => hetAL + ((h + 5) / 25) * (hetAR - hetAL);
  const hetY = (v: number) => hetTop + ((hetMaxY - v) / (hetMaxY - hetMinY)) * (hetBot - hetTop);

  const hetAPath = hetSplit.groupASeries
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${hetAX(p.horizon).toFixed(1)} ${hetY(p.beta).toFixed(1)}`)
    .join(' ');
  const hetBPath = hetSplit.groupBSeries
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${hetAX(p.horizon).toFixed(1)} ${hetY(p.beta).toFixed(1)}`)
    .join(' ');

  return (
    <div className="space-y-6">
      {/* Econometric Specification Controls */}
      <section className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#cfc8bc] dark:border-[#2a2a2e]">
          <div>
            <div className="text-xs font-mono text-[#9a7332] dark:text-[#d4a853]">
              Stage 04 · Stata (import parquet, reghdfe, xtscc, esttab) · Causal Identification
            </div>
            <h1 className="mt-1 text-xl font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]">
              Causal Econometric Identification, Multiverse &amp; Falsification
            </h1>
            <div className="mt-1.5 text-xs font-mono text-[#5a544c] dark:text-[#a8a59e]">
              R<sub>i,t+h</sub> = &beta;<sub>h</sub> &middot; Shock<sub>i,t</sub> + &gamma;X
              <sub>i,t</sub> + &alpha;<sub>i,m</sub> + &delta;<sub>s,t</sub> + &varepsilon;
              <sub>i,t</sub> &nbsp;&nbsp;(h &isin; [&minus;5, +20] trading days)
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#141414] dark:text-[#f4f3ef] bg-[#f9f8f4] dark:bg-[#202023] border border-[#cfc8bc] dark:border-[#2e2e33] rounded px-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.tailInteraction}
              onChange={(e) => onUpdateConfig({ tailInteraction: e.target.checked })}
              className="accent-[#9f1d35] dark:accent-[#dc2626]"
            />
            <span>GPD Tail (&gt;{config.gpdThresholdPercentile}th) Interaction</span>
          </label>
        </div>

        {/* 3-Column Specification Selector */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <div className="text-xs font-medium text-[#5a544c] dark:text-[#a8a59e] mb-1.5">
              Dependent Variable
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#e8e3dc] dark:bg-[#0f0f0f] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md">
              {(
                [
                  { id: 'equity_car', label: 'Equity CAR' },
                  { id: 'bond_spread', label: 'Bond Δ' },
                  { id: 'cds_spread', label: '5Y CDS Δ' },
                ] as { id: DependentVar; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateConfig({ dependentVar: opt.id })}
                  className={`px-2 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    config.dependentVar === opt.id
                      ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white'
                      : 'text-[#4a4640] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-[#5a544c] dark:text-[#a8a59e] mb-1.5">
              Fixed Effects Structure
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#e8e3dc] dark:bg-[#0f0f0f] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md">
              {(
                [
                  { id: 'firm_date', label: 'Firm + Date' },
                  { id: 'firm_ym_sector_date', label: 'Firm×YM + Sec×Date' },
                ] as { id: FixedEffectsMode; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateConfig({ feMode: opt.id })}
                  className={`px-2 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    config.feMode === opt.id
                      ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white'
                      : 'text-[#4a4640] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-[#5a544c] dark:text-[#a8a59e] mb-1.5">
              Standard Error Covariance
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#e8e3dc] dark:bg-[#0f0f0f] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md">
              {(
                [
                  { id: 'twoway_cluster', label: 'Two-Way' },
                  { id: 'driscoll_kraay', label: 'Driscoll-Kraay' },
                  { id: 'conley_hac', label: 'Conley HAC' },
                ] as { id: StandardErrorMode; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateConfig({ seMode: opt.id })}
                  className={`px-2 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    config.seMode === opt.id
                      ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white'
                      : 'text-[#4a4640] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 4-Panel Econometric Sub-Navigation */}
        <div className="no-print mt-4 pt-4 border-t border-[#cfc8bc] dark:border-[#2a2a2e] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#e8e3dc] dark:bg-[#0f0f0f] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md">
            {(
              [
                { id: 'lp', label: 'A. Event Study & Diff' },
                { id: 'multiverse', label: `B. Specification Curve (${specCurve.specs.length})` },
                { id: 'placebo', label: 'C. Placebo Falsification' },
                { id: 'heterogeneity', label: 'D. Heterogeneity Splits' },
              ] as { id: EconometricsPanel; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangePanel(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  activePanel === tab.id
                    ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white'
                    : 'text-[#4a4640] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activePanel === 'lp' && (
            <div className="flex flex-wrap items-center gap-2">
              {selectedFirm && (
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#cfc8bc] dark:border-[#2e2e33] bg-[#f9f8f4] dark:bg-[#202023] text-[#141414] dark:text-[#f4f3ef] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showFirmOverlay}
                    onChange={(e) => setShowFirmOverlay(e.target.checked)}
                    className="accent-[#6b3fa0]"
                  />
                  <span>Overlay {selectedFirm.parent.ticker}</span>
                </label>
              )}

              {pinnedLP ? (
                <button
                  type="button"
                  onClick={onClearPinned}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#c86d2d] bg-[#c86d2d]/10 text-[#9a4d19] dark:text-[#f59e0b] cursor-pointer"
                >
                  <PinOff className="w-3.5 h-3.5" />
                  <span>Clear Diff ({pinnedLP.label})</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onPinBaseline}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#cfc8bc] dark:border-[#2e2e33] bg-[#f9f8f4] dark:bg-[#202023] text-[#141414] dark:text-[#f4f3ef] hover:border-[#9f1d35] cursor-pointer"
                >
                  <Pin className="w-3.5 h-3.5 text-[#c86d2d]" />
                  <span>Pin Baseline for Diff</span>
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ================================================================= */}
      {/* PANEL A: Local Projections Event Study + Diff Mode + Firm Overlay */}
      {/* ================================================================= */}
      {activePanel === 'lp' && (
        <EditorialFigureFrame
          svgRef={lpSvgRef}
          exportFilename={`meridian_local_projections_${config.dependentVar}`}
          toolbarLeft={
            activePoint && (
              <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums text-[#4a4640] dark:text-[#c7c4bc]">
                <span>
                  h ={' '}
                  <strong className="text-[#141414] dark:text-[#f4f3ef]">
                    {activePoint.horizon >= 0 ? `+${activePoint.horizon}` : activePoint.horizon}d
                  </strong>
                </span>
                <span>
                  β̂ ={' '}
                  <strong className="text-[#9f1d35] dark:text-[#f87171]">
                    {activePoint.beta > 0
                      ? `+${activePoint.beta.toFixed(1)}`
                      : activePoint.beta.toFixed(1)}{' '}
                    bps
                  </strong>
                </span>
                <span>
                  95% CI [{activePoint.ciLower.toFixed(1)}, {activePoint.ciUpper.toFixed(1)}]
                </span>
                {diffVsPinned !== null && (
                  <span className="text-[#c86d2d] dark:text-[#f59e0b]">
                    Δ vs. Pinned: {diffVsPinned > 0 ? `+${diffVsPinned}` : diffVsPinned} bps
                  </span>
                )}
              </div>
            )
          }
        >
          <svg
            ref={lpSvgRef}
            viewBox={`0 0 ${LP_W} ${LP_H}`}
            className="w-full h-auto block cursor-crosshair select-none"
            onMouseLeave={() => setHoveredH(null)}
            role="img"
            aria-label="Jorda Local Projections impulse response event study monograph figure"
          >
            <rect x={0} y={0} width={LP_W} height={LP_H} fill={EDITORIAL.canvas} />

            <EditorialSvgHeader
              width={LP_W}
              kicker={`MERIDIAN SPATIAL FINANCE  ·  CAUSAL IDENTIFICATION (${config.seMode.toUpperCase()})`}
              title={`Dynamic Market Pricing of ${HAZARD_METADATA[config.hazardFeed].shortLabel} Shocks`}
              subtitle={`Jordà local projections of ${depUnit} over h ∈ [−5, +20] trading days with 95% confidence bands (${config.feMode === 'firm_ym_sector_date' ? 'Firm×YM & Sector×Date FE' : 'Firm & Date FE'}).`}
            />

            <text
              x={padL}
              y={135}
              fill={EDITORIAL.obsidian}
              fontFamily={EDITORIAL.fontSerif}
              fontWeight={700}
              fontSize={12.5}
            >
              A. Event-Study Impulse Response &amp; Pre-Earnings Drift
            </text>

            {/* Unified Crisp White Legend Box */}
            <g transform={`translate(${pinnedLP || firmOverlay ? 416 : 566}, 114)`}>
              <rect
                x={0}
                y={0}
                width={pinnedLP || firmOverlay ? 580 : 430}
                height={24}
                rx={2.5}
                fill={EDITORIAL.canvas}
                stroke={EDITORIAL.alabasterBorder}
                strokeWidth={0.85}
              />
              <line x1={12} y1={12} x2={32} y2={12} stroke={EDITORIAL.prussianBlue} strokeWidth={2.2} />
              <circle cx={22} cy={12} r={2.8} fill="#ffffff" stroke={EDITORIAL.prussianBlue} strokeWidth={1.6} />
              <text x={38} y={15.5} fontSize={9.2} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.obsidian}>
                Empirical β̂ₕ (95% CI)
              </text>

              <line
                x1={154}
                y1={12}
                x2={174}
                y2={12}
                stroke={EDITORIAL.emeraldTeal}
                strokeWidth={1.6}
                strokeDasharray="5 3.5"
              />
              <text x={180} y={15.5} fontSize={9.2} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.obsidian}>
                Efficient Pricing
              </text>

              {pinnedLP ? (
                <>
                  <line
                    x1={274}
                    y1={12}
                    x2={294}
                    y2={12}
                    stroke={EDITORIAL.terracotta}
                    strokeWidth={1.8}
                    strokeDasharray="4 2.5"
                  />
                  <text x={300} y={15.5} fontSize={9.2} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.obsidian}>
                    Pinned Diff
                  </text>
                </>
              ) : (
                <>
                  <line
                    x1={282}
                    y1={12}
                    x2={302}
                    y2={12}
                    stroke={EDITORIAL.burnishedGold}
                    strokeWidth={1.3}
                    strokeDasharray="3 2.5"
                  />
                  <text x={308} y={15.5} fontSize={9.2} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.obsidian}>
                    Earnings Call
                  </text>
                </>
              )}

              {firmOverlay && selectedFirm && (
                <>
                  <line
                    x1={pinnedLP ? 388 : 408}
                    y1={12}
                    x2={pinnedLP ? 408 : 428}
                    y2={12}
                    stroke={EDITORIAL.velvetPlum}
                    strokeWidth={1.9}
                  />
                  <text
                    x={pinnedLP ? 414 : 434}
                    y={15.5}
                    fontSize={9.2}
                    fontFamily={EDITORIAL.fontSans}
                    fill={EDITORIAL.velvetPlum}
                    fontWeight={600}
                  >
                    Firm: {selectedFirm.parent.ticker}
                  </text>
                </>
              )}
            </g>

            {/* Alabaster Pre-Trend Verification Zone */}
            <rect
              x={xScale(-5)}
              y={padT}
              width={h0X - xScale(-5)}
              height={padB - padT}
              fill={EDITORIAL.alabaster}
            />
            <text
              x={xScale(-4.65)}
              y={padT + 16}
              fontSize={9.5}
              fontFamily={EDITORIAL.fontMono}
              fill={EDITORIAL.kickerGold}
              fontWeight={600}
            >
              Pre-Trend Check (h &lt; 0)
            </text>

            {/* Subtle Gridlines */}
            {yTicks.map((t, idx) => {
              const y = yScale(t);
              const isZero = Math.abs(t) < 0.5;
              return (
                <g key={idx}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={LP_W - padR}
                    y2={y}
                    stroke={isZero ? EDITORIAL.spineSlate : EDITORIAL.gridSlate}
                    strokeWidth={isZero ? 1.0 : 0.7}
                  />
                  <text
                    x={padL - 10}
                    y={y + 3.5}
                    textAnchor="end"
                    fontSize={9.5}
                    fontFamily={EDITORIAL.fontMono}
                    fill={EDITORIAL.footerSlate}
                  >
                    {Math.round(t)}
                  </text>
                </g>
              );
            })}

            {/* Vertical Reference Lines with White Text Halos */}
            <line
              x1={h0X}
              y1={padT}
              x2={h0X}
              y2={padB}
              stroke={EDITORIAL.obsidian}
              strokeWidth={1.15}
              strokeDasharray="4 3"
            />
            <text
              x={h0X + 7}
              y={padT + 16}
              fontSize={9.5}
              fontFamily={EDITORIAL.fontSans}
              fontWeight={600}
              fill={EDITORIAL.obsidian}
              paintOrder="stroke"
              stroke="#ffffff"
              strokeWidth={3.5}
            >
              h = 0 Satellite Overpass
            </text>

            <line
              x1={h15X}
              y1={padT}
              x2={h15X}
              y2={padB}
              stroke={EDITORIAL.burnishedGold}
              strokeWidth={1.2}
              strokeDasharray="3 3"
            />
            <text
              x={h15X + 7}
              y={padT + 16}
              fontSize={9.5}
              fontFamily={EDITORIAL.fontSans}
              fontWeight={600}
              fill={EDITORIAL.kickerGold}
              paintOrder="stroke"
              stroke="#ffffff"
              strokeWidth={3.5}
            >
              Avg. Earnings Call (h = +15)
            </text>

            {/* 95% CI Band */}
            <polygon points={ciPolygon} fill={EDITORIAL.prussianBlue} fillOpacity={0.13} />

            {/* Efficient Benchmark */}
            <path
              d={effPath}
              fill="none"
              stroke={EDITORIAL.emeraldTeal}
              strokeWidth={1.45}
              strokeDasharray="5 4"
            />

            {/* Optional Pinned Baseline Diff Curve (Warm Terracotta) */}
            {pinnedLP && pinnedPath && (
              <path
                d={pinnedPath}
                fill="none"
                stroke={EDITORIAL.terracotta}
                strokeWidth={1.85}
                strokeDasharray="4 2.5"
              />
            )}

            {/* Optional Linked Firm Event Overlay (Velvet Plum) */}
            {firmOverlay && firmPath && (
              <path d={firmPath} fill="none" stroke={EDITORIAL.velvetPlum} strokeWidth={1.9} />
            )}

            {/* Primary Empirical Local Projection Curve */}
            <path d={betaPath} fill="none" stroke={EDITORIAL.prussianBlue} strokeWidth={2.35} />

            {/* White-Centered Markers + Interactive Hover Columns */}
            {localProjections.map((p) => {
              const cx = xScale(p.horizon);
              const cy = yScale(p.beta);
              const isHovered = hoveredH === p.horizon;
              return (
                <g key={p.horizon} onMouseEnter={() => setHoveredH(p.horizon)}>
                  <rect
                    x={cx - (LP_W - padL - padR) / 52}
                    y={padT}
                    width={(LP_W - padL - padR) / 26}
                    height={padB - padT}
                    fill="transparent"
                  />
                  {isHovered && (
                    <line
                      x1={cx}
                      y1={padT}
                      x2={cx}
                      y2={padB}
                      stroke={EDITORIAL.imperialClaret}
                      strokeWidth={0.9}
                      strokeDasharray="2 2"
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHovered ? 5.2 : 3.4}
                    fill="#ffffff"
                    stroke={isHovered ? EDITORIAL.imperialClaret : EDITORIAL.prussianBlue}
                    strokeWidth={1.65}
                  />
                </g>
              );
            })}

            {/* Callout Pill */}
            <g className="pointer-events-none">
              <line
                x1={h20X}
                y1={h20Y}
                x2={calloutX + 188}
                y2={calloutY + 23}
                stroke={EDITORIAL.dividerGold}
                strokeWidth={1.1}
              />
              <rect
                x={calloutX}
                y={calloutY}
                width={188}
                height={46}
                rx={3}
                fill={EDITORIAL.canvas}
                stroke={EDITORIAL.dividerGold}
                strokeWidth={1}
              />
              <text
                x={calloutX + 9}
                y={calloutY + 17}
                fontSize={9.5}
                fontFamily={EDITORIAL.fontSerif}
                fontWeight={700}
                fill={EDITORIAL.obsidian}
              >
                Pre-Earnings Drift ({earningsDriftSharePct}%)
              </text>
              <text
                x={calloutX + 9}
                y={calloutY + 34}
                fontSize={9.5}
                fontFamily={EDITORIAL.fontMono}
                fontWeight={600}
                fill={EDITORIAL.imperialClaret}
              >
                h=+20d: {h20Point?.beta.toFixed(1)} bps (SE {h20Point?.se.toFixed(1)})
              </text>
            </g>

            {/* Left & Bottom Spines Only */}
            <line x1={padL} y1={padT} x2={padL} y2={padB} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />
            <line x1={padL} y1={padB} x2={LP_W - padR} y2={padB} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />

            {[-5, -2, 0, 5, 10, 15, 20].map((tick) => (
              <text
                key={tick}
                x={xScale(tick)}
                y={padB + 17}
                textAnchor="middle"
                fontSize={9.5}
                fontFamily={EDITORIAL.fontMono}
                fill={tick === 0 ? EDITORIAL.obsidian : EDITORIAL.footerSlate}
                fontWeight={tick === 0 ? 600 : 400}
              >
                {tick > 0 ? `+${tick}d` : `${tick}d`}
              </text>
            ))}

            <text
              x={(padL + LP_W - padR) / 2}
              y={padB + 35}
              textAnchor="middle"
              fontSize={10}
              fontFamily={EDITORIAL.fontSans}
              fill={EDITORIAL.subtitleSlate}
            >
              Event Horizon Relative to Satellite Observation Overpass (Trading Days)
            </text>

            <text
              x={LP_W - padR - 4}
              y={zeroY - 5}
              textAnchor="end"
              fontSize={9}
              fontFamily={EDITORIAL.fontMono}
              fill={EDITORIAL.footerSlate}
            >
              0 bps
            </text>

            <EditorialSvgFooter
              width={LP_W}
              height={LP_H}
              source="Source: Stata reghdfe / xtscc estimation on firm_panel_weekly.parquet."
              methodology={`Pre-trend F = ${preTrendFStat.toFixed(2)} (p = ${preTrendPVal.toFixed(3)}) · Delayed Pricing Share = ${earningsDriftSharePct}% · 300 DPI`}
            />
          </svg>
        </EditorialFigureFrame>
      )}

      {/* ================================================================= */}
      {/* PANEL B: 36-Model Specification Curve ("Multiverse") Plate        */}
      {/* ================================================================= */}
      {activePanel === 'multiverse' && (
        <EditorialFigureFrame
          svgRef={specSvgRef}
          exportFilename={`meridian_specification_curve_${config.dependentVar}`}
          toolbarLeft={
            inspectedSpec && (
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-[#4a4640] dark:text-[#c7c4bc]">
                <span>
                  Median β̂:{' '}
                  <strong className="text-[#141414] dark:text-[#f4f3ef]">
                    {specCurve.medianBeta.toFixed(1)} bps
                  </strong>
                </span>
                <span>
                  Significant:{' '}
                  <strong className="text-[#0f766e] dark:text-[#2dd4bf]">
                    {specCurve.pctSignificant}%
                  </strong>
                </span>
                <span>
                  Inspect: β̂ ={' '}
                  <strong className="text-[#9f1d35] dark:text-[#f87171]">
                    {inspectedSpec.beta.toFixed(1)}
                  </strong>{' '}
                  ({inspectedSpec.bufferKm}km · {inspectedSpec.highDimFe ? 'High-Dim FE' : 'Base FE'} ·{' '}
                  {inspectedSpec.seMode})
                </span>
              </div>
            )
          }
        >
          <svg
            ref={specSvgRef}
            viewBox={`0 0 ${LP_W} ${SPEC_H}`}
            className="w-full h-auto block cursor-crosshair select-none"
            onMouseLeave={() => setHoveredSpecIdx(null)}
            role="img"
            aria-label="36-Model Specification Curve Multiverse Robustness Monograph Figure"
          >
            <rect x={0} y={0} width={LP_W} height={SPEC_H} fill={EDITORIAL.canvas} />

            <EditorialSvgHeader
              width={LP_W}
              kicker={`MERIDIAN SPATIAL FINANCE  ·  SPECIFICATION CURVE (${specCurve.specs.length}-MODEL MULTIVERSE)`}
              title="Coefficient Stability Across Polygon Buffers, Fixed Effects & Covariance Estimators"
              subtitle={`Sorted h = +20 trading-day point estimates (${depUnit}) across ${specCurve.specs.length} modeling permutations; ${specCurve.pctSignificant}% statistically significant at 5%.`}
            />

            {/* Top Panel Title */}
            <text
              x={scPadL}
              y={124}
              fill={EDITORIAL.obsidian}
              fontFamily={EDITORIAL.fontSerif}
              fontWeight={700}
              fontSize={12}
            >
              A. Sorted Effect Estimates β̂ₕ₌₊₂₀ &amp; 95% Confidence Intervals
            </text>

            {/* Y-Axis Gridlines for Upper Spec Curve */}
            {[scMinY, (scMinY + scMaxY) / 2, 0, scMaxY]
              .filter((v, i, arr) => i === 0 || Math.abs(v - arr[i - 1]) > (scMaxY - scMinY) * 0.14)
              .map((tick, i) => {
                const y = scY(tick);
                const isZero = Math.abs(tick) < 0.5;
                return (
                  <g key={i}>
                    <line
                      x1={scPadL}
                      y1={y}
                      x2={LP_W - scPadR}
                      y2={y}
                      stroke={isZero ? EDITORIAL.spineSlate : EDITORIAL.gridSlate}
                      strokeWidth={isZero ? 1.0 : 0.7}
                    />
                    <text
                      x={scPadL - 10}
                      y={y + 3.5}
                      textAnchor="end"
                      fontSize={9}
                      fontFamily={EDITORIAL.fontMono}
                      fill={EDITORIAL.footerSlate}
                    >
                      {Math.round(tick)}
                    </text>
                  </g>
                );
              })}

            {/* Median Reference Line */}
            <line
              x1={scPadL}
              y1={scY(specCurve.medianBeta)}
              x2={LP_W - scPadR}
              y2={scY(specCurve.medianBeta)}
              stroke={EDITORIAL.burnishedGold}
              strokeWidth={1.15}
              strokeDasharray="4 3"
            />
            <text
              x={LP_W - scPadR - 4}
              y={scY(specCurve.medianBeta) - 5}
              textAnchor="end"
              fontSize={9}
              fontFamily={EDITORIAL.fontMono}
              fontWeight={600}
              fill={EDITORIAL.kickerGold}
              paintOrder="stroke"
              stroke="#ffffff"
              strokeWidth={3}
            >
              Median: {specCurve.medianBeta.toFixed(1)} bps
            </text>

            {/* Multiverse Spec Whiskers & Dots */}
            {specCurve.specs.map((spec, idx) => {
              const cx = scX(idx);
              const cy = scY(spec.beta);
              const yLo = scY(spec.ciLower);
              const yHi = scY(spec.ciUpper);
              const isHov = hoveredSpecIdx === idx;
              const col = spec.isActiveSpec
                ? EDITORIAL.imperialClaret
                : spec.significant
                  ? EDITORIAL.prussianBlue
                  : EDITORIAL.spineSlate;

              const colW = (LP_W - scPadL - scPadR) / Math.max(1, specCurve.specs.length);

              return (
                <g key={spec.id} onMouseEnter={() => setHoveredSpecIdx(idx)}>
                  <rect
                    x={cx - colW / 2}
                    y={scTop}
                    width={colW}
                    height={scMatBot - scTop}
                    fill={isHov ? '#f9f8f4' : 'transparent'}
                  />
                  {spec.isActiveSpec && (
                    <line
                      x1={cx}
                      y1={scTop}
                      x2={cx}
                      y2={scMatBot}
                      stroke={EDITORIAL.imperialClaret}
                      strokeWidth={0.95}
                      strokeDasharray="2 2"
                    />
                  )}
                  <line
                    x1={cx}
                    y1={yLo}
                    x2={cx}
                    y2={yHi}
                    stroke={col}
                    strokeWidth={spec.isActiveSpec || isHov ? 2.0 : 1.25}
                    strokeOpacity={0.75}
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={spec.isActiveSpec ? 4.5 : isHov ? 4.0 : 2.9}
                    fill="#ffffff"
                    stroke={col}
                    strokeWidth={1.7}
                  />
                </g>
              );
            })}

            {/* Upper Panel Spines */}
            <line x1={scPadL} y1={scTop} x2={scPadL} y2={scMid} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />
            <line x1={scPadL} y1={scMid} x2={LP_W - scPadR} y2={scMid} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />

            {/* Lower Panel Title */}
            <text
              x={scPadL}
              y={scMatTop - 8}
              fill={EDITORIAL.obsidian}
              fontFamily={EDITORIAL.fontSerif}
              fontWeight={700}
              fontSize={11}
            >
              B. Modeling Choice Indicator Matrix
            </text>

            {/* Indicator Matrix Rows */}
            {specRows.map((row, rIdx) => {
              const rowY = scMatTop + 10 + rIdx * ((scMatBot - scMatTop - 16) / (specRows.length - 1));
              return (
                <g key={row.label}>
                  <line
                    x1={scPadL}
                    y1={rowY}
                    x2={LP_W - scPadR}
                    y2={rowY}
                    stroke={EDITORIAL.gridSlate}
                    strokeWidth={0.5}
                  />
                  <text
                    x={scPadL - 10}
                    y={rowY + 3.2}
                    textAnchor="end"
                    fontSize={9}
                    fontFamily={EDITORIAL.fontSans}
                    fill={EDITORIAL.subtitleSlate}
                  >
                    {row.label}
                  </text>
                  {specCurve.specs.map((spec, idx) => {
                    const active = row.test(spec);
                    return (
                      <circle
                        key={`${row.label}-${spec.id}`}
                        cx={scX(idx)}
                        cy={rowY}
                        r={active ? 3.0 : 1.4}
                        fill={
                          active
                            ? spec.isActiveSpec
                              ? EDITORIAL.imperialClaret
                              : EDITORIAL.obsidian
                            : '#e2e8f0'
                        }
                      />
                    );
                  })}
                </g>
              );
            })}

            <EditorialSvgFooter
              width={LP_W}
              height={SPEC_H}
              source="Source: Meridian Multiverse Engine (36 permutations across buffer, FE, SE & referee filters)."
              methodology="Red marker denotes currently active specification · 300 DPI White-Background Monograph"
            />
          </svg>
        </EditorialFigureFrame>
      )}

      {/* ================================================================= */}
      {/* PANEL C: 120-Draw Placebo Falsification Test                      */}
      {/* ================================================================= */}
      {activePanel === 'placebo' && (
        <EditorialFigureFrame
          svgRef={placeboSvgRef}
          exportFilename={`meridian_placebo_${placeboMode}`}
          toolbarLeft={
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-1 p-0.5 bg-[#e8e3dc] dark:bg-[#0f0f0f] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md">
                <button
                  type="button"
                  onClick={() => setPlaceboMode('spatial_shift')}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                    placeboMode === 'spatial_shift'
                      ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white'
                      : 'text-[#4a4640] dark:text-[#a8a59e]'
                  }`}
                >
                  Spatial Shift (150–300 km)
                </button>
                <button
                  type="button"
                  onClick={() => setPlaceboMode('date_shuffle')}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                    placeboMode === 'date_shuffle'
                      ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white'
                      : 'text-[#4a4640] dark:text-[#a8a59e]'
                  }`}
                >
                  Temporal Date Shuffle
                </button>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#5a544c] dark:text-[#a8a59e]">
                p_RI = <strong className="text-[#9f1d35] dark:text-[#f87171]">{placebo.pValueRI.toFixed(3)}</strong> ({placebo.permutations} draws)
              </span>
            </div>
          }
        >
          <svg
            ref={placeboSvgRef}
            viewBox={`0 0 ${LP_W} ${LP_H}`}
            className="w-full h-auto block select-none"
            role="img"
            aria-label="Placebo falsification randomization inference null distribution figure"
          >
            <rect x={0} y={0} width={LP_W} height={LP_H} fill={EDITORIAL.canvas} />

            <EditorialSvgHeader
              width={LP_W}
              kicker={`MERIDIAN SPATIAL FINANCE  ·  PLACEBO FALSIFICATION (${placeboMode === 'spatial_shift' ? 'SPATIAL SHIFT' : 'DATE SHUFFLE'})`}
              title={`Randomization Inference: True Asset Exposure vs. ${placebo.permutations} Permuted Placebo Draws`}
              subtitle={
                placeboMode === 'spatial_shift'
                  ? 'Randomly displacing plant coordinates 150–300 km collapses estimated h = +20 repricing to zero (null mean centered near 0 bps).'
                  : 'Randomly permuting satellite overpass calendar dates eliminates pre-earnings drift, ruling out spurious time-series correlation.'
              }
            />

            <text
              x={plPadL}
              y={135}
              fill={EDITORIAL.obsidian}
              fontFamily={EDITORIAL.fontSerif}
              fontWeight={700}
              fontSize={12.5}
            >
              A. Empirical Null Distribution ({placebo.permutations} Permutations) vs. True β̂ₕ₌₊₂₀
            </text>

            {/* Horizontal Gridlines */}
            {[0, 0.25, 0.5, 0.75, 1].map((frac, idx) => {
              const cVal = Math.round(plMaxCount * frac);
              const y = plY(cVal);
              return (
                <g key={idx}>
                  <line x1={plPadL} y1={y} x2={LP_W - plPadR} y2={y} stroke={EDITORIAL.gridSlate} strokeWidth={0.7} />
                  <text
                    x={plPadL - 10}
                    y={y + 3.5}
                    textAnchor="end"
                    fontSize={9.5}
                    fontFamily={EDITORIAL.fontMono}
                    fill={EDITORIAL.footerSlate}
                  >
                    {cVal}
                  </text>
                </g>
              );
            })}

            {/* Zero Vertical Reference */}
            <line
              x1={plX(0)}
              y1={plPadT}
              x2={plX(0)}
              y2={plPadB}
              stroke={EDITORIAL.spineSlate}
              strokeWidth={1.1}
              strokeDasharray="4 3"
            />
            <text
              x={plX(0) + 6}
              y={plPadT + 14}
              fontSize={9}
              fontFamily={EDITORIAL.fontMono}
              fill={EDITORIAL.footerSlate}
            >
              Null 0 bps
            </text>

            {/* Placebo Histogram Bars */}
            {placebo.bins.map((bin, idx) => {
              const bx = plX(bin.xMid) - plBarW / 2;
              const by = plY(bin.count);
              const bh = Math.max(0, plPadB - by);
              return (
                <rect
                  key={idx}
                  x={bx}
                  y={by}
                  width={plBarW}
                  height={bh}
                  fill="#e5cca3"
                  fillOpacity={0.72}
                  stroke={EDITORIAL.dividerGold}
                  strokeWidth={0.85}
                />
              );
            })}

            {/* True Empirical Estimate Vertical Line (Imperial Claret) */}
            <line
              x1={plX(placebo.trueBeta)}
              y1={plPadT}
              x2={plX(placebo.trueBeta)}
              y2={plPadB}
              stroke={EDITORIAL.imperialClaret}
              strokeWidth={2.4}
            />

            {/* Callout Pill for True Estimate */}
            <g>
              <rect
                x={
                  placebo.trueBeta < 0
                    ? Math.min(LP_W - plPadR - 210, plX(placebo.trueBeta) + 14)
                    : Math.max(plPadL + 10, plX(placebo.trueBeta) - 214)
                }
                y={plPadT + 22}
                width={200}
                height={52}
                rx={3}
                fill={EDITORIAL.canvas}
                stroke={EDITORIAL.dividerGold}
                strokeWidth={1.05}
              />
              <text
                x={
                  (placebo.trueBeta < 0
                    ? Math.min(LP_W - plPadR - 210, plX(placebo.trueBeta) + 14)
                    : Math.max(plPadL + 10, plX(placebo.trueBeta) - 214)) + 10
                }
                y={plPadT + 41}
                fontSize={10}
                fontFamily={EDITORIAL.fontSerif}
                fontWeight={700}
                fill={EDITORIAL.imperialClaret}
              >
                True Empirical β̂ = {placebo.trueBeta.toFixed(1)} bps
              </text>
              <text
                x={
                  (placebo.trueBeta < 0
                    ? Math.min(LP_W - plPadR - 210, plX(placebo.trueBeta) + 14)
                    : Math.max(plPadL + 10, plX(placebo.trueBeta) - 214)) + 10
                }
                y={plPadT + 59}
                fontSize={9.5}
                fontFamily={EDITORIAL.fontMono}
                fontWeight={600}
                fill={EDITORIAL.obsidian}
              >
                Randomization p_RI = {placebo.pValueRI.toFixed(3)}
              </text>
            </g>

            {/* Alabaster Summary Telemetry Box in Top-Right Whitespace */}
            <g transform={`translate(${LP_W - plPadR - 210}, ${plPadT + 14})`}>
              <rect
                x={0}
                y={0}
                width={204}
                height={62}
                rx={3}
                fill={EDITORIAL.alabaster}
                stroke={EDITORIAL.alabasterBorder}
                strokeWidth={0.9}
              />
              <text x={12} y={19} fontSize={8.8} fontFamily={EDITORIAL.fontSans} fontWeight={700} fill={EDITORIAL.kickerGold}>
                PLACEBO NULL SUMMARY
              </text>
              <text x={12} y={37} fontSize={9.5} fontFamily={EDITORIAL.fontMono} fill={EDITORIAL.obsidian}>
                Mean: {placebo.nullMean.toFixed(1)} bps · SD: {placebo.nullSd.toFixed(1)} bps
              </text>
              <text x={12} y={53} fontSize={9} fontFamily={EDITORIAL.fontMono} fill={EDITORIAL.emeraldTeal}>
                |True β̂| &gt; 99% of null draws
              </text>
            </g>

            {/* Left & Bottom Spines Only */}
            <line x1={plPadL} y1={plPadT} x2={plPadL} y2={plPadB} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />
            <line x1={plPadL} y1={plPadB} x2={LP_W - plPadR} y2={plPadB} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />

            {[0, 0.25, 0.5, 0.75, 1].map((frac, idx) => {
              const val = plSpanMin + (plSpanMax - plSpanMin) * frac;
              return (
                <text
                  key={idx}
                  x={plX(val)}
                  y={plPadB + 17}
                  textAnchor="middle"
                  fontSize={9.5}
                  fontFamily={EDITORIAL.fontMono}
                  fill={EDITORIAL.footerSlate}
                >
                  {Math.round(val)}
                </text>
              );
            })}

            <text
              x={(plPadL + LP_W - plPadR) / 2}
              y={plPadB + 36}
              textAnchor="middle"
              fontSize={10}
              fontFamily={EDITORIAL.fontSans}
              fill={EDITORIAL.subtitleSlate}
            >
              Estimated Placebo vs. Empirical Coefficient ({depUnit})
            </text>

            <EditorialSvgFooter
              width={LP_W}
              height={LP_H}
              source="Source: Meridian Randomization Inference Suite (Stata ritest / R spatial shift)."
              methodology={`Permutations = ${placebo.permutations} · Two-sided Fisher p_RI = ${placebo.pValueRI.toFixed(3)} · 300 DPI`}
            />
          </svg>
        </EditorialFigureFrame>
      )}

      {/* ================================================================= */}
      {/* PANEL D: Heterogeneity Subsample Splits Plate                     */}
      {/* ================================================================= */}
      {activePanel === 'heterogeneity' && (
        <div className="space-y-4">
          <EditorialFigureFrame
            svgRef={hetSvgRef}
            exportFilename={`meridian_heterogeneity_${hetDimension}`}
            toolbarLeft={
              <div className="inline-flex items-center gap-1 p-0.5 bg-[#e8e3dc] dark:bg-[#0f0f0f] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md">
                {(
                  [
                    { id: 'analyst_coverage', label: 'Analyst Coverage' },
                    { id: 'credit_tier', label: 'Credit Tier (HY vs IG)' },
                    { id: 'market_regime', label: 'Market Regime (EM vs DM)' },
                  ] as { id: HeterogeneityDimension; label: string }[]
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setHetDimension(d.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                      hetDimension === d.id
                        ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white'
                        : 'text-[#4a4640] dark:text-[#a8a59e]'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            }
          >
            <svg
              ref={hetSvgRef}
              viewBox={`0 0 ${LP_W} ${LP_H}`}
              className="w-full h-auto block select-none"
              role="img"
              aria-label="Heterogeneity subsample mechanism splits monograph figure"
            >
              <rect x={0} y={0} width={LP_W} height={LP_H} fill={EDITORIAL.canvas} />

              <EditorialSvgHeader
                width={LP_W}
                kicker={`MERIDIAN SPATIAL FINANCE  ·  MECHANISM HETEROGENEITY (${hetDimension.replace('_', ' ').toUpperCase()})`}
                title="Cross-Sectional Mechanisms: Attention Friction & Financial Constraints"
                subtitle={`Subsample local projections comparing ${hetSplit.groupALabel} vs. ${hetSplit.groupBLabel} (difference test p = ${hetSplit.diffPValue}).`}
              />

              {/* Unified Top-Center Legend */}
              <g transform="translate(270, 96)">
                <rect
                  x={0}
                  y={0}
                  width={500}
                  height={24}
                  rx={2.5}
                  fill={EDITORIAL.canvas}
                  stroke={EDITORIAL.alabasterBorder}
                  strokeWidth={0.85}
                />
                <line x1={14} y1={12} x2={36} y2={12} stroke={EDITORIAL.imperialClaret} strokeWidth={2.3} />
                <circle cx={25} cy={12} r={3} fill="#ffffff" stroke={EDITORIAL.imperialClaret} strokeWidth={1.6} />
                <text x={42} y={15.5} fontSize={9.5} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.obsidian}>
                  {hetSplit.groupALabel}
                </text>

                <line x1={264} y1={12} x2={286} y2={12} stroke={EDITORIAL.emeraldTeal} strokeWidth={2.3} />
                <circle cx={275} cy={12} r={3} fill="#ffffff" stroke={EDITORIAL.emeraldTeal} strokeWidth={1.6} />
                <text x={292} y={15.5} fontSize={9.5} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.obsidian}>
                  {hetSplit.groupBLabel}
                </text>
              </g>

              {/* Panel A Title */}
              <text
                x={hetAL}
                y={140}
                fill={EDITORIAL.obsidian}
                fontFamily={EDITORIAL.fontSerif}
                fontWeight={700}
                fontSize={12}
              >
                A. Subsample Local Projection Trajectories
              </text>

              {/* Panel B Title */}
              <text
                x={hetBL}
                y={140}
                fill={EDITORIAL.obsidian}
                fontFamily={EDITORIAL.fontSerif}
                fontWeight={700}
                fontSize={12}
              >
                B. Cumulative h = +20d Comparison
              </text>

              {/* Shared Y Gridlines for Panels A & B */}
              {[hetMinY, (hetMinY + hetMaxY) / 2, 0, hetMaxY]
                .filter((v, i, arr) => i === 0 || Math.abs(v - arr[i - 1]) > (hetMaxY - hetMinY) * 0.14)
                .map((tick, idx) => {
                  const y = hetY(tick);
                  const isZero = Math.abs(tick) < 0.5;
                  return (
                    <g key={idx}>
                      <line
                        x1={hetAL}
                        y1={y}
                        x2={hetAR}
                        y2={y}
                        stroke={isZero ? EDITORIAL.spineSlate : EDITORIAL.gridSlate}
                        strokeWidth={isZero ? 1.0 : 0.7}
                      />
                      <line
                        x1={hetBL}
                        y1={y}
                        x2={hetBR}
                        y2={y}
                        stroke={isZero ? EDITORIAL.spineSlate : EDITORIAL.gridSlate}
                        strokeWidth={isZero ? 1.0 : 0.7}
                      />
                      <text
                        x={hetAL - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        fontSize={9.5}
                        fontFamily={EDITORIAL.fontMono}
                        fill={EDITORIAL.footerSlate}
                      >
                        {Math.round(tick)}
                      </text>
                    </g>
                  );
                })}

              {/* Panel A Reference Lines */}
              <line
                x1={hetAX(0)}
                y1={hetTop}
                x2={hetAX(0)}
                y2={hetBot}
                stroke={EDITORIAL.obsidian}
                strokeWidth={1}
                strokeDasharray="4 3"
              />
              <line
                x1={hetAX(15)}
                y1={hetTop}
                x2={hetAX(15)}
                y2={hetBot}
                stroke={EDITORIAL.burnishedGold}
                strokeWidth={1}
                strokeDasharray="3 3"
              />

              {/* Panel A Group Curves */}
              <path d={hetAPath} fill="none" stroke={EDITORIAL.imperialClaret} strokeWidth={2.3} />
              <path d={hetBPath} fill="none" stroke={EDITORIAL.emeraldTeal} strokeWidth={2.2} />

              {hetSplit.groupASeries
                .filter((_, idx) => idx % 3 === 0 || idx === hetSplit.groupASeries.length - 1)
                .map((p) => (
                  <circle
                    key={`a-${p.horizon}`}
                    cx={hetAX(p.horizon)}
                    cy={hetY(p.beta)}
                    r={3.2}
                    fill="#ffffff"
                    stroke={EDITORIAL.imperialClaret}
                    strokeWidth={1.6}
                  />
                ))}
              {hetSplit.groupBSeries
                .filter((_, idx) => idx % 3 === 0 || idx === hetSplit.groupBSeries.length - 1)
                .map((p) => (
                  <circle
                    key={`b-${p.horizon}`}
                    cx={hetAX(p.horizon)}
                    cy={hetY(p.beta)}
                    r={3.2}
                    fill="#ffffff"
                    stroke={EDITORIAL.emeraldTeal}
                    strokeWidth={1.6}
                  />
                ))}

              {/* Panel A Spines */}
              <line x1={hetAL} y1={hetTop} x2={hetAL} y2={hetBot} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />
              <line x1={hetAL} y1={hetBot} x2={hetAR} y2={hetBot} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />
              {[-5, 0, 5, 10, 15, 20].map((t) => (
                <text
                  key={t}
                  x={hetAX(t)}
                  y={hetBot + 16}
                  textAnchor="middle"
                  fontSize={9.5}
                  fontFamily={EDITORIAL.fontMono}
                  fill={EDITORIAL.footerSlate}
                >
                  {t > 0 ? `+${t}d` : `${t}d`}
                </text>
              ))}

              {/* Panel B Comparison Bars with 95% CI Error Bars */}
              {[
                {
                  cx: hetBL + 84,
                  beta: hetSplit.groupABeta20,
                  se: hetSplit.groupASe20,
                  color: EDITORIAL.imperialClaret,
                  short: 'Group A (High Friction)',
                },
                {
                  cx: hetBL + 206,
                  beta: hetSplit.groupBBeta20,
                  se: hetSplit.groupBSe20,
                  color: EDITORIAL.emeraldTeal,
                  short: 'Group B (Low Friction)',
                },
              ].map((bar) => {
                const y0 = hetY(0);
                const yVal = hetY(bar.beta);
                const topY = Math.min(y0, yVal);
                const barH = Math.abs(yVal - y0);
                const ciLo = hetY(bar.beta - 1.96 * bar.se);
                const ciHi = hetY(bar.beta + 1.96 * bar.se);
                return (
                  <g key={bar.short}>
                    <rect
                      x={bar.cx - 32}
                      y={topY}
                      width={64}
                      height={Math.max(2, barH)}
                      fill={bar.color}
                      fillOpacity={0.22}
                      stroke={bar.color}
                      strokeWidth={1.6}
                    />
                    <line
                      x1={bar.cx}
                      y1={ciLo}
                      x2={bar.cx}
                      y2={ciHi}
                      stroke={EDITORIAL.obsidian}
                      strokeWidth={1.4}
                    />
                    <line x1={bar.cx - 6} y1={ciLo} x2={bar.cx + 6} y2={ciLo} stroke={EDITORIAL.obsidian} strokeWidth={1.4} />
                    <line x1={bar.cx - 6} y1={ciHi} x2={bar.cx + 6} y2={ciHi} stroke={EDITORIAL.obsidian} strokeWidth={1.4} />
                    <text
                      x={bar.cx}
                      y={bar.beta < 0 ? Math.min(hetBot - 6, ciLo + 14) : Math.max(hetTop + 14, ciHi - 8)}
                      textAnchor="middle"
                      fontSize={9.5}
                      fontFamily={EDITORIAL.fontMono}
                      fontWeight={600}
                      fill={bar.color}
                    >
                      {bar.beta.toFixed(1)} bps
                    </text>
                    <text
                      x={bar.cx}
                      y={hetBot + 16}
                      textAnchor="middle"
                      fontSize={9}
                      fontFamily={EDITORIAL.fontSans}
                      fill={EDITORIAL.subtitleSlate}
                    >
                      {bar.short}
                    </text>
                  </g>
                );
              })}

              {/* Panel B Difference Test Pill */}
              <rect
                x={hetBL + 14}
                y={hetTop + 12}
                width={142}
                height={24}
                rx={2.5}
                fill={EDITORIAL.alabaster}
                stroke={EDITORIAL.dividerGold}
                strokeWidth={0.9}
              />
              <text
                x={hetBL + 85}
                y={hetTop + 27.5}
                textAnchor="middle"
                fontSize={9.2}
                fontFamily={EDITORIAL.fontMono}
                fontWeight={600}
                fill={EDITORIAL.obsidian}
              >
                Wald Δ p = {hetSplit.diffPValue}
              </text>

              {/* Panel B Spines */}
              <line x1={hetBL} y1={hetTop} x2={hetBL} y2={hetBot} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />
              <line x1={hetBL} y1={hetBot} x2={hetBR} y2={hetBot} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />

              <EditorialSvgFooter
                width={LP_W}
                height={LP_H}
                source="Source: Meridian Subsample Interaction Estimations (Stata reghdfe)."
                methodology={`Difference Wald Test p = ${hetSplit.diffPValue} · 95% Error Bars · 300 DPI`}
              />
            </svg>
          </EditorialFigureFrame>

          <div className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md px-5 py-3.5 text-xs text-[#4a4640] dark:text-[#a8a59e] leading-relaxed">
            <strong className="text-[#141414] dark:text-[#f4f3ef]">Economic Mechanism Note: </strong>
            {hetSplit.mechanismNote}
          </div>
        </div>
      )}

      {/* Diagnostic Telemetry Strip */}
      <div className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md px-5 py-4 grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
        <div>
          <div className="text-[#5a544c] dark:text-[#a8a59e]">
            Pre-Trend Joint F-Test (h &isin; [&minus;5, &minus;1])
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-base font-mono font-semibold tabular-nums text-[#141414] dark:text-[#f4f3ef]">
              F = {preTrendFStat.toFixed(2)}
            </span>
            <span
              className={`font-mono font-medium ${
                preTrendPVal >= 0.1
                  ? 'text-[#0f766e] dark:text-[#2dd4bf]'
                  : 'text-[#b07d2b] dark:text-[#eab308]'
              }`}
            >
              p = {preTrendPVal.toFixed(3)} ·{' '}
              {preTrendPVal >= 0.1 ? 'Parallel trends pass' : 'Anticipation leakage detected'}
            </span>
          </div>
        </div>

        <div>
          <div className="text-[#5a544c] dark:text-[#a8a59e]">
            Satellite Day (h = 0) vs. Full Drift (h = +20)
          </div>
          <div className="mt-1 font-mono tabular-nums text-[#141414] dark:text-[#f4f3ef] font-semibold text-base">
            {h0Point?.beta.toFixed(1)} bps &rarr; {h20Point?.beta.toFixed(1)} bps
          </div>
        </div>

        <div>
          <div className="text-[#5a544c] dark:text-[#a8a59e]">Delayed Pricing / Mispricing Share</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-base font-mono font-semibold tabular-nums text-[#9f1d35] dark:text-[#f87171]">
              {earningsDriftSharePct}%
            </span>
            <span className="text-[#4a4640] dark:text-[#a8a59e]">
              of re-pricing accrues after overpass until earnings
            </span>
          </div>
        </div>
      </div>

      {/* Publication-Grade Pure-White Booktabs Regression Table */}
      <section className="bg-white border border-[#d6d3cb] dark:border-[#2a2a2e] rounded-md overflow-hidden text-[#0f172a]">
        <div className="px-6 py-4 border-b border-[#b08d57]/60 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[10px] font-sans font-bold tracking-[0.14em] uppercase text-[#9a7332]">
              MERIDIAN SPATIAL FINANCE &nbsp;·&nbsp; STATA ESTTAB SPECIFICATION
            </div>
            <h2 className="mt-1 text-base font-serif font-bold text-[#0f172a]">
              Table 1. Satellite Physical Shocks and Asset Re-Pricing (h = +20 Trading Days)
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              Generated via Stata <code className="font-mono">reghdfe</code> /{' '}
              <code className="font-mono">esttab</code>. Standard errors in parentheses. *** p&lt;0.01,
              ** p&lt;0.05, * p&lt;0.10.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyLatex}
            className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#d6d3cb] rounded bg-[#f9f8f4] hover:border-[#9f1d35] text-[#0f172a] transition-colors cursor-pointer"
          >
            {copiedLatex ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#0f766e]" />
                <span>Copied LaTeX</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-[#64748b]" />
                <span>Copy LaTeX (.tex)</span>
              </>
            )}
          </button>
        </div>

        <div className="overflow-x-auto px-2 pb-3">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b-2 border-[#0f172a] text-xs font-semibold text-[#0f172a]">
                <th className="py-3 px-4 w-64 font-serif">Independent Variable</th>
                {regressionTable.map((col) => (
                  <th key={col.id} className="py-3 px-4 text-right font-mono">
                    {col.title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="text-xs font-mono tabular-nums">
              <tr className="border-b border-[#e2e8f0]">
                <td className="py-3 px-4 font-sans font-medium text-[#0f172a]">
                  Shock<sub>i,t</sub> ({config.bufferKm.toFixed(1)} km buffer)
                </td>
                {regressionTable.map((col) => (
                  <td key={col.id} className="py-3 px-4 text-right">
                    <div className="font-semibold text-[#0f172a]">
                      {col.betaShock.toFixed(2)}
                      <span className="text-[#1d4e89]">{col.starsShock}</span>
                    </div>
                    <div className="text-[11px] text-[#64748b]">({col.seShock.toFixed(2)})</div>
                  </td>
                ))}
              </tr>

              <tr className="border-b border-[#94a3b8]">
                <td className="py-3 px-4 font-sans font-medium text-[#0f172a]">
                  Tail Indicator I(Shock &gt; u<sub>{config.gpdThresholdPercentile}</sub>)
                </td>
                {regressionTable.map((col) => (
                  <td key={col.id} className="py-3 px-4 text-right">
                    {col.betaTail !== null ? (
                      <>
                        <div className="font-semibold text-[#9f1d35]">
                          {col.betaTail.toFixed(2)}
                          <span>{col.starsTail}</span>
                        </div>
                        <div className="text-[11px] text-[#64748b]">
                          ({col.seTail?.toFixed(2)})
                        </div>
                      </>
                    ) : (
                      <span className="text-[#94a3b8]">—</span>
                    )}
                  </td>
                ))}
              </tr>

              <tr className="border-b border-[#e2e8f0] text-[#475569]">
                <td className="py-2 px-4 font-sans">
                  Firm &times; Year-Month FE (&alpha;<sub>i,m</sub>)
                </td>
                {regressionTable.map((col) => (
                  <td key={col.id} className="py-2 px-4 text-right font-sans">
                    {col.firmYmFe ? 'Yes' : 'No'}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-[#e2e8f0] text-[#475569]">
                <td className="py-2 px-4 font-sans">
                  Sector &times; Date FE (&delta;<sub>s,t</sub>)
                </td>
                {regressionTable.map((col) => (
                  <td key={col.id} className="py-2 px-4 text-right font-sans">
                    {col.sectorDateFe ? 'Yes' : 'No'}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-[#e2e8f0] text-[#475569]">
                <td className="py-2 px-4 font-sans">Standard Errors</td>
                {regressionTable.map((col) => (
                  <td key={col.id} className="py-2 px-4 text-right font-sans">
                    {col.seLabel}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-[#e2e8f0] text-[#475569]">
                <td className="py-2 px-4 font-sans">Firm-Week Observations (N)</td>
                {regressionTable.map((col) => (
                  <td key={col.id} className="py-2 px-4 text-right">
                    {col.nObs.toLocaleString()}
                  </td>
                ))}
              </tr>
              <tr className="border-b-2 border-[#0f172a] text-[#0f172a]">
                <td className="py-2.5 px-4 font-sans font-medium">Adjusted R&sup2;</td>
                {regressionTable.map((col) => (
                  <td key={col.id} className="py-2.5 px-4 text-right font-semibold">
                    {col.rSquared.toFixed(3)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Economic Significance: Weekly Long-Short Portfolio (R 4.5.2) */}
      {livePortfolio && livePortfolio.series.length > 0 && (
        <section className="bg-white dark:bg-[#171717] border border-[#d6d3cb] dark:border-[#2a2a2e] rounded-md p-5">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#d6d3cb] dark:border-[#2a2a2e]">
            <div>
              <div className="text-[10px] font-sans font-bold tracking-[0.14em] uppercase text-[#9a7332] dark:text-[#d4a853]">
                MERIDIAN SPATIAL FINANCE &nbsp;·&nbsp; R 4.5.2 ECONOMIC SIGNIFICANCE
              </div>
              <h2 className="mt-1 text-base font-serif font-bold text-[#0f172a] dark:text-[#f4f3ef]">
                Weekly Long–Short Climate-Shock Quintile Portfolio ({livePortfolio.n_weeks} Weeks)
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#a8a59e] mt-0.5">
                Equal-weighted weekly quintile spread shorting top-quintile physical shock firms and buying bottom-quintile controls.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 font-mono tabular-nums text-xs">
              <div>
                <div className="text-[11px] font-sans text-[#5a544c] dark:text-[#a8a59e]">FF5 Alpha (ann.)</div>
                <div className="font-semibold text-sm text-[#0f766e] dark:text-[#2dd4bf]">
                  {livePortfolio.ann_ff5_alpha_pct >= 0 ? '+' : ''}
                  {livePortfolio.ann_ff5_alpha_pct.toFixed(2)}% (t = {livePortfolio.alpha_t_stat.toFixed(2)})
                </div>
              </div>
              <div>
                <div className="text-[11px] font-sans text-[#5a544c] dark:text-[#a8a59e]">Gross Return</div>
                <div className="font-semibold text-sm text-[#0f172a] dark:text-[#f4f3ef]">
                  {livePortfolio.ann_gross_return_pct >= 0 ? '+' : ''}
                  {livePortfolio.ann_gross_return_pct.toFixed(2)}%/yr
                </div>
              </div>
              <div>
                <div className="text-[11px] font-sans text-[#5a544c] dark:text-[#a8a59e]">Net (10 bps Cost)</div>
                <div className="font-semibold text-sm text-[#9f1d35] dark:text-[#f87171]">
                  {livePortfolio.ann_net_10bps_pct.toFixed(2)}%/yr
                </div>
              </div>
              <div>
                <div className="text-[11px] font-sans text-[#5a544c] dark:text-[#a8a59e]">Sharpe (G / N)</div>
                <div className="font-semibold text-sm text-[#0f172a] dark:text-[#f4f3ef]">
                  {livePortfolio.sharpe_gross.toFixed(3)} / {livePortfolio.sharpe_net.toFixed(3)}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4">
            {(() => {
              const pts = livePortfolio.series;
              const vals = pts.flatMap((p) => [p.cum_alpha_pct, p.cum_gross_pct, p.cum_net_pct, 0]);
              const minV = Math.min(...vals);
              const maxV = Math.max(...vals);
              const w = 960;
              const h = 150;
              const pL = 46;
              const pR = 16;
              const pT = 14;
              const pB = 24;
              const xAt = (i: number) => pL + (i / Math.max(1, pts.length - 1)) * (w - pL - pR);
              const yAt = (v: number) => pT + ((maxV - v) / Math.max(1e-6, maxV - minV)) * (h - pT - pB);
              const pathFor = (fn: (p: (typeof pts)[number]) => number) =>
                pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(fn(p)).toFixed(1)}`).join(' ');

              return (
                <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-36 block bg-white rounded">
                  <line x1={pL} y1={yAt(0)} x2={w - pR} y2={yAt(0)} stroke="#cbd5e1" strokeWidth={0.9} strokeDasharray="3 3" />
                  <path d={pathFor((p) => p.cum_net_pct)} fill="none" stroke="#9f1d35" strokeWidth={1.5} strokeDasharray="4 3" />
                  <path d={pathFor((p) => p.cum_gross_pct)} fill="none" stroke="#1d4e89" strokeWidth={1.8} />
                  <path d={pathFor((p) => p.cum_alpha_pct)} fill="none" stroke="#0f766e" strokeWidth={2.1} />
                  <text x={pL - 6} y={yAt(maxV) + 4} textAnchor="end" fontSize={9} fontFamily="IBM Plex Mono, monospace" fill="#475569">
                    {maxV.toFixed(0)}%
                  </text>
                  <text x={pL - 6} y={yAt(minV) + 4} textAnchor="end" fontSize={9} fontFamily="IBM Plex Mono, monospace" fill="#475569">
                    {minV.toFixed(0)}%
                  </text>
                  <text x={pL} y={h - 6} fontSize={9} fontFamily="IBM Plex Mono, monospace" fill="#475569">
                    {pts[0].week}
                  </text>
                  <text x={w - pR} y={h - 6} textAnchor="end" fontSize={9} fontFamily="IBM Plex Mono, monospace" fill="#475569">
                    {pts[pts.length - 1].week} · Teal: FF5 Alpha · Blue: Gross · Red Dashed: Net (10 bps)
                  </text>
                </svg>
              );
            })()}
          </div>
        </section>
      )}

      {/* Three Referee Objections Defense Matrix */}
      <section className="no-print bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md p-5">
        <div className="mb-4">
          <h2 className="text-sm font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]">
            Three Referee Objections Pre-Empted in Identification
          </h2>
          <p className="text-xs text-[#5a544c] dark:text-[#a8a59e] mt-0.5">
            Toggle each econometric defense directly to observe its effect on pre-trends, sample size,
            and pricing drift above.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 divide-y md:divide-y-0 md:divide-x divide-[#cfc8bc] dark:divide-[#2a2a2e]">
          <div className="pt-2 md:pt-0 space-y-2.5">
            <div className="text-xs font-mono text-[#9a7332] dark:text-[#d4a853]">
              01. Corporate Insurance &amp; Hedging
            </div>
            <h3 className="text-sm font-semibold text-[#141414] dark:text-[#f4f3ef]">
              Uninsured Business-Interruption Isolation
            </h3>
            <p className="text-xs text-[#4a4640] dark:text-[#a8a59e] leading-relaxed">
              Physical damage may not move equity if indemnified. Isolating wet-bulb and grid
              productivity shocks captures operational losses rarely covered by property policies.
            </p>
            <button
              type="button"
              onClick={() =>
                onUpdateConfig({ businessInterruptionOnly: !config.businessInterruptionOnly })
              }
              className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer ${
                config.businessInterruptionOnly
                  ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white border-[#9f1d35] dark:border-[#c81e3a]'
                  : 'bg-[#f9f8f4] dark:bg-[#202023] text-[#141414] dark:text-[#f4f3ef] border-[#cfc8bc] dark:border-[#2e2e33] hover:border-[#9f1d35]'
              }`}
            >
              {config.businessInterruptionOnly ? 'Active: BI Shocks Only' : 'Apply BI Filter'}
            </button>
          </div>

          <div className="pt-4 md:pt-0 md:pl-6 space-y-2.5">
            <div className="text-xs font-mono text-[#9a7332] dark:text-[#d4a853]">
              02. Ownership Data Lag
            </div>
            <h3 className="text-sm font-semibold text-[#141414] dark:text-[#f4f3ef]">
              Time-Stamped Unchanged Ownership Window
            </h3>
            <p className="text-xs text-[#4a4640] dark:text-[#a8a59e] leading-relaxed">
              Corporations buy and divest industrial plants. Restricting the sample to facilities with
              verified static ownership eliminates look-ahead bias in portfolio weights w<sub>a,i</sub>.
            </p>
            <button
              type="button"
              onClick={() =>
                onUpdateConfig({ strictUnchangedOwnership: !config.strictUnchangedOwnership })
              }
              className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer ${
                config.strictUnchangedOwnership
                  ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white border-[#9f1d35] dark:border-[#c81e3a]'
                  : 'bg-[#f9f8f4] dark:bg-[#202023] text-[#141414] dark:text-[#f4f3ef] border-[#cfc8bc] dark:border-[#2e2e33] hover:border-[#9f1d35]'
              }`}
            >
              {config.strictUnchangedOwnership
                ? 'Active: Static Ownership'
                : 'Enforce Static Ownership'}
            </button>
          </div>

          <div className="pt-4 md:pt-0 md:pl-6 space-y-2.5">
            <div className="text-xs font-mono text-[#9a7332] dark:text-[#d4a853]">
              03. Market Anticipation
            </div>
            <h3 className="text-sm font-semibold text-[#141414] dark:text-[#f4f3ef]">
              Unforecastable Shocks &amp; Pre-Trend Check
            </h3>
            <p className="text-xs text-[#4a4640] dark:text-[#a8a59e] leading-relaxed">
              Forecastable cyclones leak into prices 5 days early (h &lt; 0). Separating flash floods
              and sudden heat domes verifies clean parallel pre-trends before satellite overpass.
            </p>
            <button
              type="button"
              onClick={() =>
                onUpdateConfig({
                  anticipationFilter:
                    config.anticipationFilter === 'unforecastable' ? 'all' : 'unforecastable',
                })
              }
              className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer ${
                config.anticipationFilter === 'unforecastable'
                  ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white border-[#9f1d35] dark:border-[#c81e3a]'
                  : 'bg-[#f9f8f4] dark:bg-[#202023] text-[#141414] dark:text-[#f4f3ef] border-[#cfc8bc] dark:border-[#2e2e33] hover:border-[#9f1d35]'
              }`}
            >
              {config.anticipationFilter === 'unforecastable'
                ? 'Active: Unforecastable Only'
                : 'Restrict to Unforecastable'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};

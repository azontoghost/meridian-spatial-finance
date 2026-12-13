import React, { useMemo, useRef } from 'react';
import { HAZARD_METADATA, WorkbenchConfig } from '../data/spatialDataset';
import { FirmPortfolioAggregation, GpdFitResult } from '../utils/econometrics';
import { EDITORIAL } from '../utils/editorialSystem';
import {
  EditorialFigureFrame,
  EditorialSvgFooter,
  EditorialSvgHeader,
} from './EditorialPlate';

interface TailRiskViewProps {
  config: WorkbenchConfig;
  onUpdateConfig: (patch: Partial<WorkbenchConfig>) => void;
  gpd: GpdFitResult;
  firms: FirmPortfolioAggregation[];
  moransI: number;
  moransPValue: number;
  spatialLinkCount: number;
  selectedFirmId: string;
  onSelectFirmId: (id: string) => void;
  onNavigateEconometrics: () => void;
}

const EVT_W = 1040;
const EVT_H = 490;

export const TailRiskView: React.FC<TailRiskViewProps> = ({
  config,
  onUpdateConfig,
  gpd,
  firms,
  moransI,
  moransPValue,
  spatialLinkCount,
  selectedFirmId,
  onSelectFirmId,
  onNavigateEconometrics,
}) => {
  const evtSvgRef = useRef<SVGSVGElement | null>(null);

  const selectedFirm = useMemo(
    () => firms.find((f) => f.parent.id === selectedFirmId) ?? firms[0] ?? null,
    [firms, selectedFirmId]
  );

  // Panel A geometry (Empirical Shock Density + GPD Fit)
  const aLeft = 64;
  const aRight = 602;
  const aTop = 148;
  const aBottom = 414;
  const aMinX = -2.5;
  const aMaxX = 5.5;
  const aMaxY =
    Math.max(0.42, ...gpd.histogramBins.map((b) => Math.max(b.density, b.gpdDensity ?? 0))) * 1.14;
  const aX = (x: number) => aLeft + ((x - aMinX) / (aMaxX - aMinX)) * (aRight - aLeft);
  const aY = (y: number) => aTop + ((aMaxY - y) / aMaxY) * (aBottom - aTop);
  const aBarW = (aRight - aLeft) / gpd.histogramBins.length - 1.8;

  const gpdCurveD = gpd.histogramBins
    .filter((b) => b.gpdDensity !== null)
    .map((b, i) => `${i === 0 ? 'M' : 'L'} ${aX(b.xMid).toFixed(1)} ${aY(b.gpdDensity!).toFixed(1)}`)
    .join(' ');

  // Panel B geometry (GPD Q-Q Calibration Diagnostic)
  const bLeft = 682;
  const bRight = 996;
  const bTop = 148;
  const bBottom = 414;
  const qqMin = Math.max(1.4, gpd.thresholdU - 0.1);
  const qqMax =
    Math.max(qqMin + 1.5, ...gpd.qqPoints.map((p) => Math.max(p.theoretical, p.empirical))) + 0.25;
  const bX = (v: number) => bLeft + ((v - qqMin) / (qqMax - qqMin)) * (bRight - bLeft);
  const bY = (v: number) => bTop + ((qqMax - v) / (qqMax - qqMin)) * (bBottom - bTop);
  const qqTicks = [0, 0.33, 0.66, 1].map((t) => qqMin + (qqMax - qqMin) * t);

  const threshX = aX(gpd.thresholdU);

  return (
    <div className="space-y-6">
      {/* Header & R Stage Calibration Bar */}
      <section className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md p-5">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-2xl">
            <div className="text-xs font-mono text-[#9a7332] dark:text-[#d4a853]">
              Stage 03 · R (arrow, sf, spdep, extRemes) · firm_panel_weekly.parquet
            </div>
            <h1 className="mt-1 text-xl font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]">
              Portfolio Exposure Aggregation &amp; Generalized Pareto Tail Risk
            </h1>
            <p className="mt-1.5 text-sm text-[#4a4640] dark:text-[#a8a59e] leading-relaxed">
              Aggregates asset-level {HAZARD_METADATA[config.hazardFeed].shortLabel} z-scores up to
              parent corporations via ownership-weighted capacity shares and fits a Peaks-Over-Threshold
              Generalized Pareto Distribution (GPD) to isolate extreme non-linear physical tail shocks.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-5 bg-[#f9f8f4] dark:bg-[#202023] border border-[#cfc8bc] dark:border-[#2e2e33] rounded px-4 py-3">
            <div className="min-w-[190px]">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="gpd-pct-slider"
                  className="font-medium text-[#4a4640] dark:text-[#c7c4bc]"
                >
                  POT Threshold Percentile
                </label>
                <span className="font-mono font-semibold tabular-nums text-[#9f1d35] dark:text-[#f87171]">
                  {config.gpdThresholdPercentile.toFixed(1)}th
                </span>
              </div>
              <input
                id="gpd-pct-slider"
                type="range"
                min={90}
                max={99.5}
                step={0.5}
                value={config.gpdThresholdPercentile}
                onChange={(e) =>
                  onUpdateConfig({ gpdThresholdPercentile: Number(e.target.value) })
                }
                className="mt-2 w-full accent-[#9f1d35] dark:accent-[#dc2626] cursor-pointer"
              />
              <div className="mt-0.5 flex justify-between text-[11px] font-mono text-[#6b655c] dark:text-[#807d77]">
                <span>90th</span>
                <span>95th</span>
                <span>99.5th</span>
              </div>
            </div>

            <div className="min-w-[210px] sm:border-l sm:border-[#cfc8bc] dark:sm:border-[#2e2e33] sm:pl-5">
              <div className="flex items-center justify-between gap-3 text-xs">
                <label
                  htmlFor="spdep-slider"
                  className="font-medium text-[#4a4640] dark:text-[#c7c4bc]"
                >
                  Spatial Matrix W Cutoff
                </label>
                <span className="font-mono font-semibold tabular-nums text-[#141414] dark:text-[#f4f3ef]">
                  {config.spatialCutoffKm} km
                </span>
              </div>
              <input
                id="spdep-slider"
                type="range"
                min={50}
                max={500}
                step={25}
                value={config.spatialCutoffKm}
                onChange={(e) => onUpdateConfig({ spatialCutoffKm: Number(e.target.value) })}
                className="mt-2 w-full accent-[#9f1d35] dark:accent-[#dc2626] cursor-pointer"
              />
              <div className="mt-0.5 flex justify-between text-[11px] font-mono text-[#6b655c] dark:text-[#807d77]">
                <span>50 km</span>
                <span>500 km</span>
              </div>
            </div>
          </div>
        </div>

        {/* EVT Fitted Parameter Strip */}
        <div className="mt-5 pt-4 border-t border-[#cfc8bc] dark:border-[#2a2a2e] grid grid-cols-2 sm:grid-cols-5 gap-6">
          <div>
            <div className="text-xs text-[#5a544c] dark:text-[#a8a59e]">Threshold Cutoff (u)</div>
            <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-[#9f1d35] dark:text-[#f87171]">
              {gpd.thresholdU.toFixed(2)}{' '}
              <span className="text-xs font-normal text-[#5a544c] dark:text-[#8f8c86]">σ</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-[#5a544c] dark:text-[#a8a59e]">GPD Shape (ξ)</div>
            <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-[#141414] dark:text-[#f4f3ef]">
              +{gpd.xiShape.toFixed(3)}
            </div>
            <div className="text-[11px] text-[#5a544c] dark:text-[#8f8c86]">
              Heavy Fréchet tail (ξ &gt; 0)
            </div>
          </div>
          <div>
            <div className="text-xs text-[#5a544c] dark:text-[#a8a59e]">GPD Scale (σ̂)</div>
            <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-[#141414] dark:text-[#f4f3ef]">
              {gpd.sigmaScale.toFixed(3)}
            </div>
            <div className="text-[11px] text-[#5a544c] dark:text-[#8f8c86] font-mono tabular-nums">
              {gpd.exceedanceCount} exceedances ({gpd.exceedanceRatePct}%)
            </div>
          </div>
          <div>
            <div className="text-xs text-[#5a544c] dark:text-[#a8a59e]">
              Expected Shortfall (99.5%)
            </div>
            <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-[#141414] dark:text-[#f4f3ef]">
              {gpd.expectedShortfall995.toFixed(2)}{' '}
              <span className="text-xs font-normal text-[#5a544c] dark:text-[#8f8c86]">σ</span>
            </div>
            <div className="text-[11px] text-[#5a544c] dark:text-[#8f8c86]">
              Conditional tail severity
            </div>
          </div>
          <div>
            <div className="text-xs text-[#5a544c] dark:text-[#a8a59e]">
              Moran&apos;s I (spdep W)
            </div>
            <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-[#141414] dark:text-[#f4f3ef]">
              {moransI.toFixed(3)}
            </div>
            <div className="text-[11px] text-[#5a544c] dark:text-[#8f8c86] font-mono tabular-nums">
              p = {moransPValue.toFixed(3)} · {spatialLinkCount} pairs
            </div>
          </div>
        </div>
      </section>

      {/* Unified Two-Panel White-Background Editorial Figure Plate (300 DPI Exportable) */}
      <EditorialFigureFrame
        svgRef={evtSvgRef}
        exportFilename={`meridian_evt_gpd_${config.gpdThresholdPercentile}pct`}
        toolbarLeft={
          <span className="text-xs font-mono text-[#5a544c] dark:text-[#a8a59e]">
            Figure 2 · Two-Panel Extreme Value Theory Monograph Plate (u = {gpd.thresholdU.toFixed(2)}σ)
          </span>
        }
      >
        <svg
          ref={evtSvgRef}
          viewBox={`0 0 ${EVT_W} ${EVT_H}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Generalized Pareto Distribution upper tail density and QQ calibration figure"
        >
          {/* Pure white figure canvas */}
          <rect x={0} y={0} width={EVT_W} height={EVT_H} fill={EDITORIAL.canvas} />

          <EditorialSvgHeader
            width={EVT_W}
            kicker={`MERIDIAN SPATIAL FINANCE  ·  EXTREME VALUE THEORY (${config.gpdThresholdPercentile}TH PCT)`}
            title="Non-Linear Physical Tail Risk Calibration via Generalized Pareto Exceedances"
            subtitle={`Peaks-over-threshold MLE fit (N = ${gpd.totalObservations.toLocaleString()} firm-weeks; ξ = +${gpd.xiShape.toFixed(3)}, σ̂ = ${gpd.sigmaScale.toFixed(3)}) isolating severe climate tail realizations.`}
          />

          {/* Unified Top-Center Horizontal Legend Box */}
          <g transform="translate(274, 92)">
            <rect
              x={0}
              y={0}
              width={492}
              height={24}
              rx={2.5}
              fill={EDITORIAL.canvas}
              stroke={EDITORIAL.alabasterBorder}
              strokeWidth={0.85}
            />
            <rect x={14} y={7} width={11} height={10} fill="#e5cca3" stroke="#b08d57" strokeWidth={0.7} />
            <text x={30} y={15.5} fontSize={9.5} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.obsidian}>
              Core Distribution
            </text>

            <rect x={136} y={7} width={11} height={10} fill="#d99252" fillOpacity={0.35} stroke={EDITORIAL.imperialClaret} strokeWidth={0.9} />
            <text x={152} y={15.5} fontSize={9.5} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.obsidian}>
              Tail Exceedances (&gt;u)
            </text>

            <line x1={276} y1={12} x2={296} y2={12} stroke={EDITORIAL.prussianBlue} strokeWidth={2.2} />
            <text x={302} y={15.5} fontSize={9.5} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.obsidian}>
              Fitted GPD Density
            </text>

            <circle cx={412} cy={12} r={3.5} fill="#ffffff" stroke={EDITORIAL.imperialClaret} strokeWidth={1.6} />
            <text x={422} y={15.5} fontSize={9.5} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.obsidian}>
              Q–Q Quantiles
            </text>
          </g>

          {/* Panel A Title */}
          <text
            x={aLeft}
            y={136}
            fill={EDITORIAL.obsidian}
            fontFamily={EDITORIAL.fontSerif}
            fontWeight={700}
            fontSize={12.5}
          >
            A. Empirical Shock Density &amp; GPD Upper Tail Fit
          </text>

          {/* Panel A Gridlines & Axes */}
          {[0, 0.1, 0.2, 0.3, 0.4].map((tick) => {
            if (tick > aMaxY) return null;
            const y = aY(tick);
            return (
              <g key={tick}>
                <line x1={aLeft} y1={y} x2={aRight} y2={y} stroke={EDITORIAL.gridSlate} strokeWidth={0.7} />
                <text
                  x={aLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  fontSize={9.5}
                  fontFamily={EDITORIAL.fontMono}
                  fill={EDITORIAL.footerSlate}
                >
                  {tick.toFixed(1)}
                </text>
              </g>
            );
          })}

          {/* Panel A Histogram Bars */}
          {gpd.histogramBins.map((bin, idx) => {
            const bx = aX(bin.xMid) - aBarW / 2;
            const by = aY(bin.density);
            const bh = Math.max(0, aBottom - by);
            return (
              <rect
                key={idx}
                x={bx}
                y={by}
                width={Math.max(2, aBarW)}
                height={bh}
                fill={bin.isTail ? '#b5383c' : '#e5cca3'}
                fillOpacity={bin.isTail ? 0.34 : 0.62}
                stroke={bin.isTail ? EDITORIAL.imperialClaret : EDITORIAL.dividerGold}
                strokeWidth={0.7}
              />
            );
          })}

          {/* Panel A GPD Curve */}
          {gpdCurveD && (
            <path d={gpdCurveD} fill="none" stroke={EDITORIAL.prussianBlue} strokeWidth={2.3} />
          )}

          {/* Threshold Vertical Line u */}
          <line
            x1={threshX}
            y1={aTop}
            x2={threshX}
            y2={aBottom}
            stroke={EDITORIAL.imperialClaret}
            strokeWidth={1.3}
            strokeDasharray="4 3"
          />

          {/* White-bordered Editorial Callout Pill in Open Plot Whitespace */}
          <g>
            <line
              x1={threshX}
              y1={aTop + 34}
              x2={Math.min(aRight - 148, threshX + 22)}
              y2={aTop + 34}
              stroke={EDITORIAL.dividerGold}
              strokeWidth={1}
            />
            <rect
              x={Math.min(aRight - 148, threshX + 22)}
              y={aTop + 14}
              width={142}
              height={46}
              rx={3}
              fill={EDITORIAL.canvas}
              stroke={EDITORIAL.dividerGold}
              strokeWidth={1}
            />
            <text
              x={Math.min(aRight - 148, threshX + 22) + 8}
              y={aTop + 31}
              fontSize={9.5}
              fontFamily={EDITORIAL.fontMono}
              fontWeight={600}
              fill={EDITORIAL.imperialClaret}
            >
              u = {gpd.thresholdU.toFixed(2)}σ ({gpd.percentile}th)
            </text>
            <text
              x={Math.min(aRight - 148, threshX + 22) + 8}
              y={aTop + 47}
              fontSize={9}
              fontFamily={EDITORIAL.fontMono}
              fill={EDITORIAL.obsidian}
            >
              ES₉₉.₅ = {gpd.expectedShortfall995.toFixed(2)}σ
            </text>
          </g>

          {/* Panel A Left & Bottom Spines Only */}
          <line x1={aLeft} y1={aTop} x2={aLeft} y2={aBottom} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />
          <line x1={aLeft} y1={aBottom} x2={aRight} y2={aBottom} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />

          {[-2, -1, 0, 1, 2, 3, 4, 5].map((tick) => (
            <text
              key={tick}
              x={aX(tick)}
              y={aBottom + 16}
              textAnchor="middle"
              fontSize={9.5}
              fontFamily={EDITORIAL.fontMono}
              fill={EDITORIAL.footerSlate}
            >
              {tick > 0 ? `+${tick}σ` : `${tick}σ`}
            </text>
          ))}
          <text
            x={(aLeft + aRight) / 2}
            y={aBottom + 34}
            textAnchor="middle"
            fontSize={10}
            fontFamily={EDITORIAL.fontSans}
            fill={EDITORIAL.subtitleSlate}
          >
            Portfolio-Weighted Standardized Physical Shock (Z-Score)
          </text>

          {/* Panel B Title */}
          <text
            x={bLeft}
            y={136}
            fill={EDITORIAL.obsidian}
            fontFamily={EDITORIAL.fontSerif}
            fontWeight={700}
            fontSize={12.5}
          >
            B. Generalized Pareto Q–Q Calibration
          </text>

          {/* Panel B Gridlines */}
          {qqTicks.map((t, i) => (
            <g key={i}>
              <line x1={bLeft} y1={bY(t)} x2={bRight} y2={bY(t)} stroke={EDITORIAL.gridSlate} strokeWidth={0.7} />
              <line x1={bX(t)} y1={bTop} x2={bX(t)} y2={bBottom} stroke={EDITORIAL.gridSlate} strokeWidth={0.7} />
              <text
                x={bLeft - 8}
                y={bY(t) + 3}
                textAnchor="end"
                fontSize={9.5}
                fontFamily={EDITORIAL.fontMono}
                fill={EDITORIAL.footerSlate}
              >
                {t.toFixed(1)}
              </text>
              <text
                x={bX(t)}
                y={bBottom + 16}
                textAnchor="middle"
                fontSize={9.5}
                fontFamily={EDITORIAL.fontMono}
                fill={EDITORIAL.footerSlate}
              >
                {t.toFixed(1)}
              </text>
            </g>
          ))}

          {/* 45-Degree Reference Calibration Line */}
          <line
            x1={bX(qqMin)}
            y1={bY(qqMin)}
            x2={bX(qqMax)}
            y2={bY(qqMax)}
            stroke={EDITORIAL.emeraldTeal}
            strokeWidth={1.3}
            strokeDasharray="4 3"
          />

          {/* White-Centered Q-Q Line Markers */}
          {gpd.qqPoints.map((pt, idx) => (
            <circle
              key={idx}
              cx={bX(pt.theoretical)}
              cy={bY(pt.empirical)}
              r={3.8}
              fill="#ffffff"
              stroke={EDITORIAL.imperialClaret}
              strokeWidth={1.6}
            />
          ))}

          {/* Panel B Left & Bottom Spines Only */}
          <line x1={bLeft} y1={bTop} x2={bLeft} y2={bBottom} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />
          <line x1={bLeft} y1={bBottom} x2={bRight} y2={bBottom} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />

          <text
            x={(bLeft + bRight) / 2}
            y={bBottom + 34}
            textAnchor="middle"
            fontSize={10}
            fontFamily={EDITORIAL.fontSans}
            fill={EDITORIAL.subtitleSlate}
          >
            Theoretical GPD Quantile (σ)
          </text>

          <EditorialSvgFooter
            width={EVT_W}
            height={EVT_H}
            source="Source: Meridian Spatial Panel (firm_panel_weekly.parquet) via R extRemes & spdep."
            methodology={`Method: Peaks-Over-Threshold MLE · Spatial Moran's I = ${moransI.toFixed(3)} (p = ${moransPValue.toFixed(3)}) · 300 DPI`}
          />
        </svg>
      </EditorialFigureFrame>

      {/* Ownership-Weighted Portfolio Shock Aggregation Explorer */}
      <section className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#cfc8bc] dark:border-[#2a2a2e]">
          <div>
            <h2 className="text-sm font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]">
              Ownership-Weighted Portfolio Shock Aggregation
            </h2>
            <div className="mt-1 text-xs font-mono text-[#5a544c] dark:text-[#a8a59e]">
              Shock<sub>i,t</sub> = &Sigma;<sub>a &isin; i</sub> w<sub>a,i</sub> &middot; Z
              <sub>a,t</sub> &nbsp;|&nbsp; Tail Indicator: I(Shock<sub>i,t</sub> &gt;{' '}
              {gpd.thresholdU.toFixed(2)})
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="firm-select"
              className="text-xs font-medium text-[#5a544c] dark:text-[#a8a59e]"
            >
              Inspect Parent Firm:
            </label>
            <select
              id="firm-select"
              value={selectedFirm?.parent.id ?? ''}
              onChange={(e) => onSelectFirmId(e.target.value)}
              className="text-xs font-medium bg-[#f9f8f4] dark:bg-[#0f0f0f] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded px-3 py-1.5 text-[#141414] dark:text-[#f4f3ef] focus:outline-none focus:border-[#9f1d35] dark:focus:border-[#dc2626] cursor-pointer"
            >
              {firms.map((f) => (
                <option key={f.parent.id} value={f.parent.id}>
                  {f.parent.name} ({f.parent.ticker})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-6">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#cfc8bc] dark:border-[#2a2a2e] bg-[#ebe6de] dark:bg-[#141416] text-[11px] font-semibold text-[#5a544c] dark:text-[#a8a59e]">
                  <th className="py-2 px-3">Parent Firm</th>
                  <th className="py-2 px-3 text-right">Assets</th>
                  <th className="py-2 px-3 text-right">Shock_i,t</th>
                  <th className="py-2 px-3 text-right">Spatial Lag (W·Z)</th>
                  <th className="py-2 px-3 text-right">Tail Flag</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ded8cd] dark:divide-[#242428] text-xs">
                {firms.map((f) => {
                  const active = selectedFirm?.parent.id === f.parent.id;
                  return (
                    <tr
                      key={f.parent.id}
                      onClick={() => onSelectFirmId(f.parent.id)}
                      className={`cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#9f1d35]/10 dark:bg-[#c81e3a]/15'
                          : 'hover:bg-[#ebe6de]/70 dark:hover:bg-[#1f1f23]'
                      }`}
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-[#141414] dark:text-[#f4f3ef]">
                          {f.parent.name}
                        </div>
                        <div className="text-[11px] font-mono text-[#5a544c] dark:text-[#8f8c86]">
                          {f.parent.ticker} · {f.parent.sector}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#4a4640] dark:text-[#c7c4bc]">
                        {f.activeAssets.length}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono font-semibold tabular-nums ${
                          f.isTailShock
                            ? 'text-[#9f1d35] dark:text-[#f87171]'
                            : 'text-[#141414] dark:text-[#f4f3ef]'
                        }`}
                      >
                        +{f.portfolioShock.toFixed(2)} σ
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5a544c] dark:text-[#a8a59e]">
                        +{f.spatialLagShock.toFixed(2)} σ
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[11px]">
                        {f.isTailShock ? (
                          <span className="font-semibold text-[#9f1d35] dark:text-[#f87171]">
                            1 (Tail)
                          </span>
                        ) : (
                          <span className="text-[#6b655c] dark:text-[#807d77]">0 (Core)</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {selectedFirm && (
            <div className="bg-[#f9f8f4] dark:bg-[#202023] border border-[#d6d3cb] dark:border-[#2e2e33] rounded p-4 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs text-[#5a544c] dark:text-[#a8a59e]">
                    Asset Decomposition
                  </div>
                  <div className="text-sm font-serif font-semibold text-[#141414] dark:text-[#f4f3ef] mt-0.5">
                    {selectedFirm.parent.name} ({selectedFirm.parent.isin})
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-[#5a544c] dark:text-[#a8a59e]">Firm Shock_i,t</div>
                  <div
                    className={`text-lg font-mono font-semibold tabular-nums ${
                      selectedFirm.isTailShock
                        ? 'text-[#9f1d35] dark:text-[#f87171]'
                        : 'text-[#141414] dark:text-[#f4f3ef]'
                    }`}
                  >
                    +{selectedFirm.portfolioShock.toFixed(2)} σ
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                {selectedFirm.activeAssets.map((a) => {
                  const pctBar = Math.min(
                    100,
                    (a.weightedShockContribution / Math.max(0.1, selectedFirm.portfolioShock)) * 100
                  );
                  return (
                    <div key={a.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#141414] dark:text-[#e4e2dc] truncate pr-2">
                          {a.name}
                        </span>
                        <span className="font-mono tabular-nums text-[#4a4640] dark:text-[#c7c4bc] whitespace-nowrap">
                          {(a.portfolioWeight * 100).toFixed(1)}% × {a.adjustedZScore.toFixed(2)}σ ={' '}
                          <strong className="text-[#141414] dark:text-[#f4f3ef]">
                            +{a.weightedShockContribution.toFixed(2)}
                          </strong>
                        </span>
                      </div>
                      <div className="h-2 bg-[#e8e3dc] dark:bg-[#121214] rounded-xs overflow-hidden">
                        <div
                          className="h-full"
                          style={{
                            width: `${pctBar}%`,
                            backgroundColor: a.isTailShock
                              ? EDITORIAL.imperialClaret
                              : EDITORIAL.prussianBlue,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-[#d6d3cb] dark:border-[#2e2e33] flex flex-wrap items-center justify-between gap-2 text-xs text-[#5a544c] dark:text-[#a8a59e]">
                <div>
                  <span>Owned Capacity: </span>
                  <span className="font-mono tabular-nums text-[#141414] dark:text-[#f4f3ef] font-medium">
                    {selectedFirm.totalOwnedCapacity.toLocaleString()} {selectedFirm.capacityUnit}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onNavigateEconometrics}
                  className="text-xs font-medium text-[#9f1d35] dark:text-[#f87171] hover:underline underline-offset-2 cursor-pointer"
                >
                  Overlay {selectedFirm.parent.ticker} in Event Study →
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

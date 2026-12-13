import React, { useMemo, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import {
  GREENWASHING_RECORDS,
  SOVEREIGN_PROFILES,
  STRUCTURAL_PANEL_DATA,
  SUPPLY_CHAIN_EDGES,
  SUPPLY_CHAIN_NODES,
} from '../data/spatialDataset';
import { EDITORIAL } from '../utils/editorialSystem';
import {
  EditorialFigureFrame,
  EditorialSvgFooter,
  EditorialSvgHeader,
} from './EditorialPlate';

interface FrontierModelsViewProps {
  onLaunchSpatialLab: () => void;
}

type FrontierTab = 'sovereign' | 'greenwashing' | 'gnn' | 'structural';

export const FrontierModelsView: React.FC<FrontierModelsViewProps> = ({
  onLaunchSpatialLab,
}) => {
  const [activeModel, setActiveModel] = useState<FrontierTab>('sovereign');
  const sovSvgRef = useRef<SVGSVGElement | null>(null);
  const gwSvgRef = useRef<SVGSVGElement | null>(null);
  const gnnSvgRef = useRef<SVGSVGElement | null>(null);
  const structSvgRef = useRef<SVGSVGElement | null>(null);

  // Pillar 02 state
  const [selectedIso, setSelectedIso] = useState<string>('BRA');
  const [droughtSeverity, setDroughtSeverity] = useState<number>(2.8);
  const [carbonFuelShock, setCarbonFuelShock] = useState<number>(45);

  // Pillar 03 state
  const [selectedGwTicker, setSelectedGwTicker] = useState<string>(GREENWASHING_RECORDS[0].ticker);

  // Pillar 04 state
  const [shockedNodeId, setShockedNodeId] = useState<string>('t3-ore');
  const [cbamPriceEur, setCbamPriceEur] = useState<number>(95);

  // Pillar 05 state
  const [economyRegime, setEconomyRegime] = useState<'Fossil-Dependent' | 'Agrarian / Emerging'>(
    'Agrarian / Emerging'
  );

  // Compute compound sovereign cascades across all 5 emerging sovereigns for the multi-bar comparison plate
  const allSovereignResults = useMemo(() => {
    return SOVEREIGN_PROFILES.map((s) => {
      const hydroDropPct = Math.min(
        58,
        Number((droughtSeverity * 7.2 * (s.hydroPowerSharePct / 60)).toFixed(1))
      );
      const fossilImportSpikeGdpPct = Number(
        ((hydroDropPct / 10) * s.fossilImportElasticity * (1 + carbonFuelShock / 100)).toFixed(2)
      );
      const debtVulnerability = s.debtToGdpPct / 70;
      const fxBufferFactor = Math.max(0.7, 8 / s.fxReserveMonths);
      const linearSpreadBps = Math.round(fossilImportSpikeGdpPct * 38);
      const compoundSpreadBps = Math.round(
        Math.pow(fossilImportSpikeGdpPct, 1.38) * 34 * debtVulnerability * fxBufferFactor
      );
      const finalSpreadBps = s.baselineSpreadBps + compoundSpreadBps;
      const distressProbPct = Math.min(
        92,
        Number((100 / (1 + Math.exp(-(finalSpreadBps - 680) / 140))).toFixed(1))
      );
      return {
        ...s,
        hydroDropPct,
        fossilImportSpikeGdpPct,
        linearSpreadBps,
        compoundSpreadBps,
        finalSpreadBps,
        distressProbPct,
      };
    });
  }, [droughtSeverity, carbonFuelShock]);

  const activeSovereign =
    allSovereignResults.find((s) => s.iso3 === selectedIso) ?? allSovereignResults[0];

  // Pillar 04 GNN propagation
  const gnnNodeImpacts = useMemo(() => {
    const impactMap = new Map<string, number>();
    const origin = SUPPLY_CHAIN_NODES.find((n) => n.id === shockedNodeId)!;
    const originImpact = Number((18 + (origin.cbamExposure * cbamPriceEur) / 190).toFixed(1));
    impactMap.set(origin.id, originImpact);

    for (let step = 0; step < 3; step++) {
      for (const edge of SUPPLY_CHAIN_EDGES) {
        const srcImpact = impactMap.get(edge.from) ?? 0;
        if (srcImpact > 0) {
          const targetNode = SUPPLY_CHAIN_NODES.find((n) => n.id === edge.to)!;
          const propagated =
            srcImpact * edge.tradeFlowWeight * (0.92 + targetNode.cbamExposure / 600);
          impactMap.set(edge.to, Number(((impactMap.get(edge.to) ?? 0) + propagated).toFixed(1)));
        }
      }
    }
    return impactMap;
  }, [shockedNodeId, cbamPriceEur]);

  const selectedGw =
    GREENWASHING_RECORDS.find((g) => g.ticker === selectedGwTicker) ?? GREENWASHING_RECORDS[0];

  const structuralRows = STRUCTURAL_PANEL_DATA.filter((r) => r.economyType === economyRegime);
  const adaptRow = structuralRows.find((r) => r.financeChannel === 'Adaptation Finance')!;
  const mitigRow = structuralRows.find((r) => r.financeChannel === 'Mitigation Finance')!;

  return (
    <div className="space-y-6">
      {/* Research Agenda Overview */}
      <section className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="text-xs font-mono text-[#9a7332] dark:text-[#d4a853]">
              Climate Finance Research Frontier · Five Novel Empirical Frameworks
            </div>
            <h1 className="mt-1 text-xl font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]">
              Beyond Backward-Looking Averages: Physical Data, Contagion &amp; Causal Inference
            </h1>
            <p className="mt-1.5 text-sm text-[#4a4640] dark:text-[#a8a59e] leading-relaxed">
              Traditional financial econometrics relies on stationary historical averages, whereas
              climate physics generates non-linear, forward-looking tail shocks. Explore interactive
              300 DPI monograph plates for the four companion research pillars alongside the primary
              Spatial Finance satellite workbench.
            </p>
          </div>
          <button
            type="button"
            onClick={onLaunchSpatialLab}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#9f1d35] dark:bg-[#c81e3a] rounded hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Open Pillar 01: Spatial Lab</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Model Selector Tabs */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {(
            [
              {
                id: 'sovereign',
                index: '02',
                title: 'Compound Sovereign Debt',
                sub: 'EVT + Balance Sheet Cascade',
              },
              {
                id: 'greenwashing',
                index: '03',
                title: 'LLM Greenwashing Index',
                sub: 'Talk-Action Gap vs. Alpha',
              },
              {
                id: 'gnn',
                index: '04',
                title: 'Supply-Chain GNN Contagion',
                sub: 'Tier-3 to OEM CDS Propagation',
              },
              {
                id: 'structural',
                index: '05',
                title: 'Structural Transformation',
                sub: 'Adaptation vs. Mitigation Panel',
              },
            ] as { id: FrontierTab; index: string; title: string; sub: string }[]
          ).map((tab) => {
            const active = activeModel === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveModel(tab.id)}
                className={`text-left p-3.5 rounded border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white border-[#9f1d35] dark:border-[#c81e3a]'
                    : 'bg-[#f9f8f4] dark:bg-[#202023] text-[#141414] dark:text-[#e4e2dc] border-[#cfc8bc] dark:border-[#2e2e33] hover:border-[#9f1d35] dark:hover:border-[#dc2626]'
                }`}
              >
                <div className={`text-[11px] font-mono ${active ? 'text-white/80' : 'text-[#5a544c] dark:text-[#8f8c86]'}`}>
                  Pillar {tab.index}
                </div>
                <div className="mt-1 text-sm font-serif font-semibold">{tab.title}</div>
                <div className={`mt-0.5 text-xs ${active ? 'text-white/80' : 'text-[#5a544c] dark:text-[#8f8c86]'}`}>
                  {tab.sub}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* PILLAR 02: COMPOUND SOVEREIGN DEBT */}
      {activeModel === 'sovereign' && (
        <div className="grid grid-cols-1 lg:grid-cols-[310px_1fr] gap-6 items-start">
          <aside className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md p-5 space-y-5">
            <div>
              <div className="text-xs font-mono text-[#9a7332] dark:text-[#d4a853]">
                Pillar 02 Calibration
              </div>
              <h2 className="mt-1 text-base font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]">
                Compound Shock Parameters
              </h2>
            </div>

            <div>
              <div className="text-xs font-medium text-[#4a4640] dark:text-[#c7c4bc] mb-1.5">
                Focus Sovereign Issuer
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {SOVEREIGN_PROFILES.map((s) => (
                  <button
                    key={s.iso3}
                    type="button"
                    onClick={() => setSelectedIso(s.iso3)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer ${
                      selectedIso === s.iso3
                        ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white border-[#9f1d35] dark:border-[#c81e3a]'
                        : 'bg-[#f9f8f4] dark:bg-[#202023] text-[#141414] dark:text-[#e4e2dc] border-[#cfc8bc] dark:border-[#2e2e33]'
                    }`}
                  >
                    {s.country}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="drought-slider" className="font-medium text-[#4a4640] dark:text-[#c7c4bc]">
                  Multi-Year Drought Severity
                </label>
                <span className="font-mono font-semibold text-[#9f1d35] dark:text-[#f87171] tabular-nums">
                  +{droughtSeverity.toFixed(1)} σ
                </span>
              </div>
              <input
                id="drought-slider"
                type="range"
                min={1.0}
                max={4.5}
                step={0.1}
                value={droughtSeverity}
                onChange={(e) => setDroughtSeverity(Number(e.target.value))}
                className="mt-2 w-full accent-[#9f1d35] dark:accent-[#dc2626] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="fuel-slider" className="font-medium text-[#4a4640] dark:text-[#c7c4bc]">
                  Fossil Import / Transition Spike
                </label>
                <span className="font-mono font-semibold text-[#9f1d35] dark:text-[#f87171] tabular-nums">
                  +{carbonFuelShock}%
                </span>
              </div>
              <input
                id="fuel-slider"
                type="range"
                min={0}
                max={120}
                step={5}
                value={carbonFuelShock}
                onChange={(e) => setCarbonFuelShock(Number(e.target.value))}
                className="mt-2 w-full accent-[#9f1d35] dark:accent-[#dc2626] cursor-pointer"
              />
            </div>

            <div className="pt-3 border-t border-[#cfc8bc] dark:border-[#2a2a2e] space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#5a544c] dark:text-[#a8a59e]">Hydro Generation Share</span>
                <span className="font-mono tabular-nums text-[#141414] dark:text-[#f4f3ef]">
                  {activeSovereign.hydroPowerSharePct}%
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5a544c] dark:text-[#a8a59e]">Hydro Output Shortfall</span>
                <span className="font-mono tabular-nums text-[#9f1d35] dark:text-[#f87171]">
                  &minus;{activeSovereign.hydroDropPct}%
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5a544c] dark:text-[#a8a59e]">Fossil Import Surge</span>
                <span className="font-mono tabular-nums text-[#141414] dark:text-[#f4f3ef]">
                  +{activeSovereign.fossilImportSpikeGdpPct}% GDP
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5a544c] dark:text-[#a8a59e]">Distress Probability</span>
                <span className="font-mono font-semibold tabular-nums text-[#9f1d35] dark:text-[#f87171]">
                  {activeSovereign.distressProbPct}%
                </span>
              </div>
            </div>
          </aside>

          {/* Pure White Monograph Bar Comparison Plate */}
          <EditorialFigureFrame
            svgRef={sovSvgRef}
            exportFilename={`meridian_sovereign_compound_${selectedIso}`}
            toolbarLeft={
              <span className="text-xs font-mono text-[#5a544c] dark:text-[#a8a59e]">
                Figure 3 · Sovereign Compound Credit Spread Widening (bps)
              </span>
            }
          >
            <svg
              ref={sovSvgRef}
              viewBox="0 0 960 475"
              className="w-full h-auto block select-none"
              role="img"
              aria-label="Compound sovereign debt credit spread widening comparison"
            >
              <rect x={0} y={0} width={960} height={475} fill={EDITORIAL.canvas} />
              <EditorialSvgHeader
                width={960}
                kicker="MERIDIAN CLIMATE FRONTIER  ·  COMPOUND SOVEREIGN RISK"
                title="Non-Linear Sovereign Credit Spread Amplification Under Compound Shocks"
                subtitle={`Simultaneous +${droughtSeverity.toFixed(1)}σ drought and +${carbonFuelShock}% fossil import shock comparing isolated linear models vs. EVT balance-sheet cascades (bps).`}
              />

              {/* Single Unified Horizontal Top-Center Legend */}
              <g transform="translate(275, 92)">
                <rect
                  x={0}
                  y={0}
                  width={410}
                  height={24}
                  rx={2.5}
                  fill={EDITORIAL.canvas}
                  stroke={EDITORIAL.alabasterBorder}
                  strokeWidth={0.85}
                />
                <rect x={16} y={7} width={12} height={10} fill={EDITORIAL.terracotta} />
                <text x={34} y={15.5} fontSize={9.5} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.obsidian}>
                  Isolated Linear Stress (bps)
                </text>
                <rect x={198} y={7} width={12} height={10} fill={EDITORIAL.imperialClaret} />
                <text x={216} y={15.5} fontSize={9.5} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.obsidian}>
                  Compound EVT Cascade (bps)
                </text>
              </g>

              <text
                x={68}
                y={136}
                fill={EDITORIAL.obsidian}
                fontFamily={EDITORIAL.fontSerif}
                fontWeight={700}
                fontSize={12.5}
              >
                A. Sovereign EMBI Spread Widening by Country
              </text>

              {(() => {
                const maxVal = Math.max(
                  260,
                  ...allSovereignResults.map((r) => r.compoundSpreadBps)
                ) * 1.18;
                const left = 68;
                const right = 685;
                const top = 152;
                const bottom = 398;
                const yS = (v: number) => top + ((maxVal - v) / maxVal) * (bottom - top);
                const groupW = (right - left) / allSovereignResults.length;

                return (
                  <g>
                    {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                      const val = Math.round(maxVal * frac);
                      const y = yS(val);
                      return (
                        <g key={frac}>
                          <line x1={left} y1={y} x2={right} y2={y} stroke={EDITORIAL.gridSlate} strokeWidth={0.7} />
                          <text
                            x={left - 8}
                            y={y + 3}
                            textAnchor="end"
                            fontSize={9.5}
                            fontFamily={EDITORIAL.fontMono}
                            fill={EDITORIAL.footerSlate}
                          >
                            +{val}
                          </text>
                        </g>
                      );
                    })}

                    {allSovereignResults.map((r, i) => {
                      const cx = left + (i + 0.5) * groupW;
                      const isSel = r.iso3 === selectedIso;
                      const hLin = bottom - yS(r.linearSpreadBps);
                      const hComp = bottom - yS(r.compoundSpreadBps);
                      return (
                        <g
                          key={r.iso3}
                          onClick={() => setSelectedIso(r.iso3)}
                          className="cursor-pointer"
                        >
                          {isSel && (
                            <rect
                              x={cx - 46}
                              y={top}
                              width={92}
                              height={bottom - top}
                              fill={EDITORIAL.alabaster}
                            />
                          )}
                          <rect
                            x={cx - 32}
                            y={yS(r.linearSpreadBps)}
                            width={28}
                            height={Math.max(2, hLin)}
                            fill={EDITORIAL.terracotta}
                          />
                          <rect
                            x={cx + 4}
                            y={yS(r.compoundSpreadBps)}
                            width={28}
                            height={Math.max(2, hComp)}
                            fill={EDITORIAL.imperialClaret}
                          />
                          <text
                            x={cx + 18}
                            y={yS(r.compoundSpreadBps) - 5}
                            textAnchor="middle"
                            fontSize={9}
                            fontFamily={EDITORIAL.fontMono}
                            fontWeight={600}
                            fill={EDITORIAL.imperialClaret}
                          >
                            +{r.compoundSpreadBps}
                          </text>
                          <text
                            x={cx}
                            y={bottom + 15}
                            textAnchor="middle"
                            fontSize={10}
                            fontFamily={EDITORIAL.fontSans}
                            fontWeight={isSel ? 700 : 500}
                            fill={EDITORIAL.obsidian}
                          >
                            {r.country}
                          </text>
                          <text
                            x={cx}
                            y={bottom + 28}
                            textAnchor="middle"
                            fontSize={8.5}
                            fontFamily={EDITORIAL.fontMono}
                            fill={EDITORIAL.footerSlate}
                          >
                            Hydro {r.hydroPowerSharePct}%
                          </text>
                        </g>
                      );
                    })}

                    <line x1={left} y1={top} x2={left} y2={bottom} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />
                    <line x1={left} y1={bottom} x2={right} y2={bottom} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />
                  </g>
                );
              })()}

              {/* Alabaster Cascade Breakdown Telemetry Card */}
              <g transform="translate(712, 152)">
                <text
                  x={0}
                  y={-16}
                  fill={EDITORIAL.obsidian}
                  fontFamily={EDITORIAL.fontSerif}
                  fontWeight={700}
                  fontSize={12.5}
                >
                  B. {activeSovereign.country} Transmission
                </text>
                <rect
                  x={0}
                  y={0}
                  width={212}
                  height={246}
                  rx={3}
                  fill={EDITORIAL.alabaster}
                  stroke={EDITORIAL.alabasterBorder}
                  strokeWidth={0.9}
                />
                {[
                  {
                    kicker: '1ST ORDER · HYDRO GRID',
                    val: `−${activeSovereign.hydroDropPct}%`,
                    sub: 'Hydroelectric generation drop',
                    color: EDITORIAL.terracotta,
                  },
                  {
                    kicker: '2ND ORDER · EXTERNAL BILL',
                    val: `+${activeSovereign.fossilImportSpikeGdpPct}% GDP`,
                    sub: 'Emergency thermal import surge',
                    color: EDITORIAL.prussianBlue,
                  },
                  {
                    kicker: '3RD ORDER · NONLINEAR GAP',
                    val: `+${Math.max(0, activeSovereign.compoundSpreadBps - activeSovereign.linearSpreadBps)} bps`,
                    sub: 'Unpriced by isolated stress tests',
                    color: EDITORIAL.imperialClaret,
                  },
                  {
                    kicker: 'SOVEREIGN DISTRESS PROB.',
                    val: `${activeSovereign.distressProbPct}%`,
                    sub: `Final EMBI: ${activeSovereign.finalSpreadBps} bps`,
                    color: EDITORIAL.obsidian,
                  },
                ].map((item, idx) => (
                  <g key={item.kicker} transform={`translate(14, ${22 + idx * 58})`}>
                    <text fontSize={8.2} fontFamily={EDITORIAL.fontSans} fontWeight={700} fill={EDITORIAL.kickerGold}>
                      {item.kicker}
                    </text>
                    <text y={21} fontSize={15.5} fontFamily={EDITORIAL.fontMono} fontWeight={600} fill={item.color}>
                      {item.val}
                    </text>
                    <text y={34} fontSize={8.8} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.subtitleSlate}>
                      {item.sub}
                    </text>
                  </g>
                ))}
              </g>

              <EditorialSvgFooter
                width={960}
                height={475}
                source="Source: Meridian Sovereign Balance-Sheet Cascade Model calibrated on IMF WEO & NGFS scenarios."
                methodology="Convexity: Debt/GDP × FX Reserve Cover amplification · 300 DPI Monograph"
              />
            </svg>
          </EditorialFigureFrame>
        </div>
      )}

      {/* PILLAR 03: LLM GREENWASHING INDEX */}
      {activeModel === 'greenwashing' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-6 items-start">
          <EditorialFigureFrame
            svgRef={gwSvgRef}
            exportFilename="meridian_greenwashing_credibility"
            toolbarLeft={
              <span className="text-xs font-mono text-[#5a544c] dark:text-[#a8a59e]">
                Figure 4 · Click any corporate issuer point to inspect talk-action alpha
              </span>
            }
          >
            <svg
              ref={gwSvgRef}
              viewBox="0 0 740 465"
              className="w-full h-auto block select-none"
              role="img"
              aria-label="LLM Transition Credibility talk-action gap scatter monograph"
            >
              <rect x={0} y={0} width={740} height={465} fill={EDITORIAL.canvas} />
              <EditorialSvgHeader
                width={740}
                kicker="MERIDIAN CLIMATE FRONTIER  ·  TRANSITION CREDIBILITY NLP"
                title="Corporate 10-K Climate Rhetoric vs. Verified Green Capital Allocation"
                subtitle="Cross-referencing language-model transition claims against realized green CapEx and patent filings."
              />

              <text
                x={66}
                y={122}
                fill={EDITORIAL.obsidian}
                fontFamily={EDITORIAL.fontSerif}
                fontWeight={700}
                fontSize={12}
              >
                A. Talk-Action Gap Frontier (Click Issuer to Inspect)
              </text>

              {(() => {
                const left = 66;
                const right = 696;
                const top = 136;
                const bottom = 392;
                const xS = (v: number) => left + (v / 100) * (right - left);
                const yS = (v: number) => bottom - (v / 100) * (bottom - top);

                return (
                  <g>
                    {[0, 25, 50, 75, 100].map((v) => (
                      <g key={v}>
                        <line x1={left} y1={yS(v)} x2={right} y2={yS(v)} stroke={EDITORIAL.gridSlate} strokeWidth={0.7} />
                        <line x1={xS(v)} y1={top} x2={xS(v)} y2={bottom} stroke={EDITORIAL.gridSlate} strokeWidth={0.7} />
                        <text x={left - 8} y={yS(v) + 3} textAnchor="end" fontSize={9.5} fontFamily={EDITORIAL.fontMono} fill={EDITORIAL.footerSlate}>
                          {v}%
                        </text>
                        <text x={xS(v)} y={bottom + 16} textAnchor="middle" fontSize={9.5} fontFamily={EDITORIAL.fontMono} fill={EDITORIAL.footerSlate}>
                          {v}
                        </text>
                      </g>
                    ))}

                    {/* Diagonal Credibility Frontier */}
                    <line
                      x1={xS(0)}
                      y1={yS(0)}
                      x2={xS(100)}
                      y2={yS(100)}
                      stroke={EDITORIAL.emeraldTeal}
                      strokeWidth={1.3}
                      strokeDasharray="4 3"
                    />
                    <text
                      x={xS(66)}
                      y={yS(74)}
                      fontSize={9.5}
                      fontFamily={EDITORIAL.fontMono}
                      fill={EDITORIAL.emeraldTeal}
                      paintOrder="stroke"
                      stroke="#ffffff"
                      strokeWidth={3}
                    >
                      Credible Alignment Frontier
                    </text>
                    <text
                      x={xS(54)}
                      y={yS(25)}
                      fontSize={9.5}
                      fontFamily={EDITORIAL.fontMono}
                      fill={EDITORIAL.imperialClaret}
                      paintOrder="stroke"
                      stroke="#ffffff"
                      strokeWidth={3}
                    >
                      Elevated Greenwashing Zone
                    </text>

                    {/* White-Centered Scatter Markers */}
                    {GREENWASHING_RECORDS.map((rec) => {
                      const cx = xS(rec.rhetoricIndex);
                      const cy = yS(rec.verifiedGreenCapexPct);
                      const isSel = selectedGw.ticker === rec.ticker;
                      const strokeCol =
                        rec.talkActionGap > 45
                          ? EDITORIAL.imperialClaret
                          : rec.talkActionGap > 20
                            ? EDITORIAL.burnishedGold
                            : EDITORIAL.emeraldTeal;
                      return (
                        <g
                          key={rec.ticker}
                          onClick={() => setSelectedGwTicker(rec.ticker)}
                          className="cursor-pointer"
                        >
                          <circle
                            cx={cx}
                            cy={cy}
                            r={isSel ? 7.5 : 5.5}
                            fill="#ffffff"
                            stroke={strokeCol}
                            strokeWidth={isSel ? 2.5 : 1.8}
                          />
                          <text
                            x={cx + 10}
                            y={cy + 3.5}
                            fontSize={9.8}
                            fontFamily={EDITORIAL.fontMono}
                            fontWeight={isSel ? 700 : 500}
                            fill={EDITORIAL.obsidian}
                            paintOrder="stroke"
                            stroke="#ffffff"
                            strokeWidth={3}
                          >
                            {rec.ticker}
                          </text>
                        </g>
                      );
                    })}

                    {/* White-bordered Callout Pill for Selected Issuer */}
                    <rect
                      x={left + 16}
                      y={top + 14}
                      width={215}
                      height={54}
                      rx={3}
                      fill={EDITORIAL.canvas}
                      stroke={EDITORIAL.dividerGold}
                      strokeWidth={1}
                    />
                    <text x={left + 26} y={top + 32} fontSize={10} fontFamily={EDITORIAL.fontSerif} fontWeight={700} fill={EDITORIAL.obsidian}>
                      {selectedGw.company} ({selectedGw.ticker})
                    </text>
                    <text
                      x={left + 26}
                      y={top + 48}
                      fontSize={9.5}
                      fontFamily={EDITORIAL.fontMono}
                      fontWeight={600}
                      fill={selectedGw.subsequent12mAlphaBps < 0 ? EDITORIAL.imperialClaret : EDITORIAL.emeraldTeal}
                    >
                      Gap: {selectedGw.talkActionGap} pts · 12m α:{' '}
                      {selectedGw.subsequent12mAlphaBps > 0 ? '+' : ''}
                      {selectedGw.subsequent12mAlphaBps} bps
                    </text>

                    <line x1={left} y1={top} x2={left} y2={bottom} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />
                    <line x1={left} y1={bottom} x2={right} y2={bottom} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />
                    <text x={(left + right) / 2} y={bottom + 33} textAnchor="middle" fontSize={10} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.subtitleSlate}>
                      Fine-Tuned LLM Transition Rhetoric Index (0–100)
                    </text>
                  </g>
                );
              })()}

              <EditorialSvgFooter
                width={740}
                height={465}
                source="Source: SEC 10-K / Earnings Transcripts cross-verified with BloombergNEF CapEx & EPO Green Patents."
                methodology="Talk-Action Gap = Rhetoric − Weighted CapEx/Patent Action · 300 DPI"
              />
            </svg>
          </EditorialFigureFrame>

          <section className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md p-5 space-y-4">
            <div>
              <div className="text-xs font-mono text-[#9a7332] dark:text-[#d4a853]">
                {selectedGw.ticker} · {selectedGw.sector}
              </div>
              <h2 className="mt-1 text-base font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]">
                {selectedGw.company}
              </h2>
            </div>

            <div className="grid grid-cols-3 gap-3 py-3 border-y border-[#cfc8bc] dark:border-[#2a2a2e] text-xs">
              <div>
                <div className="text-[#5a544c] dark:text-[#a8a59e]">10-K Rhetoric</div>
                <div className="font-mono font-semibold text-[#141414] dark:text-[#f4f3ef] tabular-nums mt-0.5">
                  {selectedGw.rhetoricIndex} / 100
                </div>
              </div>
              <div>
                <div className="text-[#5a544c] dark:text-[#a8a59e]">Green CapEx</div>
                <div className="font-mono font-semibold text-[#141414] dark:text-[#f4f3ef] tabular-nums mt-0.5">
                  {selectedGw.verifiedGreenCapexPct}%
                </div>
              </div>
              <div>
                <div className="text-[#5a544c] dark:text-[#a8a59e]">12m Future Alpha</div>
                <div
                  className={`font-mono font-semibold tabular-nums mt-0.5 ${
                    selectedGw.subsequent12mAlphaBps < 0
                      ? 'text-[#9f1d35] dark:text-[#f87171]'
                      : 'text-[#0f766e] dark:text-[#2dd4bf]'
                  }`}
                >
                  {selectedGw.subsequent12mAlphaBps > 0 ? '+' : ''}
                  {selectedGw.subsequent12mAlphaBps} bps
                </div>
              </div>
            </div>

            <div className="border border-[#cfc8bc] dark:border-[#2a2a2e] rounded overflow-hidden">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#ebe6de] dark:bg-[#141416] border-b border-[#cfc8bc] dark:border-[#2a2a2e] text-[11px] text-[#5a544c] dark:text-[#a8a59e]">
                    <th className="py-2 px-3">Issuer</th>
                    <th className="py-2 px-3 text-right">Gap</th>
                    <th className="py-2 px-3 text-right">12m Alpha</th>
                    <th className="py-2 px-3 text-right">Sanctions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ded8cd] dark:divide-[#242428] font-mono tabular-nums">
                  {GREENWASHING_RECORDS.map((r) => (
                    <tr
                      key={r.ticker}
                      onClick={() => setSelectedGwTicker(r.ticker)}
                      className={`cursor-pointer ${
                        selectedGw.ticker === r.ticker
                          ? 'bg-[#9f1d35]/10 dark:bg-[#c81e3a]/15'
                          : 'hover:bg-[#ebe6de]/70 dark:hover:bg-[#1f1f23]'
                      }`}
                    >
                      <td className="py-2 px-3 font-sans font-medium text-[#141414] dark:text-[#f4f3ef]">
                        {r.ticker}
                      </td>
                      <td className="py-2 px-3 text-right text-[#4a4640] dark:text-[#c7c4bc]">
                        {r.talkActionGap}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-semibold ${
                          r.subsequent12mAlphaBps < 0
                            ? 'text-[#9f1d35] dark:text-[#f87171]'
                            : 'text-[#0f766e] dark:text-[#2dd4bf]'
                        }`}
                      >
                        {r.subsequent12mAlphaBps > 0 ? '+' : ''}
                        {r.subsequent12mAlphaBps}
                      </td>
                      <td className="py-2 px-3 text-right text-[#5a544c] dark:text-[#8f8c86]">
                        {r.regulatoryEvents}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* PILLAR 04: SUPPLY-CHAIN GNN CONTAGION */}
      {activeModel === 'gnn' && (
        <EditorialFigureFrame
          svgRef={gnnSvgRef}
          exportFilename={`meridian_gnn_contagion_${shockedNodeId}`}
          toolbarLeft={
            <div className="flex flex-wrap items-center gap-4">
              <span className="text-xs font-mono text-[#5a544c] dark:text-[#a8a59e]">
                Click any upstream supplier node to inject shock
              </span>
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="cbam-slider" className="font-medium text-[#4a4640] dark:text-[#c7c4bc]">
                  EU CBAM Price:
                </label>
                <input
                  id="cbam-slider"
                  type="range"
                  min={25}
                  max={160}
                  step={5}
                  value={cbamPriceEur}
                  onChange={(e) => setCbamPriceEur(Number(e.target.value))}
                  className="w-28 accent-[#9f1d35] dark:accent-[#dc2626] cursor-pointer"
                />
                <span className="font-mono font-semibold text-[#141414] dark:text-[#f4f3ef] tabular-nums">
                  &euro;{cbamPriceEur}/tCO₂
                </span>
              </div>
            </div>
          }
        >
          <svg
            ref={gnnSvgRef}
            viewBox="0 0 960 445"
            className="w-full h-auto block select-none"
            role="img"
            aria-label="Supply-chain Graph Neural Network CDS contagion propagation monograph"
          >
            <rect x={0} y={0} width={960} height={445} fill={EDITORIAL.canvas} />
            <EditorialSvgHeader
              width={960}
              kicker={`MERIDIAN CLIMATE FRONTIER  ·  GRAPH NEURAL NETWORK (CBAM €${cbamPriceEur}/tCO₂)`}
              title="Upstream-to-Downstream Supply-Chain Contagion in Corporate CDS Spreads"
              subtitle="Directed trade-flow message passing from Tier-3 raw material shocks to European multinational credit spreads."
            />

            {/* Tier Column Headers */}
            {[
              { x: 118, label: 'TIER-3 RAW MATERIAL' },
              { x: 356, label: 'TIER-2 PROCESSING' },
              { x: 604, label: 'TIER-1 COMPONENT' },
              { x: 842, label: 'DOWNSTREAM OEM' },
            ].map((t) => (
              <text
                key={t.label}
                x={t.x}
                y={124}
                textAnchor="middle"
                fontSize={9.2}
                fontFamily={EDITORIAL.fontSans}
                fontWeight={700}
                letterSpacing="1"
                fill={EDITORIAL.kickerGold}
              >
                {t.label}
              </text>
            ))}

            {/* Directed Trade-Flow Edges */}
            {SUPPLY_CHAIN_EDGES.map((edge) => {
              const src = SUPPLY_CHAIN_NODES.find((n) => n.id === edge.from)!;
              const dst = SUPPLY_CHAIN_NODES.find((n) => n.id === edge.to)!;
              const sx = 118 + (src.x - 75) * 1.227 + 78;
              const sy = 135 + src.y * 0.96;
              const dx = 118 + (dst.x - 75) * 1.227 - 78;
              const dy = 135 + dst.y * 0.96;
              const activeFlow = (gnnNodeImpacts.get(edge.from) ?? 0) > 0;
              return (
                <g key={`${edge.from}-${edge.to}`}>
                  <line
                    x1={sx}
                    y1={sy}
                    x2={dx}
                    y2={dy}
                    stroke={activeFlow ? EDITORIAL.imperialClaret : EDITORIAL.graticuleSlate}
                    strokeWidth={activeFlow ? 1.4 + edge.tradeFlowWeight * 2.4 : 1.1}
                    strokeOpacity={activeFlow ? 0.85 : 0.8}
                  />
                  <text
                    x={(sx + dx) / 2}
                    y={(sy + dy) / 2 - 5}
                    textAnchor="middle"
                    fontSize={9}
                    fontFamily={EDITORIAL.fontMono}
                    fill={activeFlow ? EDITORIAL.imperialClaret : EDITORIAL.footerSlate}
                    paintOrder="stroke"
                    stroke="#ffffff"
                    strokeWidth={3}
                  >
                    w={edge.tradeFlowWeight.toFixed(2)}
                  </text>
                </g>
              );
            })}

            {/* Alabaster Ivory Architecture Nodes */}
            {SUPPLY_CHAIN_NODES.map((node) => {
              const deltaCds = gnnNodeImpacts.get(node.id) ?? 0;
              const isOrigin = shockedNodeId === node.id;
              const isHit = deltaCds > 0;
              const nx = 118 + (node.x - 75) * 1.227;
              const ny = 135 + node.y * 0.96;
              return (
                <g
                  key={node.id}
                  transform={`translate(${nx - 78}, ${ny - 34})`}
                  onClick={() => setShockedNodeId(node.id)}
                  className="cursor-pointer"
                >
                  <rect
                    width={156}
                    height={68}
                    rx={3}
                    fill={EDITORIAL.alabaster}
                    stroke={
                      isOrigin
                        ? EDITORIAL.imperialClaret
                        : isHit
                          ? EDITORIAL.burnishedGold
                          : EDITORIAL.alabasterBorder
                    }
                    strokeWidth={isOrigin ? 1.8 : 1.1}
                  />
                  <text x={10} y={20} fontSize={10.5} fontFamily={EDITORIAL.fontSerif} fontWeight={700} fill={EDITORIAL.obsidian}>
                    {node.label}
                  </text>
                  <text x={10} y={36} fontSize={9} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.subtitleSlate}>
                    {node.region} · {node.cbamExposure} tCO₂/$M
                  </text>
                  <text
                    x={10}
                    y={55}
                    fontSize={10.5}
                    fontFamily={EDITORIAL.fontMono}
                    fontWeight={600}
                    fill={isHit ? EDITORIAL.imperialClaret : EDITORIAL.prussianBlue}
                  >
                    {isHit ? `ΔCDS +${deltaCds.toFixed(1)} bps` : `Base ${node.baselineCdsBps} bps`}
                  </text>
                </g>
              );
            })}

            <EditorialSvgFooter
              width={960}
              height={445}
              source="Source: FactSet Supply Chain Relationships + Markit 5Y CDS + EU CBAM Embedded Carbon Registry."
              methodology="Architecture: 3-Hop Directed Graph Attention Network (PyTorch Geometric) · 300 DPI"
            />
          </svg>
        </EditorialFigureFrame>
      )}

      {/* PILLAR 05: STRUCTURAL TRANSFORMATION PANELS */}
      {activeModel === 'structural' && (
        <EditorialFigureFrame
          svgRef={structSvgRef}
          exportFilename={`meridian_structural_panel_${economyRegime.toLowerCase().replace(/[^a-z]/g, '_')}`}
          toolbarLeft={
            <div className="flex items-center gap-1 p-0.5 bg-[#e8e3dc] dark:bg-[#0f0f0f] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md">
              {(['Agrarian / Emerging', 'Fossil-Dependent'] as const).map((regime) => (
                <button
                  key={regime}
                  type="button"
                  onClick={() => setEconomyRegime(regime)}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    economyRegime === regime
                      ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white'
                      : 'text-[#4a4640] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white'
                  }`}
                >
                  {regime}
                </button>
              ))}
            </div>
          }
        >
          <svg
            ref={structSvgRef}
            viewBox="0 0 960 465"
            className="w-full h-auto block select-none"
            role="img"
            aria-label="Climate finance structural transformation panel bar monograph"
          >
            <rect x={0} y={0} width={960} height={465} fill={EDITORIAL.canvas} />
            <EditorialSvgHeader
              width={960}
              kicker={`MERIDIAN CLIMATE FRONTIER  ·  STRUCTURAL PANEL (${economyRegime.toUpperCase()})`}
              title="Causal Transmission of Adaptation vs. Mitigation Finance to Structural Outcomes"
              subtitle="Dynamic cross-sectionally augmented ARDL estimates of 3-year macro-development elasticities (% change per 1% GDP inflow)."
            />

            {/* Single Unified Horizontal Top-Center Legend */}
            <g transform="translate(262, 92)">
              <rect
                x={0}
                y={0}
                width={436}
                height={24}
                rx={2.5}
                fill={EDITORIAL.canvas}
                stroke={EDITORIAL.alabasterBorder}
                strokeWidth={0.85}
              />
              <rect x={16} y={7} width={12} height={10} fill={EDITORIAL.prussianBlue} />
              <text x={34} y={15.5} fontSize={9.5} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.obsidian}>
                Adaptation Finance ({adaptRow.gdpMultiplier3Yr.toFixed(2)}× GDP)
              </text>
              <rect x={228} y={7} width={12} height={10} fill={EDITORIAL.emeraldTeal} />
              <text x={246} y={15.5} fontSize={9.5} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.obsidian}>
                Mitigation Finance ({mitigRow.gdpMultiplier3Yr.toFixed(2)}× GDP)
              </text>
            </g>

            <text
              x={68}
              y={136}
              fill={EDITORIAL.obsidian}
              fontFamily={EDITORIAL.fontSerif}
              fontWeight={700}
              fontSize={12.5}
            >
              A. Local Labor, Entrepreneurship &amp; Technology Elasticities ({economyRegime})
            </text>

            {(() => {
              const metrics = [
                {
                  line1: 'Youth Employment',
                  line2: 'Growth (%)',
                  adapt: adaptRow.youthEmploymentDeltaPct,
                  mitig: mitigRow.youthEmploymentDeltaPct,
                },
                {
                  line1: 'New Firm Creation',
                  line2: 'Rate (%)',
                  adapt: adaptRow.firmCreationDeltaPct,
                  mitig: mitigRow.firmCreationDeltaPct,
                },
                {
                  line1: 'Green Technology',
                  line2: 'Adoption (%)',
                  adapt: adaptRow.greenTechAdoptionPct,
                  mitig: mitigRow.greenTechAdoptionPct,
                },
              ];
              const left = 68;
              const right = 685;
              const top = 152;
              const bottom = 388;
              const maxY = 8.5;
              const yS = (v: number) => top + ((maxY - v) / maxY) * (bottom - top);
              const gW = (right - left) / metrics.length;

              return (
                <g>
                  {[0, 2, 4, 6, 8].map((t) => (
                    <g key={t}>
                      <line x1={left} y1={yS(t)} x2={right} y2={yS(t)} stroke={EDITORIAL.gridSlate} strokeWidth={0.7} />
                      <text x={left - 8} y={yS(t) + 3} textAnchor="end" fontSize={9.5} fontFamily={EDITORIAL.fontMono} fill={EDITORIAL.footerSlate}>
                        +{t}%
                      </text>
                    </g>
                  ))}

                  {metrics.map((m, idx) => {
                    const cx = left + (idx + 0.5) * gW;
                    return (
                      <g key={m.line1}>
                        <rect
                          x={cx - 42}
                          y={yS(m.adapt)}
                          width={36}
                          height={bottom - yS(m.adapt)}
                          fill={EDITORIAL.prussianBlue}
                        />
                        <text
                          x={cx - 24}
                          y={yS(m.adapt) - 6}
                          textAnchor="middle"
                          fontSize={9.5}
                          fontFamily={EDITORIAL.fontMono}
                          fontWeight={600}
                          fill={EDITORIAL.prussianBlue}
                        >
                          +{m.adapt.toFixed(1)}%
                        </text>

                        <rect
                          x={cx + 6}
                          y={yS(m.mitig)}
                          width={36}
                          height={bottom - yS(m.mitig)}
                          fill={EDITORIAL.emeraldTeal}
                        />
                        <text
                          x={cx + 24}
                          y={yS(m.mitig) - 6}
                          textAnchor="middle"
                          fontSize={9.5}
                          fontFamily={EDITORIAL.fontMono}
                          fontWeight={600}
                          fill={EDITORIAL.emeraldTeal}
                        >
                          +{m.mitig.toFixed(1)}%
                        </text>

                        {/* Human-readable multi-line tick labels (never rotated snake_case) */}
                        <text x={cx} y={bottom + 17} textAnchor="middle" fontSize={10} fontFamily={EDITORIAL.fontSans} fontWeight={600} fill={EDITORIAL.obsidian}>
                          {m.line1}
                        </text>
                        <text x={cx} y={bottom + 30} textAnchor="middle" fontSize={9} fontFamily={EDITORIAL.fontSans} fill={EDITORIAL.subtitleSlate}>
                          {m.line2}
                        </text>
                      </g>
                    );
                  })}

                  <line x1={left} y1={top} x2={left} y2={bottom} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />
                  <line x1={left} y1={bottom} x2={right} y2={bottom} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />
                </g>
              );
            })()}

            {/* Alabaster Panel B Multiplier Summary Card */}
            <g transform="translate(712, 152)">
              <text x={0} y={-16} fill={EDITORIAL.obsidian} fontFamily={EDITORIAL.fontSerif} fontWeight={700} fontSize={12.5}>
                B. 3-Year Fiscal Multipliers
              </text>
              <rect
                x={0}
                y={0}
                width={212}
                height={236}
                rx={3}
                fill={EDITORIAL.alabaster}
                stroke={EDITORIAL.alabasterBorder}
                strokeWidth={0.9}
              />
              <g transform="translate(16, 26)">
                <text fontSize={8.5} fontFamily={EDITORIAL.fontSans} fontWeight={700} fill={EDITORIAL.kickerGold}>
                  ADAPTATION MULTIPLIER
                </text>
                <text y={26} fontSize={22} fontFamily={EDITORIAL.fontMono} fontWeight={600} fill={EDITORIAL.prussianBlue}>
                  {adaptRow.gdpMultiplier3Yr.toFixed(2)}×
                </text>
                <text y={44} fontSize={9} fontFamily={EDITORIAL.fontMono} fill={EDITORIAL.subtitleSlate}>
                  CD-adjusted p = {adaptRow.crossSectionalPVal}
                </text>
              </g>
              <line x1={16} y1={116} x2={196} y2={116} stroke={EDITORIAL.alabasterBorder} strokeWidth={0.8} />
              <g transform="translate(16, 144)">
                <text fontSize={8.5} fontFamily={EDITORIAL.fontSans} fontWeight={700} fill={EDITORIAL.kickerGold}>
                  MITIGATION MULTIPLIER
                </text>
                <text y={26} fontSize={22} fontFamily={EDITORIAL.fontMono} fontWeight={600} fill={EDITORIAL.emeraldTeal}>
                  {mitigRow.gdpMultiplier3Yr.toFixed(2)}×
                </text>
                <text y={44} fontSize={9} fontFamily={EDITORIAL.fontMono} fill={EDITORIAL.subtitleSlate}>
                  CD-adjusted p = {mitigRow.crossSectionalPVal}
                </text>
              </g>
            </g>

            <EditorialSvgFooter
              width={960}
              height={465}
              source="Source: OECD DAC Climate-Related Development Finance + ILO Youth Labor & World Bank Enterprise Surveys."
              methodology="Estimator: Stata xtabond2 / CS-ARDL accounting for cross-sectional dependence · 300 DPI"
            />
          </svg>
        </EditorialFigureFrame>
      )}
    </div>
  );
};

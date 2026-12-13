import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { WorkbenchConfig } from '../data/spatialDataset';
import { NavView } from '../utils/urlState';

interface RefereeChallengeDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onUpdateConfig: (patch: Partial<WorkbenchConfig>) => void;
  onNavigateView: (view: NavView) => void;
  onSelectEconometricsPanel: (panel: 'lp' | 'multiverse' | 'placebo' | 'heterogeneity') => void;
}

interface ChallengeStep {
  number: string;
  title: string;
  claim: string;
  instruction: string;
  apply: (
    update: (p: Partial<WorkbenchConfig>) => void,
    nav: (v: NavView) => void,
    panel: (p: 'lp' | 'multiverse' | 'placebo' | 'heterogeneity') => void
  ) => void;
}

const STEPS: ChallengeStep[] = [
  {
    number: '01 / 04',
    title: 'The Satellite vs. Earnings Blind Spot',
    claim:
      'Markets react to less than a quarter of localized physical shocks on the satellite overpass day (h = 0). Over 70% of the cumulative repricing drifts slowly until corporate earnings calls (h = +15 to +20).',
    instruction:
      'Inspect the Equal Earth map of resolved physical assets and click any tail-exceedance facility to trace its ownership weight w_a,i.',
    apply: (update, nav) => {
      update({
        hazardFeed: 'era5_wetbulb',
        bufferKm: 2.5,
        anticipationFilter: 'all',
        strictUnchangedOwnership: false,
        businessInterruptionOnly: false,
      });
      nav('spatial');
    },
  },
  {
    number: '02 / 04',
    title: 'Referee Critique 1: Corporate Insurance & Hedging',
    claim:
      'A skeptical referee asks: "If factories carry property insurance, why should equity or CDS spreads move?" Isolating uninsured business-interruption heatwaves and grid deratings actually strengthens the causal effect.',
    instruction:
      'We have activated Business-Interruption Only + High-Dimensional Firm×YM & Sector×Date FE on the Local Projections event study.',
    apply: (update, nav, panel) => {
      update({
        businessInterruptionOnly: true,
        feMode: 'firm_ym_sector_date',
        seMode: 'driscoll_kraay',
        dependentVar: 'equity_car',
      });
      nav('econometrics');
      panel('lp');
    },
  },
  {
    number: '03 / 04',
    title: 'Referee Critique 2 & 3: M&A Lag & Market Anticipation',
    claim:
      'Dropping divested plants (unchanged ownership window) removes look-ahead bias, while isolating unforecastable shocks flattens pre-trends (h < 0, F-test p > 0.80) — ruling out weather-forecast leakage.',
    instruction:
      'Explore the 36-model Specification Curve (Multiverse) showing coefficient stability across buffers, fixed effects, and covariance estimators.',
    apply: (update, nav, panel) => {
      update({
        strictUnchangedOwnership: true,
        anticipationFilter: 'unforecastable',
        businessInterruptionOnly: true,
      });
      nav('econometrics');
      panel('multiverse');
    },
  },
  {
    number: '04 / 04',
    title: 'Placebo Falsification & Attention Friction',
    claim:
      'Shifting facility coordinates randomly by 150–300 km collapses the estimated return response to zero (randomization inference p < 0.01), confirming that localized asset-level exposure—not macro noise—drives pricing.',
    instruction:
      'Inspect the 120-permutation Spatial Placebo Null Distribution and export the 300 DPI figure or full ZIP replication package.',
    apply: (_update, nav, panel) => {
      nav('econometrics');
      panel('placebo');
    },
  },
];

export const RefereeChallengeDrawer: React.FC<RefereeChallengeDrawerProps> = ({
  isOpen,
  onClose,
  onUpdateConfig,
  onNavigateView,
  onSelectEconometricsPanel,
}) => {
  const [stepIdx, setStepIdx] = useState(0);

  if (!isOpen) return null;

  const step = STEPS[stepIdx];

  const goStep = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(STEPS.length - 1, nextIdx));
    setStepIdx(clamped);
    STEPS[clamped].apply(onUpdateConfig, onNavigateView, onSelectEconometricsPanel);
  };

  return (
    <div className="no-print fixed bottom-4 right-4 z-50 w-[min(420px,calc(100vw-2rem))] bg-[#f3efe8] dark:bg-[#171717] border border-[#b08d57] rounded-md shadow-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-[#cfc8bc] dark:border-[#2a2a2e] flex items-center justify-between gap-3">
        <div>
          <div className="text-[10px] font-mono font-semibold tracking-wider uppercase text-[#9a7332] dark:text-[#d4a853]">
            Interactive Referee Challenge · {step.number}
          </div>
          <h3 className="text-sm font-serif font-semibold text-[#141414] dark:text-[#f4f3ef] mt-0.5">
            {step.title}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Referee Challenge"
          className="p-1 text-[#5a544c] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-2.5 text-xs leading-relaxed">
        <p className="text-[#141414] dark:text-[#f4f3ef]">{step.claim}</p>
        <p className="text-[#5a544c] dark:text-[#a8a59e]">{step.instruction}</p>
      </div>

      <div className="px-4 py-3 border-t border-[#cfc8bc] dark:border-[#2a2a2e] bg-[#ebe6de] dark:bg-[#121214] flex items-center justify-between">
        <button
          type="button"
          onClick={() => goStep(stepIdx - 1)}
          disabled={stepIdx === 0}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-[#cfc8bc] dark:border-[#2e2e33] text-[#141414] dark:text-[#f4f3ef] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Prev</span>
        </button>

        <button
          type="button"
          onClick={() =>
            step.apply(onUpdateConfig, onNavigateView, onSelectEconometricsPanel)
          }
          className="text-[11px] font-mono text-[#9f1d35] dark:text-[#f87171] hover:underline cursor-pointer"
        >
          Apply Step Live
        </button>

        {stepIdx < STEPS.length - 1 ? (
          <button
            type="button"
            onClick={() => goStep(stepIdx + 1)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded bg-[#9f1d35] dark:bg-[#c81e3a] text-white hover:opacity-90 cursor-pointer"
          >
            <span>Next</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium rounded bg-[#9f1d35] dark:bg-[#c81e3a] text-white hover:opacity-90 cursor-pointer"
          >
            Finish
          </button>
        )}
      </div>
    </div>
  );
};

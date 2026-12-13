import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Globe2, LineChart, ShieldAlert, X } from 'lucide-react';
import { NavView } from '../utils/urlState';

interface GuidedTourModalProps {
  open: boolean;
  onClose: () => void;
  onNavigateView: (view: NavView) => void;
}

const STEPS: Array<{
  title: string;
  subtitle: string;
  targetView: NavView;
  targetLabel: string;
  icon: React.ReactNode;
  highlights: string[];
}> = [
  {
    title: '1. Satellite Asset-to-Owner Mapping',
    subtitle:
      'Link 120 physical industrial facilities across 5 world regions to 40 listed corporate parents before quarterly earnings filings.',
    targetView: 'spatial',
    targetLabel: 'Open Spatial Lab',
    icon: <Globe2 className="w-5 h-5 text-[#9f1d35] dark:text-[#f87171]" />,
    highlights: [
      'Entity resolution combines OpenFIGI identifiers, SEC EDGAR CIKs (40/40 live), and Climate TRACE v6 emissions.',
      '20-year local anomaly standardization isolates unexpected wet-bulb heat stress from normal facility seasonality.',
      'Search any ticker or plant, inspect Equal Earth clusters, or scan the 14-day Top-10 Global Shock Monitor.',
    ],
  },
  {
    title: '2. Extreme Value Tail Risk & Spatial Contagion',
    subtitle:
      'Separate routine weather fluctuations from nonlinear tail disruptions using Generalized Pareto Distributions and spatial weights.',
    targetView: 'tail-risk',
    targetLabel: 'Open Tail Risk EVT',
    icon: <ShieldAlert className="w-5 h-5 text-[#9f1d35] dark:text-[#f87171]" />,
    highlights: [
      'R (extRemes) fits peaks-over-threshold above u95 = 1.4484σ (shape ξ = -0.0213, scale σ = 0.3291).',
      'Spatial Moran’s I = 0.9058 (p = 0.0010, 999 permutations) quantifies regional clustering across 800 km cutoffs.',
      '9-cell buffer × threshold sensitivity grid lets you verify tail stability interactively across R specifications.',
    ],
  },
  {
    title: '3. Causal Local Projections & Referee Robustness',
    subtitle:
      'Track equity repricing dynamically from h = −5 to +20 trading days and stress-test across 32 Stata 17 MP specifications.',
    targetView: 'econometrics',
    targetLabel: 'Open Econometrics',
    icon: <LineChart className="w-5 h-5 text-[#9f1d35] dark:text-[#f87171]" />,
    highlights: [
      'Pre-trend orthogonality holds strongly (F = 0.1267, p = 0.9728) while physical repricing reaches -8.76 bps at h = +15.',
      '2SLS physical shock IV delivers -8.00 bps at h = +20 (SE = 3.89 bps, p = 0.040, first-stage F = 1,114.1).',
      'Inspect all 32 multiverse specs, 200-permutation randomization inference, and the 314-week Long-Short portfolio.',
    ],
  },
];

export const TOUR_STORAGE_KEY = 'meridian-walkthrough-dismissed';

export const GuidedTourModal: React.FC<GuidedTourModalProps> = ({
  open,
  onClose,
  onNavigateView,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState(() => {
    try {
      return window.localStorage.getItem(TOUR_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  if (!open) return null;

  const step = STEPS[stepIdx];

  const handleClose = () => {
    try {
      if (dontShowAgain) {
        window.localStorage.setItem(TOUR_STORAGE_KEY, '1');
      } else {
        window.localStorage.removeItem(TOUR_STORAGE_KEY);
      }
    } catch {
      // Ignore storage access errors
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guided-tour-title"
    >
      <div className="w-full max-w-2xl bg-[#fbfaf7] dark:bg-[#17171a] border border-[#cfc8bc] dark:border-[#2e2e33] rounded-lg shadow-2xl overflow-hidden">
        {/* Top Accent */}
        <div className="h-1.5 bg-[#9f1d35]" />

        <div className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8c6b2a] dark:text-[#d4b06a]">
                60-Second Research Walkthrough · Step {stepIdx + 1} of {STEPS.length}
              </div>
              <h2
                id="guided-tour-title"
                className="mt-1.5 font-serif text-xl font-bold text-[#141414] dark:text-[#f4f3ef] flex items-center gap-2.5"
              >
                {step.icon}
                <span>{step.title}</span>
              </h2>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close walkthrough"
              className="p-1.5 rounded text-[#5a544c] hover:text-[#141414] dark:text-[#a8a59e] dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-[#4a4640] dark:text-[#c7c4bc]">
            {step.subtitle}
          </p>

          <ul className="mt-4 space-y-2.5 bg-[#f3efe8] dark:bg-[#111113] border border-[#d8d1c5] dark:border-[#2a2a2e] rounded-md p-4">
            {step.highlights.map((item, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 text-xs leading-relaxed text-[#2a2824] dark:text-[#dcd9d0]"
              >
                <span className="mt-0.5 inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#9f1d35]/15 text-[#9f1d35] dark:text-[#f87171] font-mono text-[10px] font-semibold shrink-0">
                  {idx + 1}
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {/* Progress Dots & Jump */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {STEPS.map((s, i) => (
                <button
                  key={s.title}
                  type="button"
                  onClick={() => setStepIdx(i)}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    i === stepIdx
                      ? 'w-7 bg-[#9f1d35] dark:bg-[#dc2626]'
                      : 'w-2 bg-[#cfc8bc] dark:bg-[#3a3a40] hover:bg-[#9f1d35]/50'
                  }`}
                  aria-label={`Go to step ${i + 1}`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                onNavigateView(step.targetView);
                handleClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[#9f1d35]/40 text-[#9f1d35] dark:text-[#f87171] hover:bg-[#9f1d35]/10 transition-colors cursor-pointer"
            >
              <span>{step.targetLabel}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-5 pt-4 border-t border-[#d8d1c5] dark:border-[#2a2a2e] flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-[#5a544c] dark:text-[#a8a59e] cursor-pointer">
              <input
                type="checkbox"
                checked={dontShowAgain}
                onChange={(e) => setDontShowAgain(e.target.checked)}
                className="rounded accent-[#9f1d35]"
              />
              <span>Don&apos;t show automatically on startup</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={stepIdx === 0}
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded border border-[#cfc8bc] dark:border-[#2e2e33] text-[#4a4640] dark:text-[#c7c4bc] disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>

              {stepIdx < STEPS.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setStepIdx((i) => Math.min(STEPS.length - 1, i + 1))}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium rounded bg-[#9f1d35] dark:bg-[#c81e3a] text-white hover:opacity-90 cursor-pointer"
                >
                  <span>Next Step</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleClose}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium rounded bg-[#9f1d35] dark:bg-[#c81e3a] text-white hover:opacity-90 cursor-pointer"
                >
                  <span>Finish Tour</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

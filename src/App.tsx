import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Code2,
  Compass,
  HelpCircle,
  Link2,
  Menu,
  Moon,
  RefreshCw,
  Search,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import {
  CORPORATE_PARENTS,
  CorporateParent,
  HAZARD_METADATA,
  PHYSICAL_ASSETS,
  PhysicalAsset,
  WorkbenchConfig,
} from './data/spatialDataset';
import {
  EmpiricalBundle,
  LiveShockMonitor,
  loadEmpiricalBundle,
  loadLiveShockMonitor,
  mapEmpiricalEconometrics,
  mapEmpiricalGpd,
  mapEmpiricalParentsAndAssets,
  mapEmpiricalPlacebo,
  mapEmpiricalSpecCurve,
} from './data/empiricalLoader';
import {
  computeEconometrics,
  computeSpecificationCurve,
  filterAndEnrichAssets,
  fitGpdTailModel,
  LocalProjectionPoint,
} from './utils/econometrics';
import {
  buildShareUrl,
  NavView,
  PAPER_PRESETS,
  PaperPreset,
  readInitialUrlState,
  syncUrlState,
} from './utils/urlState';
import { SpatialLabView } from './components/SpatialLabView';
import type { EconometricsPanel } from './components/EconometricsView';
import { ReplicationModal } from './components/ReplicationModal';
import { CsvUploadModal } from './components/CsvUploadModal';
import { CommandPalette } from './components/CommandPalette';
import { RefereeChallengeDrawer } from './components/RefereeChallengeDrawer';
import { GuidedTourModal, TOUR_STORAGE_KEY } from './components/GuidedTourModal';
import { EmbedModal } from './components/EmbedModal';

const TailRiskView = lazy(() =>
  import('./components/TailRiskView').then((m) => ({ default: m.TailRiskView }))
);
const EconometricsView = lazy(() =>
  import('./components/EconometricsView').then((m) => ({ default: m.EconometricsView }))
);
const PipelineView = lazy(() =>
  import('./components/PipelineView').then((m) => ({ default: m.PipelineView }))
);
const FrontierModelsView = lazy(() =>
  import('./components/FrontierModelsView').then((m) => ({ default: m.FrontierModelsView }))
);

type ThemeMode = 'dark' | 'light';

const NAV_ITEMS: { id: NavView; label: string }[] = [
  { id: 'spatial', label: 'Spatial Lab' },
  { id: 'tail-risk', label: 'Tail Risk' },
  { id: 'econometrics', label: 'Econometrics' },
  { id: 'pipeline', label: 'Pipeline' },
  { id: 'frontier', label: 'Research Models' },
];

function readSavedTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem('meridian-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage access errors in restricted frames
  }
  return 'dark';
}

export default function App() {
  const initialUrl = useMemo(() => readInitialUrlState(), []);
  const isEmbedPlate = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('embed') === 'plate';
    } catch {
      return false;
    }
  }, []);

  const [theme, setTheme] = useState<ThemeMode>(readSavedTheme);
  const [activeView, setActiveView] = useState<NavView>(initialUrl.view);
  const [config, setConfig] = useState<WorkbenchConfig>(initialUrl.config);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [embedModalOpen, setEmbedModalOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      const embed = new URLSearchParams(window.location.search).get('embed') === 'plate';
      return !embed && window.localStorage.getItem(TOUR_STORAGE_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const [shareCopied, setShareCopied] = useState(false);
  const [sidecarStatus, setSidecarStatus] = useState<'idle' | 'running' | 'ok' | 'offline'>('idle');

  const [customData, setCustomData] = useState<{
    assets: PhysicalAsset[];
    parents: CorporateParent[];
    mode: 'merge' | 'replace';
  } | null>(null);
  const [empiricalBundle, setEmpiricalBundle] = useState<EmpiricalBundle | null>(null);
  const [liveMonitor, setLiveMonitor] = useState<LiveShockMonitor | null>(null);
  const [dataSourceMode, setDataSourceMode] = useState<'empirical' | 'simulation'>('empirical');

  const refreshBundles = useCallback(() => {
    let active = true;
    loadEmpiricalBundle().then((bundle) => {
      if (active && bundle) {
        setEmpiricalBundle(bundle);
      }
    });
    loadLiveShockMonitor().then((mon) => {
      if (active && mon) {
        setLiveMonitor(mon);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Load real polyglot pipeline output bundle + live monitor on mount
  useEffect(() => refreshBundles(), [refreshBundles]);

  const [replayWeekIndex, setReplayWeekIndex] = useState<number>(15);
  const [isReplaying, setIsReplaying] = useState<boolean>(false);

  const [selectedAssetId, setSelectedAssetId] = useState<string>(PHYSICAL_ASSETS[0].id);
  const [selectedFirmId, setSelectedFirmId] = useState<string>(PHYSICAL_ASSETS[0].parentId);
  const [econometricsPanel, setEconometricsPanel] = useState<EconometricsPanel>('lp');
  const [pinnedLP, setPinnedLP] = useState<{
    label: string;
    points: LocalProjectionPoint[];
  } | null>(null);

  // Persist theme in localStorage & sync Tailwind dark class
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('meridian-theme', theme);
    } catch {
      // Ignore storage write errors
    }
  }, [theme]);

  // Sync URL query params for shareable specifications
  useEffect(() => {
    syncUrlState(activeView, config);
  }, [activeView, config]);

  // Global Cmd/Ctrl+K Command Palette listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // 16-week Event Replay interval timer
  useEffect(() => {
    if (!isReplaying) return;
    const timer = window.setInterval(() => {
      setReplayWeekIndex((prev) => {
        if (prev >= 15) {
          setIsReplaying(false);
          return 15;
        }
        return prev + 1;
      });
    }, 620);
    return () => window.clearInterval(timer);
  }, [isReplaying]);

  const handleToggleReplay = () => {
    if (isReplaying) {
      setIsReplaying(false);
    } else {
      if (replayWeekIndex >= 15) setReplayWeekIndex(0);
      setIsReplaying(true);
    }
  };

  const handleUpdateConfig = useCallback((patch: Partial<WorkbenchConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  // Combine empirical pipeline bundle, simulation baseline, or user-uploaded CSV dataset
  const isEmpiricalActive = dataSourceMode === 'empirical' && empiricalBundle !== null && !customData;

  const { sourceAssets, sourceParents } = useMemo(() => {
    if (isEmpiricalActive && empiricalBundle) {
      const mapped = mapEmpiricalParentsAndAssets(empiricalBundle);
      return { sourceAssets: mapped.assets, sourceParents: mapped.parents };
    }
    if (!customData) {
      return { sourceAssets: PHYSICAL_ASSETS, sourceParents: CORPORATE_PARENTS };
    }
    if (customData.mode === 'replace') {
      return { sourceAssets: customData.assets, sourceParents: customData.parents };
    }
    const existingParentIds = new Set(CORPORATE_PARENTS.map((p) => p.id));
    const mergedParents = [
      ...CORPORATE_PARENTS,
      ...customData.parents.filter((p) => !existingParentIds.has(p.id)),
    ];
    return {
      sourceAssets: [...PHYSICAL_ASSETS, ...customData.assets],
      sourceParents: mergedParents,
    };
  }, [customData, isEmpiricalActive, empiricalBundle]);

  const { assets, firms, spatialLinks, moransI: simMoransI, moransPValue: simMoransPValue } = useMemo(
    () =>
      filterAndEnrichAssets(config, {
        sourceAssets,
        sourceParents,
        replayWeekIndex,
      }),
    [config, sourceAssets, sourceParents, replayWeekIndex]
  );

  const moransI = isEmpiricalActive && empiricalBundle ? empiricalBundle.rSpatialTail.morans_i : simMoransI;
  const moransPValue = isEmpiricalActive && empiricalBundle ? empiricalBundle.rSpatialTail.morans_p_value : simMoransPValue;

  const gpd = useMemo(() => {
    if (isEmpiricalActive && empiricalBundle) {
      return mapEmpiricalGpd(empiricalBundle, config);
    }
    return fitGpdTailModel(assets, config);
  }, [assets, config, isEmpiricalActive, empiricalBundle]);

  const econ = useMemo(() => {
    if (isEmpiricalActive && empiricalBundle && config.dependentVar === 'equity_car') {
      return mapEmpiricalEconometrics(empiricalBundle);
    }
    return computeEconometrics(config, assets.length);
  }, [config, assets.length, isEmpiricalActive, empiricalBundle]);

  const specCurve = useMemo(() => {
    if (isEmpiricalActive && empiricalBundle) {
      const empCurve = mapEmpiricalSpecCurve(empiricalBundle, config);
      if (empCurve) return empCurve;
    }
    return computeSpecificationCurve(config, assets.length);
  }, [config, assets.length, isEmpiricalActive, empiricalBundle]);

  const livePlacebo = useMemo(() => {
    if (isEmpiricalActive && empiricalBundle) {
      return mapEmpiricalPlacebo(empiricalBundle);
    }
    return null;
  }, [isEmpiricalActive, empiricalBundle]);

  const livePortfolio =
    isEmpiricalActive && empiricalBundle
      ? empiricalBundle.rSpatialTail.long_short_portfolio ?? null
      : null;

  const handleRunSidecar = useCallback(async () => {
    setSidecarStatus('running');
    try {
      const resp = await fetch('http://127.0.0.1:8765/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buffer_km: config.bufferKm,
          spatial_cutoff_km: config.spatialCutoffKm,
          gpd_threshold_percentile: config.gpdThresholdPercentile,
        }),
      });
      if (!resp.ok) throw new Error(`Sidecar returned ${resp.status}`);
      await resp.json();
      refreshBundles();
      setSidecarStatus('ok');
      setTimeout(() => setSidecarStatus('idle'), 3000);
    } catch {
      setSidecarStatus('offline');
      setTimeout(() => setSidecarStatus('idle'), 4000);
    }
  }, [config.bufferKm, config.spatialCutoffKm, config.gpdThresholdPercentile, refreshBundles]);

  const selectedFirm = useMemo(
    () => firms.find((f) => f.parent.id === selectedFirmId) ?? firms[0] ?? null,
    [firms, selectedFirmId]
  );

  // Keep map asset selection synced with corporate parent selection across Tail Risk & Econometrics
  const handleSelectAsset = useCallback(
    (assetId: string) => {
      setSelectedAssetId(assetId);
      const found = assets.find((a) => a.id === assetId);
      if (found) {
        setSelectedFirmId(found.parentId);
      }
    },
    [assets]
  );

  const handleSelectNav = useCallback((view: NavView) => {
    setActiveView(view);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleApplyPreset = useCallback((preset: PaperPreset) => {
    setConfig((prev) => ({ ...prev, ...preset.patch }));
    setActiveView(preset.view);
    if (preset.view === 'econometrics') {
      setEconometricsPanel('lp');
    }
  }, []);

  const handleCopyShareLink = useCallback(() => {
    const url = buildShareUrl(activeView, config);
    navigator.clipboard?.writeText(url);
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 2000);
  }, [activeView, config]);

  const handlePinBaseline = useCallback(() => {
    const label = `${HAZARD_METADATA[config.hazardFeed].shortLabel} · ${config.bufferKm.toFixed(1)}km · ${config.seMode}`;
    setPinnedLP({ label, points: econ.localProjections });
  }, [config, econ.localProjections]);

  return (
    <div className="min-h-screen flex flex-col bg-[#e8e3dc] dark:bg-[#0f0f0f] text-[#141414] dark:text-[#f4f3ef] transition-colors duration-150">
      {/* Strict 3-Zone Top Bar Contract (hidden in ?embed=plate mode) */}
      {!isEmbedPlate && (
      <header className="sticky top-0 z-40 bg-[#f3efe8]/95 dark:bg-[#141414]/95 backdrop-blur-xs border-b border-[#cfc8bc] dark:border-[#26262a]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => handleSelectNav('spatial')}
            className="text-lg font-serif font-bold tracking-tight text-[#141414] dark:text-[#f4f3ef] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Meridian
          </button>

          {/* Zone 2: 5 Concise Single-Line Navigation Links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4a4640] dark:text-[#a8a59e]"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#9f1d35] dark:border-[#dc2626] text-[#141414] dark:text-[#f4f3ef] font-semibold'
                      : 'border-transparent hover:text-[#141414] dark:hover:text-[#f4f3ef] hover:border-[#b08d57]/60'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setExportModalOpen(true)}
              className="px-4 py-2 text-xs font-medium text-white bg-[#9f1d35] dark:bg-[#c81e3a] rounded hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              Export Replication
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 text-[#4a4640] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <nav className="md:hidden border-t border-[#cfc8bc] dark:border-[#26262a] bg-[#f3efe8] dark:bg-[#141414] px-4 py-3 flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`text-left px-3 py-2.5 text-sm rounded transition-colors cursor-pointer ${
                  activeView === item.id
                    ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white font-semibold'
                    : 'text-[#4a4640] dark:text-[#a8a59e] hover:bg-[#e8e3dc] dark:hover:bg-[#1f1f23]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        )}
      </header>
      )}

      {/* Workspace Utility Bar (hidden in ?embed=plate mode) */}
      {!isEmbedPlate && (
      <div className="no-print border-b border-[#cfc8bc] dark:border-[#222226] bg-[#ece7df] dark:bg-[#121213]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Paper Specification Preset"
              defaultValue=""
              onChange={(e) => {
                const preset = PAPER_PRESETS.find((p) => p.id === e.target.value);
                if (preset) handleApplyPreset(preset);
              }}
              className="text-xs font-medium bg-[#f9f8f4] dark:bg-[#1c1c20] border border-[#cfc8bc] dark:border-[#2e2e33] rounded px-2.5 py-1 text-[#141414] dark:text-[#f4f3ef] focus:outline-none focus:border-[#9f1d35] cursor-pointer"
            >
              <option value="" disabled>
                Load Paper Preset…
              </option>
              {PAPER_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setCsvModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border border-[#cfc8bc] dark:border-[#2e2e33] rounded bg-[#f9f8f4] dark:bg-[#1c1c20] text-[#141414] dark:text-[#f4f3ef] hover:border-[#9f1d35] transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#9a7332]" />
              <span>{customData ? 'Custom CSV' : 'Upload CSV'}</span>
            </button>

            {empiricalBundle && !customData && (
              <div
                role="group"
                aria-label="Empirical Data Source"
                className="inline-flex items-center gap-0.5 p-0.5 bg-[#e0d9ce] dark:bg-[#0f0f0f] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded"
              >
                <button
                  type="button"
                  onClick={() => setDataSourceMode('empirical')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                    dataSourceMode === 'empirical'
                      ? 'bg-[#0f766e] text-white'
                      : 'text-[#4a4640] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white'
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>
                    Verified Empirical ({empiricalBundle.assets.length}/{empiricalBundle.parents.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setDataSourceMode('simulation')}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                    dataSourceMode === 'simulation'
                      ? 'bg-[#1d4e89] text-white'
                      : 'text-[#4a4640] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white'
                  }`}
                >
                  Reference Model
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setChallengeOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border rounded transition-colors cursor-pointer ${
                challengeOpen
                  ? 'border-[#b08d57] bg-[#b08d57]/15 text-[#7a5820] dark:text-[#eab308]'
                  : 'border-[#cfc8bc] dark:border-[#2e2e33] bg-[#f9f8f4] dark:bg-[#1c1c20] text-[#141414] dark:text-[#f4f3ef] hover:border-[#9f1d35]'
              }`}
            >
              <Compass className="w-3.5 h-3.5 text-[#9a7332]" />
              <span>Referee Challenge</span>
            </button>

            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border border-[#cfc8bc] dark:border-[#2e2e33] rounded bg-[#f9f8f4] dark:bg-[#1c1c20] text-[#141414] dark:text-[#f4f3ef] hover:border-[#9f1d35] transition-colors cursor-pointer"
            >
              {shareCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#0f766e]" />
                  <span>Link Copied</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5 text-[#6b655c] dark:text-[#a8a59e]" />
                  <span>Share Spec</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTourOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border border-[#cfc8bc] dark:border-[#2e2e33] rounded bg-[#f9f8f4] dark:bg-[#1c1c20] text-[#141414] dark:text-[#f4f3ef] hover:border-[#9f1d35] transition-colors cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5 text-[#9a7332]" />
              <span>Walkthrough</span>
            </button>

            <button
              type="button"
              onClick={() => setEmbedModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border border-[#cfc8bc] dark:border-[#2e2e33] rounded bg-[#f9f8f4] dark:bg-[#1c1c20] text-[#141414] dark:text-[#f4f3ef] hover:border-[#9f1d35] transition-colors cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5 text-[#6b655c] dark:text-[#a8a59e]" />
              <span>Embed Plate</span>
            </button>

            <button
              type="button"
              onClick={handleRunSidecar}
              disabled={sidecarStatus === 'running'}
              title="Trigger local FastAPI R + Stata re-estimation on http://127.0.0.1:8765"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border border-[#cfc8bc] dark:border-[#2e2e33] rounded bg-[#f9f8f4] dark:bg-[#1c1c20] text-[#141414] dark:text-[#f4f3ef] hover:border-[#9f1d35] transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  sidecarStatus === 'running'
                    ? 'animate-spin text-[#9f1d35]'
                    : sidecarStatus === 'ok'
                      ? 'text-[#0f766e]'
                      : 'text-[#6b655c] dark:text-[#a8a59e]'
                }`}
              />
              <span>
                {sidecarStatus === 'running'
                  ? 'Re-Running R+Stata…'
                  : sidecarStatus === 'ok'
                    ? 'Updated'
                    : sidecarStatus === 'offline'
                      ? 'Sidecar Offline'
                      : 'Re-Run R + Stata'}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              title="Open Quick Command Palette (Cmd/Ctrl + K)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono border border-[#cfc8bc] dark:border-[#2e2e33] rounded bg-[#f9f8f4] dark:bg-[#1c1c20] text-[#5a544c] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white hover:border-[#9f1d35] transition-colors cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>⌘K</span>
            </button>

            <div
              role="group"
              aria-label="Workspace Theme"
              className="inline-flex items-center gap-1 p-0.5 bg-[#e0d9ce] dark:bg-[#0f0f0f] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md"
            >
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  theme === 'dark'
                    ? 'bg-[#c81e3a] text-white'
                    : 'text-[#4a4640] hover:text-[#141414]'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Dark Charcoal</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  theme === 'light'
                    ? 'bg-[#9f1d35] text-white'
                    : 'text-[#a8a59e] hover:text-[#f4f3ef]'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Editorial Cream</span>
              </button>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Main Content Container */}
      <main className={`flex-1 max-w-[1440px] w-full mx-auto ${isEmbedPlate ? 'px-3 py-3' : 'px-4 sm:px-6 py-6'}`}>
        {isEmbedPlate && (
          <div className="mb-3 px-3 py-1.5 bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded flex items-center justify-between text-[11px] text-[#5a544c] dark:text-[#a8a59e]">
            <span>
              <strong className="font-serif text-[#141414] dark:text-[#f4f3ef]">
                Meridian Spatial Finance
              </strong>{' '}
              · Samuel Asumadu Sarkodie (ORCID: 0000-0001-5035-5983)
            </span>
            <a
              href={`?view=${activeView}`}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-[#9f1d35] dark:text-[#f87171] hover:underline"
            >
              Open Full Workbench &rarr;
            </a>
          </div>
        )}

        {activeView === 'spatial' && (
          <SpatialLabView
            config={config}
            onUpdateConfig={handleUpdateConfig}
            assets={assets}
            spatialLinks={spatialLinks}
            moransI={moransI}
            moransPValue={moransPValue}
            thresholdU={gpd.thresholdU}
            selectedAssetId={selectedAssetId}
            onSelectAsset={handleSelectAsset}
            onNavigateEconometrics={() => {
              setEconometricsPanel('lp');
              handleSelectNav('econometrics');
            }}
            onNavigateTailRisk={() => handleSelectNav('tail-risk')}
            replayWeekIndex={replayWeekIndex}
            onChangeReplayWeek={(w) => {
              setIsReplaying(false);
              setReplayWeekIndex(w);
            }}
            isReplaying={isReplaying}
            onToggleReplay={handleToggleReplay}
            onOpenCsvUpload={() => setCsvModalOpen(true)}
            hasCustomData={customData !== null}
            liveMonitor={customData === null ? liveMonitor : null}
          />
        )}

        <Suspense
          fallback={
            <div className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md p-10 text-center text-xs font-mono text-[#5a544c] dark:text-[#a8a59e]">
              Loading analytical view…
            </div>
          }
        >
          {activeView === 'tail-risk' && (
            <TailRiskView
              config={config}
              onUpdateConfig={handleUpdateConfig}
              gpd={gpd}
              firms={firms}
              moransI={moransI}
              moransPValue={moransPValue}
              spatialLinkCount={spatialLinks.length}
              selectedFirmId={selectedFirmId}
              onSelectFirmId={setSelectedFirmId}
              onNavigateEconometrics={() => {
                setEconometricsPanel('lp');
                handleSelectNav('econometrics');
              }}
            />
          )}

          {activeView === 'econometrics' && (
            <EconometricsView
              config={config}
              onUpdateConfig={handleUpdateConfig}
              localProjections={econ.localProjections}
              regressionTable={econ.regressionTable}
              preTrendFStat={econ.preTrendFStat}
              preTrendPVal={econ.preTrendPVal}
              earningsDriftSharePct={econ.earningsDriftSharePct}
              activePanel={econometricsPanel}
              onChangePanel={setEconometricsPanel}
              specCurve={specCurve}
              selectedFirm={selectedFirm}
              pinnedLP={pinnedLP}
              onPinBaseline={handlePinBaseline}
              onClearPinned={() => setPinnedLP(null)}
              livePlacebo={livePlacebo}
              livePortfolio={livePortfolio}
            />
          )}

          {activeView === 'pipeline' && <PipelineView config={config} />}

          {activeView === 'frontier' && (
            <FrontierModelsView onLaunchSpatialLab={() => handleSelectNav('spatial')} />
          )}
        </Suspense>
      </main>

      {/* Quiet Institutional Footer */}
      {!isEmbedPlate && (
      <footer className="border-t border-[#cfc8bc] dark:border-[#242428] bg-[#f3efe8] dark:bg-[#141414] mt-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-[#5a544c] dark:text-[#8f8c86]">
          <span>
            Meridian Spatial Finance · Samuel Asumadu Sarkodie (El99Link Research and Technologies LTD, Kumasi, Ghana · ORCID: 0000-0001-5035-5983)
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => handleSelectNav('pipeline')}
              className="hover:text-[#9f1d35] dark:hover:text-[#f87171] transition-colors cursor-pointer"
            >
              Python · R · Stata Pipeline
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setExportModalOpen(true)}
              className="hover:text-[#9f1d35] dark:hover:text-[#f87171] transition-colors cursor-pointer"
            >
              ZIP Replication Package
            </button>
          </div>
        </div>
      </footer>
      )}

      <ReplicationModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        config={config}
        regressionTable={econ.regressionTable}
        assets={assets}
      />

      <CsvUploadModal
        isOpen={csvModalOpen}
        onClose={() => setCsvModalOpen(false)}
        hasCustomData={customData !== null}
        onApplyCustomData={(newAssets, newParents, mode) => {
          setCustomData({ assets: newAssets, parents: newParents, mode });
          if (newAssets[0]) {
            setSelectedAssetId(newAssets[0].id);
            setSelectedFirmId(newAssets[0].parentId);
          }
          setActiveView('spatial');
        }}
        onResetDefault={() => {
          setCustomData(null);
          setSelectedAssetId(PHYSICAL_ASSETS[0].id);
          setSelectedFirmId(PHYSICAL_ASSETS[0].parentId);
        }}
      />

      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        assets={assets}
        onNavigateView={handleSelectNav}
        onSelectAsset={handleSelectAsset}
        onApplyPreset={handleApplyPreset}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onOpenCsvUpload={() => setCsvModalOpen(true)}
        onOpenExport={() => setExportModalOpen(true)}
        onOpenChallenge={() => setChallengeOpen(true)}
        onCopyShareLink={handleCopyShareLink}
      />

      <RefereeChallengeDrawer
        isOpen={challengeOpen}
        onClose={() => setChallengeOpen(false)}
        onUpdateConfig={handleUpdateConfig}
        onNavigateView={handleSelectNav}
        onSelectEconometricsPanel={setEconometricsPanel}
      />

      <GuidedTourModal
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        onNavigateView={handleSelectNav}
      />

      <EmbedModal
        open={embedModalOpen}
        onClose={() => setEmbedModalOpen(false)}
        activeTab={activeView}
      />
    </div>
  );
}

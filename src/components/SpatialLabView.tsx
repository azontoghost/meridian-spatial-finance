import React, { useMemo, useRef, useState } from 'react';
import { geoEqualEarth, geoGraticule10, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import worldAtlas from 'world-atlas/countries-110m.json';
import { Crosshair, Maximize2, Pause, Play, RotateCcw, Search, Upload, ZoomIn, ZoomOut } from 'lucide-react';
import {
  AnticipationFilter,
  HAZARD_METADATA,
  HazardFeed,
  MapRegion,
  WorkbenchConfig,
} from '../data/spatialDataset';
import { EnrichedAsset, SpatialLink } from '../utils/econometrics';
import { LiveShockMonitor } from '../data/empiricalLoader';
import { EDITORIAL, shockToRiskColor } from '../utils/editorialSystem';
import {
  EditorialFigureFrame,
  EditorialSvgFooter,
  EditorialSvgHeader,
} from './EditorialPlate';

interface SpatialLabViewProps {
  config: WorkbenchConfig;
  onUpdateConfig: (patch: Partial<WorkbenchConfig>) => void;
  assets: EnrichedAsset[];
  spatialLinks: SpatialLink[];
  moransI: number;
  moransPValue: number;
  thresholdU: number;
  selectedAssetId: string;
  onSelectAsset: (id: string) => void;
  onNavigateEconometrics: () => void;
  onNavigateTailRisk: () => void;
  replayWeekIndex: number;
  onChangeReplayWeek: (week: number) => void;
  isReplaying: boolean;
  onToggleReplay: () => void;
  onOpenCsvUpload: () => void;
  hasCustomData: boolean;
  liveMonitor?: LiveShockMonitor | null;
}

const PLATE_W = 1040;
const PLATE_H = 680;
const MAP_TOP = 94;
const MAP_BOTTOM = 548;

const REGION_VIEWS: Record<
  MapRegion,
  { label: string; center: [number, number]; scale: number; clipGlobe: boolean }
> = {
  global: { label: 'Global (Equal Earth)', center: [10, 12], scale: 186, clipGlobe: true },
  europe: { label: 'Europe', center: [10, 48], scale: 1020, clipGlobe: false },
  north_america: { label: 'North America', center: [-90, 35], scale: 720, clipGlobe: false },
  asia_pacific: { label: 'Asia-Pacific', center: [106, 20], scale: 460, clipGlobe: false },
  latin_america: { label: 'Latin America', center: [-60, -12], scale: 480, clipGlobe: false },
  mea: { label: 'Middle East & Africa', center: [28, 8], scale: 520, clipGlobe: false },
};

function makeParallelLine(lat: number): GeoJSON.Feature<GeoJSON.LineString> {
  const coords: [number, number][] = [];
  for (let lon = -180; lon <= 180; lon += 4) {
    coords.push([lon, lat]);
  }
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'LineString', coordinates: coords },
  };
}

export const SpatialLabView: React.FC<SpatialLabViewProps> = ({
  config,
  onUpdateConfig,
  assets,
  spatialLinks,
  moransI,
  moransPValue,
  thresholdU,
  selectedAssetId,
  onSelectAsset,
  onNavigateEconometrics,
  onNavigateTailRisk,
  replayWeekIndex,
  onChangeReplayWeek,
  isReplaying,
  onToggleReplay,
  onOpenCsvUpload,
  hasCustomData,
  liveMonitor,
}) => {
  const mapSvgRef = useRef<SVGSVGElement | null>(null);
  const [region, setRegion] = useState<MapRegion>('global');
  const [zoomFactor, setZoomFactor] = useState<number>(1.0);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const [hoveredCoord, setHoveredCoord] = useState<{ lat: number; lon: number } | null>(null);
  const [hoveredAssetId, setHoveredAssetId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sectorFilter, setSectorFilter] = useState<string>('All');

  const handleSelectRegion = (reg: MapRegion) => {
    setRegion(reg);
    setZoomFactor(1.0);
    setPanOffset({ x: 0, y: 0 });
  };

  // Exclude Antarctica (ISO numeric 010) per Equal Earth monograph specification
  const countriesGeo = useMemo(() => {
    const topo = worldAtlas as unknown as Parameters<typeof feature>[0];
    const objects = (
      worldAtlas as unknown as { objects: { countries: Parameters<typeof feature>[1] } }
    ).objects;
    const fc = feature(topo, objects.countries) as unknown as {
      type: 'FeatureCollection';
      features: GeoJSON.Feature[];
    };
    return {
      type: 'FeatureCollection' as const,
      features: fc.features.filter((f) => String(f.id) !== '010'),
    };
  }, []);

  const projection = useMemo(() => {
    const view = REGION_VIEWS[region];
    const mapMidY = (MAP_TOP + MAP_BOTTOM) / 2;
    if (region === 'global') {
      return geoEqualEarth()
        .scale(view.scale * zoomFactor)
        .translate([PLATE_W / 2 + panOffset.x, mapMidY + 14 + panOffset.y]);
    }
    return geoEqualEarth()
      .center(view.center)
      .scale(view.scale * zoomFactor)
      .translate([PLATE_W / 2 + panOffset.x, mapMidY + panOffset.y]);
  }, [region, zoomFactor, panOffset]);

  const pathGenerator = useMemo(() => geoPath().projection(projection), [projection]);
  const spherePath = useMemo(
    () => pathGenerator({ type: 'Sphere' } as Parameters<typeof pathGenerator>[0]) || '',
    [pathGenerator]
  );
  const graticulePath = useMemo(() => pathGenerator(geoGraticule10()) || '', [pathGenerator]);

  const referenceParallels = useMemo(
    () => ({
      equator: pathGenerator(makeParallelLine(0)) || '',
      cancer: pathGenerator(makeParallelLine(23.436)) || '',
      capricorn: pathGenerator(makeParallelLine(-23.436)) || '',
    }),
    [pathGenerator]
  );

  const countryPaths = useMemo(
    () =>
      countriesGeo.features.map((f, idx) => ({
        id: f.id ?? idx,
        d: pathGenerator(f) || '',
      })),
    [countriesGeo, pathGenerator]
  );

  const selectedAsset = useMemo(
    () => assets.find((a) => a.id === selectedAssetId) ?? assets[0] ?? null,
    [assets, selectedAssetId]
  );

  const filteredTableAssets = useMemo(() => {
    return assets.filter((a) => {
      if (sectorFilter !== 'All' && a.parent.sector !== sectorFilter) return false;
      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        return (
          a.name.toLowerCase().includes(q) ||
          a.parent.name.toLowerCase().includes(q) ||
          a.parent.ticker.toLowerCase().includes(q) ||
          a.country.toLowerCase().includes(q) ||
          a.gemId.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [assets, searchQuery, sectorFilter]);

  const handleMapMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (zoomFactor <= 1.0 && region === 'global') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * PLATE_W;
    const y = ((e.clientY - rect.top) / rect.height) * PLATE_H;
    if (y < MAP_TOP || y > MAP_BOTTOM) return;
    setIsDragging(true);
    dragStartRef.current = { x, y, ox: panOffset.x, oy: panOffset.y };
  };

  const handleMapMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * PLATE_W;
    const y = ((e.clientY - rect.top) / rect.height) * PLATE_H;
    if (isDragging && dragStartRef.current) {
      const dx = x - dragStartRef.current.x;
      const dy = y - dragStartRef.current.y;
      setPanOffset({
        x: Math.max(-420, Math.min(420, dragStartRef.current.ox + dx)),
        y: Math.max(-240, Math.min(240, dragStartRef.current.oy + dy)),
      });
      return;
    }
    if (y < MAP_TOP || y > MAP_BOTTOM) {
      setHoveredCoord(null);
      return;
    }
    const inv = projection.invert?.([x, y]);
    if (inv && Number.isFinite(inv[0]) && Number.isFinite(inv[1])) {
      setHoveredCoord({ lon: inv[0], lat: inv[1] });
    }
  };

  const handleMapMouseUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const getCapacityBubbleRadius = (asset: EnrichedAsset) => {
    const norm =
      asset.capacityUnit === 'MW'
        ? asset.capacityValue / 5200
        : asset.capacityUnit === 'Mtpa'
          ? asset.capacityValue / 30
          : asset.capacityValue / 185;
    return 4.5 + Math.sqrt(Math.max(0.08, Math.min(1.2, norm))) * 6.5;
  };

  const feedMeta = HAZARD_METADATA[config.hazardFeed];
  const tailCount = assets.filter((a) => a.isTailShock).length;
  const meanZ =
    assets.length > 0
      ? (assets.reduce((s, a) => s + a.adjustedZScore, 0) / assets.length).toFixed(2)
      : '0.00';

  const sectors = [
    'All',
    'Utilities',
    'Energy Infrastructure',
    'Steel & Metals',
    'Cement & Materials',
    'Mining & Resources',
    'Semiconductors & Industrial',
  ];

  // Compute callout anchor in open ocean whitespace for selected asset
  const selectedProjected = selectedAsset
    ? projection([selectedAsset.lon, selectedAsset.lat])
    : null;

  const calloutBox = useMemo(() => {
    if (!selectedAsset || !selectedProjected) return null;
    const [ax, ay] = selectedProjected;
    if (ax < 36 || ax > PLATE_W - 36 || ay < MAP_TOP || ay > MAP_BOTTOM) return null;
    // Place pill in open ocean whitespace to left or right depending on hemisphere
    const boxW = 205;
    const boxH = 44;
    const preferRight = ax < PLATE_W * 0.56;
    const bx = preferRight
      ? Math.min(PLATE_W - boxW - 44, ax + 56)
      : Math.max(44, ax - boxW - 56);
    const by = Math.max(MAP_TOP + 12, Math.min(MAP_BOTTOM - boxH - 12, ay - 46));
    return { ax, ay, bx, by, boxW, boxH, preferRight };
  }, [selectedAsset, selectedProjected]);

  return (
    <div className="space-y-6">
      {/* Top Workspace Summary Ribbon */}
      <div className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md px-5 py-4 grid grid-cols-2 lg:grid-cols-4 gap-6 divide-y lg:divide-y-0 lg:divide-x divide-[#cfc8bc] dark:divide-[#2a2a2e]">
        <div className="pt-1 lg:pt-0">
          <div className="text-xs font-medium text-[#5a544c] dark:text-[#a8a59e]">
            Active Satellite Feed
          </div>
          <div className="mt-1 text-lg font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]">
            {feedMeta.shortLabel}
          </div>
          <div className="mt-0.5 text-xs text-[#5a544c] dark:text-[#8f8c86] font-mono">
            {feedMeta.resolution} · {feedMeta.cadence}
          </div>
        </div>
        <div className="pt-3 lg:pt-0 lg:pl-6">
          <div className="text-xs font-medium text-[#5a544c] dark:text-[#a8a59e]">
            Resolved Physical Assets
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#141414] dark:text-[#f4f3ef]">
              {assets.length}
            </span>
            <span className="text-xs text-[#5a544c] dark:text-[#8f8c86]">facilities</span>
          </div>
          <div className="mt-0.5 text-xs text-[#5a544c] dark:text-[#8f8c86] font-mono tabular-nums">
            Mean Z: +{meanZ} σ · Buffer: {config.bufferKm.toFixed(1)} km
          </div>
        </div>
        <div className="pt-3 lg:pt-0 lg:pl-6">
          <div className="text-xs font-medium text-[#5a544c] dark:text-[#a8a59e]">
            Tail Exceedances (&gt;{config.gpdThresholdPercentile}th pct)
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#9f1d35] dark:text-[#f87171]">
              {tailCount}
            </span>
            <span className="text-xs font-mono text-[#5a544c] dark:text-[#8f8c86] tabular-nums">
              / {assets.length} assets (u = {thresholdU.toFixed(2)} σ)
            </span>
          </div>
          <div className="mt-0.5 text-xs text-[#5a544c] dark:text-[#8f8c86]">
            Exceeds 20-year calendar-week baseline
          </div>
        </div>
        <div className="pt-3 lg:pt-0 lg:pl-6">
          <div className="text-xs font-medium text-[#5a544c] dark:text-[#a8a59e]">
            Spatial Clustering (Moran&apos;s I)
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#141414] dark:text-[#f4f3ef]">
              {moransI.toFixed(3)}
            </span>
            <span className="text-xs font-mono text-[#5a544c] dark:text-[#8f8c86] tabular-nums">
              p = {moransPValue.toFixed(3)}
            </span>
          </div>
          <div className="mt-0.5 text-xs text-[#5a544c] dark:text-[#8f8c86] font-mono tabular-nums">
            {spatialLinks.length} links within {config.spatialCutoffKm} km bandwidth
          </div>
        </div>
      </div>

      {/* Asymmetric Split Console: Left Calibration Column (310px) + Equal Earth Editorial Plate */}
      <div className="grid grid-cols-1 lg:grid-cols-[310px_1fr] gap-6 items-start">
        <aside className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md p-5 space-y-6">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#141414] dark:text-[#f4f3ef]">
                Earth Observation Feed
              </h2>
              <button
                type="button"
                onClick={() =>
                  onUpdateConfig({
                    hazardFeed: 'era5_wetbulb',
                    bufferKm: 2.5,
                    spatialCutoffKm: 250,
                    showSpatialWeights: true,
                    anticipationFilter: 'all',
                    strictUnchangedOwnership: false,
                    businessInterruptionOnly: false,
                  })
                }
                className="inline-flex items-center gap-1 text-xs text-[#5a544c] dark:text-[#a8a59e] hover:text-[#9f1d35] dark:hover:text-[#f87171] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-1.5">
              {(['era5_wetbulb', 'sentinel1_sar', 'modis_thermal'] as HazardFeed[]).map((feed) => {
                const active = config.hazardFeed === feed;
                return (
                  <button
                    key={feed}
                    type="button"
                    onClick={() => onUpdateConfig({ hazardFeed: feed })}
                    className={`w-full text-left px-3 py-2.5 rounded border text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white border-[#9f1d35] dark:border-[#c81e3a] font-medium'
                        : 'bg-[#f9f8f4] dark:bg-[#202023] text-[#141414] dark:text-[#e4e2dc] border-[#cfc8bc] dark:border-[#2e2e33] hover:border-[#9f1d35] dark:hover:border-[#dc2626]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="whitespace-nowrap">{HAZARD_METADATA[feed].shortLabel}</span>
                      <span
                        className={`font-mono text-[11px] ${
                          active ? 'text-white/80' : 'text-[#5a544c] dark:text-[#8f8c86]'
                        }`}
                      >
                        {feed === 'era5_wetbulb'
                          ? 'Wet-Bulb'
                          : feed === 'sentinel1_sar'
                            ? 'Flood SAR'
                            : 'Outage IR'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-[#4a4640] dark:text-[#a8a59e]">
              {feedMeta.description}
            </p>
          </div>

          <hr className="border-[#cfc8bc] dark:border-[#2a2a2e]" />

          {/* Spatial Extraction Geometry */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-[#141414] dark:text-[#f4f3ef]">
              Spatial Extraction Geometry
            </h3>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="buffer-slider"
                  className="text-[#4a4640] dark:text-[#c7c4bc] font-medium"
                >
                  Asset Polygon Buffer
                </label>
                <span className="font-mono tabular-nums text-[#141414] dark:text-[#f4f3ef] font-medium">
                  {config.bufferKm.toFixed(1)} km
                </span>
              </div>
              <input
                id="buffer-slider"
                type="range"
                min={1.0}
                max={5.0}
                step={0.5}
                value={config.bufferKm}
                onChange={(e) => onUpdateConfig({ bufferKm: Number(e.target.value) })}
                className="mt-2 w-full accent-[#9f1d35] dark:accent-[#dc2626] cursor-pointer"
              />
              <div className="mt-1 flex justify-between text-[11px] font-mono text-[#6b655c] dark:text-[#807d77]">
                <span>1.0 km (point)</span>
                <span>5.0 km (basin)</span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="cutoff-slider"
                  className="text-[#4a4640] dark:text-[#c7c4bc] font-medium"
                >
                  Spatial Weight Matrix (W) Cutoff
                </label>
                <span className="font-mono tabular-nums text-[#141414] dark:text-[#f4f3ef] font-medium">
                  {config.spatialCutoffKm} km
                </span>
              </div>
              <input
                id="cutoff-slider"
                type="range"
                min={50}
                max={500}
                step={25}
                value={config.spatialCutoffKm}
                onChange={(e) => onUpdateConfig({ spatialCutoffKm: Number(e.target.value) })}
                className="mt-2 w-full accent-[#9f1d35] dark:accent-[#dc2626] cursor-pointer"
              />
              <div className="mt-2 flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs text-[#4a4640] dark:text-[#c7c4bc] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.showSpatialWeights}
                    onChange={(e) => onUpdateConfig({ showSpatialWeights: e.target.checked })}
                    className="rounded accent-[#9f1d35] dark:accent-[#dc2626]"
                  />
                  <span>Overlay inverse-distance links</span>
                </label>
                <span className="text-[11px] font-mono text-[#5a544c] dark:text-[#8f8c86] tabular-nums">
                  {spatialLinks.length} edges
                </span>
              </div>
            </div>
          </div>

          <hr className="border-[#cfc8bc] dark:border-[#2a2a2e]" />

          {/* Referee Identification Filters */}
          <div className="space-y-3.5">
            <h3 className="text-sm font-semibold text-[#141414] dark:text-[#f4f3ef]">
              Referee Identification Controls
            </h3>

            <div>
              <div className="text-xs font-medium text-[#4a4640] dark:text-[#c7c4bc] mb-1.5">
                Market Anticipation Filter
              </div>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#e8e3dc] dark:bg-[#0f0f0f] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'unforecastable', label: 'Surprise' },
                    { id: 'forecastable', label: 'Forecast' },
                  ] as { id: AnticipationFilter; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateConfig({ anticipationFilter: opt.id })}
                    className={`px-2 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      config.anticipationFilter === opt.id
                        ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white'
                        : 'text-[#4a4640] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#4a4640] dark:text-[#c7c4bc] cursor-pointer">
              <input
                type="checkbox"
                checked={config.strictUnchangedOwnership}
                onChange={(e) => onUpdateConfig({ strictUnchangedOwnership: e.target.checked })}
                className="mt-0.5 rounded accent-[#9f1d35] dark:accent-[#dc2626]"
              />
              <span>
                <span className="font-medium text-[#141414] dark:text-[#f4f3ef]">
                  Unchanged Ownership Window
                </span>
                <span className="block text-[#5a544c] dark:text-[#8f8c86] mt-0.5">
                  Drops M&amp;A facilities to prevent look-ahead bias
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-[#4a4640] dark:text-[#c7c4bc] cursor-pointer">
              <input
                type="checkbox"
                checked={config.businessInterruptionOnly}
                onChange={(e) => onUpdateConfig({ businessInterruptionOnly: e.target.checked })}
                className="mt-0.5 rounded accent-[#9f1d35] dark:accent-[#dc2626]"
              />
              <span>
                <span className="font-medium text-[#141414] dark:text-[#f4f3ef]">
                  Business-Interruption Only
                </span>
                <span className="block text-[#5a544c] dark:text-[#8f8c86] mt-0.5">
                  Isolates uninsured thermal/grid productivity losses
                </span>
              </span>
            </label>
          </div>
        </aside>

        {/* Right: Ticker Quick-Jump + Event Replay Scrubber + Equal Earth Plate */}
        <div className="space-y-6 min-w-0">
          {/* Quick Facility / Ticker Search + Dynamic 16-Week Event Replay Time Scrubber */}
          <div className="no-print bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md px-4 py-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="w-3.5 h-3.5 text-[#6b655c] dark:text-[#8f8c86] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search ticker, parent firm, or facility (e.g., DUK, NEE, XOM, MT)..."
                  aria-label="Search ticker, corporate parent, or physical facility"
                  className="w-full pl-8 pr-8 py-1.5 text-xs bg-[#f9f8f4] dark:bg-[#0f0f0f] text-[#141414] dark:text-[#f4f3ef] placeholder:text-[#7c756c] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded focus:outline-none focus:border-[#9f1d35] dark:focus:border-[#dc2626]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-[#6b655c] hover:text-[#141414] dark:hover:text-white cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              {searchQuery.trim() && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {assets
                    .filter((a) => {
                      const q = searchQuery.trim().toLowerCase();
                      return (
                        a.name.toLowerCase().includes(q) ||
                        a.parent.ticker.toLowerCase().includes(q) ||
                        a.parent.name.toLowerCase().includes(q) ||
                        a.country.toLowerCase().includes(q)
                      );
                    })
                    .slice(0, 4)
                    .map((match) => (
                      <button
                        key={match.id}
                        type="button"
                        onClick={() => onSelectAsset(match.id)}
                        className="px-2 py-1 text-[11px] font-mono rounded border border-[#cfc8bc] dark:border-[#2e2e33] bg-[#f9f8f4] dark:bg-[#202023] text-[#141414] dark:text-[#f4f3ef] hover:border-[#9f1d35] cursor-pointer"
                      >
                        {match.parent.ticker} · {match.name.slice(0, 20)}
                      </button>
                    ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#d8d1c5] dark:border-[#242428]">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onToggleReplay}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-[#9f1d35] dark:bg-[#c81e3a] text-white hover:opacity-90 transition-opacity cursor-pointer"
              >
                {isReplaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    <span>Pause Replay</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    <span>Play 16-Week Replay</span>
                  </>
                )}
              </button>
              <div className="text-xs">
                <span className="font-mono font-semibold text-[#141414] dark:text-[#f4f3ef] tabular-nums">
                  {replayWeekIndex === 15
                    ? 'W0 · Satellite Overpass Peak'
                    : `W−${15 - replayWeekIndex} · Pre-Shock Build-Up`}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 flex-1 min-w-[220px] max-w-md">
              <span className="text-[11px] font-mono text-[#6b655c] dark:text-[#8f8c86]">W−15</span>
              <input
                type="range"
                aria-label="16-Week Satellite Replay Scrubber"
                min={0}
                max={15}
                step={1}
                value={replayWeekIndex}
                onChange={(e) => onChangeReplayWeek(Number(e.target.value))}
                className="flex-1 accent-[#9f1d35] dark:accent-[#dc2626] cursor-pointer"
              />
              <span className="text-[11px] font-mono font-semibold text-[#9f1d35] dark:text-[#f87171]">
                W0
              </span>
            </div>
            </div>
          </div>

          <EditorialFigureFrame
            svgRef={mapSvgRef}
            exportFilename={`meridian_equal_earth_${config.hazardFeed}_w${replayWeekIndex - 15}`}
            toolbarLeft={
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1 p-0.5 bg-[#e8e3dc] dark:bg-[#0f0f0f] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md">
                  {(Object.keys(REGION_VIEWS) as MapRegion[]).map((reg) => (
                    <button
                      key={reg}
                      type="button"
                      onClick={() => handleSelectRegion(reg)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        region === reg
                          ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white'
                          : 'text-[#4a4640] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white'
                      }`}
                    >
                      {REGION_VIEWS[reg].label}
                    </button>
                  ))}
                </div>

                <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#e8e3dc] dark:bg-[#0f0f0f] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md">
                  <button
                    type="button"
                    onClick={() => setZoomFactor((z) => Math.min(3.5, Number((z + 0.35).toFixed(2))))}
                    title="Zoom in map"
                    aria-label="Zoom in map"
                    className="p-1 text-[#4a4640] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setZoomFactor((z) => {
                        const next = Math.max(1.0, Number((z - 0.35).toFixed(2)));
                        if (next === 1.0) setPanOffset({ x: 0, y: 0 });
                        return next;
                      });
                    }}
                    title="Zoom out map"
                    aria-label="Zoom out map"
                    className="p-1 text-[#4a4640] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  {(zoomFactor > 1.0 || panOffset.x !== 0 || panOffset.y !== 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setZoomFactor(1.0);
                        setPanOffset({ x: 0, y: 0 });
                      }}
                      title="Reset map zoom and pan"
                      aria-label="Reset map zoom and pan"
                      className="p-1 text-[#9f1d35] dark:text-[#f87171] hover:opacity-80 cursor-pointer"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            }
          >
            <div className="relative">
              <svg
                ref={mapSvgRef}
                viewBox={`0 0 ${PLATE_W} ${PLATE_H}`}
                className={`w-full h-auto block select-none ${
                  isDragging
                    ? 'cursor-grabbing'
                    : zoomFactor > 1.0 || region !== 'global'
                      ? 'cursor-grab'
                      : 'cursor-crosshair'
                }`}
                onMouseDown={handleMapMouseDown}
                onMouseMove={handleMapMouseMove}
                onMouseUp={handleMapMouseUp}
                onMouseLeave={() => {
                  handleMapMouseUp();
                  setHoveredCoord(null);
                  setHoveredAssetId(null);
                }}
                role="img"
                aria-label="Equal Earth global physical asset satellite shock monograph figure"
              >
                <defs>
                  <clipPath id="equal-earth-clip">
                    {REGION_VIEWS[region].clipGlobe && zoomFactor <= 1.05 ? (
                      <path d={spherePath} />
                    ) : (
                      <rect
                        x={36}
                        y={MAP_TOP}
                        width={PLATE_W - 72}
                        height={MAP_BOTTOM - MAP_TOP}
                      />
                    )}
                  </clipPath>
                  <linearGradient id="editorial-risk-ramp" x1="0%" y1="0%" x2="100%" y2="0%">
                    {EDITORIAL.heatRamp.map((hex, i) => (
                      <stop
                        key={hex}
                        offset={`${(i / (EDITORIAL.heatRamp.length - 1)) * 100}%`}
                        stopColor={hex}
                      />
                    ))}
                  </linearGradient>
                </defs>

                {/* Pure White Figure Canvas (#ffffff) */}
                <rect x={0} y={0} width={PLATE_W} height={PLATE_H} fill={EDITORIAL.canvas} />

                {/* Editorial Top Header Band */}
                <EditorialSvgHeader
                  width={PLATE_W}
                  kicker={`MERIDIAN SPATIAL FINANCE  ·  ${feedMeta.shortLabel.toUpperCase()} (${replayWeekIndex === 15 ? 'W0 PEAK' : `W−${15 - replayWeekIndex}`})`}
                  title="Asset-Level Physical Climate Shocks Mapped to Corporate Ownership"
                  subtitle={`Standardized ${feedMeta.metricName} (${config.bufferKm.toFixed(1)} km polygon buffer) across ${assets.length} resolved facilities; Antarctica excluded.`}
                />

                {/* Map Region Clipped to Equal Earth Curved Globe Outline */}
                <g clipPath="url(#equal-earth-clip)">
                  {/* Soft Glacial Pearl-Blue Ocean (#eef4f8) */}
                  {REGION_VIEWS[region].clipGlobe && zoomFactor <= 1.05 ? (
                    <path d={spherePath} fill={EDITORIAL.oceanPearl} />
                  ) : (
                    <rect
                      x={36}
                      y={MAP_TOP}
                      width={PLATE_W - 72}
                      height={MAP_BOTTOM - MAP_TOP}
                      fill={EDITORIAL.oceanPearl}
                    />
                  )}

                  {/* Subtle Graticules (#cbd5e1) */}
                  <path
                    d={graticulePath}
                    fill="none"
                    stroke={EDITORIAL.graticuleSlate}
                    strokeWidth={0.55}
                    strokeOpacity={0.75}
                  />

                  {/* Dotted Antique-Gold Equator & Tropics (#b08d57) */}
                  <path
                    d={referenceParallels.equator}
                    fill="none"
                    stroke={EDITORIAL.dividerGold}
                    strokeWidth={0.95}
                    strokeDasharray="2.5 3.5"
                    strokeOpacity={0.85}
                  />
                  <path
                    d={referenceParallels.cancer}
                    fill="none"
                    stroke={EDITORIAL.dividerGold}
                    strokeWidth={0.75}
                    strokeDasharray="1.8 4.2"
                    strokeOpacity={0.62}
                  />
                  <path
                    d={referenceParallels.capricorn}
                    fill="none"
                    stroke={EDITORIAL.dividerGold}
                    strokeWidth={0.75}
                    strokeDasharray="1.8 4.2"
                    strokeOpacity={0.62}
                  />

                  {/* Vector Natural Earth Land Boundaries with White Borders */}
                  <g>
                    {countryPaths.map((c) => (
                      <path
                        key={String(c.id)}
                        d={c.d}
                        fill={EDITORIAL.landWarm}
                        stroke="#ffffff"
                        strokeWidth={0.75}
                      />
                    ))}
                  </g>

                  {/* Inverse-Distance Spatial Weight Links W (Royal Prussian Blue) */}
                  {config.showSpatialWeights && (
                    <g>
                      {spatialLinks.map((link) => {
                        const p1 = projection([link.source.lon, link.source.lat]);
                        const p2 = projection([link.target.lon, link.target.lat]);
                        if (!p1 || !p2) return null;
                        return (
                          <line
                            key={`${link.source.id}-${link.target.id}`}
                            x1={p1[0]}
                            y1={p1[1]}
                            x2={p2[0]}
                            y2={p2[1]}
                            stroke={EDITORIAL.prussianBlue}
                            strokeOpacity={Math.min(0.75, 0.28 + link.weight * 14)}
                            strokeWidth={1.1}
                            strokeDasharray="3 2"
                          />
                        );
                      })}
                    </g>
                  )}

                  {/* Facility Proportional Bubbles Colored by Sequential Risk Ramp */}
                  <g>
                    {assets.map((asset) => {
                      const pt = projection([asset.lon, asset.lat]);
                      if (!pt) return null;
                      const [cx, cy] = pt;
                      const isSelected = selectedAsset?.id === asset.id;
                      const isHovered = hoveredAssetId === asset.id;
                      const fillHex = shockToRiskColor(asset.adjustedZScore);
                      const r = getCapacityBubbleRadius(asset);
                      const bufferR = r + config.bufferKm * 2.1;

                      return (
                        <g
                          key={asset.id}
                          transform={`translate(${cx}, ${cy})`}
                          onClick={() => onSelectAsset(asset.id)}
                          onMouseEnter={() => setHoveredAssetId(asset.id)}
                          onMouseLeave={() => setHoveredAssetId(null)}
                          className="cursor-pointer"
                        >
                          <circle
                            r={bufferR}
                            fill={fillHex}
                            fillOpacity={isSelected ? 0.22 : 0.1}
                            stroke={isSelected ? EDITORIAL.obsidian : fillHex}
                            strokeOpacity={isSelected ? 0.9 : 0.45}
                            strokeWidth={isSelected ? 1.3 : 0.75}
                          />
                          <circle
                            r={isSelected || isHovered ? r + 1.2 : r}
                            fill={fillHex}
                            stroke="#ffffff"
                            strokeWidth={1.4}
                          />
                        </g>
                      );
                    })}
                  </g>
                </g>

                {/* Crisp Globe Border Outline */}
                {REGION_VIEWS[region].clipGlobe && zoomFactor <= 1.05 ? (
                  <path
                    d={spherePath}
                    fill="none"
                    stroke={EDITORIAL.spineSlate}
                    strokeWidth={0.95}
                  />
                ) : (
                  <rect
                    x={36}
                    y={MAP_TOP}
                    width={PLATE_W - 72}
                    height={MAP_BOTTOM - MAP_TOP}
                    fill="none"
                    stroke={EDITORIAL.spineSlate}
                    strokeWidth={0.95}
                  />
                )}

                {/* White-Bordered Editorial Callout Pill with Leader Arrow in Open Whitespace */}
                {selectedAsset && calloutBox && (
                  <g className="pointer-events-none">
                    <line
                      x1={calloutBox.ax}
                      y1={calloutBox.ay}
                      x2={
                        calloutBox.preferRight
                          ? calloutBox.bx
                          : calloutBox.bx + calloutBox.boxW
                      }
                      y2={calloutBox.by + calloutBox.boxH / 2}
                      stroke={EDITORIAL.dividerGold}
                      strokeWidth={1.15}
                    />
                    <circle
                      cx={calloutBox.ax}
                      cy={calloutBox.ay}
                      r={2.8}
                      fill="#ffffff"
                      stroke={EDITORIAL.obsidian}
                      strokeWidth={1.3}
                    />
                    <rect
                      x={calloutBox.bx}
                      y={calloutBox.by}
                      width={calloutBox.boxW}
                      height={calloutBox.boxH}
                      rx={3}
                      fill="#ffffff"
                      stroke={EDITORIAL.dividerGold}
                      strokeWidth={1.05}
                    />
                    <text
                      x={calloutBox.bx + 9}
                      y={calloutBox.by + 17}
                      fill={EDITORIAL.obsidian}
                      fontFamily={EDITORIAL.fontSerif}
                      fontWeight={700}
                      fontSize={10.5}
                    >
                      {selectedAsset.name.length > 24
                        ? selectedAsset.name.slice(0, 23) + '…'
                        : selectedAsset.name}
                    </text>
                    <text
                      x={calloutBox.bx + 9}
                      y={calloutBox.by + 33}
                      fill={EDITORIAL.imperialClaret}
                      fontFamily={EDITORIAL.fontMono}
                      fontWeight={600}
                      fontSize={10}
                    >
                      {selectedAsset.parent.ticker} · +{selectedAsset.adjustedZScore.toFixed(2)}σ (w=
                      {(selectedAsset.portfolioWeight * 100).toFixed(0)}%)
                    </text>
                  </g>
                )}

                {/* 3-Module Editorial Bottom Dock (Colorbar | Bubble Legend | Alabaster 3-Metric KPI Card) */}
                <g transform="translate(36, 564)">
                  {/* Module 1: Slim Horizontal Sequential Risk Ramp Colorbar */}
                  <g>
                    <text
                      x={0}
                      y={11}
                      fill={EDITORIAL.obsidian}
                      fontFamily={EDITORIAL.fontSans}
                      fontWeight={600}
                      fontSize={9.5}
                    >
                      Standardized Physical Anomaly (Z-Score)
                    </text>
                    <rect
                      x={0}
                      y={19}
                      width={260}
                      height={11}
                      rx={1.5}
                      fill="url(#editorial-risk-ramp)"
                      stroke={EDITORIAL.alabasterBorder}
                      strokeWidth={0.75}
                    />
                    {[
                      { x: 0, label: '0.8σ' },
                      { x: 65, label: '1.6σ' },
                      { x: 130, label: '2.4σ' },
                      { x: 195, label: '3.2σ' },
                      { x: 260, label: '4.0σ+' },
                    ].map((t) => (
                      <text
                        key={t.label}
                        x={t.x}
                        y={43}
                        textAnchor={t.x === 0 ? 'start' : t.x === 260 ? 'end' : 'middle'}
                        fill={EDITORIAL.subtitleSlate}
                        fontFamily={EDITORIAL.fontMono}
                        fontSize={9}
                      >
                        {t.label}
                      </text>
                    ))}
                    {/* Threshold marker tick */}
                    <line
                      x1={Math.min(258, Math.max(2, ((thresholdU - 0.8) / 3.2) * 260))}
                      y1={16}
                      x2={Math.min(258, Math.max(2, ((thresholdU - 0.8) / 3.2) * 260))}
                      y2={33}
                      stroke={EDITORIAL.obsidian}
                      strokeWidth={1.2}
                    />
                  </g>

                  {/* Module 2: Proportional Bubble Capacity Legend */}
                  <g transform="translate(308, 0)">
                    <text
                      x={0}
                      y={11}
                      fill={EDITORIAL.obsidian}
                      fontFamily={EDITORIAL.fontSans}
                      fontWeight={600}
                      fontSize={9.5}
                    >
                      Asset Capacity Footprint
                    </text>
                    {[
                      { cx: 12, r: 5, label: '1 GW / 3 Mt' },
                      { cx: 92, r: 7.5, label: '3 GW / 15 Mt' },
                      { cx: 184, r: 10.5, label: '5+ GW / 30+ Mt' },
                    ].map((b) => (
                      <g key={b.label} transform={`translate(${b.cx}, 29)`}>
                        <circle
                          r={b.r}
                          fill={EDITORIAL.alabaster}
                          stroke={EDITORIAL.obsidian}
                          strokeWidth={1}
                        />
                        <text
                          x={b.r + 7}
                          y={3.5}
                          fill={EDITORIAL.subtitleSlate}
                          fontFamily={EDITORIAL.fontMono}
                          fontSize={8.8}
                        >
                          {b.label}
                        </text>
                      </g>
                    ))}
                    <text
                      x={0}
                      y={53}
                      fill={EDITORIAL.footerSlate}
                      fontFamily={EDITORIAL.fontSans}
                      fontSize={8.5}
                    >
                      Dashed blue chords: inverse-distance W ({config.spatialCutoffKm} km)
                    </text>
                  </g>

                  {/* Module 3: Warm Alabaster Ivory 3-Metric Telemetry KPI Card */}
                  <g transform="translate(612, 0)">
                    <rect
                      x={0}
                      y={0}
                      width={356}
                      height={58}
                      rx={3}
                      fill={EDITORIAL.alabaster}
                      stroke={EDITORIAL.alabasterBorder}
                      strokeWidth={0.9}
                    />
                    <g transform="translate(14, 17)">
                      <text
                        fill={EDITORIAL.footerSlate}
                        fontFamily={EDITORIAL.fontSans}
                        fontSize={8.5}
                        fontWeight={600}
                      >
                        RESOLVED ASSETS
                      </text>
                      <text
                        y={22}
                        fill={EDITORIAL.obsidian}
                        fontFamily={EDITORIAL.fontMono}
                        fontSize={16}
                        fontWeight={600}
                      >
                        {assets.length}
                      </text>
                    </g>
                    <line
                      x1={118}
                      y1={10}
                      x2={118}
                      y2={48}
                      stroke={EDITORIAL.alabasterBorder}
                      strokeWidth={0.8}
                    />
                    <g transform="translate(132, 17)">
                      <text
                        fill={EDITORIAL.footerSlate}
                        fontFamily={EDITORIAL.fontSans}
                        fontSize={8.5}
                        fontWeight={600}
                      >
                        TAIL SHOCKS (&gt;u)
                      </text>
                      <text
                        y={22}
                        fill={EDITORIAL.imperialClaret}
                        fontFamily={EDITORIAL.fontMono}
                        fontSize={16}
                        fontWeight={600}
                      >
                        {tailCount} ({Math.round((tailCount / Math.max(1, assets.length)) * 100)}%)
                      </text>
                    </g>
                    <line
                      x1={246}
                      y1={10}
                      x2={246}
                      y2={48}
                      stroke={EDITORIAL.alabasterBorder}
                      strokeWidth={0.8}
                    />
                    <g transform="translate(260, 17)">
                      <text
                        fill={EDITORIAL.footerSlate}
                        fontFamily={EDITORIAL.fontSans}
                        fontSize={8.5}
                        fontWeight={600}
                      >
                        MORAN&apos;S I
                      </text>
                      <text
                        y={22}
                        fill={EDITORIAL.prussianBlue}
                        fontFamily={EDITORIAL.fontMono}
                        fontSize={16}
                        fontWeight={600}
                      >
                        {moransI.toFixed(3)}
                      </text>
                    </g>
                  </g>
                </g>

                {/* Bottom Micro-Footer */}
                <EditorialSvgFooter
                  width={PLATE_W}
                  height={PLATE_H}
                  source={`Source: Global Energy Monitor, Climate TRACE, ${feedMeta.satellite}.`}
                  methodology="Projection: Equal Earth (EPSG:8857) · Dotted gold: Equator & Tropics · 300 DPI Monograph"
                />
              </svg>

              {/* Subtle Interactive Crosshair Coordinate Overlay (excluded from static layout crowding) */}
              {hoveredCoord && (
                <div className="absolute top-2 right-3 bg-[#f9f8f4]/95 border border-[#d6d3cb] rounded px-2.5 py-1 text-[11px] font-mono tabular-nums text-[#0f172a] flex items-center gap-1.5 pointer-events-none">
                  <Crosshair className="w-3 h-3 text-[#9a7332]" />
                  <span>
                    {hoveredCoord.lat >= 0
                      ? `${hoveredCoord.lat.toFixed(2)}°N`
                      : `${Math.abs(hoveredCoord.lat).toFixed(2)}°S`}{' '}
                    /{' '}
                    {hoveredCoord.lon >= 0
                      ? `${hoveredCoord.lon.toFixed(2)}°E`
                      : `${Math.abs(hoveredCoord.lon).toFixed(2)}°W`}
                  </span>
                </div>
              )}
            </div>
          </EditorialFigureFrame>

          {/* Selected Facility Ownership Tree & Pure-White Editorial Sparkline */}
          {selectedAsset ? (
            <section className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md p-5">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#cfc8bc] dark:border-[#2a2a2e]">
                <div>
                  <div className="text-xs text-[#5a544c] dark:text-[#a8a59e] font-mono">
                    {selectedAsset.gemId} · {selectedAsset.country} ·{' '}
                    {selectedAsset.lat.toFixed(3)}°, {selectedAsset.lon.toFixed(3)}°
                  </div>
                  <h3 className="mt-1 text-base font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]">
                    {selectedAsset.name}
                  </h3>
                  <div className="mt-1 text-xs text-[#4a4640] dark:text-[#a8a59e]">
                    {selectedAsset.facilityType} · Capacity{' '}
                    <span className="font-mono tabular-nums text-[#141414] dark:text-[#f4f3ef]">
                      {selectedAsset.capacityValue.toLocaleString()} {selectedAsset.capacityUnit}
                    </span>{' '}
                    ·{' '}
                    {selectedAsset.anticipation === 'unforecastable'
                      ? 'Unforecastable Shock'
                      : 'Forecastable Storm'}{' '}
                    ·{' '}
                    {selectedAsset.isBusinessInterruption
                      ? 'Business-Interruption Exposure'
                      : 'Insured Property Exposure'}
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs text-[#5a544c] dark:text-[#a8a59e]">
                    Standardized Anomaly ({feedMeta.shortLabel})
                  </div>
                  <div className="mt-0.5 flex items-baseline justify-end gap-2">
                    <span
                      className={`text-2xl font-mono font-semibold tabular-nums ${
                        selectedAsset.isTailShock
                          ? 'text-[#9f1d35] dark:text-[#f87171]'
                          : 'text-[#141414] dark:text-[#f4f3ef]'
                      }`}
                    >
                      +{selectedAsset.adjustedZScore.toFixed(2)} σ
                    </span>
                    <span className="text-xs font-medium text-[#5a544c] dark:text-[#a8a59e]">
                      {selectedAsset.isTailShock ? 'Tail Shock' : 'Core Anomaly'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs font-mono text-[#5a544c] dark:text-[#8f8c86]">
                    {selectedAsset.rawPhysicalReading[config.hazardFeed]}
                  </div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 xl:grid-cols-[1fr_350px] gap-6 items-center">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <div className="text-xs text-[#5a544c] dark:text-[#a8a59e]">Ultimate Parent</div>
                    <div className="mt-1 text-sm font-semibold text-[#141414] dark:text-[#f4f3ef]">
                      {selectedAsset.parent.name}
                    </div>
                    <div className="mt-0.5 text-xs font-mono text-[#5a544c] dark:text-[#8f8c86]">
                      {selectedAsset.parent.ticker} ({selectedAsset.parent.exchange})
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#5a544c] dark:text-[#a8a59e]">
                      Security Identifiers
                    </div>
                    <div className="mt-1 text-xs font-mono text-[#141414] dark:text-[#f4f3ef]">
                      ISIN: {selectedAsset.parent.isin}
                    </div>
                    <div className="mt-0.5 text-[11px] font-mono text-[#5a544c] dark:text-[#8f8c86] truncate">
                      LEI: {selectedAsset.parent.lei.slice(0, 14)}…
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#5a544c] dark:text-[#a8a59e]">
                      Ownership Weight (w_a,i)
                    </div>
                    <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-[#141414] dark:text-[#f4f3ef]">
                      {(selectedAsset.portfolioWeight * 100).toFixed(1)}%
                    </div>
                    <div className="mt-0.5 text-xs font-mono text-[#5a544c] dark:text-[#8f8c86] tabular-nums">
                      Equity Stake: {selectedAsset.ownershipStakePct}%
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#5a544c] dark:text-[#a8a59e]">
                      Pre-Earnings Window
                    </div>
                    <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-[#9f1d35] dark:text-[#f87171]">
                      T−{selectedAsset.parent.nextEarningsDays} days
                    </div>
                    <div className="mt-1 flex flex-col items-start gap-0.5">
                      <button
                        type="button"
                        onClick={onNavigateEconometrics}
                        className="text-xs font-medium text-[#9f1d35] dark:text-[#f87171] hover:underline underline-offset-2 cursor-pointer"
                      >
                        Overlay firm on Event Study →
                      </button>
                      <button
                        type="button"
                        onClick={onNavigateTailRisk}
                        className="text-xs font-medium text-[#4a4640] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white hover:underline underline-offset-2 cursor-pointer"
                      >
                        Inspect parent in Tail Risk →
                      </button>
                    </div>
                  </div>
                </div>

                {/* Pure White Editorial Trajectory Plate */}
                <div className="bg-white border border-[#d6d3cb] rounded p-3">
                  <div className="flex items-center justify-between text-[11px] mb-1.5">
                    <span className="font-serif font-semibold text-[#0f172a]">
                      A. 16-Week Z-Score Trajectory
                    </span>
                    <span className="font-mono text-[#9f1d35]">u = {thresholdU.toFixed(2)}σ</span>
                  </div>
                  <AssetSparkline
                    series={selectedAsset.weeklySeries[config.hazardFeed]}
                    thresholdU={thresholdU}
                    activeWeekIndex={replayWeekIndex}
                  />
                </div>
              </div>
            </section>
          ) : (
            <section className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md p-8 text-center">
              <p className="text-sm text-[#4a4640] dark:text-[#a8a59e]">
                No physical facilities match the active referee filter combination.
              </p>
              <button
                type="button"
                onClick={() =>
                  onUpdateConfig({
                    anticipationFilter: 'all',
                    strictUnchangedOwnership: false,
                    businessInterruptionOnly: false,
                  })
                }
                className="mt-3 px-4 py-2 text-xs font-medium text-white bg-[#9f1d35] dark:bg-[#c81e3a] rounded hover:opacity-90 cursor-pointer"
              >
                Clear Identification Filters
              </button>
            </section>
          )}

          {/* Live 14-Day Global Shock Monitor (Top 10 Exposed Firms) */}
          {liveMonitor && liveMonitor.top10.length > 0 && (
            <section className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#cfc8bc] dark:border-[#2a2a2e] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]">
                    Live {liveMonitor.windowDays}-Day Global Physical Shock Monitor (Top 10 Firms)
                  </h3>
                  <p className="text-[11px] text-[#5a544c] dark:text-[#a8a59e] mt-0.5">
                    Ranked portfolio-weighted wet-bulb z-scores across {liveMonitor.facilitiesMonitored}{' '}
                    facilities ({liveMonitor.feedMode}). Click any row to focus its hotspot on the map.
                  </p>
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#9f1d35]/10 text-[#9f1d35] dark:text-[#f87171]">
                  Updated {liveMonitor.updatedAt.slice(0, 10)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#d8d1c5] dark:border-[#2a2a2e] text-[11px] font-semibold text-[#5a544c] dark:text-[#a8a59e]">
                      <th className="py-2 px-4 whitespace-nowrap">Rank</th>
                      <th className="py-2 px-4 whitespace-nowrap">Ticker · Parent</th>
                      <th className="py-2 px-4 whitespace-nowrap">Hotspot Facility</th>
                      <th className="py-2 px-4 text-right whitespace-nowrap">Portfolio Z</th>
                      <th className="py-2 px-4 text-right whitespace-nowrap">Max Tw</th>
                      <th className="py-2 px-4 text-right whitespace-nowrap">Peak Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e2dcd0] dark:divide-[#242428] font-mono tabular-nums">
                    {liveMonitor.top10.slice(0, 10).map((entry) => (
                      <tr
                        key={entry.firm_id}
                        onClick={() => onSelectAsset(entry.hotspot_asset_id)}
                        className={`cursor-pointer transition-colors hover:bg-[#ebe5da] dark:hover:bg-[#1f1f24] ${
                          selectedAssetId === entry.hotspot_asset_id
                            ? 'bg-[#9f1d35]/10 dark:bg-[#9f1d35]/20'
                            : ''
                        }`}
                      >
                        <td className="py-2 px-4 font-semibold text-[#8c6b2a] dark:text-[#d4b06a]">
                          #{entry.rank}
                        </td>
                        <td className="py-2 px-4 font-sans">
                          <span className="font-mono font-semibold text-[#141414] dark:text-[#f4f3ef]">
                            {entry.ticker}
                          </span>{' '}
                          <span className="text-[#5a544c] dark:text-[#a8a59e]">{entry.parent_name}</span>
                        </td>
                        <td className="py-2 px-4 font-sans text-[#4a4640] dark:text-[#c7c4bc]">
                          {entry.hotspot_asset_name} ({entry.hotspot_country})
                        </td>
                        <td className="py-2 px-4 text-right font-semibold text-[#9f1d35] dark:text-[#f87171] whitespace-nowrap">
                          +{entry.portfolio_shock_z.toFixed(2)}σ
                        </td>
                        <td className="py-2 px-4 text-right text-[#141414] dark:text-[#f4f3ef] whitespace-nowrap">
                          {entry.max_wb_c.toFixed(1)} °C
                        </td>
                        <td className="py-2 px-4 text-right text-[#5a544c] dark:text-[#8f8c86] whitespace-nowrap">
                          {entry.peak_date}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Asset-to-Owner Registry Table */}
      <section className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-[#cfc8bc] dark:border-[#2a2a2e] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]">
              Asset-to-Owner Registry (assets_owners.parquet)
            </h2>
            <p className="text-xs text-[#5a544c] dark:text-[#a8a59e] mt-0.5">
              Click any physical facility row to focus its satellite footprint and Equal Earth callout.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onOpenCsvUpload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#b08d57] rounded bg-[#f9f8f4] dark:bg-[#202023] text-[#141414] dark:text-[#f4f3ef] hover:border-[#9f1d35] transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#9a7332]" />
              <span>{hasCustomData ? 'Custom CSV Active' : 'Upload Facility CSV'}</span>
            </button>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6b655c] dark:text-[#8f8c86] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter asset, ticker, ISIN..."
                className="pl-8 pr-3 py-1.5 text-xs bg-[#f9f8f4] dark:bg-[#0f0f0f] text-[#141414] dark:text-[#f4f3ef] placeholder:text-[#7c756c] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded focus:outline-none focus:border-[#9f1d35] dark:focus:border-[#dc2626] w-48"
              />
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-[#e8e3dc] dark:bg-[#0f0f0f] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md overflow-x-auto">
              {sectors.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setSectorFilter(sec)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sectorFilter === sec
                      ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white'
                      : 'text-[#4a4640] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white'
                  }`}
                >
                  {sec}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#cfc8bc] dark:border-[#2a2a2e] bg-[#ebe6de] dark:bg-[#141416] text-[11px] font-semibold text-[#5a544c] dark:text-[#a8a59e]">
                <th className="py-2.5 px-4">Facility / GEM ID</th>
                <th className="py-2.5 px-4">Ultimate Parent</th>
                <th className="py-2.5 px-4">ISIN</th>
                <th className="py-2.5 px-4">Country</th>
                <th className="py-2.5 px-4 text-right">Stake %</th>
                <th className="py-2.5 px-4 text-right">Weight (w_a,i)</th>
                <th className="py-2.5 px-4 text-right">Shock Z_a,t</th>
                <th className="py-2.5 px-4 text-right">Classification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ded8cd] dark:divide-[#242428] text-xs">
              {filteredTableAssets.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-8 text-center text-[#5a544c] dark:text-[#a8a59e]"
                  >
                    No matching assets in current filter view.
                  </td>
                </tr>
              ) : (
                filteredTableAssets.map((asset) => {
                  const isSel = selectedAsset?.id === asset.id;
                  return (
                    <tr
                      key={asset.id}
                      onClick={() => onSelectAsset(asset.id)}
                      className={`cursor-pointer transition-colors ${
                        isSel
                          ? 'bg-[#9f1d35]/10 dark:bg-[#c81e3a]/15'
                          : 'hover:bg-[#ebe6de]/70 dark:hover:bg-[#1f1f23]'
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-[#141414] dark:text-[#f4f3ef]">
                          {asset.name}
                        </div>
                        <div className="text-[11px] font-mono text-[#5a544c] dark:text-[#8f8c86]">
                          {asset.gemId}
                        </div>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-[#141414] dark:text-[#e4e2dc]">
                          {asset.parent.name}
                        </div>
                        <div className="text-[11px] font-mono text-[#5a544c] dark:text-[#8f8c86]">
                          {asset.parent.ticker} · {asset.parent.sector}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-[#4a4640] dark:text-[#a8a59e] tabular-nums">
                        {asset.parent.isin}
                      </td>
                      <td className="py-2.5 px-4 text-[#4a4640] dark:text-[#c7c4bc]">
                        {asset.country}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#4a4640] dark:text-[#c7c4bc]">
                        {asset.ownershipStakePct.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#141414] dark:text-[#f4f3ef]">
                        {(asset.portfolioWeight * 100).toFixed(1)}%
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${
                          asset.isTailShock
                            ? 'text-[#9f1d35] dark:text-[#f87171]'
                            : asset.adjustedZScore >= 2.2
                              ? 'text-[#b07d2b] dark:text-[#eab308]'
                              : 'text-[#141414] dark:text-[#f4f3ef]'
                        }`}
                      >
                        +{asset.adjustedZScore.toFixed(2)} σ
                      </td>
                      <td className="py-2.5 px-4 text-right text-[11px] text-[#5a544c] dark:text-[#a8a59e]">
                        {asset.isTailShock ? (
                          <span className="font-semibold text-[#9f1d35] dark:text-[#f87171]">
                            Tail Exceedance
                          </span>
                        ) : (
                          <span>
                            {asset.anticipation === 'unforecastable' ? 'Surprise' : 'Forecastable'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

const AssetSparkline: React.FC<{
  series: number[];
  thresholdU: number;
  activeWeekIndex: number;
}> = ({ series, thresholdU, activeWeekIndex }) => {
  const w = 320;
  const h = 90;
  const padL = 28;
  const padR = 10;
  const padT = 8;
  const padB = 20;
  const minY = -1.2;
  const maxY = Math.max(4.2, thresholdU + 0.8, ...series);

  const xScale = (idx: number) =>
    padL + (idx / Math.max(1, series.length - 1)) * (w - padL - padR);
  const yScale = (val: number) =>
    padT + ((maxY - val) / (maxY - minY)) * (h - padT - padB);

  const lineD = series
    .map((v, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yScale(v).toFixed(1)}`)
    .join(' ');

  const threshY = yScale(thresholdU);
  const zeroY = yScale(0);
  const activeX = xScale(Math.min(series.length - 1, Math.max(0, activeWeekIndex)));

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto block bg-white">
      {/* Subtle gridlines */}
      <line x1={padL} y1={zeroY} x2={w - padR} y2={zeroY} stroke={EDITORIAL.gridSlate} strokeWidth={0.75} />
      {/* Active replay week vertical cursor */}
      <line
        x1={activeX}
        y1={padT}
        x2={activeX}
        y2={h - padB}
        stroke={EDITORIAL.burnishedGold}
        strokeWidth={1.1}
        strokeDasharray="2 2"
      />
      {/* Left & Bottom Slate Spines (top/right removed) */}
      <line x1={padL} y1={padT} x2={padL} y2={h - padB} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />
      <line x1={padL} y1={h - padB} x2={w - padR} y2={h - padB} stroke={EDITORIAL.spineSlate} strokeWidth={0.85} />

      {/* GPD Threshold u (Imperial Claret) */}
      <line
        x1={padL}
        y1={threshY}
        x2={w - padR}
        y2={threshY}
        stroke={EDITORIAL.imperialClaret}
        strokeWidth={1.1}
        strokeDasharray="3 2.5"
      />

      {/* Primary Royal Prussian Blue Series with White-Centered Markers */}
      <path d={lineD} fill="none" stroke={EDITORIAL.prussianBlue} strokeWidth={1.8} />
      {series.map((v, idx) => {
        const isCurrent = idx === activeWeekIndex;
        return (
          <circle
            key={idx}
            cx={xScale(idx)}
            cy={yScale(v)}
            r={isCurrent ? 4.1 : 2.1}
            fill={isCurrent ? EDITORIAL.imperialClaret : '#ffffff'}
            stroke={
              isCurrent
                ? EDITORIAL.obsidian
                : v >= thresholdU
                  ? EDITORIAL.imperialClaret
                  : EDITORIAL.prussianBlue
            }
            strokeWidth={1.6}
          />
        );
      })}

      <text x={padL - 5} y={threshY + 3} textAnchor="end" fontSize={8.5} fontFamily={EDITORIAL.fontMono} fill={EDITORIAL.imperialClaret}>
        {thresholdU.toFixed(1)}
      </text>
      <text x={padL - 5} y={zeroY + 3} textAnchor="end" fontSize={8.5} fontFamily={EDITORIAL.fontMono} fill={EDITORIAL.footerSlate}>
        0.0
      </text>
      <text x={padL} y={h - 5} fontSize={8.5} fontFamily={EDITORIAL.fontMono} fill={EDITORIAL.footerSlate}>
        W−15
      </text>
      <text x={w - padR} y={h - 5} textAnchor="end" fontSize={8.5} fontFamily={EDITORIAL.fontMono} fill={EDITORIAL.obsidian}>
        W0
      </text>
    </svg>
  );
};

import React, { useState } from 'react';
import { Download, RotateCcw, Upload, X } from 'lucide-react';
import { CorporateParent, PhysicalAsset } from '../data/spatialDataset';

interface CsvUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  hasCustomData: boolean;
  onApplyCustomData: (
    assets: PhysicalAsset[],
    parents: CorporateParent[],
    mode: 'merge' | 'replace'
  ) => void;
  onResetDefault: () => void;
}

const SAMPLE_CSV = `name,parent_name,ticker,isin,sector,country,lat,lon,capacity,unit,stake_pct,shock_z,unforecastable,business_interruption
Rotterdam LNG Import Hub,Shell plc,SHEL.L,GB00BP6MXD84,Energy Infrastructure,Netherlands,51.948,4.031,12.5,Mtpa,100,3.24,1,1
Baton Rouge Refinery,ExxonMobil Corp.,XOM,US30231G1022,Energy Infrastructure,United States,30.487,-91.178,24.8,Mtpa,100,3.58,0,0
Duisburg Hydrogen Steel,Thyssenkrupp AG,TKA.DE,DE0007500001,Steel & Metals,Germany,51.501,6.734,8.9,Mtpa,100,3.06,1,1
Chennai Coastal Thermal,NTPC Limited,NTPC.NS,INE733E01010,Utilities,India,13.249,80.326,3200,MW,85,3.72,1,1
Antofagasta Desalination Plant,Antofagasta plc,ANTO.L,GB0000456144,Utilities,Chile,-23.634,-70.398,840,MW,70,2.85,1,1`;

function inferRegion(lat: number, lon: number): PhysicalAsset['region'] {
  if (lon < -30) return lat >= 12 ? 'north_america' : 'latin_america';
  if (lon >= -25 && lon <= 45 && lat >= 34) return 'europe';
  return 'asia_pacific';
}

function makeSeriesFromFinal(finalZ: number, seed: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < 15; i++) {
    const wave = Math.sin((i + seed) * 1.1) * 0.45;
    const ramp = i >= 12 ? (i - 11) * (finalZ * 0.14) : 0;
    out.push(Number((wave + ramp).toFixed(2)));
  }
  out.push(Number(finalZ.toFixed(2)));
  return out;
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

export const CsvUploadModal: React.FC<CsvUploadModalProps> = ({
  isOpen,
  onClose,
  hasCustomData,
  onApplyCustomData,
  onResetDefault,
}) => {
  const [rawText, setRawText] = useState(SAMPLE_CSV);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFilePick = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawText(reader.result);
        setErrorMsg(null);
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'meridian_byo_assets_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleParseAndApply = () => {
    setErrorMsg(null);
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) {
      setErrorMsg('Provide a header row and at least one facility data row.');
      return;
    }

    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    const colIdx = (name: string) => headers.indexOf(name);

    const iName = colIdx('name');
    const iParent = colIdx('parent_name');
    const iTicker = colIdx('ticker');
    const iIsin = colIdx('isin');
    const iSector = colIdx('sector');
    const iCountry = colIdx('country');
    const iLat = colIdx('lat');
    const iLon = colIdx('lon');
    const iCap = colIdx('capacity');
    const iUnit = colIdx('unit');
    const iStake = colIdx('stake_pct');
    const iShock = colIdx('shock_z');
    const iUnf = colIdx('unforecastable');
    const iBi = colIdx('business_interruption');

    if (iName === -1 || iLat === -1 || iLon === -1 || iShock === -1) {
      setErrorMsg('CSV requires at minimum: name, lat, lon, shock_z columns.');
      return;
    }

    const parentsMap = new Map<string, CorporateParent>();
    const assets: PhysicalAsset[] = [];

    for (let r = 1; r < lines.length; r++) {
      const cells = parseCsvLine(lines[r]);
      const name = cells[iName] || `Facility ${r}`;
      const lat = Number(cells[iLat]);
      const lon = Number(cells[iLon]);
      const shockZ = Number(cells[iShock]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(shockZ)) {
        continue;
      }

      const ticker = (iTicker !== -1 && cells[iTicker]) || `CUST${r}`;
      const parentId = `custom-${ticker.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      const parentName = (iParent !== -1 && cells[iParent]) || `${ticker} Holdings`;
      const isin = (iIsin !== -1 && cells[iIsin]) || `XX00000000${String(r).padStart(2, '0')}`;
      const rawSector = (iSector !== -1 && cells[iSector]) || 'Utilities';
      const sector: CorporateParent['sector'] =
        rawSector === 'Steel & Metals' ||
        rawSector === 'Cement & Materials' ||
        rawSector === 'Energy Infrastructure'
          ? rawSector
          : 'Utilities';
      const country = (iCountry !== -1 && cells[iCountry]) || 'Global';
      const cap = Math.max(1, Number((iCap !== -1 && cells[iCap]) || 1500));
      const rawUnit = (iUnit !== -1 && cells[iUnit]) || 'MW';
      const unit: PhysicalAsset['capacityUnit'] =
        rawUnit === 'Mtpa' || rawUnit === 'Mt/yr' ? rawUnit : 'MW';
      const stake = Math.max(5, Math.min(100, Number((iStake !== -1 && cells[iStake]) || 100)));
      const unforecastable = iUnf === -1 ? true : cells[iUnf] !== '0';
      const isBi = iBi === -1 ? true : cells[iBi] !== '0';

      if (!parentsMap.has(parentId)) {
        parentsMap.set(parentId, {
          id: parentId,
          name: parentName,
          ticker,
          exchange: 'CUSTOM',
          isin,
          lei: `CUSTOMLEI${r.toString().padStart(11, '0')}`,
          sector,
          hqCountry: country,
          marketCapUsdBn: 32.5,
          propertyInsuranceRatio: isBi ? 0.35 : 0.6,
          baselineCdsBps: 105,
          nextEarningsDays: 15,
        });
      }

      assets.push({
        id: `custom-asset-${r}-${Date.now()}`,
        gemId: `BYO-${String(r).padStart(6, '0')}`,
        name,
        parentId,
        country,
        region: inferRegion(lat, lon),
        lat,
        lon,
        facilityType: `${sector} Asset`,
        capacityValue: cap,
        capacityUnit: unit,
        ownershipStakePct: stake,
        ownershipUnchangedWindow: true,
        isBusinessInterruption: isBi,
        anticipation: unforecastable ? 'unforecastable' : 'forecastable',
        shocks: {
          era5_wetbulb: Number(shockZ.toFixed(2)),
          sentinel1_sar: Number((shockZ * 0.94).toFixed(2)),
          modis_thermal: Number((shockZ * 0.98).toFixed(2)),
        },
        weeklySeries: {
          era5_wetbulb: makeSeriesFromFinal(shockZ, r),
          sentinel1_sar: makeSeriesFromFinal(shockZ * 0.94, r + 5),
          modis_thermal: makeSeriesFromFinal(shockZ * 0.98, r + 11),
        },
        rawPhysicalReading: {
          era5_wetbulb: `User CSV anomaly (+${shockZ.toFixed(2)} σ)`,
          sentinel1_sar: `User CSV SAR (+${(shockZ * 0.94).toFixed(2)} σ)`,
          modis_thermal: `User CSV IR (+${(shockZ * 0.98).toFixed(2)} σ)`,
        },
        lastObservedDate: '2026-08-15',
      });
    }

    if (assets.length === 0) {
      setErrorMsg('No valid rows found. Verify numeric lat, lon, and shock_z values.');
      return;
    }

    onApplyCustomData(assets, Array.from(parentsMap.values()), importMode);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-upload-title"
    >
      <div className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-[#cfc8bc] dark:border-[#2a2a2e] flex items-start justify-between gap-4">
          <div>
            <h2
              id="csv-upload-title"
              className="text-base font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]"
            >
              Bring-Your-Own Facility CSV Upload
            </h2>
            <p className="mt-0.5 text-xs text-[#5a544c] dark:text-[#a8a59e]">
              Upload or paste your geolocated physical assets to compute Equal Earth maps, Moran&apos;s
              I, GPD tail risk, and 300 DPI monographs instantly in-browser.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CSV upload modal"
            className="p-1.5 text-[#5a544c] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded border border-dashed border-[#b08d57] bg-[#f9f8f4] dark:bg-[#202023] text-[#141414] dark:text-[#f4f3ef] cursor-pointer hover:border-[#9f1d35]">
              <Upload className="w-3.5 h-3.5 text-[#9a7332]" />
              <span>Choose Local .CSV File</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => handleFilePick(e.target.files?.[0])}
                className="hidden"
              />
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#cfc8bc] dark:border-[#323238] rounded bg-[#f9f8f4] dark:bg-[#222226] text-[#141414] dark:text-[#f4f3ef] hover:border-[#9f1d35] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Sample CSV</span>
              </button>
              {hasCustomData && (
                <button
                  type="button"
                  onClick={() => {
                    onResetDefault();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#cfc8bc] dark:border-[#323238] rounded bg-[#e8e3dc] dark:bg-[#1a1a1d] text-[#141414] dark:text-[#f4f3ef] hover:border-[#9f1d35] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restore Default</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs">
            <span className="font-medium text-[#5a544c] dark:text-[#a8a59e]">Import Mode:</span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#141414] dark:text-[#f4f3ef]">
              <input
                type="radio"
                name="csv-mode"
                checked={importMode === 'merge'}
                onChange={() => setImportMode('merge')}
                className="accent-[#9f1d35] dark:accent-[#dc2626]"
              />
              <span>Append to Meridian Registry (28 + CSV)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#141414] dark:text-[#f4f3ef]">
              <input
                type="radio"
                name="csv-mode"
                checked={importMode === 'replace'}
                onChange={() => setImportMode('replace')}
                className="accent-[#9f1d35] dark:accent-[#dc2626]"
              />
              <span>Replace Entire Registry</span>
            </label>
          </div>

          <div>
            <label
              htmlFor="csv-textarea"
              className="block text-xs font-medium text-[#5a544c] dark:text-[#a8a59e] mb-1.5"
            >
              CSV Data Preview (editable directly)
            </label>
            <textarea
              id="csv-textarea"
              rows={8}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              className="w-full p-3 text-[11px] font-mono bg-[#f9f8f4] dark:bg-[#0f0f0f] text-[#141414] dark:text-[#e4e2dc] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded focus:outline-none focus:border-[#9f1d35]"
            />
          </div>

          {errorMsg && (
            <div className="text-xs font-medium text-[#9f1d35] dark:text-[#f87171]">{errorMsg}</div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#cfc8bc] dark:border-[#2a2a2e] bg-[#ebe6de] dark:bg-[#121214] flex items-center justify-between">
          <span className="text-xs text-[#5a544c] dark:text-[#a8a59e]">
            Processed 100% locally in browser memory
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-[#4a4640] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleParseAndApply}
              className="px-4 py-2 text-xs font-medium text-white bg-[#9f1d35] dark:bg-[#c81e3a] rounded hover:opacity-90 cursor-pointer"
            >
              Ingest &amp; Recalculate Models
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Copy, Download } from 'lucide-react';
import { WorkbenchConfig } from '../data/spatialDataset';
import { generatePipelineFiles } from '../utils/codeGenerators';

interface PipelineViewProps {
  config: WorkbenchConfig;
}

const PARQUET_SCHEMAS = [
  {
    file: 'assets_owners.parquet',
    producer: '01_assets.py (Python)',
    consumer: '02_satellite.py & 03_spatial_agg.R',
    rows: '42,810 facilities',
    size: '4.8 MB (Snappy)',
    columns: [
      { name: 'gem_id', type: 'string', desc: 'Global Energy Monitor / Climate TRACE ID' },
      { name: 'isin / lei', type: 'string', desc: 'OpenFIGI resolved parent identifier' },
      { name: 'latitude, longitude', type: 'float64', desc: 'EPSG:4326 facility centroid' },
      { name: 'owner_stake_pct', type: 'float32', desc: 'Ultimate parent equity stake (>=5%)' },
      { name: 'w_ai', type: 'float64', desc: 'Ownership-weighted portfolio capacity share' },
    ],
  },
  {
    file: 'asset_shocks_daily.parquet',
    producer: '02_satellite.py (Python)',
    consumer: '03_spatial_agg.R (arrow)',
    rows: '62,502,600 asset-days',
    size: '318 MB (Zstd)',
    columns: [
      { name: 'asset_id', type: 'string', desc: 'Foreign key to assets_owners.parquet' },
      { name: 'date', type: 'date32', desc: 'Satellite observation overpass date' },
      { name: 'iso_week', type: 'int16', desc: 'Calendar week (1–53) for baseline' },
      { name: 'raw_reading', type: 'float32', desc: 'ERA5 wet-bulb / SAR flood % / VIIRS MW' },
      { name: 'z_at', type: 'float32', desc: 'Standardized anomaly vs. 20-yr weekly norm' },
    ],
  },
  {
    file: 'firm_panel_weekly.parquet',
    producer: '03_spatial_agg.R (R)',
    consumer: '04_econometrics.do (StataNow)',
    rows: '418,200 firm-weeks',
    size: '28.4 MB (Snappy)',
    columns: [
      { name: 'isin', type: 'string', desc: 'Parent equity / bond issuer key' },
      { name: 'week_date', type: 'date32', desc: 'Estimation panel calendar week' },
      { name: 'shock_z', type: 'float64', desc: 'Aggregated portfolio exposure sum(w_ai * z_at)' },
      { name: 'tail_indicator', type: 'int8', desc: '1 if shock_z > GPD threshold u' },
      { name: 'car_h0 .. car_h20', type: 'float64', desc: 'Forward abnormal returns & CDS spread changes' },
    ],
  },
];

export const PipelineView: React.FC<PipelineViewProps> = ({ config }) => {
  const files = useMemo(() => generatePipelineFiles(config), [config]);
  const [activeId, setActiveId] = useState<string>(files[0].id);
  const [copied, setCopied] = useState(false);

  const activeFile = files.find((f) => f.id === activeId) ?? files[0];

  const handleCopy = () => {
    navigator.clipboard?.writeText(activeFile.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([activeFile.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.filename.includes('&') ? 'Makefile' : activeFile.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Architecture Header */}
      <section className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md p-5">
        <div className="max-w-3xl">
          <div className="text-xs font-mono text-[#9a7332] dark:text-[#d4a853]">
            Polyglot Architecture · Python + R + Stata · Apache Parquet + Quarto + 300 DPI Figures
          </div>
          <h1 className="mt-1 text-xl font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]">
            Reproducible Multi-Language Research Pipeline
          </h1>
          <p className="mt-1.5 text-sm text-[#4a4640] dark:text-[#a8a59e] leading-relaxed">
            Each language is assigned to its empirical comparative advantage—Python for geospatial
            ingestion and entity resolution, R for Equal Earth spatial figures and Extreme Value
            Theory, and Stata for high-dimensional fixed-effects identification—exchanging zero-copy
            Apache Parquet files. All scripts dynamically reflect your active workbench calibration.
          </p>
        </div>

        {/* Interactive Stage DAG Selector */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {files.map((stage, idx) => {
            const isSelected = stage.id === activeFile.id;
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => setActiveId(stage.id)}
                className={`text-left p-3.5 rounded border transition-colors cursor-pointer relative ${
                  isSelected
                    ? 'bg-[#9f1d35] dark:bg-[#c81e3a] text-white border-[#9f1d35] dark:border-[#c81e3a]'
                    : 'bg-[#f9f8f4] dark:bg-[#202023] text-[#141414] dark:text-[#e4e2dc] border-[#cfc8bc] dark:border-[#2e2e33] hover:border-[#9f1d35] dark:hover:border-[#dc2626]'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className={isSelected ? 'text-white/80' : 'text-[#5a544c] dark:text-[#8f8c86]'}>
                    {stage.stepNumber}. {stage.language}
                  </span>
                  {idx < files.length - 1 && (
                    <ArrowRight
                      className={`w-3 h-3 hidden lg:block ${
                        isSelected ? 'text-white/75' : 'text-[#8f887d] dark:text-[#6e6b66]'
                      }`}
                    />
                  )}
                </div>
                <div className="mt-1.5 text-xs font-mono font-semibold truncate">
                  {stage.filename}
                </div>
                <div
                  className={`mt-1 text-[11px] truncate ${
                    isSelected ? 'text-white/80' : 'text-[#5a544c] dark:text-[#8f8c86]'
                  }`}
                >
                  &rarr; {stage.outputArtifact}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Parameterized Code Viewer */}
      <section className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-[#cfc8bc] dark:border-[#2a2a2e] flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-mono text-[#5a544c] dark:text-[#a8a59e]">
              {activeFile.language} · Output: {activeFile.outputArtifact} · Packages:{' '}
              {activeFile.packages.join(', ')}
            </div>
            <h2 className="mt-1 text-base font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]">
              {activeFile.stepNumber}. {activeFile.title}
            </h2>
            <p className="mt-1 text-xs text-[#4a4640] dark:text-[#a8a59e] max-w-3xl">
              {activeFile.summary}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#cfc8bc] dark:border-[#323238] rounded bg-[#f9f8f4] dark:bg-[#222226] hover:border-[#9f1d35] text-[#141414] dark:text-[#f4f3ef] transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#0f766e]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#6b655c] dark:text-[#a8a59e]" />
                  <span>Copy Code</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-[#9f1d35] dark:bg-[#c81e3a] hover:opacity-90 text-white transition-opacity cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
          </div>
        </div>

        <div className="bg-[#121214] text-[#f4f3ef] p-5 overflow-x-auto">
          <pre className="text-xs font-mono leading-relaxed">
            <code>{activeFile.code}</code>
          </pre>
        </div>
      </section>

      {/* Apache Parquet Schema Interoperability Reference */}
      <section className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md p-5">
        <div className="mb-4">
          <h2 className="text-sm font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]">
            Apache Parquet Cross-Language Data Contracts
          </h2>
          <p className="text-xs text-[#5a544c] dark:text-[#a8a59e] mt-0.5">
            Columnar schemas preserve date precision, float64 coordinates, and categorical encodings
            seamlessly between Python (<code className="font-mono">pyarrow</code>), R (
            <code className="font-mono">arrow</code>), and Stata (
            <code className="font-mono">import parquet</code>).
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {PARQUET_SCHEMAS.map((schema) => (
            <div
              key={schema.file}
              className="border border-[#d6d3cb] dark:border-[#2a2a2e] rounded p-4 bg-[#f9f8f4] dark:bg-[#202023] space-y-3"
            >
              <div>
                <div className="text-xs font-mono font-semibold text-[#141414] dark:text-[#f4f3ef]">
                  {schema.file}
                </div>
                <div className="mt-0.5 text-[11px] text-[#5a544c] dark:text-[#a8a59e]">
                  {schema.producer} &rarr; {schema.consumer}
                </div>
                <div className="mt-1 text-[11px] font-mono text-[#4a4640] dark:text-[#c7c4bc] tabular-nums">
                  {schema.rows} · {schema.size}
                </div>
              </div>

              <div className="border-t border-[#d6d3cb] dark:border-[#2e2e33] pt-2.5 space-y-2">
                {schema.columns.map((col) => (
                  <div key={col.name} className="text-xs">
                    <div className="flex items-center justify-between font-mono">
                      <span className="text-[#141414] dark:text-[#f4f3ef] font-medium">
                        {col.name}
                      </span>
                      <span className="text-[11px] text-[#9f1d35] dark:text-[#f87171]">
                        {col.type}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#5a544c] dark:text-[#8f8c86]">{col.desc}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

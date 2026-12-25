import React, { useState } from 'react';
import { Check, Copy, Download, FileArchive, X } from 'lucide-react';
import { HAZARD_METADATA, WorkbenchConfig } from '../data/spatialDataset';
import { EnrichedAsset, RegressionColumn } from '../utils/econometrics';
import {
  generateActiveAssetsCsv,
  generateBibtexCitation,
  generateLatexTable,
  generatePipelineFiles,
} from '../utils/codeGenerators';
import { createZipBlob, ZipEntry } from '../utils/zipBuilder';

interface ReplicationModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: WorkbenchConfig;
  regressionTable: RegressionColumn[];
  assets: EnrichedAsset[];
}

export const ReplicationModal: React.FC<ReplicationModalProps> = ({
  isOpen,
  onClose,
  config,
  regressionTable,
  assets,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!isOpen) return null;

  const pipelineFiles = generatePipelineFiles(config);
  const latexTable = generateLatexTable(regressionTable, config);
  const bibtex = generateBibtexCitation(config);
  const activeAssetsCsv = generateActiveAssetsCsv(assets);

  const readmeContent = `# Meridian Spatial Finance — Replication Package

This archive contains the complete polyglot (Python + R + Stata + Quarto) replication repository parameterized for:

- **Earth Observation Feed**: ${HAZARD_METADATA[config.hazardFeed].label}
- **Asset Polygon Buffer**: ${config.bufferKm.toFixed(1)} km
- **Spatial Matrix W Cutoff**: ${config.spatialCutoffKm} km
- **GPD Tail Threshold**: ${config.gpdThresholdPercentile}th percentile
- **Dependent Variable**: ${config.dependentVar}
- **Fixed Effects**: ${config.feMode}
- **Standard Errors**: ${config.seMode}
- **Active Resolved Facilities**: ${assets.length}

## Quick Start

\`\`\`bash
make all
\`\`\`

## Directory Structure

- \`src/01_assets.py\` — Corporate ownership resolution & facility geocoding
- \`src/02_satellite.py\` — Satellite raster anomaly extraction
- \`src/03_spatial_agg.R\` — Portfolio shock aggregation, spdep W matrix & extRemes GPD tail fit
- \`src/04_econometrics.do\` — Stata reghdfe / xtscc local projections & esttab table export
- \`data/active_assets.csv\` — Active snapshot of resolved physical facilities
- \`output/table_spatial_main.tex\` — Publication-ready LaTeX booktabs regression table
- \`paper.qmd\` & \`Makefile\` — Single-command deterministic Quarto PDF build
- \`CITATION.bib\` — Ready-to-cite BibTeX entry
`;

  const quartoStub = `---
title: "Spatial Finance: Asset-Level Satellite Pricing of Physical Climate Shocks"
author:
  - name: "Samuel Asumadu Sarkodie"
    email: "asumadusarkodiesamuel@yahoo.com"
    orcid: "0000-0001-5035-5983"
    corresponding: true
    affiliation:
      - name: "El99Link Research and Technologies LTD, Kumasi, Ghana"
format:
  pdf:
    documentclass: article
    keep-tex: true
execute:
  echo: false
  warning: false
---

## Empirical Specification

This manuscript compiles directly from the polyglot Apache Parquet pipeline parameterized for ${HAZARD_METADATA[config.hazardFeed].shortLabel} (${config.bufferKm.toFixed(1)} km buffer, GPD ${config.gpdThresholdPercentile}th percentile).

\\input{output/table_spatial_main.tex}
`;

  const bundleItems = [
    ...pipelineFiles.map((f) => ({
      id: f.id,
      zipPath: f.filename.includes('&') ? 'Makefile' : f.filename,
      filename: f.filename.includes('&') ? 'Makefile' : f.filename.split('/').pop() || f.filename,
      label: `${f.stepNumber}. ${f.language} — ${f.title}`,
      content: f.code,
    })),
    {
      id: 'latex-table',
      zipPath: 'output/table_spatial_main.tex',
      filename: 'table_spatial_main.tex',
      label: '06. LaTeX — Main Stata esttab Regression Table',
      content: latexTable,
    },
    {
      id: 'assets-csv',
      zipPath: 'data/active_assets.csv',
      filename: 'active_assets.csv',
      label: `07. CSV — Active Facility Snapshot (${assets.length} rows)`,
      content: activeAssetsCsv,
    },
    {
      id: 'bibtex',
      zipPath: 'CITATION.bib',
      filename: 'CITATION.bib',
      label: '08. BibTeX — Working Paper & Package Citation',
      content: bibtex,
    },
  ];

  const handleCopy = (id: string, content: string) => {
    navigator.clipboard?.writeText(content);
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleDownloadFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadZip = () => {
    const entries: ZipEntry[] = [
      { path: 'meridian-replication/README.md', content: readmeContent },
      { path: 'meridian-replication/paper.qmd', content: quartoStub },
      ...bundleItems.map((item) => ({
        path: `meridian-replication/${item.zipPath}`,
        content: item.content,
      })),
    ];
    const zipBlob = createZipBlob(entries);
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meridian_replication_${config.hazardFeed}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="replication-modal-title"
    >
      <div className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md w-full max-w-2xl max-h-[86vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-[#cfc8bc] dark:border-[#2a2a2e] flex items-start justify-between gap-4">
          <div>
            <h2
              id="replication-modal-title"
              className="text-base font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]"
            >
              Export Structured Referee Replication Repository (.ZIP)
            </h2>
            <p className="mt-0.5 text-xs text-[#5a544c] dark:text-[#a8a59e]">
              Parameterized for {HAZARD_METADATA[config.hazardFeed].shortLabel} ·{' '}
              {config.bufferKm.toFixed(1)} km buffer · GPD {config.gpdThresholdPercentile}th pct ·{' '}
              {config.seMode} SEs
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 text-[#5a544c] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto divide-y divide-[#ded8cd] dark:divide-[#26262a]">
          {bundleItems.map((item) => (
            <div
              key={item.id}
              className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-xs font-mono font-semibold text-[#141414] dark:text-[#f4f3ef]">
                  {item.zipPath}
                </div>
                <div className="text-xs text-[#5a544c] dark:text-[#a8a59e] truncate">
                  {item.label}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy(item.id, item.content)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#cfc8bc] dark:border-[#323238] rounded bg-[#f9f8f4] dark:bg-[#222226] hover:border-[#9f1d35] text-[#141414] dark:text-[#f4f3ef] cursor-pointer"
                >
                  {copiedKey === item.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#0f766e]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#6b655c] dark:text-[#a8a59e]" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadFile(item.filename, item.content)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#cfc8bc] dark:border-[#323238] rounded bg-[#e8e3dc] dark:bg-[#1a1a1d] hover:border-[#9f1d35] text-[#141414] dark:text-[#f4f3ef] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#6b655c] dark:text-[#a8a59e]" />
                  <span>Save</span>
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-3.5 border-t border-[#cfc8bc] dark:border-[#2a2a2e] bg-[#ebe6de] dark:bg-[#121214] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => handleCopy('bibtex-quick', bibtex)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#b08d57] rounded bg-[#f9f8f4] dark:bg-[#202023] text-[#141414] dark:text-[#f4f3ef] hover:border-[#9f1d35] cursor-pointer"
          >
            {copiedKey === 'bibtex-quick' ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#0f766e]" />
                <span>BibTeX Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-[#9a7332]" />
                <span>Copy BibTeX</span>
              </>
            )}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-[#4a4640] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleDownloadZip}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#9f1d35] dark:bg-[#c81e3a] rounded hover:opacity-90 cursor-pointer"
            >
              <FileArchive className="w-3.5 h-3.5" />
              <span>Download .ZIP Repository</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

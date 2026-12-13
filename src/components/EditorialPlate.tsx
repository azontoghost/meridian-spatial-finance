import React, { useState } from 'react';
import { Check, Download, FileCode2, Share2, ShieldCheck } from 'lucide-react';
import {
  auditFigureQuality,
  EDITORIAL,
  ExportAspectPreset,
  exportSvgTo300DpiPng,
  exportSvgVector,
  FigureQualityAudit,
} from '../utils/editorialSystem';

interface EditorialSvgHeaderProps {
  width: number;
  marginX?: number;
  kicker: string;
  title: string;
  subtitle: string;
}

export const EditorialSvgHeader: React.FC<EditorialSvgHeaderProps> = ({
  width,
  marginX = 36,
  kicker,
  title,
  subtitle,
}) => {
  return (
    <g>
      <text
        x={marginX}
        y={26}
        fill={EDITORIAL.kickerGold}
        fontFamily={EDITORIAL.fontSans}
        fontWeight={700}
        fontSize={10}
        letterSpacing="1.5"
      >
        {kicker.toUpperCase()}
      </text>
      <text
        x={marginX}
        y={52}
        fill={EDITORIAL.obsidian}
        fontFamily={EDITORIAL.fontSerif}
        fontWeight={700}
        fontSize={20}
      >
        {title}
      </text>
      <line
        x1={marginX}
        y1={62}
        x2={width - marginX}
        y2={62}
        stroke={EDITORIAL.dividerGold}
        strokeWidth={0.9}
        strokeOpacity={0.68}
      />
      <text
        x={marginX}
        y={79}
        fill={EDITORIAL.subtitleSlate}
        fontFamily={EDITORIAL.fontSans}
        fontWeight={400}
        fontSize={11}
      >
        {subtitle}
      </text>
    </g>
  );
};

interface EditorialSvgFooterProps {
  width: number;
  height: number;
  marginX?: number;
  source: string;
  methodology: string;
}

export const EditorialSvgFooter: React.FC<EditorialSvgFooterProps> = ({
  width,
  height,
  marginX = 36,
  source,
  methodology,
}) => {
  return (
    <g>
      <line
        x1={marginX}
        y1={height - 28}
        x2={width - marginX}
        y2={height - 28}
        stroke={EDITORIAL.gridSlate}
        strokeWidth={0.75}
      />
      <text
        x={marginX}
        y={height - 12}
        fill={EDITORIAL.footerSlate}
        fontFamily={EDITORIAL.fontSans}
        fontSize={9}
      >
        {source}
      </text>
      <text
        x={width - marginX}
        y={height - 12}
        textAnchor="end"
        fill={EDITORIAL.footerSlate}
        fontFamily={EDITORIAL.fontSans}
        fontSize={9}
      >
        {methodology}
      </text>
    </g>
  );
};

interface EditorialFigureFrameProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  exportFilename: string;
  toolbarLeft?: React.ReactNode;
  children: React.ReactNode;
}

export const EditorialFigureFrame: React.FC<EditorialFigureFrameProps> = ({
  svgRef,
  exportFilename,
  toolbarLeft,
  children,
}) => {
  const [preset, setPreset] = useState<ExportAspectPreset>('journal');
  const [exportedType, setExportedType] = useState<'png' | 'svg' | 'social' | null>(null);
  const [qaResult, setQaResult] = useState<FigureQualityAudit | null>(null);

  const handleExportPng = async (chosenPreset: ExportAspectPreset) => {
    const audit = auditFigureQuality(svgRef.current);
    setQaResult(audit);
    const ok = await exportSvgTo300DpiPng(svgRef.current, exportFilename, chosenPreset);
    if (ok) {
      setExportedType(chosenPreset === 'social1200x630' ? 'social' : 'png');
      setTimeout(() => setExportedType(null), 2000);
    }
  };

  const handleExportSvg = () => {
    const audit = auditFigureQuality(svgRef.current);
    setQaResult(audit);
    const ok = exportSvgVector(svgRef.current, exportFilename);
    if (ok) {
      setExportedType('svg');
      setTimeout(() => setExportedType(null), 2000);
    }
  };

  const handleRunQa = () => {
    setQaResult(auditFigureQuality(svgRef.current));
  };

  return (
    <section className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md overflow-hidden">
      <div className="no-print px-4 py-2.5 border-b border-[#cfc8bc] dark:border-[#2a2a2e] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0">{toolbarLeft}</div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {/* Format / Aspect Selector */}
          <select
            aria-label="Export figure aspect preset"
            value={preset}
            onChange={(e) => setPreset(e.target.value as ExportAspectPreset)}
            className="text-[11px] font-mono bg-[#f9f8f4] dark:bg-[#222226] text-[#141414] dark:text-[#e4e2dc] border border-[#cfc8bc] dark:border-[#323238] rounded px-2 py-1.5 focus:outline-none focus:border-[#9f1d35] cursor-pointer"
          >
            <option value="journal">Journal Plate (300 DPI)</option>
            <option value="slide16_9">16:9 Slide (300 DPI)</option>
            <option value="social1200x630">Social Card (1200×630)</option>
          </select>

          <button
            type="button"
            onClick={() => handleExportPng(preset)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#cfc8bc] dark:border-[#323238] bg-[#f9f8f4] dark:bg-[#222226] text-[#141414] dark:text-[#f4f3ef] hover:border-[#9f1d35] dark:hover:border-[#dc2626] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {exportedType === 'png' ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#0f766e]" />
                <span>Saved PNG</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>300 DPI PNG</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleExportSvg}
            title="Download lossless vector SVG for LaTeX"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-[#cfc8bc] dark:border-[#323238] bg-[#f9f8f4] dark:bg-[#222226] text-[#141414] dark:text-[#f4f3ef] hover:border-[#9f1d35] dark:hover:border-[#dc2626] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {exportedType === 'svg' ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#0f766e]" />
                <span>SVG</span>
              </>
            ) : (
              <>
                <FileCode2 className="w-3.5 h-3.5" />
                <span>SVG</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleExportPng('social1200x630')}
            title="Export 1200x630 Financial Times / Nature style social card for X & LinkedIn"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-[#cfc8bc] dark:border-[#323238] bg-[#f9f8f4] dark:bg-[#222226] text-[#141414] dark:text-[#f4f3ef] hover:border-[#9f1d35] dark:hover:border-[#dc2626] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {exportedType === 'social' ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#0f766e]" />
                <span>Card Saved</span>
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5" />
                <span>Share Card</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleRunQa}
            title="Verify bounding-box margins and 300 DPI print readiness"
            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded border border-[#cfc8bc] dark:border-[#323238] bg-[#f9f8f4] dark:bg-[#222226] text-[#5a544c] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>QA</span>
          </button>
        </div>
      </div>

      {/* Optional On-Demand Programmatic QA Audit Line */}
      {qaResult && (
        <div className="no-print px-4 py-1.5 border-b border-[#d6d3cb] dark:border-[#242428] bg-[#f9f8f4] dark:bg-[#141416] flex items-center justify-between text-[11px] font-mono">
          <span
            className={
              qaResult.passed
                ? 'text-[#0f766e] dark:text-[#2dd4bf]'
                : 'text-[#b07d2b] dark:text-[#eab308]'
            }
          >
            {qaResult.summary}
          </span>
          <button
            type="button"
            onClick={() => setQaResult(null)}
            className="text-[#64748b] hover:text-[#0f172a] dark:hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Pure White Monograph Figure Plate (#ffffff) */}
      <div className="bg-white p-2 sm:p-3">{children}</div>
    </section>
  );
};

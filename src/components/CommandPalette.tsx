import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { EnrichedAsset } from '../utils/econometrics';
import { NavView, PAPER_PRESETS, PaperPreset } from '../utils/urlState';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  assets: EnrichedAsset[];
  onNavigateView: (view: NavView) => void;
  onSelectAsset: (assetId: string) => void;
  onApplyPreset: (preset: PaperPreset) => void;
  onToggleTheme: () => void;
  onOpenCsvUpload: () => void;
  onOpenExport: () => void;
  onOpenChallenge: () => void;
  onCopyShareLink: () => void;
}

interface CommandItem {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  action: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  assets,
  onNavigateView,
  onSelectAsset,
  onApplyPreset,
  onToggleTheme,
  onOpenCsvUpload,
  onOpenExport,
  onOpenChallenge,
  onCopyShareLink,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const allItems = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [
      {
        id: 'act-challenge',
        group: 'Actions',
        title: 'Start 60-Second Referee Challenge',
        subtitle: 'Guided empirical walkthrough of pre-earnings mispricing & robustness',
        action: onOpenChallenge,
      },
      {
        id: 'act-csv',
        group: 'Actions',
        title: 'Upload Custom Facility CSV (BYO Data)',
        subtitle: 'Ingest your own geolocated assets and compute 300 DPI figures',
        action: onOpenCsvUpload,
      },
      {
        id: 'act-export',
        group: 'Actions',
        title: 'Export Structured .ZIP Replication Package',
        subtitle: 'Python, R, Stata, Makefile, Quarto, LaTeX & BibTeX',
        action: onOpenExport,
      },
      {
        id: 'act-share',
        group: 'Actions',
        title: 'Copy Shareable Specification URL',
        subtitle: 'Encode active feed, buffer, GPD, FE & SE parameters in link',
        action: onCopyShareLink,
      },
      {
        id: 'act-theme',
        group: 'Actions',
        title: 'Toggle Theme (Dark Charcoal / Editorial Cream)',
        subtitle: 'Switch workspace palette while preserving white editorial plates',
        action: onToggleTheme,
      },
      ...PAPER_PRESETS.map((p) => ({
        id: `preset-${p.id}`,
        group: 'Paper Presets',
        title: p.label,
        subtitle: p.description,
        action: () => onApplyPreset(p),
      })),
      ...(
        [
          { id: 'spatial', label: 'Spatial Lab', sub: 'Equal Earth map, buffer geometry & event replay' },
          { id: 'tail-risk', label: 'Tail Risk', sub: 'R GPD Peaks-Over-Threshold & portfolio weights' },
          { id: 'econometrics', label: 'Econometrics', sub: 'Stata local projections, multiverse & placebo' },
          { id: 'pipeline', label: 'Pipeline', sub: 'Python + R + Stata Parquet code studio' },
          { id: 'frontier', label: 'Research Models', sub: 'Sovereign debt, greenwashing, GNN & panels' },
        ] as { id: NavView; label: string; sub: string }[]
      ).map((v) => ({
        id: `nav-${v.id}`,
        group: 'Views',
        title: `Go to ${v.label}`,
        subtitle: v.sub,
        action: () => onNavigateView(v.id),
      })),
      ...assets.map((a) => ({
        id: `asset-${a.id}`,
        group: 'Facilities & Issuers',
        title: `${a.name} (${a.parent.ticker})`,
        subtitle: `${a.parent.name} · ${a.parent.isin} · ${a.country} · +${a.adjustedZScore.toFixed(2)}σ`,
        action: () => {
          onSelectAsset(a.id);
          onNavigateView('spatial');
        },
      })),
    ];
    return items;
  }, [
    assets,
    onApplyPreset,
    onCopyShareLink,
    onNavigateView,
    onOpenChallenge,
    onOpenCsvUpload,
    onOpenExport,
    onSelectAsset,
    onToggleTheme,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 14);
    return allItems
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q)
      )
      .slice(0, 16);
  }, [allItems, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!isOpen) return null;

  const execute = (item: CommandItem | undefined) => {
    if (!item) return;
    item.action();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 pt-[12vh] p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
    >
      <div
        className="bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md w-full max-w-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[#cfc8bc] dark:border-[#2a2a2e] flex items-center gap-3">
          <Search className="w-4 h-4 text-[#9a7332] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                execute(filtered[selectedIndex]);
              } else if (e.key === 'Escape') {
                onClose();
              }
            }}
            placeholder="Search facility, ticker, ISIN, preset, or command..."
            className="flex-1 bg-transparent text-sm text-[#141414] dark:text-[#f4f3ef] placeholder:text-[#7c756c] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="p-1 text-[#5a544c] dark:text-[#a8a59e] hover:text-[#141414] dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto divide-y divide-[#ded8cd] dark:divide-[#242428]">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#5a544c] dark:text-[#a8a59e]">
              No matching commands, presets, or facilities.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => execute(item)}
                  className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#9f1d35]/12 dark:bg-[#c81e3a]/20'
                      : 'hover:bg-[#ebe6de] dark:hover:bg-[#1f1f23]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono text-[#9a7332] dark:text-[#d4a853] uppercase">
                        {item.group}
                      </span>
                      <span className="text-xs font-medium text-[#141414] dark:text-[#f4f3ef] truncate">
                        {item.title}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#5a544c] dark:text-[#8f8c86] truncate mt-0.5">
                      {item.subtitle}
                    </div>
                  </div>
                  {active && (
                    <CornerDownLeft className="w-3.5 h-3.5 text-[#9f1d35] dark:text-[#f87171] shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[#cfc8bc] dark:border-[#2a2a2e] bg-[#ebe6de] dark:bg-[#121214] flex items-center justify-between text-[11px] font-mono text-[#5a544c] dark:text-[#8f8c86]">
          <span>↑↓ Navigate · Enter Execute · Esc Close</span>
          <span>Meridian Quick Jump</span>
        </div>
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { Check, Code2, Copy, ExternalLink, X } from 'lucide-react';
import { NavView } from '../utils/urlState';

interface EmbedModalProps {
  open: boolean;
  onClose: () => void;
  activeTab: NavView;
}

export const EmbedModal: React.FC<EmbedModalProps> = ({ open, onClose, activeTab }) => {
  const [embedWidth, setEmbedWidth] = useState<'100%' | '960' | '1140'>('100%');
  const [embedHeight, setEmbedHeight] = useState<'680' | '780' | '900'>('780');
  const [copiedKey, setCopiedKey] = useState<'iframe' | 'url' | 'cite' | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin + window.location.pathname : 'http://localhost:5173/';

  const embedUrl = useMemo(() => {
    const u = new URL(origin);
    u.searchParams.set('embed', 'plate');
    u.searchParams.set('view', activeTab);
    return u.toString();
  }, [origin, activeTab]);

  const iframeSnippet = useMemo(
    () =>
      `<iframe src="${embedUrl}" width="${embedWidth}" height="${embedHeight}" style="border:1px solid #d8d1c5;border-radius:6px;background:#ffffff;" loading="lazy" title="Meridian Spatial Finance Interactive Plate"></iframe>`,
    [embedUrl, embedWidth, embedHeight]
  );

  const pnasCitation =
    'Sarkodie, S. A. (2026). Satellite-Observed Physical Climate Shocks Drive Delayed Global Equity Repricing Ahead of Corporate Filings. Proceedings of the National Academy of Sciences (PNAS Working Paper). ORCID: https://orcid.org/0000-0001-5035-5983 | Contact: asumadusarkodiesamuel@yahoo.com';

  if (!open) return null;

  const copyText = (key: 'iframe' | 'url' | 'cite', text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="embed-modal-title"
    >
      <div className="w-full max-w-2xl bg-[#fbfaf7] dark:bg-[#17171a] border border-[#cfc8bc] dark:border-[#2e2e33] rounded-lg shadow-2xl overflow-hidden">
        <div className="h-1.5 bg-[#9f1d35]" />

        <div className="p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8c6b2a] dark:text-[#d4b06a]">
                Syndication &amp; Companion Plate Export
              </div>
              <h2
                id="embed-modal-title"
                className="mt-1 font-serif text-xl font-bold text-[#141414] dark:text-[#f4f3ef] flex items-center gap-2"
              >
                <Code2 className="w-5 h-5 text-[#9f1d35] dark:text-[#f87171]" />
                <span>Embed Interactive Plate &amp; Cite Working Paper</span>
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close embed modal"
              className="p-1.5 rounded text-[#5a544c] hover:text-[#141414] dark:text-[#a8a59e] dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4a4640] dark:text-[#c7c4bc] mb-1">
                Frame Width
              </label>
              <select
                value={embedWidth}
                onChange={(e) => setEmbedWidth(e.target.value as '100%' | '960' | '1140')}
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#cfc8bc] dark:border-[#2e2e33] bg-white dark:bg-[#111113] text-[#141414] dark:text-[#f4f3ef]"
              >
                <option value="100%">100% (Responsive)</option>
                <option value="960">960 px</option>
                <option value="1140">1140 px</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4a4640] dark:text-[#c7c4bc] mb-1">
                Frame Height
              </label>
              <select
                value={embedHeight}
                onChange={(e) => setEmbedHeight(e.target.value as '680' | '780' | '900')}
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#cfc8bc] dark:border-[#2e2e33] bg-white dark:bg-[#111113] text-[#141414] dark:text-[#f4f3ef]"
              >
                <option value="680">680 px</option>
                <option value="780">780 px</option>
                <option value="900">900 px</option>
              </select>
            </div>
          </div>

          {/* iframe code */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-[#141414] dark:text-[#f4f3ef]">
                Frameless HTML &lt;iframe&gt; Snippet (?embed=plate&amp;view={activeTab})
              </span>
              <button
                type="button"
                onClick={() => copyText('iframe', iframeSnippet)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-[#9f1d35] text-white hover:opacity-90 cursor-pointer"
              >
                {copiedKey === 'iframe' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === 'iframe' ? 'Copied' : 'Copy Snippet'}</span>
              </button>
            </div>
            <pre className="p-3 rounded border border-[#d8d1c5] dark:border-[#2a2a2e] bg-[#f3efe8] dark:bg-[#111113] text-[11px] font-mono text-[#2a2824] dark:text-[#dcd9d0] overflow-x-auto whitespace-pre-wrap break-all">
              {iframeSnippet}
            </pre>
          </div>

          {/* Direct frameless link */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-[#141414] dark:text-[#f4f3ef]">
                Direct Frameless Plate URL
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={embedUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-[#cfc8bc] dark:border-[#2e2e33] text-[#4a4640] dark:text-[#c7c4bc] hover:text-[#141414]"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Preview</span>
                </a>
                <button
                  type="button"
                  onClick={() => copyText('url', embedUrl)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-[#cfc8bc] dark:border-[#2e2e33] text-[#4a4640] dark:text-[#c7c4bc] hover:text-[#141414] cursor-pointer"
                >
                  {copiedKey === 'url' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === 'url' ? 'Copied' : 'Copy URL'}</span>
                </button>
              </div>
            </div>
            <div className="p-2.5 rounded border border-[#d8d1c5] dark:border-[#2a2a2e] bg-[#f3efe8] dark:bg-[#111113] text-[11px] font-mono text-[#5a544c] dark:text-[#a8a59e] truncate">
              {embedUrl}
            </div>
          </div>

          {/* PNAS Attribution & Citation */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-[#141414] dark:text-[#f4f3ef]">
                Suggested PNAS Working Paper Citation
              </span>
              <button
                type="button"
                onClick={() => copyText('cite', pnasCitation)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-[#cfc8bc] dark:border-[#2e2e33] text-[#4a4640] dark:text-[#c7c4bc] hover:text-[#141414] cursor-pointer"
              >
                {copiedKey === 'cite' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === 'cite' ? 'Copied' : 'Copy Citation'}</span>
              </button>
            </div>
            <p className="p-3 rounded border border-[#d8d1c5] dark:border-[#2a2a2e] bg-[#f3efe8] dark:bg-[#111113] text-xs leading-relaxed text-[#4a4640] dark:text-[#c7c4bc]">
              {pnasCitation}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

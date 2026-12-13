/**
 * Unified Pure-White Editorial Design Tokens
 * (Monograph figure aesthetic — 300 DPI + SVG + Social Cards)
 */

export const EDITORIAL = {
  // Canvas & Surfaces
  canvas: '#ffffff',
  alabaster: '#f9f8f4',
  alabasterBorder: '#d6d3cb',

  // Editorial Chrome
  kickerGold: '#9a7332',
  dividerGold: '#b08d57',
  obsidian: '#0f172a',
  subtitleSlate: '#475569',
  footerSlate: '#64748b',
  spineSlate: '#94a3b8',
  gridSlate: '#e2e8f0',

  // Harmonized Publication Series Palette
  prussianBlue: '#1d4e89', // Proposed / Primary Series
  emeraldTeal: '#0f766e', // Secondary Proposed Series
  burnishedGold: '#b07d2b', // Highlight / Accent Series
  terracotta: '#c86d2d', // Alternative / Unconstrained Baseline
  imperialClaret: '#9f1d35', // Naive / Shock / Warning Series
  velvetPlum: '#6b3fa0', // ML / Tree Baseline

  // Equal Earth Cartography
  oceanPearl: '#eef4f8',
  graticuleSlate: '#cbd5e1',
  landWarm: '#ebe7df',

  // Sequential Heat / Risk Ramp (6-stop on white)
  heatRamp: ['#efeae0', '#e5cca3', '#d99252', '#b5383c', '#7a1632', '#3b0a1c'] as const,

  // Fonts
  fontSerif: 'Georgia, "Source Serif 4", "DejaVu Serif", serif',
  fontSans: '"Plus Jakarta Sans", "Segoe UI", "DejaVu Sans", sans-serif',
  fontMono: '"IBM Plex Mono", ui-monospace, monospace',
} as const;

export type ExportAspectPreset = 'journal' | 'slide16_9' | 'social1200x630';

export interface FigureQualityAudit {
  passed: boolean;
  dpi: number;
  textNodesChecked: number;
  clippedCount: number;
  summary: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function sampleRiskRamp(t: number): string {
  const stops = EDITORIAL.heatRamp;
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const [r1, g1, b1] = hexToRgb(stops[idx]);
  const [r2, g2, b2] = hexToRgb(stops[idx + 1]);
  return rgbToHex(r1 + (r2 - r1) * frac, g1 + (g2 - g1) * frac, b1 + (b2 - b1) * frac);
}

export function shockToRiskColor(zScore: number): string {
  return sampleRiskRamp((zScore - 0.8) / 3.2);
}

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function injectPng300DpiMetadata(pngBytes: Uint8Array): Uint8Array {
  const insertOffset = 33;
  const ppm = 11811; // 300 DPI = 11811 pixels per meter
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk[4] = 0x70;
  chunk[5] = 0x48;
  chunk[6] = 0x59;
  chunk[7] = 0x73;
  view.setUint32(8, ppm);
  view.setUint32(12, ppm);
  chunk[16] = 1;
  const crc = crc32(chunk.subarray(4, 17));
  view.setUint32(17, crc);

  const out = new Uint8Array(pngBytes.length + chunk.length);
  out.set(pngBytes.subarray(0, insertOffset), 0);
  out.set(chunk, insertOffset);
  out.set(pngBytes.subarray(insertOffset), insertOffset + chunk.length);
  return out;
}

/**
 * Runs a programmatic bounding-box quality check on the SVG plate before export
 * to verify zero clipped text and clean margins.
 */
export function auditFigureQuality(svgEl: SVGSVGElement | null): FigureQualityAudit {
  if (!svgEl) {
    return {
      passed: false,
      dpi: 300,
      textNodesChecked: 0,
      clippedCount: 0,
      summary: 'Figure SVG not mounted.',
    };
  }
  const vb = svgEl.viewBox.baseVal;
  const maxW = vb && vb.width > 0 ? vb.width : svgEl.clientWidth || 1000;
  const maxH = vb && vb.height > 0 ? vb.height : svgEl.clientHeight || 600;
  const texts = Array.from(svgEl.querySelectorAll('text'));
  let clippedCount = 0;

  for (const t of texts) {
    try {
      const box = t.getBBox();
      if (box.width > 0 && (box.x < -4 || box.x + box.width > maxW + 6 || box.y < -4 || box.y + box.height > maxH + 6)) {
        clippedCount++;
      }
    } catch {
      // Skip hidden text nodes
    }
  }

  return {
    passed: clippedCount === 0,
    dpi: 300,
    textNodesChecked: texts.length,
    clippedCount,
    summary:
      clippedCount === 0
        ? `QA Pass · ${texts.length} labels verified · 0 clipped · 300 DPI ready`
        : `QA Notice · ${clippedCount} label(s) near frame edge`,
  };
}

/**
 * Exports lossless Vector SVG suitable for LaTeX \includesvg / Adobe Illustrator.
 */
export function exportSvgVector(svgEl: SVGSVGElement | null, filenameBase: string): boolean {
  if (!svgEl) return false;
  try {
    const vb = svgEl.viewBox.baseVal;
    const width = vb && vb.width > 0 ? vb.width : svgEl.clientWidth || 1000;
    const height = vb && vb.height > 0 ? vb.height : svgEl.clientHeight || 600;
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));
    const svgData = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
    const blob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filenameBase}_vector.svg`;
    a.click();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Exports any publication SVG figure plate at true 300 DPI PNG or 1200x630 Social Monograph Card.
 */
export async function exportSvgTo300DpiPng(
  svgEl: SVGSVGElement | null,
  filenameBase: string,
  preset: ExportAspectPreset = 'journal'
): Promise<boolean> {
  if (!svgEl) return false;
  try {
    const vb = svgEl.viewBox.baseVal;
    const srcW = vb && vb.width > 0 ? vb.width : svgEl.clientWidth || 1000;
    const srcH = vb && vb.height > 0 ? vb.height : svgEl.clientHeight || 600;

    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(srcW));
    clone.setAttribute('height', String(srcH));

    const svgData = new XMLSerializer().serializeToString(clone);
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = (err) => reject(err);
      img.src = url;
    });

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      URL.revokeObjectURL(url);
      return false;
    }

    if (preset === 'social1200x630') {
      // Exact 1200x630 OpenGraph / X / LinkedIn Editorial Monograph Card (at 2x = 2400x1260 crisp retina)
      const outW = 1200;
      const outH = 630;
      const retina = 2;
      canvas.width = outW * retina;
      canvas.height = outH * retina;
      ctx.scale(retina, retina);

      // Pure white background with top Imperial Claret / Antique Gold editorial accent rule
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);
      ctx.fillStyle = EDITORIAL.imperialClaret;
      ctx.fillRect(0, 0, outW, 6);
      ctx.fillStyle = EDITORIAL.dividerGold;
      ctx.fillRect(0, 6, outW, 2);

      // Fit SVG cleanly with balanced margins leaving footer attribution strip
      const padX = 36;
      const padTop = 18;
      const padBottom = 40;
      const availW = outW - padX * 2;
      const availH = outH - padTop - padBottom;
      const fitScale = Math.min(availW / srcW, availH / srcH);
      const drawW = srcW * fitScale;
      const drawH = srcH * fitScale;
      const dx = (outW - drawW) / 2;
      const dy = padTop + (availH - drawH) / 2;
      ctx.drawImage(img, dx, dy, drawW, drawH);

      // Editorial Social Attribution Footer
      ctx.fillStyle = EDITORIAL.alabaster;
      ctx.fillRect(0, outH - 34, outW, 34);
      ctx.strokeStyle = EDITORIAL.alabasterBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, outH - 34);
      ctx.lineTo(outW, outH - 34);
      ctx.stroke();

      ctx.fillStyle = EDITORIAL.kickerGold;
      ctx.font = 'bold 10.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        'MERIDIAN SPATIAL FINANCE  ·  SAMUEL ASUMADU SARKODIE (ORCID: 0000-0001-5035-5983)',
        24,
        outH - 13
      );

      ctx.fillStyle = EDITORIAL.footerSlate;
      ctx.font = '10.5px "IBM Plex Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText('PNAS Working Paper · Python · R · Stata · 300 DPI', outW - 24, outH - 13);
    } else if (preset === 'slide16_9') {
      // 16:9 Presentation Slide (3000 x 1688 at 300 DPI)
      const outW = 3000;
      const outH = 1688;
      canvas.width = outW;
      canvas.height = outH;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);
      const pad = 90;
      const fit = Math.min((outW - pad * 2) / srcW, (outH - pad * 2) / srcH);
      const dw = srcW * fit;
      const dh = srcH * fit;
      ctx.drawImage(img, (outW - dw) / 2, (outH - dh) / 2, dw, dh);
    } else {
      // Journal Native 300 DPI Plate (3.125x raster scale)
      const scale = 300 / 96;
      canvas.width = Math.round(srcW * scale);
      canvas.height = Math.round(srcH * scale);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, srcW, srcH);
    }

    URL.revokeObjectURL(url);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png', 1.0)
    );
    if (!blob) return false;

    const rawBytes = new Uint8Array(await blob.arrayBuffer());
    const dpiStamped = injectPng300DpiMetadata(rawBytes);
    const finalBlob = new Blob([dpiStamped.buffer as ArrayBuffer], { type: 'image/png' });
    const dlUrl = URL.createObjectURL(finalBlob);
    const a = document.createElement('a');
    a.href = dlUrl;
    const suffix =
      preset === 'social1200x630'
        ? 'social_1200x630.png'
        : preset === 'slide16_9'
          ? 'slide_16x9_300dpi.png'
          : '300dpi.png';
    a.download = `${filenameBase}_${suffix}`;
    a.click();
    URL.revokeObjectURL(dlUrl);
    return true;
  } catch {
    return false;
  }
}

// Text layout: turns text into Clipper polygons in mm (Y up, baseline of the
// first line at y = 0).
import { pathFromMm, union, bounds, translate } from './clip.js';

export const HEART_CHARS = new Set(['♥', '❤', '♡']);
const STAR_CHARS = new Set(['★', '☆']);

/** Cap height of a font in font units. */
export function capHeightUnits(font) {
  const os2 = font.tables.os2;
  if (os2 && os2.sCapHeight > 0) return os2.sCapHeight;
  const g = font.charToGlyph('H');
  const bb = g && g.getBoundingBox();
  if (bb && bb.y2 > 0) return bb.y2;
  return font.unitsPerEm * 0.7;
}

/** Flatten an opentype path (y down) into polylines in mm (y up). */
function flattenCommands(commands, tol = 0.25) {
  const rings = [];
  let cur = null, x = 0, y = 0, sx = 0, sy = 0;
  const push = (px, py) => cur.push([px, -py]);
  const segs = (len) => Math.max(2, Math.min(32, Math.ceil(len / tol)));
  for (const c of commands) {
    switch (c.type) {
      case 'M':
        if (cur && cur.length > 2) rings.push(cur);
        cur = []; x = sx = c.x; y = sy = c.y; push(x, y); break;
      case 'L':
        x = c.x; y = c.y; push(x, y); break;
      case 'Q': {
        const n = segs(Math.hypot(c.x1 - x, c.y1 - y) + Math.hypot(c.x - c.x1, c.y - c.y1));
        for (let i = 1; i <= n; i++) {
          const t = i / n, u = 1 - t;
          push(u * u * x + 2 * u * t * c.x1 + t * t * c.x, u * u * y + 2 * u * t * c.y1 + t * t * c.y);
        }
        x = c.x; y = c.y; break;
      }
      case 'C': {
        const n = segs(Math.hypot(c.x1 - x, c.y1 - y) + Math.hypot(c.x2 - c.x1, c.y2 - c.y1) + Math.hypot(c.x - c.x2, c.y - c.y2));
        for (let i = 1; i <= n; i++) {
          const t = i / n, u = 1 - t;
          const a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
          push(a * x + b * c.x1 + d * c.x2 + e * c.x, a * y + b * c.y1 + d * c.y2 + e * c.y);
        }
        x = c.x; y = c.y; break;
      }
      case 'Z':
        if (cur && cur.length > 2) rings.push(cur);
        cur = null; x = sx; y = sy; break;
    }
  }
  if (cur && cur.length > 2) rings.push(cur);
  return rings;
}

/** Heart outline, width w, sitting on the baseline at x0. */
function heartPaths(x0, h) {
  const pts = [];
  const n = 96;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const hx = 16 * Math.sin(t) ** 3;
    const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push([hx, hy]);
  }
  // raw heart spans x [-16,16], y [-17, ~12]
  const s = h / 29;
  return [pathFromMm(pts.map(([px, py]) => [x0 + (px + 16) * s, (py + 17) * s]))];
}

function starPaths(x0, h) {
  const pts = [];
  const R = h / 1.9, r = R * 0.45;
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r : R;
    pts.push([x0 + R + rr * Math.cos(a), h * 0.48 + rr * Math.sin(a)]);
  }
  return [pathFromMm(pts)];
}

/**
 * Lay out one or more lines of text.
 * opts: { lines: string[], capHeight (mm), letterSpacing (mm), lineSpacing (× cap height), align }
 * Returns { lines: [paths], all: paths }
 */
export function layoutText(font, opts) {
  const { capHeight, letterSpacing = 0, lineSpacing = 1.35, align = 'center' } = opts;
  const lines = opts.lines.map((l) => l.replace(/\s+$/, '')).filter((l, i, arr) => l.length || i < arr.length - 1);
  const s = capHeight / capHeightUnits(font); // mm per font unit
  const fontSize = font.unitsPerEm * s;
  const out = [];
  lines.forEach((line, li) => {
    const baseY = -li * lineSpacing * capHeight;
    const glyphPaths = [];
    let x = 0;
    let prev = null;
    // Split into runs of normal text and symbols we draw ourselves.
    const runs = [];
    let buf = '';
    for (const ch of line) {
      if (HEART_CHARS.has(ch) || STAR_CHARS.has(ch)) {
        if (buf) runs.push(buf);
        runs.push({ sym: HEART_CHARS.has(ch) ? 'heart' : 'star' });
        buf = '';
      } else buf += ch;
    }
    if (buf) runs.push(buf);
    for (const run of runs) {
      if (typeof run === 'object') {
        const gap = capHeight * 0.12;
        x += gap;
        const h = capHeight * 1.05;
        const p = run.sym === 'heart' ? heartPaths(x, h) : starPaths(x, h);
        glyphPaths.push(...translate(p, 0, baseY));
        x += (run.sym === 'heart' ? h * 32 / 29 : h / 0.95) + gap + letterSpacing;
        prev = null;
        continue;
      }
      const glyphs = font.stringToGlyphs(run);
      for (const g of glyphs) {
        if (prev) x += font.getKerningValue(prev, g) * s;
        const path = g.getPath(x, 0, fontSize);
        const rings = flattenCommands(path.commands);
        if (rings.length) {
          // Normalise each glyph on its own so contour direction never cancels overlapping glyphs.
          const gp = union(rings.map(pathFromMm));
          glyphPaths.push(...translate(gp, 0, baseY));
        }
        x += (g.advanceWidth || 0) * s + letterSpacing;
        prev = g;
      }
    }
    out.push(union(glyphPaths));
  });
  // Horizontal alignment per line based on actual ink bounds.
  const aligned = out.map((p) => {
    if (!p.length) return p;
    const b = bounds(p);
    const dx = align === 'left' ? -b.minX : align === 'right' ? -b.maxX : -(b.minX + b.maxX) / 2;
    return translate(p, dx, 0);
  });
  return { lines: aligned, all: union(aligned.flat()) };
}


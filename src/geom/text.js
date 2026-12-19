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
 * opts: { lines: string[], capHeight (mm), letterSpacing (mm), lineSpacing (× cap height), align,
 *         lineScale (size of lines after the first, × capHeight), vertical (stack the letters) }
 * Returns { lines: [paths], all: paths }. With vertical, each line becomes a column of letters
 * stacked top to bottom, each letter centred, and the columns stand side by side.
 */
export function layoutText(font, opts) {
  const { capHeight, letterSpacing = 0, lineSpacing = 1.35, align = 'center', lineScale = 1, vertical = false } = opts;
  const lines = opts.lines.map((l) => l.replace(/\s+$/, '')).filter((l, i, arr) => l.length || i < arr.length - 1);
  const out = [];
  let baseY = 0;
  let colX = 0;
  let prevCh = capHeight;
  let first = null; // ink of the first letter of the first line, for the Santa hat
  lines.forEach((line, li) => {
    const ch = capHeight * (li ? lineScale : 1);
    const s = ch / capHeightUnits(font); // mm per font unit
    const fontSize = font.unitsPerEm * s;
    // The gap has to hold the line above's descenders and this line's capitals, so a smaller
    // line does not move up into the one above.
    if (li && !vertical) baseY -= lineSpacing * (0.4 * prevCh + 0.6 * ch);
    prevCh = ch;
    // Split into runs of normal text and symbols we draw ourselves.
    const runs = [];
    let buf = '';
    for (const c of line) {
      if (HEART_CHARS.has(c) || STAR_CHARS.has(c)) {
        if (buf) runs.push(buf);
        runs.push({ sym: HEART_CHARS.has(c) ? 'heart' : 'star' });
        buf = '';
      } else buf += c;
    }
    if (buf) runs.push(buf);
    // One entry per character: its ink at the origin, and how far it advances.
    const items = [];
    let prev = null;
    for (const run of runs) {
      if (typeof run === 'object') {
        const h = ch * 1.05;
        items.push({ paths: run.sym === 'heart' ? heartPaths(0, h) : starPaths(0, h), adv: (run.sym === 'heart' ? (h * 32) / 29 : h / 0.95), pad: ch * 0.12 });
        prev = null;
        continue;
      }
      for (const g of font.stringToGlyphs(run)) {
        const kern = prev ? font.getKerningValue(prev, g) * s : 0;
        const rings = flattenCommands(g.getPath(0, 0, fontSize).commands);
        // Normalise each glyph on its own so contour direction never cancels overlapping glyphs.
        items.push({ paths: rings.length ? union(rings.map(pathFromMm)) : [], adv: (g.advanceWidth || 0) * s, kern, pad: 0 });
        prev = g;
      }
    }
    const glyphPaths = [];
    if (!vertical) {
      let x = 0;
      for (const it of items) {
        x += (it.kern || 0) + it.pad;
        if (it.paths.length) {
          const g = translate(it.paths, x, baseY);
          if (li === 0 && !first) first = g;
          glyphPaths.push(...g);
        }
        x += it.adv + it.pad + letterSpacing;
      }
    } else {
      // Stack the letters: each one centred on the column, a fixed gap between their ink.
      let y = 0;
      let w = 0;
      const gap = ch * 0.12 + letterSpacing;
      for (const it of items) {
        if (!it.paths.length) { y -= ch * 0.5; continue; } // a space
        const b = bounds(it.paths);
        const g = translate(it.paths, -(b.minX + b.maxX) / 2, y - b.maxY);
        if (li === 0 && !first) first = g;
        glyphPaths.push(...g);
        y -= b.h + gap;
        w = Math.max(w, b.w);
      }
      const col = union(glyphPaths);
      if (col.length) {
        const b = bounds(col);
        out.push(translate(col, colX - b.minX, 0));
        if (li === 0 && first) first = translate(first, colX - b.minX, 0);
        colX += b.w + lineSpacing * ch * 0.35;
      } else out.push([]);
      return;
    }
    out.push(union(glyphPaths));
  });
  if (vertical) return { lines: out, all: union(out.flat()), first };
  // Horizontal alignment per line based on actual ink bounds.
  const aligned = out.map((p, i) => {
    if (!p.length) return p;
    const b = bounds(p);
    const dx = align === 'left' ? -b.minX : align === 'right' ? -b.maxX : -(b.minX + b.maxX) / 2;
    if (i === 0 && first) first = translate(first, dx, 0);
    return translate(p, dx, 0);
  });
  return { lines: aligned, all: union(aligned.flat()), first };
}

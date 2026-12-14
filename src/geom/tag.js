// Builds a complete name tag: layers, loop placed over the centre of mass,
// and the optional drinking-glass attachments.
import {
  union, diff, intersect, offset, fillHoles, dropSmall, areaCentroid, bounds, translate,
  circle, rect, bar, stroke, rayFarthest, distToPaths,
} from './clip.js';
import { layoutText } from './text.js';

export const PLA_DENSITY = 1.24; // g/cm³

export const DEFAULTS = {
  text: 'Olivia',
  font: 'LeckerliOne-Regular',
  sizeMode: 'cap', // 'cap' | 'width'
  capHeight: 14,
  width: 80,
  letterSpacing: 0,
  lineSpacing: 1.3,
  align: 'center',
  textThicken: 0,
  textHeight: 1.2,
  textColor: '#ffffff',
  perLineColor: false,
  lineColors: ['#ffffff', '#1f7a4d', '#1e5bd8', '#f2c230'],
  baseOffset: 3,
  baseHeight: 3,
  baseColor: '#e53935',
  fillHoles: true,
  midEnabled: false,
  midOffset: 1.5,
  midHeight: 0.8,
  midColor: '#ffffff',
  loopEnabled: true,
  loopPlacement: 'top', // 'top' | 'left' | 'right' | 'angle'
  loopAngle: 90,
  holeDiameter: 4,
  loopWall: 2.5,
  glassMode: 'none', // 'none' | 'hook' | 'stand'
  glassThickness: 3,
  glassClearance: 0.4,
  standDepth: 10,
  standLeg: 4,
  standGrip: 0.3,
  hookWidth: 3.2,
  hookBar: 2.6,
  hookInner: 8,
  hookOuter: 14,
};

const roundRect = (x0, y0, x1, y1, r) => offset(rect(x0 + r, y0 + r, x1 - r, y1 - r), r);

/** Centre of mass of extruded parts (uniform density) in the XY plane. */
export function centreOfMass(parts) {
  let m = 0, x = 0, y = 0;
  for (const p of parts) {
    if (p.role === 'hook') continue;
    const ac = areaCentroid(p.paths);
    const w = ac.area * (p.z1 - p.z0);
    m += w; x += ac.x * w; y += ac.y * w;
  }
  return m > 0 ? { x: x / m, y: y / m, volume: m } : { x: 0, y: 0, volume: 0 };
}

export function loopDirectionDeg(S) {
  if (S.glassMode === 'hook') return 90;
  switch (S.loopPlacement) {
    case 'left': return 180;
    case 'right': return 0;
    case 'angle': return Number(S.loopAngle) || 0;
    default: return 90;
  }
}

/**
 * Place a hole on the line through the centre of mass in direction dirDeg.
 * When the tag hangs from that hole, the centre of mass ends up straight below it.
 */
export function placeLoop(B, com, dirDeg, r, wall) {
  const a = (dirDeg * Math.PI) / 180;
  const u = { x: Math.cos(a), y: Math.sin(a) };
  const tmax = rayFarthest(B, com, u);
  const need = r + Math.max(1.2, wall * 0.6);
  let t = tmax;
  let p = { x: com.x + t * u.x, y: com.y + t * u.y };
  for (let k = 0; k < 600 && distToPaths(B, p) < need; k++) {
    t += 0.1;
    p = { x: com.x + t * u.x, y: com.y + t * u.y };
  }
  const R = r + wall;
  const t0 = Math.max(0, tmax - 2);
  const neck = bar(com.x + t0 * u.x, com.y + t0 * u.y, p.x, p.y, 2 * R);
  const tab = union(circle(p.x, p.y, R), neck);
  return { p, r, R, tab, hole: circle(p.x, p.y, r), u };
}

/** J-shaped glass hook in its own coordinates: x radial (glass outer wall at x = 0), rim top at y = 0. */
export function hookPaths(S, tagThickness) {
  const g = S.glassThickness, c = S.glassClearance, t = S.hookBar;
  const xi = -g - c / 2 - t / 2;
  const xo = c / 2 + t / 2;
  const ytop = t / 2 + 0.1;
  const barLen = tagThickness + 4;
  const barY = -S.hookOuter;
  const tipH = 4.5;
  const pts = [
    [xi, -S.hookInner],
    [xi, ytop],
    [xo, ytop],
    [xo, barY],
    [xo + barLen, barY],
    [xo + barLen, barY + tipH],
  ];
  return {
    paths: stroke(pts, t, true),
    info: { xo, barY, barTop: barY + t / 2, barLen, t },
  };
}

/**
 * Build all geometry for a tag.
 * Returns { parts, com, loop, hangDeg, bounds, stand, hook, stats, warnings }.
 * Each part: { name, role, color, paths (local, mm), z0, z1, dx, dy } where dx/dy is plate placement.
 */
export function buildTag(font, input) {
  const S = { ...DEFAULTS, ...input };
  const warnings = [];
  const lines = String(S.text || '').replace(/\|/g, '\n').split('\n');
  if (!lines.join('').trim()) return { empty: true, parts: [], warnings: ['Skriv en text.'] };

  const layoutOpts = { lines, letterSpacing: S.letterSpacing, lineSpacing: S.lineSpacing, align: S.align };
  let capHeight = S.capHeight;
  let lay;
  if (S.sizeMode === 'width') {
    // Scale to the requested total ink width (two passes since letter spacing is absolute).
    capHeight = 10;
    for (let i = 0; i < 3; i++) {
      lay = layoutText(font, { ...layoutOpts, capHeight });
      const w = bounds(lay.all).w;
      if (w <= 0) break;
      capHeight *= S.width / w;
    }
  }
  lay = layoutText(font, { ...layoutOpts, capHeight });

  let T = lay.all;
  let lineT = lay.lines;
  if (S.textThicken) {
    T = offset(T, S.textThicken);
    lineT = lineT.map((l) => offset(l, S.textThicken));
  }
  if (!T.length) return { empty: true, parts: [], warnings: ['Fonten saknar tecknen i texten.'] };

  let B = offset(T, S.baseOffset);
  if (S.fillHoles) B = fillHoles(B);
  B = dropSmall(B, 0.5);
  let M = null;
  if (S.midEnabled) {
    M = offset(T, Math.min(S.midOffset, S.baseOffset - 0.4));
    if (S.fillHoles) M = fillHoles(M);
    M = dropSmall(M, 0.3);
  }

  // Centre on the base outline.
  const b0 = bounds(B);
  const cx0 = -(b0.minX + b0.maxX) / 2, cy0 = -(b0.minY + b0.maxY) / 2;
  B = translate(B, cx0, cy0);
  T = translate(T, cx0, cy0);
  lineT = lineT.map((l) => translate(l, cx0, cy0));
  if (M) M = translate(M, cx0, cy0);

  const zb = S.baseHeight;
  const zm = zb + (M ? S.midHeight : 0);
  const zt = zm + S.textHeight;

  const textParts = () => {
    if (S.perLineColor && lineT.length > 1) {
      const res = [];
      let above = [];
      lineT.forEach((l, i) => {
        const piece = diff(l, above);
        above = union(above, l);
        if (piece.length) {
          res.push({ name: `Text rad ${i + 1}`, role: 'text', color: S.lineColors[i % S.lineColors.length], paths: piece, z0: zm, z1: zt });
        }
      });
      return res;
    }
    return [{ name: 'Text', role: 'text', color: S.textColor, paths: T, z0: zm, z1: zt }];
  };

  const assemble = (base) => {
    const parts = [{ name: 'Bas', role: 'base', color: S.baseColor, paths: base, z0: 0, z1: zb }];
    if (M) parts.push({ name: 'Mellanlager', role: 'mid', color: S.midColor, paths: M, z0: zb, z1: zm });
    parts.push(...textParts());
    return parts;
  };

  const com0 = centreOfMass(assemble(B));
  let base = B;
  let loop = null;
  let stand = null;
  let hook = null;

  if (S.glassMode === 'stand') {
    const g = S.glassThickness + S.glassClearance;
    const W = g + 2 * S.standLeg;
    const cx = com0.x;
    const inter = intersect(B, rect(cx - W / 2, -1e4, cx + W / 2, 1e4));
    const yb = (inter.length ? bounds(inter) : bounds(B)).minY;
    const block = roundRect(cx - W / 2, yb - S.standDepth, cx + W / 2, yb + 3, 1.5);
    base = union(B, block);
    const slot = union(rect(cx - g / 2, yb - S.standDepth - 1, cx + g / 2, yb - g / 2), circle(cx, yb - g / 2, g / 2));
    base = diff(base, slot);
    if (S.standGrip > 0) {
      const nr = 1.2;
      const ny = yb - S.standDepth + 2.2;
      const off = g / 2 + nr - S.standGrip / 2;
      base = union(base, union(circle(cx - off, ny, nr), circle(cx + off, ny, nr)));
    }
    stand = { x: cx, rimY: yb, gap: g };
  } else if (S.glassMode === 'hook' || S.loopEnabled) {
    let r = S.holeDiameter / 2;
    const tagThickness = zt;
    if (S.glassMode === 'hook') {
      const minD = Math.hypot(S.hookBar, S.hookWidth) + 0.6;
      if (S.holeDiameter < minD) {
        r = minD / 2;
        warnings.push(`Hålet är förstorat till ${minD.toFixed(1)} mm så att kroken går igenom.`);
      }
      const hp = hookPaths(S, tagThickness);
      hook = { name: 'Glaskrok', role: 'hook', color: S.baseColor, paths: hp.paths, z0: 0, z1: S.hookWidth, info: hp.info };
    }
    const dir = loopDirectionDeg(S);
    loop = placeLoop(B, com0, dir, r, S.loopWall);
    base = diff(union(B, loop.tab), loop.hole);
    loop.dirDeg = dir;
  }

  const parts = assemble(base);
  if (loop) {
    // The hole only lives in the base, but make sure no other layer covers it.
    for (const p of parts) if (p.role !== 'base') p.paths = diff(p.paths, loop.hole);
  }
  const com = centreOfMass(parts);

  // Hanging angle: rotation that brings the centre of mass straight below the hole.
  let hangDeg = 0;
  if (loop) {
    const vx = com.x - loop.p.x, vy = com.y - loop.p.y;
    hangDeg = (-90 - (Math.atan2(vy, vx) * 180) / Math.PI);
    hangDeg = ((hangDeg + 540) % 360) - 180;
  }

  const tb = bounds(base);
  if (hook) {
    const hb = bounds(hook.paths);
    hook.dx = tb.maxX + 8 - hb.minX;
    hook.dy = -(hb.minY + hb.maxY) / 2;
    hook.plateBounds = { minX: hb.minX + hook.dx, maxX: hb.maxX + hook.dx, minY: hb.minY + hook.dy, maxY: hb.maxY + hook.dy };
    parts.push(hook);
  }
  for (const p of parts) { p.dx = p.dx || 0; p.dy = p.dy || 0; }

  const volume = parts.reduce((s, p) => s + Math.abs(areaCentroid(p.paths).area) * (p.z1 - p.z0), 0);
  if (tb.w > 250 || tb.h > 250) warnings.push('Taggen är större än 250 mm och får kanske inte plats på byggplattan.');

  return {
    settings: S,
    capHeight,
    parts,
    com,
    com0,
    loop: loop && { x: loop.p.x, y: loop.p.y, r: loop.r, R: loop.R, dirDeg: loop.dirDeg },
    hangDeg,
    stand,
    hook: hook && { ...hook.info, dx: hook.dx, dy: hook.dy, plateBounds: hook.plateBounds },
    bounds: tb,
    height: zt,
    stats: { volume, grams: (volume / 1000) * PLA_DENSITY },
    warnings,
  };
}

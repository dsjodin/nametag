// Builds a complete name tag: layers, loop placed over the centre of mass,
// and the optional drinking-glass attachments.
import {
  pathFromMm, union, diff, intersect, offset, fillHoles, dropSmall, areaCentroid, bounds, translate,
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
  clampGrip: 0.6, // how much narrower than the glass wall the clamp pinches
  clampDepth: 9, // from the rim down to the pinch
  clampT: 2, // thickness of the springy clamp legs
  hookWidth: 4,
  hookBar: 2.4,
  hookOuter: 18,
  hookTip: 5, // straight rise of the J before the tip curls inward
  hookGap: 4, // opening between the curled tip and the hook's leg, for threading the tag on
};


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

/**
 * Spring clamp for a glass wall, in local coordinates: wall centred on x = 0, rim top at y = 0.
 * A rounded arch sits on the rim, the legs converge to a pinch that is `grip` narrower than the
 * wall, and the tips flare out so the clamp is easy to push on. The legs bend open and grip the glass.
 */
export function clampProfile(g, grip, depth, t) {
  const ra = g / 2 + 0.4; // seat: a little wider than the wall
  const yc = 0.2 - ra; // centre of the arch
  const R = ra + t / 2; // arch centreline radius
  const pin = Math.max(0.2, g / 2 - grip / 2); // inner surface at the pinch
  const yp = yc - Math.max(depth, 3);
  const flare = 1.4, flareH = 3;
  const arch = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI - (Math.PI * i) / n;
    arch.push([R * Math.cos(a), yc + R * Math.sin(a)]);
  }
  const slot = union(
    circle(0, yc, ra),
    [pathFromMm([[-ra, yc], [ra, yc], [pin, yp], [pin + flare, yp - flareH], [pin + flare + 8, yp - flareH - 30],
      [-(pin + flare + 8), yp - flareH - 30], [-(pin + flare), yp - flareH], [-pin, yp]])],
  );
  return {
    ra, yc, R, yp, pin, flare, flareH, arch, slot,
    left: [[-(pin + flare + t / 2), yp - flareH], [-(pin + t / 2), yp]],
    right: [[pin + t / 2, yp], [pin + flare + t / 2, yp - flareH]],
    top: 0.2 + t, // outer top of the arch
  };
}

/** Radius of the J curve the tag hangs on: wide enough for the tag's thickness plus some play. */
export function hookCurveRadius(S, tagThickness) {
  return Math.max(6, (tagThickness + 4 + S.hookBar) / 2);
}

/**
 * Inward curl at the end of the J: an arc that starts going up at (x, y) and bends back toward
 * the leg at legX. Its end stays `gap` (surface to surface) away from the leg.
 */
export function curlTip(x, y, legX, tb, gap) {
  const room = x - legX - tb - gap; // how far the tip may move inward
  let sweep = (135 * Math.PI) / 180;
  let rc = room / (1 - Math.cos(sweep));
  if (rc < 1.6) {
    // Not much room: a smaller, gentler curl.
    rc = 1.6;
    sweep = Math.acos(Math.max(-1, Math.min(1, 1 - Math.max(0, room) / rc)));
  }
  const cx = x - rc;
  const points = [];
  const n = 24;
  for (let i = 1; i <= n; i++) {
    const a = (sweep * i) / n;
    points.push([cx + rc * Math.cos(a), y + rc * Math.sin(a)]);
  }
  const end = points[points.length - 1];
  return { points, gap: end[0] - legX - tb, top: y + (sweep >= Math.PI / 2 ? rc : rc * Math.sin(sweep)) };
}

/** How far a curved wire of radius R bends away from straight over a hole of length L. */
const sagitta = (R, L) => R - Math.sqrt(Math.max(0, R * R - (L / 2) ** 2));

/** Glass hook: spring clamp over the rim, outer leg down to a bar the tag hangs on.
 * Coordinates: x radial (glass outer surface at x = 0), rim top at y = 0. */
export function hookPaths(S, tagThickness) {
  const g = S.glassThickness, t = S.clampT, tb = S.hookBar;
  const c = clampProfile(g, S.clampGrip, S.clampDepth, t);
  const sx = -g / 2; // shift from wall-centred to outer-surface coordinates
  const mv = (pts) => pts.map(([x, y]) => [x + sx, y]);
  // Clamp: inner tip → inner pinch → arch → outer pinch → outward lead-in.
  const outerLead = [c.pin + t / 2 + 1.2, c.yp - 3];
  const clampPath = mv([...c.left, ...c.arch, c.right[0], outerLead]);
  const xo = outerLead[0] + sx;
  // Rounded J at the bottom: the tag slides down to the lowest point of the curve by itself.
  const rj = hookCurveRadius(S, tagThickness);
  const barY = Math.min(-S.hookOuter, c.yp - 7 - rj); // lowest point of the curve (centreline)
  const y0 = barY + rj; // curve centre height
  const tipH = Math.max(2, S.hookTip);
  const curve = [];
  const n = 32;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + (Math.PI * i) / n; // left side, through the bottom, to the right side
    curve.push([xo + rj + rj * Math.cos(a), y0 + rj * Math.sin(a)]);
  }
  // The tip rises, then curls inward over the curve like a fish hook. The curl is sized so that
  // the opening between its end and the leg stays hookGap wide, enough to thread the tag on.
  const tip = curlTip(xo + 2 * rj, y0 + tipH, xo, tb, S.hookGap);
  const hangPath = [[xo, outerLead[1]], ...curve, [xo + 2 * rj, y0 + tipH], ...tip.points];
  return {
    paths: union(stroke(clampPath, t, true), stroke(hangPath, tb, true)),
    info: { xo, barY, barTop: barY + tb / 2, hangX: xo + rj, radius: rj, t: tb, pinchGap: 2 * c.pin, tipGap: tip.gap, tipTop: tip.top },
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
    // The same spring clamp, built into the tag right under the centre of mass so it stands upright.
    const g = S.glassThickness, t = S.clampT;
    const c = clampProfile(g, S.clampGrip, S.clampDepth, t);
    const cx = com0.x;
    const half = c.R + t / 2;
    const inter = intersect(B, rect(cx - half, -1e4, cx + half, 1e4));
    const yb = (inter.length ? bounds(inter) : bounds(B)).minY;
    const oy = yb - c.top - 0.3; // rim position in tag coordinates
    const at = (pts) => pts.map(([x, y]) => [x + cx, y + oy]);
    const connector = rect(cx - half, c.yc + oy, cx + half, yb + 3);
    const legs = stroke(at([...c.left, ...c.arch, ...c.right]), t, true);
    const slot = translate(c.slot, cx, oy);
    base = diff(union(union(B, connector), legs), slot);
    stand = { x: cx, rimY: oy, gap: 2 * c.pin };
  } else if (S.glassMode === 'hook' || S.loopEnabled) {
    let r = S.holeDiameter / 2;
    const tagThickness = zt;
    if (S.glassMode === 'hook') {
      // The hole has to fit the wire's cross-section plus the bend of the curve through the tag.
      const minD = Math.hypot(S.hookBar, S.hookWidth) + 0.6 + sagitta(hookCurveRadius(S, tagThickness), tagThickness);
      if (S.holeDiameter < minD) {
        r = minD / 2;
        warnings.push(`Hålet är förstorat till ${minD.toFixed(1).replace(".", ",")} mm så att kroken går igenom.`);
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

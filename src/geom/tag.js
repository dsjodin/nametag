// Builds a complete name tag: layers, loop placed over the centre of mass,
// and the optional drinking-glass attachments.
import {
  pathFromMm, union, diff, intersect, offset, fillHoles, dropSmall, areaCentroid, bounds, translate,
  circle, rect, bar, stroke, strokeVar, rayFarthest, distToPaths,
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
  loopFillet: 3, // rounding where the loop's tab meets the tag
  glassMode: 'none', // 'none' | 'hook' | 'stand'
  glassThickness: 3,
  clampGrip: 0.6, // how much narrower than the glass wall the clamp pinches
  clampDepth: 9, // from the rim down to the pinch
  clampT: 2, // thickness of the springy clamp legs
  hookT: 2.4, // thickness of the hook the tag hangs in
  hookWidth: 4, // width of the hook as printed (its height on the plate)
  hookLoopWidth: 9, // inner width of the J loop the tag hangs in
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
export function placeLoop(B, U, com, dirDeg, r, wall, fillet = 0) {
  const a = (dirDeg * Math.PI) / 180;
  const u = { x: Math.cos(a), y: Math.sin(a) };
  // The hole only has to keep clear of the raised layers (text, mid layer), not of the base's
  // outer edge, so it can sink into the border and the tab stays short.
  const tmax = rayFarthest(U, com, u);
  const need = r + Math.max(1.2, wall * 0.6);
  let t = tmax;
  let p = { x: com.x + t * u.x, y: com.y + t * u.y };
  for (let k = 0; k < 600 && distToPaths(U, p) < need; k++) {
    t += 0.1;
    p = { x: com.x + t * u.x, y: com.y + t * u.y };
  }
  const R = r + wall;
  const t0 = Math.max(0, tmax - 2);
  const neck = bar(com.x + t0 * u.x, com.y + t0 * u.y, p.x, p.y, 2 * R);
  const tab = union(circle(p.x, p.y, R), neck);
  let solid = union(B, tab);
  if (fillet > 0) {
    // Round the inside corners where the tab meets the outline, only around the tab.
    const closed = offset(offset(solid, fillet), -fillet);
    const added = intersect(diff(closed, solid), offset(tab, 2 * fillet + 1));
    solid = union(solid, added);
  }
  return { p, r, R, tab, solid, hole: circle(p.x, p.y, r), u };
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

/** Inner width of the J loop: the setting, but always at least the tag's thickness plus 1 mm of play. */
// The part of the tag that sits in the hook is the tab with the hole, which is base only, so the
// loop has to fit the base's thickness plus a little play.
export const LOOP_PLAY = 0.6;
export function hookLoopWidth(S, tagThickness) {
  return Math.max(S.hookLoopWidth, tagThickness + LOOP_PLAY);
}

/** Radius (centreline) of the J curve the tag hangs on. */
export function hookCurveRadius(S, tagThickness) {
  // Half-axes of the loop's centreline: a follows the width setting, b (the depth) starts at that of
  // the narrowest loop the tag fits in, so widening the hook makes it wider, not a bigger circle.
  const a = (hookLoopWidth(S, tagThickness) + S.hookT) / 2;
  // A wide loop gets a little deeper, so its bottom stays rounded and the tag still centres itself.
  const b = Math.min(a, Math.max((tagThickness + LOOP_PLAY + S.hookT) / 2, 0.5 * a));
  return { a, b };
}

/**
 * Inward curl at the end of the J: an arc that starts going up at (x, y) and bends back toward
 * the leg at legX. Its end stays `gap` (surface to surface) away from the leg.
 */
export function curlTip(x, y, legX, tb, gap, clampPts = null, t = tb, pass = 0) {
  const room = x - legX - tb - gap; // how far the tip may move inward
  // Up, over by 90°, straight inward while there is room, then 45° further down toward the loop.
  // The curl keeps a small radius, so a wide hook gets a longer straight top, not a taller tip.
  const k = 1 + Math.SQRT1_2;
  const rcMin = Math.max(1, tb / 2 + 0.4);
  const rcMax = Math.max(1.6, tb);
  const arc = (rc, run = 0, sweep = (135 * Math.PI) / 180) => {
    const pts = [];
    const n = 24;
    for (let i = 1; i <= n; i++) {
      const a = (sweep * i) / n;
      const shift = a > Math.PI / 2 ? run : 0;
      if (shift && (sweep * (i - 1)) / n <= Math.PI / 2) pts.push([x - rc - run, y + rc]);
      pts.push([x - rc - shift + rc * Math.cos(a), y + rc * Math.sin(a)]);
    }
    return pts;
  };
  if (room / k >= rcMin || !clampPts) {
    const rc = Math.max(rcMin, Math.min(rcMax, room / k));
    const run = Math.max(0, room - k * rc);
    const points = arc(rc, run);
    const end = points[points.length - 1];
    return { points, gap: end[0] - legX - tb, top: y + rc };
  }
  // A narrow loop: the tip stays at its height and still bends inward, as far as the opening to
  // the clamp allows. First the opening asked for, else one the tag's tab can still pass through.
  const dist = (p) => {
    let best = Infinity;
    for (let i = 0; i < clampPts.length - 1; i++) {
      const [ax, ay] = clampPts[i], [bx, by] = clampPts[i + 1];
      const dx = bx - ax, dy = by - ay;
      const u = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(p[0] - ax - u * dx, p[1] - ay - u * dy));
    }
    return best - tb / 2 - t / 2;
  };
  const tries = [];
  for (let rc = rcMax; rc >= rcMin - 1e-9; rc -= 0.1) tries.push([rc, 135]);
  for (let deg = 120; deg >= 15; deg -= 15) tries.push([rcMin, deg]);
  const shapes = tries.map(([rc, deg]) => {
    const points = arc(rc, 0, (deg * Math.PI) / 180);
    return { points, gap: dist(points[points.length - 1]), top: y + rc * (deg >= 90 ? 1 : Math.sin((deg * Math.PI) / 180)) };
  });
  return shapes.find((c) => c.gap >= gap) || shapes.find((c) => c.gap >= pass) || shapes[shapes.length - 1];
}

/** How far a curved wire of radius R bends away from straight over a hole of length L. */
const sagitta = (R, L) => R - Math.sqrt(Math.max(0, R * R - (L / 2) ** 2));

/** Glass hook: spring clamp over the rim, outer leg down to a bar the tag hangs on.
 * Coordinates: x radial (glass outer surface at x = 0), rim top at y = 0. */
export function hookPaths(S, tagThickness) {
  const g = S.glassThickness, t = S.clampT;
  const c = clampProfile(g, S.clampGrip, S.clampDepth, t);
  const sx = -g / 2; // shift from wall-centred to outer-surface coordinates
  const mv = (pts) => pts.map(([x, y]) => [x + sx, y]);
  // Clamp: inner tip → inner pinch → arch → outer pinch.
  const clamp = mv([...c.left, ...c.arch, c.right[0]]);
  // The J starts right at the outer pinch, following the leg's direction, so there is no kink:
  // the leg simply bends outward and round into the loop the tag hangs in.
  const P = clamp[clamp.length - 1];
  const Q = mv([[c.R, c.yc]])[0]; // where the outer leg leaves the arch
  const L = Math.hypot(P[0] - Q[0], P[1] - Q[1]);
  const d = [(P[0] - Q[0]) / L, (P[1] - Q[1]) / L]; // leg direction, downward
  const nrm = [-d[1], d[0]]; // points outward, away from the glass
  const { a: ea, b: eb } = hookCurveRadius(S, tagThickness);
  // Half an ellipse, x = cx - a·cos θ, y = cy - b·sin θ. It starts at the θ where its tangent runs
  // along the leg, so the leg flows into it without a kink, and ends on the right, pointing up.
  const th0 = Math.atan2(d[0] * eb, -d[1] * ea) ; // slightly negative: the leg leans inward
  const C = [P[0] + ea * Math.cos(th0), P[1] + eb * Math.sin(th0)];
  const curve = [];
  const n = 40;
  for (let i = 1; i <= n; i++) {
    const th = th0 + ((Math.PI - th0) * i) / n;
    curve.push([C[0] - ea * Math.cos(th), C[1] - eb * Math.sin(th)]);
  }
  const tipH = Math.max(1, S.hookTip);
  const right = [C[0] + ea, C[1] + tipH];
  const tb = S.hookT;
  const tip = curlTip(right[0], right[1], Q[0], tb, S.hookGap, clamp, t, tagThickness + 0.4);
  const path = [...clamp, ...curve, right, ...tip.points];
  // The clamp keeps its own thickness (it decides the grip); the hook gets its own (it carries the
  // tag). The change happens gradually over the first quarter of the loop, so there is no step.
  const taper = Math.round(n / 4);
  const widths = path.map((_, i) => {
    const k = i - (clamp.length - 1); // 0 at the pinch, counting into the loop
    if (k <= 0) return t;
    if (k >= taper) return tb;
    const f = k / taper;
    return t + (tb - t) * f * f * (3 - 2 * f); // smooth start and end
  });
  const barY = C[1] - eb; // lowest point of the loop (centreline)
  return {
    paths: strokeVar(path, widths),
    info: { xo: P[0], barY, barTop: barY + tb / 2, hangX: C[0], radius: (ea * ea) / eb, depth: eb, loopWidth: 2 * ea - tb, t: tb, pinchGap: 2 * c.pin, tipGap: tip.gap, tipTop: tip.top },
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
    const tagThickness = zb; // the tab with the hole is base only
    if (S.glassMode === 'hook') {
      // The hole has to fit the wire's cross-section plus the bend of the curve through the tag.
      const minD = Math.hypot(S.hookT, S.hookWidth) + 0.6 + sagitta(hookCurveRadius(S, tagThickness).b, tagThickness);
      if (S.hookLoopWidth < tagThickness + LOOP_PLAY) {
        warnings.push(`Krokens ögla är breddad till ${(tagThickness + LOOP_PLAY).toFixed(1).replace('.', ',')} mm så att basen (${String(tagThickness).replace('.', ',')} mm) får plats.`);
      }
      if (S.holeDiameter < minD) {
        r = minD / 2;
        warnings.push(`Hålet är förstorat till ${minD.toFixed(1).replace(".", ",")} mm så att kroken går igenom.`);
      }
      const hp = hookPaths(S, tagThickness);
      hook = { name: 'Glaskrok', role: 'hook', color: S.baseColor, paths: hp.paths, z0: 0, z1: S.hookWidth, info: hp.info };
      const mm = (v) => v.toFixed(1).replace('.', ',');
      if (hp.info.tipGap < tagThickness + 0.4) {
        // Find the narrowest loop that lets the tag past the tip, so the advice is a number.
        let fix = null;
        for (let w = Math.ceil(S.hookLoopWidth * 2) / 2 + 0.5; w <= 20; w += 0.5) {
          if (hookPaths({ ...S, hookLoopWidth: w }, tagThickness).info.tipGap >= tagThickness + 0.4) { fix = w; break; }
        }
        const how = fix ? `Ställ "Bredd på kroken där taggen hänger" på minst ${mm(fix)} mm.` : 'Gör basen tunnare eller kroken tunnare.';
        warnings.push(`Taggen kommer inte förbi spetsen när du hänger på den: öppningen blir ${mm(Math.max(0, hp.info.tipGap))} mm, men basen (${mm(tagThickness)} mm) behöver ${mm(tagThickness + 0.4)} mm. ${how}`);
      } else if (hp.info.tipGap < S.hookGap - 0.05) {
        warnings.push(`Öglan är smal, så spetsen böjer in mindre och öppningen blir ${mm(hp.info.tipGap)} mm i stället för ${mm(S.hookGap)} mm. Det räcker för basen (${mm(tagThickness)} mm).`);
      }
    }
    const dir = loopDirectionDeg(S);
    const U = M ? union(T, M) : T;
    // The rounding is not symmetric around the loop, so it moves the centre of mass a little.
    // Place the loop again from the new centre of mass until it sits exactly on the line.
    let c = com0;
    for (let i = 0; i < 5; i++) {
      loop = placeLoop(B, U, c, dir, r, S.loopWall, S.loopFillet);
      base = diff(loop.solid, loop.hole);
      const parts = assemble(base);
      for (const p of parts) if (p.role !== 'base') p.paths = diff(p.paths, loop.hole);
      const cm = centreOfMass(parts);
      const a = (dir * Math.PI) / 180;
      const off = (cm.x - loop.p.x) * Math.sin(a) - (cm.y - loop.p.y) * Math.cos(a); // distance from the line
      if (Math.abs(off) < 0.005) break;
      c = cm;
    }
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
    baseHeight: zb,
    stats: { volume, grams: (volume / 1000) * PLA_DENSITY },
    warnings,
  };
}

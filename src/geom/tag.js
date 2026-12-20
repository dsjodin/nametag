// Builds a complete name tag: layers, loop placed over the centre of mass,
// and the optional drinking-glass attachments.
import {
  pathFromMm, union, diff, intersect, offset, fillHoles, dropSmall, areaCentroid, bounds, translate,
  circle, rect, bar, stroke, strokeVar, rayFarthest, distToPaths, convexHull,
} from './clip.js';
import { layoutText } from './text.js';
import { charmPaths, santaHat } from './charms.js';
import { plateShape, rimPaths, fitInside, roundedRect } from './styles.js';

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
  clipT: 1.5, // thickness of the clip (glassMode 'clip')
  clipWidth: 7, // width of the clip as printed, also the width of the pocket in the tag
  clipDrop: 2, // from the glass rim down to the tag's top edge
  clipInsert: 10, // how far the clip goes into the tag
  clipPlay: 0.3, // play in the pocket around the clip
  clipFlare: 3, // length of the lead-in at the end of the inner leg
  clipFlareAngle: 20, // its angle from vertical, away from the outer leg
  // Styles
  layoutMode: 'name', // 'name' | 'initial' (the name laid inside a big first letter)
  initialHeight: 55, // height of the big letter
  nameMargin: 2.5, // room between the name and the letter's edge
  textDirection: 'horizontal', // 'horizontal' | 'vertical' (letters stacked)
  lineScale: 1, // size of line 2 and on, relative to line 1
  charm: 'none', // symbol after the name: none | heart | star | moon | paw | bone | leaf
  charmSize: 0.8, // relative to the cap height
  charmColor: '#f06292',
  hat: 'none', // 'none' | 'santa': a Santa hat over the first letter
  hatSize: 1, // relative to the first letter's width
  hatAngle: 20, // tilt, the brim rises to the right
  hatShift: -0.35, // sideways, × the brim's width from the letter's middle; negative is to the left
  hatColor: '#b71c1c',
  hatTrimColor: '#ffffff',
  baseShape: 'contour', // 'contour' | 'rounded' | 'pill' | 'wavy'
  cornerRadius: 4,
  waveAmp: 1.2,
  waveLen: 9,
  loopStyle: 'tab', // 'tab' (outside the outline) | 'hole' (inside the plate)
  rimEnabled: false,
  rimWidth: 1.5,
  printerPlate: 'bbl256', // build plate size for placing the 3MF's plates (export only)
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

/** A hole inside the plate: on the line from the centre of mass, a wall's width in from the edge. */
export function placeHole(B, com, dirDeg, r, wall) {
  const a = (dirDeg * Math.PI) / 180;
  const u = { x: Math.cos(a), y: Math.sin(a) };
  const t = rayFarthest(B, com, u) - wall - r;
  const p = { x: com.x + t * u.x, y: com.y + t * u.y };
  return { p, r, R: r + wall, tab: [], solid: B, hole: circle(p.x, p.y, r), u };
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
/**
 * Clip for glassMode 'clip': a straight outer leg that slides into a pocket in the tag, a bar over
 * the rim and a slanted inner leg that pinches the glass against the tag's back. Coordinates: the
 * glass's outer surface at x = 0 (glass at x < 0), the rim at y = 0. The tag's back lies against
 * the glass, so the outer leg sits in the middle of the base, not against the glass.
 */
/** Replace each inner corner of an open polyline by an arc of the given radius (0 keeps the corner). */
export function filletPath(pts, radii) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [A, B, C] = [pts[i - 1], pts[i], pts[i + 1]];
    let r = radii[i] || 0;
    const la = Math.hypot(A[0] - B[0], A[1] - B[1]), lc = Math.hypot(C[0] - B[0], C[1] - B[1]);
    const u1 = [(A[0] - B[0]) / la, (A[1] - B[1]) / la], u2 = [(C[0] - B[0]) / lc, (C[1] - B[1]) / lc];
    const th = Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1])));
    if (r <= 0 || th < 1e-3 || th > Math.PI - 1e-3) { out.push(B); continue; }
    let d = r / Math.tan(th / 2);
    const dMax = Math.min(la, lc) / 2;
    if (d > dMax) { d = dMax; r = d * Math.tan(th / 2); }
    const bl = Math.hypot(u1[0] + u2[0], u1[1] + u2[1]);
    const bis = [(u1[0] + u2[0]) / bl, (u1[1] + u2[1]) / bl];
    const h = r / Math.sin(th / 2);
    const O = [B[0] + bis[0] * h, B[1] + bis[1] * h];
    const T1 = [B[0] + u1[0] * d, B[1] + u1[1] * d], T2 = [B[0] + u2[0] * d, B[1] + u2[1] * d];
    let a1 = Math.atan2(T1[1] - O[1], T1[0] - O[0]), a2 = Math.atan2(T2[1] - O[1], T2[0] - O[0]);
    let da = a2 - a1;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const n = 14;
    for (let k = 0; k <= n; k++) out.push([O[0] + r * Math.cos(a1 + (da * k) / n), O[1] + r * Math.sin(a1 + (da * k) / n)]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function clipPaths(S, baseHeight) {
  const g = S.glassThickness, t = S.clipT;
  const slotT = t + S.clipPlay;
  const floor = (baseHeight - slotT) / 2; // material under and over the pocket
  // Keep the pocket inside the base even when the base is too thin (a warning says so).
  const z0 = Math.max(0.2, floor), z1 = Math.max(z0 + 0.2, Math.min(baseHeight - 0.2, z0 + slotT));
  const xL = (z0 + z1) / 2; // centre of the outer leg = centre of the pocket
  const yb = 0.4 + t / 2; // bar centreline, just above the rim
  const xIn = -(g + 2) - t / 2; // the inner leg starts 2 mm inside the glass: easy to push on
  const depth = Math.max(S.clampDepth, S.clipDrop + 3);
  const xp = -(g - S.clampGrip) - t / 2; // pinch: a little closer than the glass is thick
  const yp = -depth;
  // The tip bends a little away from the outer leg (clipFlareAngle from vertical), so the rim
  // slides in instead of catching on the tip, without reaching far into the glass.
  const fa = (S.clipFlareAngle * Math.PI) / 180;
  const flare = [xp - S.clipFlare * Math.sin(fa), yp - S.clipFlare * Math.cos(fa)];
  const legBottom = -(S.clipDrop + S.clipInsert) + t / 2 + 0.3; // stops just short of the pocket's end
  // Round every bend: the corners over the rim a little, the pinch generously, so the glass meets
  // a smooth curve and slides in. The rounding cuts the pinch corner short, so the inner leg is
  // moved toward the glass until the curve's closest point is where the sharp corner was.
  const radii = [0, Math.max(1, t / 2 + 0.4), Math.max(1, t / 2 + 0.4), S.clipFlare > 0 ? 2.5 : 0, 0];
  const build = (dx) => filletPath([[xL, legBottom], [xL, yb], [xIn + dx, yb], [xp + dx, yp], [flare[0] + dx, flare[1]]], radii);
  let path = build(0);
  const reach = (pts) => Math.max(...pts.filter(([, y]) => y < yb - 3).map(([x]) => (x < xL - t ? x : -Infinity)));
  path = build(xp - reach(path));
  return {
    paths: stroke(path, t, true),
    info: { kind: 'clip', pinchGap: -(xp + t / 2), floor, slotT, z0, z1, legX: xL, depth },
  };
}

const HAT_GAP = 0.6; // room between the Santa hat and the letters

export function buildTag(font, input) {
  const S = { ...DEFAULTS, ...input };
  const warnings = [];
  const lines = String(S.text || '').replace(/\|/g, '\n').split('\n');
  if (!lines.join('').trim()) return { empty: true, parts: [], warnings: ['Skriv en text.'] };

  const vertical = S.textDirection === 'vertical' && S.layoutMode !== 'initial';
  const layoutOpts = { lines, letterSpacing: S.letterSpacing, lineSpacing: S.lineSpacing, align: S.align, lineScale: S.lineScale, vertical };
  const plate = S.baseShape && S.baseShape !== 'contour';
  let capHeight = S.capHeight;
  let lay;
  let T, lineT;
  let L = null; // the big letter in initial mode
  let firstGlyph = null; // the first letter, for the Santa hat
  if (S.layoutMode === 'initial') {
    const first = [...lines.join('').trim()][0].toLocaleUpperCase('sv-SE');
    L = layoutText(font, { lines: [first], letterSpacing: 0, lineSpacing: 1, align: 'center', capHeight: S.initialHeight }).all;
    if (S.textThicken) L = offset(L, S.textThicken);
    const N = layoutText(font, { ...layoutOpts, lineScale: S.lineScale, vertical: false, capHeight: 10 }).all;
    if (!L.length || !N.length) return { empty: true, parts: [], warnings: ['Fonten saknar tecknen i texten.'] };
    const fit = fitInside(L, N, S.nameMargin);
    if (!fit) return { empty: true, parts: [], warnings: ['Namnet får inte plats i bokstaven. Minska marginalen eller välj en bredare font.'] };
    T = fit.paths;
    lineT = [T];
    capHeight = 10 * fit.scale;
    if (capHeight < 4) warnings.push(`Namnet blir litet i bokstaven (versalhöjd ${capHeight.toFixed(1).replace('.', ',')} mm). Gör bokstaven större eller välj en font med bredare bokstäver.`);
  } else {
    if (S.sizeMode === 'width') {
      // Scale to the requested total ink width (or height, for stacked letters); a few passes
      // since letter spacing is absolute.
      capHeight = 10;
      for (let i = 0; i < 3; i++) {
        lay = layoutText(font, { ...layoutOpts, capHeight });
        const b = bounds(lay.all);
        const w = vertical ? b.h : b.w;
        if (w <= 0) break;
        capHeight *= S.width / w;
      }
    }
    lay = layoutText(font, { ...layoutOpts, capHeight });
    T = lay.all;
    lineT = lay.lines;
    firstGlyph = lay.first;
    if (S.textThicken) {
      T = offset(T, S.textThicken);
      lineT = lineT.map((l) => offset(l, S.textThicken));
    }
  }
  if (!T.length) return { empty: true, parts: [], warnings: ['Fonten saknar tecknen i texten.'] };

  // A symbol at the top right of the text, in its own colour.
  let C = null;
  if (S.charm && S.charm !== 'none' && S.layoutMode !== 'initial') {
    const h = S.charmSize * capHeight;
    const tb = bounds(T);
    const raw = charmPaths(S.charm, h);
    const cb = bounds(raw);
    C = translate(raw, tb.maxX + 0.08 * capHeight - cb.minX, tb.maxY - cb.maxY);
    T = diff(T, C);
    lineT = lineT.map((l) => diff(l, C));
  }
  // A Santa hat on the first letter. It sits on top of the text and never covers it: it is
  // lifted just enough to clear every letter by a small gap, so the base still joins them.
  let Hb = null, Ht = null;
  if (S.hat === 'santa' && firstGlyph && firstGlyph.length && S.layoutMode !== 'initial') {
    const fb = bounds(firstGlyph);
    const w = Math.max(fb.w, 0.75 * capHeight) * S.hatSize;
    const h = santaHat(fb, w, S.hatAngle, S.hatShift);
    const all = union(h.body, h.trim);
    const clear = offset(union(T, C || []), HAT_GAP);
    const hits = (dy) => Math.abs(areaCentroid(intersect(translate(all, 0, dy), clear)).area) > 0.005;
    // Lower the hat until it rests on the text. Pushed out to the side it would slide down past
    // the letter, so it goes no lower than a third of the letter's height below its top.
    let lo = -fb.h / 3, hi = fb.h + w;
    while (hits(hi) && hi < 10 * (fb.h + w)) hi *= 1.5;
    let dy = lo;
    if (hits(lo)) {
      for (let i = 0; i < 16; i++) { const mid = (lo + hi) / 2; if (hits(mid)) lo = mid; else hi = mid; }
      dy = hi;
    }
    Hb = translate(h.body, 0, dy);
    Ht = translate(h.trim, 0, dy);
  }
  let U0 = union(union(T, C || []), Hb ? union(Hb, Ht) : []); // everything on top
  const shapeOf = L ? union(L, U0) : U0;

  // Room for a hole inside the plate, on the side the loop goes.
  const holeStyle = plate && S.loopStyle === 'hole' && (S.glassMode === 'hook' || (S.glassMode === 'none' && S.loopEnabled));
  let holeR = S.holeDiameter / 2;
  if (S.glassMode === 'hook') holeR = Math.max(holeR, (Math.hypot(S.hookT, S.hookWidth) + 0.6 + sagitta(hookCurveRadius(S, S.baseHeight).b, S.baseHeight)) / 2);
  let extra = {};
  if (holeStyle) {
    const a = (loopDirectionDeg(S) * Math.PI) / 180;
    const E = 2 * holeR + S.loopWall;
    const ux = Math.cos(a), uy = Math.sin(a);
    extra = { right: Math.max(0, ux) * E, left: Math.max(0, -ux) * E, top: Math.max(0, uy) * E, bottom: Math.max(0, -uy) * E };
  }

  let B;
  if (plate) B = plateShape(shapeOf, S, extra);
  else {
    B = offset(shapeOf, S.baseOffset);
    if (S.fillHoles) B = fillHoles(B);
  }
  B = dropSmall(B, 0.5);
  let M = null;
  if (L) {
    M = S.fillHoles ? fillHoles(L) : L; // the letter is the middle layer
  } else if (S.midEnabled) {
    M = offset(U0, plate ? S.midOffset : Math.min(S.midOffset, S.baseOffset - 0.4));
    if (S.fillHoles) M = fillHoles(M);
    M = dropSmall(M, 0.3);
  }
  if (S.rimEnabled && S.baseOffset < S.rimWidth + 0.8) warnings.push(`Kanten ligger nära texten. Gör "Kant runt texten" på basen minst ${(S.rimWidth + 0.8).toFixed(1).replace('.', ',')} mm.`);

  // Centre on the base outline.
  const b0 = bounds(B);
  const cx0 = -(b0.minX + b0.maxX) / 2, cy0 = -(b0.minY + b0.maxY) / 2;
  B = translate(B, cx0, cy0);
  T = translate(T, cx0, cy0);
  lineT = lineT.map((l) => translate(l, cx0, cy0));
  if (M) M = translate(M, cx0, cy0);
  if (C) C = translate(C, cx0, cy0);
  if (Hb) { Hb = translate(Hb, cx0, cy0); Ht = translate(Ht, cx0, cy0); }
  U0 = translate(U0, cx0, cy0);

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
  const charmPart = () => [
    ...(C ? [{ name: 'Symbol', role: 'text', color: S.charmColor, paths: C, z0: zm, z1: zt }] : []),
    ...(Hb ? [
      { name: 'Tomteluva', role: 'text', color: S.hatColor, paths: Hb, z0: zm, z1: zt },
      { name: 'Tomteluvans kant', role: 'text', color: S.hatTrimColor, paths: Ht, z0: zm, z1: zt },
    ] : []),
  ];
  const rimPart = (base) => {
    if (!S.rimEnabled) return [];
    let rim = rimPaths(base, S.rimWidth);
    if (M) rim = diff(rim, M);
    rim = diff(rim, U0);
    return rim.length ? [{ name: 'Kant', role: 'rim', color: S.textColor, paths: rim, z0: zb, z1: zt }] : [];
  };

  let pocket = null; // { paths, z0, z1 } for glassMode 'clip'
  const assemble = (base) => {
    const parts = pocket
      ? [
          { name: 'Bas', role: 'base', color: S.baseColor, paths: base, z0: 0, z1: pocket.z0 },
          { name: 'Bas (ficka)', role: 'base', color: S.baseColor, paths: diff(base, pocket.paths), z0: pocket.z0, z1: pocket.z1 },
          { name: 'Bas (över fickan)', role: 'base', color: S.baseColor, paths: base, z0: pocket.z1, z1: zb },
        ]
      : [{ name: 'Bas', role: 'base', color: S.baseColor, paths: base, z0: 0, z1: zb }];
    if (M) parts.push({ name: 'Mellanlager', role: 'mid', color: S.midColor, paths: M, z0: zb, z1: zm });
    parts.push(...textParts(), ...charmPart(), ...rimPart(base));
    return parts;
  };

  const com0 = centreOfMass(assemble(B));
  let base = B;
  let loop = null;
  let stand = null;
  let hook = null;
  let clip = null;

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
  } else if (S.glassMode === 'clip') {
    const cp = clipPaths(S, zb);
    const mm = (v) => v.toFixed(1).replace('.', ',');
    if (cp.info.floor < 0.5) {
      warnings.push(`Basen är för tunn för fickan: det blir bara ${mm(Math.max(0, cp.info.floor))} mm material under och över klipset. Gör basen minst ${mm(cp.info.slotT + 1.2)} mm tjock, eller klipset tunnare.`);
    }
    const W = S.clipWidth + 2 * S.clipPlay; // pocket width along the tag
    const wall = 2;
    // A block around the pocket, rounded into the tag like the loop's tab. Centred on the centre of
    // mass so the tag hangs level; placed again once the block itself has moved the centre of mass.
    let cx = com0.x;
    for (let i = 0; i < 4; i++) {
      // The pocket opens at the highest point of the top edge over its own width.
      const band = intersect(B, rect(cx - W / 2, -1e4, cx + W / 2, 1e4));
      const yTop = (band.length ? bounds(band) : bounds(B)).maxY;
      // Where the top edge slopes (beside a Santa hat, say) the block would stand out as a square
      // shoulder; trim it to the tag's outline stretched over the pocket's mouth, so it follows the slope.
      const x0 = cx - W / 2 - wall, x1 = cx + W / 2 + wall;
      const near = intersect(B, rect(x0 - 12, -1e4, x1 + 12, 1e4));
      const pts = near.flatMap((p) => p.map((q) => [q.X / 1000, q.Y / 1000]));
      pts.push([cx - W / 2, yTop], [cx + W / 2, yTop], [x0, yTop - wall], [x1, yTop - wall]);
      const hull = [pathFromMm(convexHull(pts))];
      const block = intersect(roundedRect(x0, yTop - S.clipInsert - wall, x1, yTop, wall * 0.9), hull);
      let solid = union(B, block);
      const f = Math.max(0.5, S.loopFillet);
      const closed = offset(offset(solid, f), -f);
      solid = union(solid, intersect(diff(closed, solid), offset(block, 2 * f + 1)));
      base = solid;
      pocket = { paths: rect(cx - W / 2, yTop - S.clipInsert, cx + W / 2, yTop + 1), z0: cp.info.z0, z1: cp.info.z1 };
      clip = { x: cx, top: yTop };
      const cm = centreOfMass(assemble(base));
      if (Math.abs(cm.x - cx) < 0.01) break;
      cx = cm.x;
    }
    hook = { name: 'Klips', role: 'hook', color: S.baseColor, paths: cp.paths, z0: 0, z1: S.clipWidth, info: { ...cp.info, ...clip, drop: S.clipDrop, width: S.clipWidth } };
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
    const U = M ? union(U0, M) : U0;
    // The rounding is not symmetric around the loop, so it moves the centre of mass a little.
    // Place the loop again from the new centre of mass until it sits exactly on the line.
    let c = com0;
    if (holeStyle) r = Math.max(r, holeR);
    for (let i = 0; i < 5; i++) {
      loop = holeStyle ? placeHole(B, c, dir, r, S.loopWall) : placeLoop(B, U, c, dir, r, S.loopWall, S.loopFillet);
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

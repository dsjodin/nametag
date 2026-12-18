// Tag styles beyond the plain contour: plate shapes (rounded rectangle, pill, wavy luggage tag),
// a raised rim, and the big initial letter with the name fitted inside it.
import { pathFromMm, union, diff, intersect, offset, bounds, translate, transform, areaCentroid, pathArea } from './clip.js';

/** Rounded rectangle from x0,y0 to x1,y1 with corner radius r. */
export function roundedRect(x0, y0, x1, y1, r) {
  r = Math.max(0, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2));
  const pts = [];
  const corner = (cx, cy, a0) => {
    const n = Math.max(2, Math.ceil(r * 3));
    for (let i = 0; i <= n; i++) {
      const a = a0 + (Math.PI / 2) * (i / n);
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  corner(x1 - r, y0 + r, -Math.PI / 2);
  corner(x1 - r, y1 - r, 0);
  corner(x0 + r, y1 - r, Math.PI / 2);
  corner(x0 + r, y0 + r, Math.PI);
  return [pathFromMm(pts)];
}

/**
 * A luggage-tag plate: a rectangle whose top and bottom edges are wavy. amp is the height of the
 * waves, len their wavelength (rounded so whole waves fit), r the corner radius.
 */
export function wavyRect(x0, y0, x1, y1, amp, len, r) {
  const w = x1 - x0;
  const n = Math.max(1, Math.round((w - 2 * r) / len));
  const top = [], bottom = [];
  const steps = n * 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + r + t * (w - 2 * r);
    const wave = amp * (1 - Math.cos(2 * Math.PI * n * t)) / 2; // 0 at both ends
    top.push([x, y1 + wave]);
    bottom.push([x, y0 - wave]);
  }
  // Round the ends with the corner radius by uniting with a rounded rectangle.
  const body = [pathFromMm([...bottom, ...top.reverse()])];
  return union(body, roundedRect(x0, y0, x1, y1, r));
}

/**
 * The plate around the text for a shape other than the contour. pad is the margin around the
 * text; extra = { left, right, top, bottom } adds room on one side (for a hole inside the plate).
 */
export function plateShape(T, S, extra = {}) {
  const b = bounds(T);
  const pad = S.baseOffset;
  const x0 = b.minX - pad - (extra.left || 0), x1 = b.maxX + pad + (extra.right || 0);
  const y0 = b.minY - pad - (extra.bottom || 0), y1 = b.maxY + pad + (extra.top || 0);
  const h = y1 - y0;
  switch (S.baseShape) {
    case 'pill': return roundedRect(x0, y0, x1, y1, Math.min(h, x1 - x0) / 2);
    case 'wavy': return wavyRect(x0, y0, x1, y1, S.waveAmp, S.waveLen, Math.min(S.cornerRadius, h / 2));
    default: return roundedRect(x0, y0, x1, y1, S.cornerRadius);
  }
}

/** A raised rim along the inside of the plate's edge. */
export function rimPaths(B, width) {
  return diff(B, offset(B, -width));
}

// ---- The initial: the name laid inside a big letter ----

/**
 * Erode a shape by an axis-aligned rectangle w × h (Minkowski difference), approximated by
 * intersecting copies shifted around the rectangle's edge. What is left is where the rectangle's
 * centre can go with the whole rectangle inside the shape.
 */
function erodeRect(P, w, h) {
  let E = P;
  const n = Math.max(2, Math.ceil(Math.max(w, h) / 1.5));
  for (let i = 0; i <= n && E.length; i++) {
    const t = -0.5 + i / n;
    for (const [dx, dy] of [[t * w, h / 2], [t * w, -h / 2], [w / 2, t * h], [-w / 2, t * h]]) {
      E = intersect(E, translate(P, -dx, -dy));
      if (!E.length) break;
    }
  }
  return E;
}

const area = (paths) => paths.reduce((s, p) => s + pathArea(p), 0);

/**
 * Fit the name N (paths, any size) inside the letter L with a margin: the largest scale and the
 * angle that allow it, searching angles in steps and refining. Returns the name placed, or null.
 */
export function fitInside(L, N, margin) {
  const inner = offset(L, -margin);
  if (!inner.length) return null;
  const nb = bounds(N);
  const N0 = translate(N, -(nb.minX + nb.maxX) / 2, -(nb.minY + nb.maxY) / 2);
  const Lb = bounds(inner);
  const maxK = (Math.max(Lb.w, Lb.h) * 1.2) / nb.w;
  const best = { k: 0, a: 0 };
  const tryAngle = (a) => {
    const R = transform(inner, { rot: -a }); // turn the letter so the name can lie flat
    let lo = best.k * 0.98, hi = maxK;
    const fits = (k) => erodeRect(R, nb.w * k, nb.h * k).some((p) => Math.abs(pathArea(p)) > 0.3);
    if (!fits(lo)) return;
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid; else hi = mid;
    }
    if (lo > best.k) { best.k = lo; best.a = a; }
  };
  const deg = Math.PI / 180;
  for (let a = -90; a <= 90; a += 15) tryAngle(a * deg);
  const a0 = best.a;
  for (const d of [-10, -5, 5, 10]) tryAngle(a0 + d * deg);
  if (!best.k) return null;
  // Place the name at the middle of the room left for it, a little smaller than the very limit.
  const k = best.k * 0.97;
  const R = transform(inner, { rot: -best.a });
  const E = erodeRect(R, nb.w * k, nb.h * k);
  const big = [...E].sort((p, q) => Math.abs(pathArea(q)) - Math.abs(pathArea(p)))[0];
  const c = areaCentroid([big]);
  const placed = transform(N0, { scale: k, dx: c.x, dy: c.y });
  return { paths: transform(placed, { rot: best.a }), angle: best.a, scale: k, area: area(E) };
}

// Polygon helpers on top of Clipper. Internally paths are Clipper integer
// paths ({X, Y}) scaled by SCALE (1 unit = 1 µm). Y axis points up.
import ClipperLib from 'clipper-lib';

export const SCALE = 1000;
const { Clipper, ClipperOffset, ClipType, PolyType, PolyFillType, JoinType, EndType } = ClipperLib;

const NZ = PolyFillType.pftNonZero;

export const mm = (v) => Math.round(v * SCALE);
export const toMm = (v) => v / SCALE;

/** Convert [[x,y],...] in mm to a Clipper path. */
export function pathFromMm(pts) {
  return pts.map(([x, y]) => ({ X: mm(x), Y: mm(y) }));
}

function exec(type, subj, clip, strict = true) {
  const c = new Clipper();
  c.StrictlySimple = strict;
  c.AddPaths(subj, PolyType.ptSubject, true);
  if (clip && clip.length) c.AddPaths(clip, PolyType.ptClip, true);
  const out = [];
  c.Execute(type, out, NZ, NZ);
  return out;
}

export const union = (a, b = []) => exec(ClipType.ctUnion, a, b);
export const diff = (a, b) => (b.length ? exec(ClipType.ctDifference, a, b) : union(a));
export const intersect = (a, b) => exec(ClipType.ctIntersection, a, b);

/** Grow (delta > 0) or shrink (delta < 0) polygons with rounded corners. */
export function offset(paths, deltaMm) {
  if (!deltaMm) return union(paths);
  const co = new ClipperOffset(2, 0.01 * SCALE);
  co.AddPaths(paths, JoinType.jtRound, EndType.etClosedPolygon);
  const out = [];
  co.Execute(out, mm(deltaMm));
  return union(out);
}

/** Thicken an open polyline (mm) into a closed outline of given width. */
export function stroke(ptsMm, widthMm, roundEnds = true) {
  const co = new ClipperOffset(2, 0.01 * SCALE);
  co.AddPath(pathFromMm(ptsMm), JoinType.jtRound, roundEnds ? EndType.etOpenRound : EndType.etOpenButt);
  const out = [];
  co.Execute(out, mm(widthMm / 2));
  return union(out);
}

/** Signed area of one path in mm² (positive = counter-clockwise = outer). */
export function pathArea(p) {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    a += (p[j].X * p[i].Y - p[i].X * p[j].Y);
  }
  return a / 2 / (SCALE * SCALE);
}

/** Remove all holes (keep outer contours only). */
export function fillHoles(paths) {
  return union(paths.filter((p) => pathArea(p) > 0));
}

/** Drop islands and holes smaller than minArea (mm²). */
export function dropSmall(paths, minArea) {
  return paths.filter((p) => Math.abs(pathArea(p)) >= minArea);
}

/** Area (mm²) and centroid (mm) of a normalised path set (holes are negative). */
export function areaCentroid(paths) {
  let A = 0, cx = 0, cy = 0;
  for (const p of paths) {
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const x0 = p[j].X / SCALE, y0 = p[j].Y / SCALE, x1 = p[i].X / SCALE, y1 = p[i].Y / SCALE;
      const cr = x0 * y1 - x1 * y0;
      A += cr;
      cx += (x0 + x1) * cr;
      cy += (y0 + y1) * cr;
    }
  }
  A /= 2;
  if (Math.abs(A) < 1e-9) return { area: 0, x: 0, y: 0 };
  return { area: A, x: cx / (6 * A), y: cy / (6 * A) };
}

export function bounds(paths) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of paths) for (const q of p) {
    if (q.X < minX) minX = q.X; if (q.X > maxX) maxX = q.X;
    if (q.Y < minY) minY = q.Y; if (q.Y > maxY) maxY = q.Y;
  }
  if (minX === Infinity) return { minX: 0, minY: 0, maxX: 0, maxY: 0, w: 0, h: 0 };
  const b = { minX: minX / SCALE, minY: minY / SCALE, maxX: maxX / SCALE, maxY: maxY / SCALE };
  b.w = b.maxX - b.minX; b.h = b.maxY - b.minY;
  return b;
}

export function translate(paths, dxMm, dyMm) {
  const dx = mm(dxMm), dy = mm(dyMm);
  return paths.map((p) => p.map((q) => ({ X: q.X + dx, Y: q.Y + dy })));
}

/** Uniform scale + optional rotation (radians) around origin. */
export function transform(paths, { scale = 1, rot = 0, dx = 0, dy = 0 } = {}) {
  const c = Math.cos(rot) * scale, s = Math.sin(rot) * scale;
  const DX = mm(dx), DY = mm(dy);
  return paths.map((p) => p.map((q) => ({ X: Math.round(q.X * c - q.Y * s) + DX, Y: Math.round(q.X * s + q.Y * c) + DY })));
}

export function circle(cx, cy, r, seg = 0) {
  const n = seg || Math.max(24, Math.ceil(r * 12));
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return [pathFromMm(pts)];
}

export function rect(x0, y0, x1, y1) {
  return [pathFromMm([[x0, y0], [x1, y0], [x1, y1], [x0, y1]])];
}

/** Oriented rectangle from a to b (mm) with given width. */
export function bar(ax, ay, bx, by, width) {
  const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
  const nx = (-dy / L) * width / 2, ny = (dx / L) * width / 2;
  return [pathFromMm([[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]])];
}

/** Largest t > 0 where the ray c + t·u crosses any edge of paths (mm). */
export function rayFarthest(paths, c, u) {
  let best = 0;
  for (const p of paths) {
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const ax = p[j].X / SCALE, ay = p[j].Y / SCALE, bx = p[i].X / SCALE, by = p[i].Y / SCALE;
      const ex = bx - ax, ey = by - ay;
      const den = u.x * ey - u.y * ex;
      if (Math.abs(den) < 1e-12) continue;
      const wx = ax - c.x, wy = ay - c.y;
      const t = (wx * ey - wy * ex) / den;
      const s = (wx * u.y - wy * u.x) / den;
      if (t > 0 && s >= 0 && s <= 1 && t > best) best = t;
    }
  }
  return best;
}

/** Smallest distance (mm) from point to any edge. */
export function distToPaths(paths, pt) {
  let best = Infinity;
  for (const p of paths) {
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const ax = p[j].X / SCALE, ay = p[j].Y / SCALE, bx = p[i].X / SCALE, by = p[i].Y / SCALE;
      const ex = bx - ax, ey = by - ay;
      const L2 = ex * ex + ey * ey;
      let t = L2 ? ((pt.x - ax) * ex + (pt.y - ay) * ey) / L2 : 0;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(ax + t * ex - pt.x, ay + t * ey - pt.y);
      if (d < best) best = d;
    }
  }
  return best;
}

export function pointInside(paths, pt) {
  const P = { X: mm(pt.x), Y: mm(pt.y) };
  let wind = 0;
  for (const p of paths) {
    const r = Clipper.PointInPolygon(P, p);
    if (r !== 0) wind += pathArea(p) > 0 ? 1 : -1;
  }
  return wind > 0;
}

/**
 * Split normalised paths into shapes: [{ outer: [[x,y]...], holes: [[[x,y]...]] }] in mm.
 * Outer rings are counter-clockwise, holes clockwise.
 */
export function shapes(paths) {
  const c = new Clipper();
  c.StrictlySimple = true;
  c.AddPaths(paths, PolyType.ptSubject, true);
  const tree = new ClipperLib.PolyTree();
  c.Execute(ClipType.ctUnion, tree, NZ, NZ);
  const out = [];
  const toPts = (contour) => contour.map((q) => [q.X / SCALE, q.Y / SCALE]);
  const visit = (node) => {
    for (const child of node.Childs()) {
      // child is an outer contour
      const shape = { outer: toPts(child.Contour()), holes: [] };
      for (const hole of child.Childs()) {
        shape.holes.push(toPts(hole.Contour()));
        visit(hole); // islands inside holes
      }
      out.push(shape);
    }
  };
  visit(tree);
  for (const s of out) {
    if (ringArea(s.outer) < 0) s.outer.reverse();
    for (const h of s.holes) if (ringArea(h) > 0) h.reverse();
  }
  return out;
}

export function ringArea(r) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}

/**
 * Thicken an open polyline whose width changes from point to point (widths in mm, one per point).
 * Each segment becomes the convex hull of the circles at its two ends, so joints and ends are round
 * and a change of width is a smooth taper.
 */
export function strokeVar(ptsMm, widths) {
  const pieces = [];
  const circlePts = ([x, y], r, n = 20) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      out.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
    }
    return out;
  };
  for (let i = 0; i < ptsMm.length - 1; i++) {
    const hull = convexHull([...circlePts(ptsMm[i], widths[i] / 2), ...circlePts(ptsMm[i + 1], widths[i + 1] / 2)]);
    pieces.push(pathFromMm(hull));
  }
  return union(pieces);
}

export function convexHull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

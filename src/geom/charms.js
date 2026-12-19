// Small symbols ("charms") that sit at the end of a name: heart, star, moon, paw, bone, leaf.
// Each is drawn centred on the origin, about h mm tall, as Clipper paths.
import { pathFromMm, union, diff, circle, stroke } from './clip.js';

const ellipse = (cx, cy, rx, ry, rot = 0, n = 48) => {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = rx * Math.cos(a), y = ry * Math.sin(a);
    pts.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]);
  }
  return pathFromMm(pts);
};

function heart(h) {
  const pts = [];
  const n = 96;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    pts.push([16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)]);
  }
  const s = h / 29; // raw heart spans y [-17, ~12]
  return [pathFromMm(pts.map(([x, y]) => [x * s, (y + 2.5) * s]))];
}

function star(h) {
  const pts = [];
  const R = h / 1.8, r = R * 0.48;
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r : R;
    pts.push([rr * Math.cos(a), rr * Math.sin(a) - h * 0.04]);
  }
  // Round the points a little so they print and do not snag.
  return [pathFromMm(pts)];
}

function moon(h) {
  const R = h / 2;
  return diff(circle(0, 0, R), circle(R * 0.55, R * 0.3, R * 0.85));
}

function paw(h) {
  const u = h / 10;
  return union([
    ellipse(0, -2.2 * u, 3.1 * u, 2.6 * u),
    ellipse(-3.6 * u, 1.3 * u, 1.25 * u, 1.6 * u, 0.35),
    ellipse(-1.25 * u, 3.4 * u, 1.25 * u, 1.65 * u, 0.1),
    ellipse(1.25 * u, 3.4 * u, 1.25 * u, 1.65 * u, -0.1),
    ellipse(3.6 * u, 1.3 * u, 1.25 * u, 1.6 * u, -0.35),
  ]);
}

function bone(h) {
  // A bone lying at 35°, h is its overall height.
  const L = h * 1.15, r = h * 0.2;
  const a = (35 * Math.PI) / 180;
  const ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
  const end = (s) => [s * (L / 2) * ux, s * (L / 2) * uy];
  const knob = (s, t) => { const [x, y] = end(s); return circle(x + t * r * 0.8 * vx, y + t * r * 0.8 * vy, r); };
  return union([...stroke([end(-1), end(1)], r * 1.3, false), ...knob(-1, 1), ...knob(-1, -1), ...knob(1, 1), ...knob(1, -1)]);
}

function leaf(h) {
  // A pointed leaf at 40° with a short stem.
  const a = (40 * Math.PI) / 180;
  const len = h * 0.95, wid = h * 0.42;
  const pts = [];
  const n = 40;
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([len * (t - 0.5), (wid / 2) * Math.sin(Math.PI * t) ** 0.8]); }
  for (let i = n - 1; i > 0; i--) { const t = i / n; pts.push([len * (t - 0.5), -(wid / 2) * Math.sin(Math.PI * t) ** 0.8]); }
  const rot = ([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  const body = pathFromMm(pts.map(rot));
  const stem = stroke([rot([-len / 2 + 0.2, 0]), rot([-len / 2 - h * 0.18, -h * 0.05])], Math.max(0.9, h * 0.08), true);
  // A vein, cut in, so the leaf reads as a leaf.
  const vein = stroke([rot([-len * 0.42, 0]), rot([len * 0.3, 0])], Math.max(0.5, h * 0.05), true);
  return diff(union([body, ...stem]), vein);
}

export const CHARMS = {
  heart: { label: 'Hjärta', make: heart },
  star: { label: 'Stjärna', make: star },
  moon: { label: 'Måne', make: moon },
  paw: { label: 'Tass', make: paw },
  bone: { label: 'Ben', make: bone },
  leaf: { label: 'Löv', make: leaf },
};

export function charmPaths(kind, h) {
  const c = CHARMS[kind];
  return c ? c.make(h) : [];
}

// ---- Santa hat over the first letter ----

function cubic(p0, p1, p2, p3, n = 16) {
  const pts = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    pts.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return pts;
}

/**
 * A Santa hat sitting on a letter with ink bounds b: a red body that rises and flops over to the
 * left, a white brim across the top of the letter and a white pompom at the tip. w is the brim's
 * width; the hat is tipped angleDeg counter-clockwise, so the brim rises to the right.
 * Returns { body, trim } as Clipper paths.
 */
export function santaHat(b, w, angleDeg = 25) {
  const P = (x, y) => [x * w, y * w];
  const body = [P(0.5, 0.04)];
  body.push(...cubic(P(0.5, 0.04), P(0.44, 0.62), P(0.12, 0.98), P(-0.22, 0.9)));
  body.push(...cubic(P(-0.22, 0.9), P(-0.56, 0.82), P(-0.78, 0.5), P(-0.84, 0.16)));
  body.push(...cubic(P(-0.84, 0.16), P(-0.7, 0.36), P(-0.5, 0.42), P(-0.46, 0.04)));
  const brimR = 0.16 * w;
  const brim = [];
  const n = 14;
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (Math.PI * i) / n; brim.push([0.6 * w - brimR + brimR * Math.cos(a), brimR * Math.sin(a)]); }
  for (let i = 0; i <= n; i++) { const a = Math.PI / 2 + (Math.PI * i) / n; brim.push([-0.6 * w + brimR + brimR * Math.cos(a), brimR * Math.sin(a)]); }
  const pom = circle(-0.86 * w, 0.12 * w, 0.2 * w);
  const a = (angleDeg * Math.PI) / 180;
  const cx = (b.minX + b.maxX) / 2 + 0.04 * w, cy = b.maxY - 0.06 * w; // the brim covers just the top of the letter
  const place = (pts) => pts.map(([x, y]) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)]);
  const trim = union([pathFromMm(place(brim)), pathFromMm(place(pom[0].map((q) => [q.X / 1000, q.Y / 1000])))]);
  return { body: diff([pathFromMm(place(body))], trim), trim };
}

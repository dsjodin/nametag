// Extrude polygons into closed, watertight triangle meshes.
import earcut from 'earcut';
import { shapes } from './clip.js';

/**
 * @returns {{ positions: Float32Array, indices: Uint32Array }}
 * Vertex coordinates are in mm; z0..z1 is the extrusion range.
 */
export function extrude(paths, z0, z1, dx = 0, dy = 0) {
  const pos = [];
  const idx = [];
  for (const shape of shapes(paths)) {
    const rings = [shape.outer, ...shape.holes].map(dedupe).filter((r) => r.length >= 3);
    if (!rings.length) continue;
    const flat = [];
    const holeIdx = [];
    const base = pos.length / 3;
    const n = rings.reduce((s, r) => s + r.length, 0);
    rings.forEach((r, k) => {
      if (k > 0) holeIdx.push(flat.length / 2);
      for (const [x, y] of r) flat.push(x, y);
    });
    // bottom vertices [base, base+n), top vertices [base+n, base+2n)
    for (let i = 0; i < n; i++) pos.push(flat[2 * i] + dx, flat[2 * i + 1] + dy, z0);
    for (let i = 0; i < n; i++) pos.push(flat[2 * i] + dx, flat[2 * i + 1] + dy, z1);

    const tri = earcut(flat, holeIdx, 2);
    for (let i = 0; i < tri.length; i += 3) {
      let a = tri[i], b = tri[i + 1], c = tri[i + 2];
      const cross = (flat[2 * b] - flat[2 * a]) * (flat[2 * c + 1] - flat[2 * a + 1]) - (flat[2 * b + 1] - flat[2 * a + 1]) * (flat[2 * c] - flat[2 * a]);
      if (cross < 0) [b, c] = [c, b];
      idx.push(base + n + a, base + n + b, base + n + c); // top, facing +z
      idx.push(base + a, base + c, base + b); // bottom, facing -z
    }
    // side walls
    let off = 0;
    for (const r of rings) {
      const L = r.length;
      for (let i = 0; i < L; i++) {
        const a = off + i, b = off + ((i + 1) % L);
        const a0 = base + a, b0 = base + b, a1 = base + n + a, b1 = base + n + b;
        idx.push(a0, b0, b1, a0, b1, a1);
      }
      off += L;
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

function dedupe(r) {
  const out = [];
  for (const p of r) {
    const q = out[out.length - 1];
    if (!q || Math.abs(q[0] - p[0]) > 1e-6 || Math.abs(q[1] - p[1]) > 1e-6) out.push(p);
  }
  while (out.length > 1 && Math.abs(out[0][0] - out[out.length - 1][0]) < 1e-6 && Math.abs(out[0][1] - out[out.length - 1][1]) < 1e-6) out.pop();
  return out;
}

/** Meshes for every part of a built tag, placed for the build plate. */
export function tagMeshes(tag) {
  return tag.parts.map((p) => ({ ...p, mesh: extrude(p.paths, p.z0, p.z1, p.dx, p.dy) }));
}

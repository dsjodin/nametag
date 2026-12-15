import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import opentype from 'opentype.js';
import { unzipSync, strFromU8 } from 'fflate';
import { buildTag } from '../src/geom/tag.js';
import { tagMeshes } from '../src/geom/mesh.js';
import { build3MF, buildSTL } from '../src/export/export.js';

const load = (f) => { const b = fs.readFileSync(`src/assets/fonts/${f}.ttf`); return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };

function watertight({ indices: I }) {
  const edges = new Map();
  for (let i = 0; i < I.length; i += 3) {
    for (const [a, b] of [[I[i], I[i + 1]], [I[i + 1], I[i + 2]], [I[i + 2], I[i]]]) {
      const k = `${a},${b}`;
      edges.set(k, (edges.get(k) || 0) + 1);
    }
  }
  for (const [k, n] of edges) {
    const [a, b] = k.split(',');
    if (n !== 1 || edges.get(`${b},${a}`) !== 1) return false;
  }
  return true;
}

function signedVolume({ positions: P, indices: I }) {
  let v = 0;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6;
  }
  return v;
}

describe('meshes', () => {
  for (const [font, text, extra] of [['Pacifico-Regular', 'Nora', {}], ['LuckiestGuy-Regular', 'ARTHUR', { midEnabled: true }], ['LeckerliOne-Regular', 'Lisa|Postman ♥', { glassMode: 'hook', perLineColor: true }], ['Lobster-Regular', 'Åke', { glassMode: 'stand' }]]) {
    it(`watertight, outward-facing: ${font} ${text}`, () => {
      const tag = buildTag(load(font), { text, ...extra });
      for (const m of tagMeshes(tag)) {
        expect(watertight(m.mesh), m.name).toBe(true);
        expect(signedVolume(m.mesh), m.name).toBeGreaterThan(0);
      }
    });
  }
  it('3MF has components and colours, STL has right size', () => {
    const tag = buildTag(load('Pacifico-Regular'), { text: 'Ava', midEnabled: true, midColor: '#123456' });
    const ms = tagMeshes(tag);
    const z = unzipSync(build3MF([{ name: 'Ava', meshes: ms }]));
    const model = strFromU8(z['3D/3dmodel.model']);
    expect(model).toContain('<components>');
    expect((model.match(/<base /g) || []).length).toBe(3);
    // Bambu Studio and Orca take part names and filaments from model_settings.config
    const cfg = strFromU8(z['Metadata/model_settings.config']);
    const objId = model.match(/<object id="(\d+)" name="Ava" type="model"><components>/)[1];
    expect(cfg).toContain(`<object id="${objId}"><metadata key="name" value="Ava"/>`);
    for (const m of ms) expect(cfg).toContain(`<metadata key="name" value="${m.name}"/>`);
    const partIds = [...cfg.matchAll(/<part id="(\d+)"/g)].map((x) => x[1]);
    const compIds = [...model.matchAll(/<component objectid="(\d+)"/g)].map((x) => x[1]);
    expect(partIds).toEqual(compIds);
    const extruders = [...cfg.matchAll(/<part [^>]*><metadata key="name" value="[^"]*"\/><metadata key="extruder" value="(\d)"/g)].map((x) => +x[1]);
    expect(new Set(extruders)).toEqual(new Set([1, 2, 3]));
    const stl = buildSTL(ms.map((m) => m.mesh));
    const n = new DataView(stl.buffer).getUint32(80, true);
    expect(stl.length).toBe(84 + n * 50);
  });
});

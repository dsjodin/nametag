import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import opentype from 'opentype.js';
import { unzipSync, strFromU8 } from 'fflate';
import { buildTag } from '../src/geom/tag.js';
import { tagMeshes } from '../src/geom/mesh.js';
import { layoutPlates, plateOrigin, PLATES } from '../src/export/layout.js';
import { build3MF } from '../src/export/export.js';

const load = (f) => { const b = fs.readFileSync(`src/assets/fonts/${f}.ttf`); return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const font = load('LuckiestGuy-Regular');

const objectsFor = (name, meshes) => {
  const tag = meshes.filter((m) => m.role !== 'hook'), hook = meshes.filter((m) => m.role === 'hook');
  const out = [{ name, meshes: tag, group: 'tag' }];
  if (hook.length) out.push({ name: `${name} krok`, meshes: hook, group: 'hook' });
  return out;
};

// world-space bounds of an item after its translation
const placedBounds = (it) => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const m of it.meshes) for (let i = 0; i < m.mesh.positions.length; i += 3) {
    const x = m.mesh.positions[i] + it.x, y = m.mesh.positions[i + 1] + it.y;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
};
const inside = (b, [ox, oy], plate) => b.minX >= ox && b.maxX <= ox + plate.w && b.minY >= oy && b.maxY <= oy + plate.d;

describe('build plates', () => {
  it('follows the slicer grid: ceil(sqrt(n)) columns, a fifth of a plate between', () => {
    const P = PLATES.bbl256;
    expect(plateOrigin(0, 2, P)).toEqual([0, -0]);
    expect(plateOrigin(1, 2, P)).toEqual([256 * 1.2, -0]);
    expect(plateOrigin(2, 3, P)).toEqual([0, -256 * 1.2]);
    expect(plateOrigin(2, 5, P)).toEqual([2 * 256 * 1.2, -0]);
  });

  for (const mode of ['hook', 'clip']) {
    it(`puts the ${mode} on plate 2, inside that plate`, () => {
      const tag = buildTag(font, { text: 'Matilda', glassMode: mode });
      for (const key of Object.keys(PLATES)) {
        const plate = PLATES[key];
        const { items, plates } = layoutPlates(objectsFor('Matilda', tagMeshes(tag)), plate);
        expect(plates).toEqual(['tag', 'hook']);
        expect(items.map((i) => i.plate)).toEqual([1, 2]);
        items.forEach((it) => expect(inside(placedBounds(it), plateOrigin(it.plate - 1, 2, plate), plate), `${key} ${it.name}`).toBe(true));
      }
    });
  }

  it('writes the plates into the 3MF with the right objects', () => {
    const tag = buildTag(font, { text: 'Matilda', glassMode: 'hook' });
    const { items, plates } = layoutPlates(objectsFor('Matilda', tagMeshes(tag)), PLATES.bbl256);
    const z = unzipSync(build3MF(items, ['Namnbrickor', 'Krokar']));
    const model = strFromU8(z['3D/3dmodel.model']);
    const cfg = strFromU8(z['Metadata/model_settings.config']);
    const id = (n) => model.match(new RegExp(`<object id="(\\d+)" name="${n}" type="model"><components>`))[1];
    expect(cfg).toMatch(new RegExp(`<plate><metadata key="plater_id" value="1"/><metadata key="plater_name" value="Namnbrickor"/>.*<metadata key="object_id" value="${id('Matilda')}"/>.*</plate><plate>`));
    expect(cfg).toMatch(new RegExp(`<plate><metadata key="plater_id" value="2"/><metadata key="plater_name" value="Krokar"/><metadata key="locked" value="false"/><model_instance><metadata key="object_id" value="${id('Matilda krok')}"/>`));
    expect(model.match(/<item /g).length).toBe(2);
  });

  it('spills many hooks onto more plates, all of them after the tags', () => {
    const tag = buildTag(font, { text: 'Ava', glassMode: 'hook' });
    const objs = [];
    for (let i = 0; i < 60; i++) objs.push(...objectsFor(`Ava${i}`, tagMeshes(tag)));
    objs.sort((a, b) => (a.group === b.group ? 0 : a.group === 'tag' ? -1 : 1));
    const plate = PLATES.a1mini;
    const { items, plates } = layoutPlates(objs, plate);
    const firstHookPlate = plates.indexOf('hook');
    expect(plates.slice(0, firstHookPlate).every((g) => g === 'tag')).toBe(true);
    expect(plates.slice(firstHookPlate).every((g) => g === 'hook')).toBe(true);
    for (const it of items) expect(inside(placedBounds(it), plateOrigin(it.plate - 1, plates.length, plate), plate), it.name).toBe(true);
  });
});

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import opentype from 'opentype.js';
import { unzipSync, strFromU8 } from 'fflate';
import { buildCard, parseCardBatch, fillTemplate, CARD_W, CARD_H } from '../src/geom/card.js';
import { tagMeshes } from '../src/geom/mesh.js';
import { build3MF } from '../src/export/export.js';
import { bounds, intersect, pathArea } from '../src/geom/clip.js';

const load = (f) => { const b = fs.readFileSync(`src/assets/fonts/${f}.ttf`); return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const fonts = { main: load('SpaceMono-Bold'), bank: load('Barlow-Bold'), sign: load('Pacifico-Regular') };
const area = (paths) => Math.abs(paths.reduce((s, p) => s + pathArea(p), 0));
const part = (c, name) => c.parts.find((p) => p.name === name);

describe('gift card', () => {
  it('is a bank card in size, flat on both faces, with the colours inlaid', () => {
    const c = buildCard(fonts, { cardEmboss: 0, cardThickness: 1.4 });
    expect(c.bounds.w).toBeCloseTo(CARD_W, 1);
    expect(c.bounds.h).toBeCloseTo(CARD_H, 1);
    expect(c.height).toBeCloseTo(1.4, 5);
    // Every face part ends at the top or starts at the plate; nothing sticks out.
    for (const p of c.parts) {
      expect(p.z0).toBeGreaterThanOrEqual(0);
      expect(p.z1).toBeLessThanOrEqual(c.height + 1e-9);
    }
    // The front layers are covered exactly once: card face + text + chip + details = the whole card.
    const top = c.parts.filter((p) => p.face === 'front');
    const sum = top.reduce((s, p) => s + area(p.paths), 0);
    const r = 3.18; // corner radius
    expect(sum).toBeCloseTo(CARD_W * CARD_H - (4 - Math.PI) * r * r, -1);
    for (let i = 0; i < top.length; i++) {
      for (let j = i + 1; j < top.length; j++) expect(area(intersect(top[i].paths, top[j].paths))).toBeLessThan(0.05);
    }
    expect(c.warnings).toEqual([]);
  });

  it('sinks the colours a layer below the face, so ironing only touches the card colour', () => {
    const c = buildCard(fonts, { cardEmboss: 0, cardThickness: 1.4 });
    expect(c.ironing).toBe('topmost');
    for (const n of ['Text', 'Chip', 'Detaljer']) expect(part(c, n).z1).toBeCloseTo(c.height - 0.2, 5);
    expect(part(c, 'Kort, framsida').z1).toBeCloseTo(c.height, 5);
    const flush = buildCard(fonts, { cardEmboss: 0, cardRecess: 0, cardThickness: 1.4 });
    expect(flush.ironing).toBe('top');
    expect(part(flush, 'Text').z1).toBeCloseTo(flush.height, 5);
  });

  it('raises the colours 0,4 mm above a 1,2 mm card, like the name tag, with nothing stacked', () => {
    const c = buildCard(fonts, {});
    const z = (name) => c.parts.filter((p) => p.name === name).map((p) => +(p.z1 - p.z0).toFixed(3));
    expect(c.ironing).toBe('top');
    expect(c.baseHeight).toBeCloseTo(1.2, 5);
    expect(c.height).toBeCloseTo(1.6, 5);
    for (const n of ['Text', 'Chip', 'Detaljer']) expect(part(c, n).z1).toBeCloseTo(1.6, 5);
    expect(z('Text')).toEqual([1.0]);
    expect(z('Chip')).toEqual([1.0]);
    // The back's colours are 0,6 mm everywhere and end where the front's colours begin.
    expect(z('Baksida, text och fält')).toEqual([0.6]);
    const back = c.parts.filter((p) => p.face === 'back' && p.name !== 'Kort, baksida');
    const front = c.parts.filter((p) => p.face === 'front' && p.name !== 'Kort, framsida');
    expect(Math.max(...back.map((p) => p.z1))).toBeLessThanOrEqual(Math.min(...front.map((p) => p.z0)) + 1e-9);
    expect(buildCard(fonts, {}).warnings).toEqual([]);
    expect(buildCard(fonts, { cardThickness: 1.0 }).warnings.some((w) => w.includes('skimra'))).toBe(true);
    const thin = buildCard(fonts, { cardThickness: 0.8 });
    expect(thin.baseHeight).toBeCloseTo(0.8, 5);
    expect(thin.warnings.some((w) => w.includes('skimra'))).toBe(true);
  });

  it('fills every layer exactly once, with no gaps or overlaps between the parts', () => {
    for (const o of [{}, { cardThickness: 1.0 }, { cardBack: false }, { cardRecess: 0 }, { cardEmboss: 0 }]) {
      const c = buildCard(fonts, o);
      const r = 3.18;
      const cardArea = CARD_W * CARD_H - (4 - Math.PI) * r * r;
      // Up to the colours' top or the face, whichever is lower: above, only raised colours or the face remain.
      const top = Math.min(c.baseHeight, c.parts.find((p) => p.name === 'Text').z1);
      const levels = [...new Set(c.parts.flatMap((p) => [p.z0, p.z1]))].filter((v) => v <= top + 1e-9).sort((x, y) => x - y);
      for (const zz of levels.slice(1).map((v, i) => (v + levels[i]) / 2)) {
        const here = c.parts.filter((p) => p.z0 < zz && p.z1 > zz);
        expect(here.reduce((s, p) => s + area(p.paths), 0)).toBeCloseTo(cardArea, -1);
        for (let i = 0; i < here.length; i++) {
          for (let j = i + 1; j < here.length; j++) expect(area(intersect(here[i].paths, here[j].paths))).toBeLessThan(0.05);
        }
      }
    }
  }, 60000);

  it('wraps the text on the back instead of shrinking it below what a 0.4 mm nozzle can print', () => {
    const text = 'Kortet är ett bevis på din julklapp.\nPengarna kommer föras över till ditt bankkonto';
    const c = buildCard(fonts, { cardBackText: text });
    expect(c.warnings).toEqual([]);
    const long = buildCard(fonts, { cardBackText: `${text} ${text} ${text} ${text}` });
    expect(long.warnings.some((w) => w.includes('baksidan'))).toBe(true);
  });

  it('mirrors the back, so it reads right when the card is turned over', () => {
    const c = buildCard(fonts, {});
    // Seen from behind the signature field is on the left; in print coordinates it is on the right.
    const back = part(c, 'Baksida, text och fält');
    const b = bounds(back.paths);
    expect(b.maxX).toBeGreaterThan(CARD_W / 2 - 7);
    const stripe = bounds(part(c, 'Baksida, remsa och signatur').paths);
    expect(stripe.maxY).toBeGreaterThan(CARD_H / 2 - 6); // the magnetic stripe stays at the top
  });

  it('fills in the name and amount, and leaves the back out on request', () => {
    expect(fillTemplate('God Jul {namn}, {belopp}:-', { cardName: 'Elsa', cardAmount: '300' })).toBe('God Jul Elsa, 300:-');
    const c = buildCard(fonts, { cardBack: false });
    expect(c.parts.some((p) => p.name.startsWith('Baksida'))).toBe(false);
    expect(c.parts.every((p) => p.z0 > 0.01 || p.name === 'Kort')).toBe(true);
  });

  it('raises the text above the ironed face when it is embossed', () => {
    const c = buildCard(fonts, { cardEmboss: 0.4 });
    expect(part(c, 'Text').z1).toBeCloseTo(1.6, 5);
    expect(part(c, 'Chip').z1).toBeCloseTo(1.6, 5);
    expect(c.ironing).toBe('top');
  });

  it('draws each pattern, in the colour chosen for it', () => {
    const textArea = (o) => area(part(buildCard(fonts, o), 'Text').paths);
    const none = textArea({ cardPattern: 'none' });
    for (const pat of ['snow', 'stars', 'band']) expect(textArea({ cardPattern: pat })).toBeGreaterThan(none + 10);
    const chipNone = area(part(buildCard(fonts, { cardPattern: 'none' }), 'Chip').paths);
    expect(area(part(buildCard(fonts, { cardPattern: 'stars', cardPatternColor: 'chip' }), 'Chip').paths)).toBeGreaterThan(chipNone + 10);
  }, 60000);

  it('reads one child per line, with or without separators', () => {
    expect(parseCardBatch('Arvid 500\nElsa; 300 kr\nMaximilian,1000\n\nNora', '200')).toEqual([
      { name: 'Arvid', amount: '500' }, { name: 'Elsa', amount: '300' }, { name: 'Maximilian', amount: '1000' }, { name: 'Nora', amount: '200' },
    ]);
    expect(parseCardBatch('Anna Karin 1 000')).toEqual([{ name: 'Anna Karin', amount: '1000' }]);
  });

  it('asks the slicer to iron the card in the 3MF', () => {
    const c = buildCard(fonts, {});
    const meshes = tagMeshes(c).map((m) => ({ name: m.name, color: m.color, mesh: m.mesh }));
    const z = unzipSync(build3MF([{ name: 'Julkort Arvid', meshes, config: { ironing_type: c.ironing } }]));
    const conf = strFromU8(z['Metadata/model_settings.config']);
    expect(conf).toContain('<metadata key="ironing_type" value="top"/>');
    expect(conf).toContain('value="Chip"');
  });
});

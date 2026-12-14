import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import opentype from 'opentype.js';
import { buildTag } from '../src/geom/tag.js';

const load = (f) => { const b = fs.readFileSync(`src/assets/fonts/${f}.ttf`); return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const script = load('LeckerliOne-Regular');
const bold = load('LuckiestGuy-Regular');

describe('buildTag', () => {
  it('builds base + text and places loop straight above centre of mass', () => {
    const r = buildTag(script, { text: 'Olivia' });
    expect(r.parts.map((p) => p.role)).toEqual(['base', 'text']);
    expect(Math.abs(r.loop.x - r.com.x)).toBeLessThan(0.05);
    expect(r.loop.y).toBeGreaterThan(r.com.y);
    expect(Math.abs(r.hangDeg)).toBeLessThan(0.2);
  });
  it('cap height sets the size', () => {
    const r = buildTag(bold, { text: 'H', capHeight: 20, loopEnabled: false, baseOffset: 0.001 });
    const t = r.parts.find((p) => p.role === 'text');
    expect(r.bounds.h).toBeGreaterThan(19.5);
    expect(r.bounds.h).toBeLessThan(20.6);
  });
  it('left loop hangs vertically', () => {
    const r = buildTag(bold, { text: 'Logan', loopPlacement: 'left' });
    expect(Math.abs(Math.abs(r.hangDeg) - 90)).toBeLessThan(0.2);
    expect(r.loop.x).toBeLessThan(r.bounds.minX + 10);
  });
  it('handles å ä ö, two lines, heart and per-line colours', () => {
    const r = buildTag(script, { text: 'Åsa Öhrn\nJames ♥', perLineColor: true, midEnabled: true });
    expect(r.parts.filter((p) => p.role === 'text').length).toBe(2);
    expect(r.parts.some((p) => p.role === 'mid')).toBe(true);
  });
  it('width mode hits the target width', () => {
    const r = buildTag(bold, { text: 'OLIVER', sizeMode: 'width', width: 90, loopEnabled: false });
    const t = r.parts.find((p) => p.role === 'text');
    expect(r.bounds.w - 2 * 3).toBeGreaterThan(89);
    expect(r.bounds.w - 2 * 3).toBeLessThan(91);
  });
  it('glass hook adds hook part and enlarges hole', () => {
    const r = buildTag(script, { text: 'Lisa', glassMode: 'hook' });
    expect(r.parts.some((p) => p.role === 'hook')).toBe(true);
    expect(r.loop.r * 2).toBeGreaterThan(4.6);
    expect(Math.abs(r.hangDeg)).toBeLessThan(0.2);
  });
  it('glass stand puts slot under centre of mass', () => {
    const r = buildTag(script, { text: 'Lisa', glassMode: 'stand' });
    expect(r.loop).toBeNull();
    expect(Math.abs(r.stand.x - r.com.x)).toBeLessThan(0.05);
  });
});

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

import { intersect, rect, shapes } from '../src/geom/clip.js';

function gapAt(paths, cx, y) {
  const cut = intersect(paths, rect(cx - 15, y - 0.02, cx + 15, y + 0.02));
  const xs = shapes(cut).map((s) => { const v = s.outer.map((p) => p[0]); return [Math.min(...v), Math.max(...v)]; }).sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < xs.length - 1; i++) if (xs[i][1] < cx && xs[i + 1][0] > cx) return xs[i + 1][0] - xs[i][1];
  return null;
}

describe('glass clamp', () => {
  it('stand clamp pinches narrower than the glass and opens wider at the tips', () => {
    const r = buildTag(script, { text: 'Lisa', glassMode: 'stand', glassThickness: 3, clampGrip: 0.6, clampDepth: 9 });
    const base = r.parts.find((p) => p.role === 'base').paths;
    const pinchY = r.stand.rimY + 0.2 - (1.5 + 0.4) - 9;
    expect(gapAt(base, r.stand.x, pinchY)).toBeCloseTo(2.4, 1);
    expect(gapAt(base, r.stand.x, r.stand.rimY - 2)).toBeGreaterThan(3);
    expect(gapAt(base, r.stand.x, pinchY - 2.5)).toBeGreaterThan(3);
  });
  it('hook clamp pinches narrower than the glass', () => {
    const r = buildTag(script, { text: 'Lisa', glassMode: 'hook', glassThickness: 2, clampGrip: 0.5 });
    expect(r.hook.pinchGap).toBeCloseTo(1.5, 5);
    const hook = r.parts.find((p) => p.role === 'hook');
    expect(hook.paths.length).toBeGreaterThan(0);
  });
});

describe('hook tip', () => {
  const hook = (o) => buildTag(script, { text: 'Ava', glassMode: 'hook', ...o });
  const topRight = (r) => {
    const part = r.parts.find((p) => p.role === 'hook');
    let best = -Infinity;
    for (const path of part.paths) for (const q of path) if (q.X / 1000 > r.hook.hangX && q.Y / 1000 > best) best = q.Y / 1000;
    return best;
  };
  it('a longer straight part makes the tip taller', () => {
    expect(topRight(hook({ hookTip: 10 })) - topRight(hook({ hookTip: 3 }))).toBeCloseTo(7, 0);
  });
  it('the tip curls inward but keeps the opening to the leg', () => {
    const r = hook({ hookGap: 4 });
    expect(r.hook.tipGap).toBeCloseTo(4, 1);
    const part = r.parts.find((p) => p.role === 'hook');
    // the curl reaches left of the J's right side, i.e. over the curve
    const xs = [];
    for (const path of part.paths) for (const q of path) if (q.Y / 1000 > r.hook.tipTop - 1) xs.push(q.X / 1000);
    expect(Math.min(...xs)).toBeLessThan(r.hook.hangX + r.hook.radius - 2);
  });
});

import { distToPaths } from '../src/geom/clip.js';

describe('loop blends into the tag', () => {
  it('the hole keeps clear of the text but sits close to it', () => {
    const r = buildTag(bold, { text: 'Torbjörn', font: 'LuckiestGuy-Regular' });
    const text = r.parts.find((p) => p.role === 'text').paths;
    const d = distToPaths(text, r.loop);
    expect(d).toBeGreaterThanOrEqual(r.loop.r + 1.5 - 0.05);
    expect(d).toBeLessThan(r.loop.r + 1.5 + 0.2);
    expect(Math.abs(r.hangDeg)).toBeLessThan(0.2);
  });
});

describe('hook loop width and thickness', () => {
  it('widens sideways without growing into a big ring', async () => {
    const { hookPaths, DEFAULTS } = await import('../src/geom/tag.js');
    const narrow = hookPaths({ ...DEFAULTS, hookLoopWidth: 8 }, 4.2).info;
    const wide = hookPaths({ ...DEFAULTS, hookLoopWidth: 18 }, 4.2).info;
    expect(wide.loopWidth).toBeCloseTo(18, 1);
    expect(narrow.loopWidth).toBeCloseTo(8, 1);
    // ten mm wider, but only a little deeper, and the tip no higher
    expect(narrow.barY - wide.barY).toBeLessThan(2.5);
    expect(wide.tipTop - narrow.tipTop).toBeLessThan(0.5);
    expect(wide.tipGap).toBeCloseTo(DEFAULTS.hookGap, 1);
  });
  it('lets the hook be thicker than the clamp', async () => {
    const { hookPaths, DEFAULTS } = await import('../src/geom/tag.js');
    const { pathArea } = await import('../src/geom/clip.js');
    const area = (S) => hookPaths(S, 4.2).paths.reduce((s, p) => s + pathArea(p), 0);
    const thin = area({ ...DEFAULTS, hookT: 2 });
    const thick = area({ ...DEFAULTS, hookT: 3.4 });
    expect(thick).toBeGreaterThan(thin * 1.25);
    expect(hookPaths({ ...DEFAULTS, hookT: 3.4 }, 4.2).info.pinchGap).toBeCloseTo(hookPaths({ ...DEFAULTS, hookT: 2 }, 4.2).info.pinchGap, 3);
  });
});

describe('narrow hook loop', () => {
  it('lets the loop go down to 3 mm when the base is thin enough', async () => {
    const thin = buildTag(script, { glassMode: 'hook', hookLoopWidth: 3, baseHeight: 2, hookT: 1.4, hookWidth: 2 });
    expect(thin.hook.loopWidth).toBeCloseTo(3, 1);
    expect(thin.warnings.some((w) => w.includes('breddad'))).toBe(false);
    const thick = buildTag(script, { glassMode: 'hook', hookLoopWidth: 3, baseHeight: 3 });
    expect(thick.hook.loopWidth).toBeCloseTo(3.6, 1);
    expect(thick.warnings.some((w) => w.includes('breddad'))).toBe(true);
  });
});

describe('narrow hook tip', () => {
  it('still curls inward when the loop is narrow, without growing taller', async () => {
    const { hookPaths, DEFAULTS } = await import('../src/geom/tag.js');
    for (const lw of [4.5, 6]) {
      const S = { ...DEFAULTS, glassThickness: 4, clampGrip: 1.6, clampDepth: 5, clampT: 1.9, hookLoopWidth: lw, hookT: 1.6 };
      const { info, paths } = hookPaths(S, 2);
      expect(info.tipGap).toBeGreaterThanOrEqual(Math.min(S.hookGap, 2.4) - 0.05); // the 2 mm base passes
      // the tip stays at its set height, it does not grow taller to make room
      expect(info.tipTop).toBeLessThan(info.barY + info.depth + S.hookTip + 2.2);
      // the tip ends inward of the upright, over the loop: the hook reaches past it toward the glass
      const pts = paths.flat().map((q) => [q.X / 1000, q.Y / 1000]);
      const upright = info.hangX + (info.loopWidth + info.t) / 2; // centreline of the rising tip
      const outer = pts.filter(([x]) => x > info.hangX);
      const top = outer.reduce((a, b) => (b[1] > a[1] ? b : a));
      expect(top[0]).toBeLessThan(upright - 0.5); // the highest point is already bent inward
      expect(info.tipTop).toBeGreaterThan(info.barY + 4);
    }
  });
});

describe('too narrow hook loop', () => {
  it('warns when the tag cannot be threaded past the tip', () => {
    const r = buildTag(script, { glassMode: 'hook', glassThickness: 4, clampGrip: 1.6, clampDepth: 5, clampT: 1.9, hookLoopWidth: 3, hookT: 1.6, baseHeight: 2 });
    const w = r.warnings.find((x) => x.includes('kommer inte förbi spetsen'));
    expect(w).toBeTruthy();
    const fix = Number(w.match(/minst ([\d,]+) mm/)[1].replace(',', '.'));
    const ok = buildTag(script, { glassMode: 'hook', glassThickness: 4, clampGrip: 1.6, clampDepth: 5, clampT: 1.9, hookLoopWidth: fix, hookT: 1.6, baseHeight: 2 });
    expect(ok.warnings.some((x) => x.includes('kommer inte förbi spetsen'))).toBe(false);
  });
});

describe('user settings from the Matilda screenshot', () => {
  it('passes with the suggested loop width', async () => {
    const { hookPaths, DEFAULTS } = await import('../src/geom/tag.js');
    const S = { ...DEFAULTS, glassThickness: 4, clampGrip: 1.6, clampDepth: 5, clampT: 1.6, hookT: 1.2, hookWidth: 2, hookTip: 1.5, hookGap: 2, hookLoopWidth: 3.5 };
    expect(hookPaths(S, 1.6).info.tipGap).toBeGreaterThanOrEqual(2);
  });
});

describe('glass clip with pocket', () => {
  it('builds a clip, a pocket in the base over the centre of mass, and stays watertight', async () => {
    const { tagMeshes } = await import('../src/geom/mesh.js');
    const r = buildTag(bold, { text: 'Marco', glassMode: 'clip', baseHeight: 3 });
    expect(r.warnings).toEqual([]);
    expect(r.hook.kind).toBe('clip');
    expect(r.hook.pinchGap).toBeCloseTo(3 - DEFAULTS_GRIP, 2);
    const bases = r.parts.filter((p) => p.role === 'base');
    expect(bases.map((p) => [p.z0, p.z1])).toEqual([[0, 0.6], [0.6, 2.4], [2.4, 3]].map((a) => a.map((v) => expect.closeTo(v, 5))));
    // the pocket sits right over the centre of mass
    expect(Math.abs(r.hook.x - r.com.x)).toBeLessThan(0.05);
    // the middle slab has the pocket cut out: less area than the slabs around it
    const { pathArea } = await import('../src/geom/clip.js');
    const area = (p) => p.paths.reduce((s, q) => s + pathArea(q), 0);
    expect(area(bases[0]) - area(bases[1])).toBeGreaterThan(7 * 10 * 0.9);
    for (const m of tagMeshes(r)) expect(m.mesh.positions.length).toBeGreaterThan(0);
  });
  it('warns when the base is too thin for the pocket', () => {
    const r = buildTag(bold, { text: 'Marco', glassMode: 'clip', baseHeight: 2 });
    expect(r.warnings.some((w) => w.includes('för tunn för fickan'))).toBe(true);
  });
});
const DEFAULTS_GRIP = 0.6;

describe('glass hook with the loop on a short side', () => {
  it('puts the loop on the left and hangs the tag vertically, balanced', () => {
    const r = buildTag(bold, { text: 'Logan', glassMode: 'hook', loopPlacement: 'left' });
    expect(r.loop.x).toBeLessThan(r.com.x - 10); // on the left end
    expect(Math.abs(Math.abs(r.hangDeg) - 90)).toBeLessThan(0.3); // hangs vertical
    // the hole is still on the line through the centre of mass
    expect(Math.abs(r.loop.y - r.com.y)).toBeLessThan(0.05);
    expect(r.hook).toBeTruthy();
  });
});

describe('styles', () => {
  const near = (a, b, tol) => Math.abs(a - b) < tol;
  it('adds a symbol in its own colour without overlapping the text', async () => {
    const { intersect, areaCentroid } = await import('../src/geom/clip.js');
    for (const charm of ['heart', 'star', 'moon', 'paw', 'bone', 'leaf']) {
      const r = buildTag(script, { text: 'Arlo', charm });
      const sym = r.parts.find((p) => p.name === 'Symbol');
      const text = r.parts.find((p) => p.name === 'Text');
      expect(sym, charm).toBeTruthy();
      expect(Math.abs(areaCentroid(sym.paths).area), charm).toBeGreaterThan(5);
      expect(intersect(sym.paths, text.paths).length).toBe(0);
      expect(Math.abs(r.hangDeg)).toBeLessThan(0.2);
    }
  });
  it('stacks letters for vertical text and scales the height in width mode', () => {
    const r = buildTag(bold, { text: 'Callie', textDirection: 'vertical', sizeMode: 'width', width: 70, loopEnabled: false });
    const t = r.parts.find((p) => p.role === 'text');
    const { bounds } = r;
    expect(bounds.h).toBeGreaterThan(bounds.w * 3);
    let minY = Infinity, maxY = -Infinity;
    for (const p of t.paths) for (const q of p) { minY = Math.min(minY, q.Y); maxY = Math.max(maxY, q.Y); }
    expect(near((maxY - minY) / 1000, 70, 0.5)).toBe(true);
  });
  it('makes a pill with the hole inside the plate, straight above the centre of mass', async () => {
    const { pointInside } = await import('../src/geom/clip.js');
    const r = buildTag(script, { text: 'Maya', baseShape: 'pill', loopStyle: 'hole' });
    const base = r.parts.find((p) => p.role === 'base');
    expect(Math.abs(r.loop.x - r.com.x)).toBeLessThan(0.05);
    expect(Math.abs(r.hangDeg)).toBeLessThan(0.2);
    // The hole is inside the plate's outline: the top edge is above it.
    expect(r.bounds.maxY).toBeGreaterThan(r.loop.y + r.loop.r + 1);
    expect(pointInside(base.paths, { x: r.loop.x, y: r.loop.y })).toBe(false);
    // A pill's ends are half circles: its height equals the corner diameter.
    expect(r.bounds.w).toBeGreaterThan(r.bounds.h);
  });
  it('adds a raised rim that keeps clear of the text', async () => {
    const { intersect } = await import('../src/geom/clip.js');
    const r = buildTag(script, { text: 'Mirko', baseShape: 'rounded', rimEnabled: true, baseOffset: 4 });
    const rim = r.parts.find((p) => p.role === 'rim');
    const text = r.parts.find((p) => p.role === 'text');
    expect(rim).toBeTruthy();
    expect(rim.z1).toBe(r.height);
    expect(intersect(rim.paths, text.paths).length).toBe(0);
  });
  it('makes line 2 smaller with lineScale', () => {
    const one = buildTag(bold, { text: 'Xian', loopEnabled: false });
    const two = buildTag(bold, { text: 'Xian\nXian', lineScale: 0.5, loopEnabled: false });
    expect(two.bounds.w).toBeLessThan(one.bounds.w + 0.5);
    expect(two.bounds.h).toBeLessThan(one.bounds.h * 1.9);
  });
  it('lays the name inside a big initial', async () => {
    const { diff, areaCentroid, offset } = await import('../src/geom/clip.js');
    const r = buildTag(bold, { text: 'Emma', layoutMode: 'initial', initialHeight: 55, nameMargin: 2.5 });
    const letter = r.parts.find((p) => p.role === 'mid');
    const name = r.parts.find((p) => p.role === 'text');
    expect(letter && name).toBeTruthy();
    // The name lies within the letter, the margin a little relaxed for the sampled fit.
    const outside = diff(name.paths, offset(letter.paths, -1.5));
    expect(Math.abs(areaCentroid(outside).area)).toBeLessThan(0.5);
    expect(r.capHeight).toBeGreaterThan(5);
    expect(Math.abs(r.hangDeg)).toBeLessThan(0.2);
  });
});

describe('Santa hat', () => {
  it('sits on the first letter, in two colours, clear of the text', async () => {
    const { intersect, bounds, areaCentroid, offset, union } = await import('../src/geom/clip.js');
    for (const text of ['Sofia', 'Kenzo\nBerg']) {
      const r = buildTag(script, { text, hat: 'santa' });
      const body = r.parts.find((p) => p.name === 'Tomteluva');
      const trim = r.parts.find((p) => p.name === 'Tomteluvans kant');
      const txt = r.parts.find((p) => p.name === 'Text');
      expect(body && trim).toBeTruthy();
      // The hat never covers the text: it keeps a small gap to every letter.
      expect(Math.abs(areaCentroid(intersect(body.paths, trim.paths)).area)).toBeLessThan(0.01);
      const near = offset(txt.paths, 0.5);
      expect(Math.abs(areaCentroid(intersect(near, union(body.paths, trim.paths))).area)).toBeLessThan(0.01);
      // The text is whole: the same as without a hat.
      const plain = buildTag(script, { text, hat: 'none' }).parts.find((p) => p.name === 'Text');
      expect(Math.abs(areaCentroid(txt.paths).area - areaCentroid(plain.paths).area)).toBeLessThan(0.05);
      // Over the first letter: at the left end of the text and reaching above it.
      const hb = bounds(body.paths), tb = bounds(txt.paths);
      expect(hb.minX).toBeLessThan(tb.minX + 5);
      expect(hb.maxY).toBeGreaterThan(tb.maxY);
      // It rests on the letter: lifted no further than needed.
      expect(bounds(trim.paths).minY).toBeLessThan(tb.maxY);
      expect(Math.abs(r.hangDeg)).toBeLessThan(0.2);
    }
  });
});

describe('Santa hat on a glass', () => {
  it('hangs level from a top loop, the glass hook and the clip', async () => {
    for (const glassMode of ['none', 'hook', 'clip']) {
      const r = buildTag(script, { text: 'Kenzo', hat: 'santa', glassMode, loopPlacement: 'top' });
      expect(r.parts.some((p) => p.name === 'Tomteluva'), glassMode).toBe(true);
      if (glassMode === 'clip') expect(Math.abs(r.hook.x - r.com.x), glassMode).toBeLessThan(0.05);
      else {
        expect(Math.abs(r.loop.x - r.com.x), glassMode).toBeLessThan(0.05);
        expect(Math.abs(r.hangDeg), glassMode).toBeLessThan(0.2);
      }
    }
  });
});

describe('Santa hat pompom', () => {
  it('hangs clear of the brim and meets the hat only at its tip', async () => {
    const { shapes, distToPaths, bounds, pathFromMm } = await import('../src/geom/clip.js');
    const r = buildTag(script, { text: 'Sofia', hat: 'santa' });
    const body = r.parts.find((p) => p.name === 'Tomteluva').paths;
    const trim = r.parts.find((p) => p.name === 'Tomteluvans kant').paths;
    // The trim is two pieces: the brim and the pompom, the pompom the leftmost.
    const pieces = shapes(trim).map((sh) => [pathFromMm(sh.outer)]).sort((a, b) => bounds(a).minX - bounds(b).minX);
    expect(pieces.length).toBe(2);
    const pom = pieces[0];
    const pb = bounds(pom);
    const c = { x: (pb.minX + pb.maxX) / 2, y: (pb.minY + pb.maxY) / 2 };
    const r0 = pb.w / 2;
    // Clear of the brim, and touching the hat (its tip) without a gap.
    expect(distToPaths(pieces[1], c) - r0).toBeGreaterThan(1);
    expect(distToPaths(body, c) - r0).toBeLessThan(0.1);
    // Only the tip of the hat reaches the pompom: little of the hat lies close to it.
    const { intersect, offset, areaCentroid } = await import('../src/geom/clip.js');
    const near = Math.abs(areaCentroid(intersect(body, offset(pom, 1))).area);
    expect(near).toBeLessThan(0.12 * Math.PI * r0 * r0);
  });
});

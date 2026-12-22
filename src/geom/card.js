// A Christmas gift card shaped like a bank card (85.6 × 54 mm), printed face up so the top can be
// ironed. The front's colours are inlaid in the top layers and the back's in the first layers,
// so both faces are flat. The bank, logo and texts are the user's own: no real bank's branding.
import { layoutText } from './text.js';
import { charmPaths } from './charms.js';
import { roundedRect } from './styles.js';
import {
  pathFromMm, union, diff, intersect, offset, stroke, bounds, translate, transform, circle, rect, pathArea,
} from './clip.js';
import { PLA_DENSITY } from './tag.js';

export const CARD_W = 85.6;
export const CARD_H = 53.98;
const CORNER = 3.18;

export const CARD_DEFAULTS = {
  cardName: 'Arvid',
  cardAmount: '500',
  cardGreeting: 'God Jul {namn}',
  cardFrom: 'Från Mamma & Pappa',
  cardAmountFormat: '{belopp}:-',
  cardBank: 'Tomtebanken',
  cardLabel: 'Julkort',
  cardValidLabel: 'Giltig t.o.m.',
  cardValid: '12/27',
  cardUpper: true,
  cardLogo: 'star',
  cardPattern: 'snow',
  cardPatternColor: 'text',
  cardAmountColor: 'chip',
  cardAmountSize: 11.5,
  cardColor: '#ef6c00',
  cardTextColor: '#ffffff',
  cardChipColor: '#d4a72c',
  cardDetailColor: '#1d1d1f',
  cardBack: true,
  cardSign: '{namn}',
  cardCode: '2412',
  cardBackText: 'Kortet är ett bevis på din julklapp.\nPengarna kommer föras över till ditt bankkonto.',
  cardBackTextSize: 3.4,
  cardThickness: 1.2,
  cardDepthFront: 0.8,
  cardDepthBack: 0.6,
  cardRecess: 0.2,
  cardEmboss: 0.4,
  cardFontMain: 'SpaceMono-Bold',
  cardFontBank: 'Barlow-Bold',
  cardFontSign: 'Pacifico-Regular',
};

export const CARD_LOGOS = { star: 'Stjärna', tree: 'Gran', heart: 'Hjärta', none: 'Ingen' };
export const CARD_PATTERNS = { snow: 'Snöflingor', stars: 'Stjärnor', band: 'Våg', none: 'Inget' };

/** Fill in {namn} and {belopp}. */
export function fillTemplate(s, S) {
  return String(s ?? '').replace(/\{namn\}/gi, S.cardName ?? '').replace(/\{belopp\}/gi, S.cardAmount ?? '');
}

/** Lay out one line of text with its baseline at y, anchored at x; shrunk to fit maxW. */
function textLine(font, txt, cap, x, y, { align = 'left', maxW = Infinity, maxH = Infinity, spacing = 0 } = {}) {
  if (!font || !txt || !txt.trim()) return { paths: [], cap: 0, b: null };
  const lay = (c) => layoutText(font, { lines: [txt], capHeight: c, align: 'left', letterSpacing: spacing * (c / cap) }).all;
  let paths = lay(cap);
  let b = bounds(paths);
  const k = Math.min(1, maxW / b.w, maxH / b.h);
  if (k < 0.999) { cap *= k; paths = lay(cap); b = bounds(paths); }
  const dx = align === 'left' ? x - b.minX : align === 'right' ? x - b.maxX : x - (b.minX + b.maxX) / 2;
  paths = translate(paths, dx, y);
  return { paths, cap, b: bounds(paths) };
}

const measure = (font, s, cap) => (s.trim() ? bounds(layoutText(font, { lines: [s], capHeight: cap }).all).w : 0);

/**
 * Break paragraphs into lines no wider than widthOf(lineIndex), at most maxLines.
 * Returns the lines, or null when the text does not fit.
 */
function wrap(font, paragraphs, cap, widthOf, maxLines) {
  const out = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    let cur = '';
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (measure(font, next, cap) <= widthOf(out.length)) { cur = next; continue; }
      if (!cur) return null; // one word is wider than the line
      out.push(cur);
      cur = w;
      if (measure(font, cur, cap) > widthOf(out.length)) return null;
    }
    out.push(cur);
    if (out.length > maxLines) return null;
  }
  return out;
}

function tree(h) {
  const tier = (top, base, half) => [pathFromMm([[0, top * h], [-half * h, base * h], [half * h, base * h]])];
  return union([
    ...tier(1, 0.6, 0.27), ...tier(0.8, 0.36, 0.37), ...tier(0.58, 0.14, 0.47),
    ...rect(-0.09 * h, 0, 0.09 * h, 0.16 * h),
  ]);
}

/** A logo about h mm tall with its bottom-left corner at (x, y). Returns { paths, w }. */
function logoAt(kind, h, x, y) {
  let p = kind === 'tree' ? tree(h) : kind === 'star' ? charmPaths('star', h * 1.08) : kind === 'heart' ? charmPaths('heart', h * 0.95) : [];
  if (!p.length) return { paths: [], w: 0 };
  const b = bounds(p);
  return { paths: translate(p, x - b.minX, y + (h - b.h) / 2 - b.minY), w: b.w };
}

function snowflake(cx, cy, r, w) {
  const out = [];
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3 + Math.PI / 2;
    const ux = Math.cos(a), uy = Math.sin(a);
    out.push(...stroke([[cx, cy], [cx + ux * r, cy + uy * r]], w, true));
    if (r > 1.9) {
      const m = 0.55 * r, l = 0.32 * r;
      for (const s of [-1, 1]) {
        const b = a + s * 0.8;
        out.push(...stroke([[cx + ux * m, cy + uy * m], [cx + ux * m + Math.cos(b) * l, cy + uy * m + Math.sin(b) * l]], w, true));
      }
    }
  }
  return union(out);
}

// Spots for the pattern in mm (x, y, radius), in the open area right of the chip, between the
// bank name and the greeting. Anything that comes too close to a text is left out.
// One large and one small flake (or star) in the empty corner under the amount: [x from the right
// edge, y, radius]. A flake that would touch a text shrinks until it fits, and is left out below 2 mm.
const SPOTS = [[12.6, 14.8, 6.2], [5.8, 6.2, 3]];

/** The pattern as separate pieces. */
function patternPaths(kind, keep) {
  const W = CARD_W, H = CARD_H;
  const shape = (x, y, r) => (kind === 'snow' ? snowflake(x, y, r, r > 3 ? 0.7 : 0.6) : translate(charmPaths('star', r * 1.7), x, y));
  if (kind === 'snow' || kind === 'stars') {
    const out = [];
    for (const [dx, y, r0] of SPOTS) {
      for (let r = r0; r >= 2; r -= 0.25) {
        const p = shape(W - dx, y, r);
        if (!intersect(p, keep).length) { out.push(...p); break; }
      }
    }
    return union(out);
  }
  if (kind === 'band') {
    const top = [], bot = [];
    for (let i = 0; i <= 48; i++) {
      const x = -2 + ((W + 4) * i) / 48, t = x / W;
      const y = 4 + H * 0.78 * t * t;
      top.push([x, y + 4 + 6 * t]);
      bot.push([x, y]);
    }
    return union([pathFromMm([...bot, ...top.reverse()])]);
  }
  return [];
}

function contactless(cx, cy, w) {
  const out = [];
  for (const r of [1.6, 2.9, 4.2, 5.5]) {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const a = -0.72 + (1.44 * i) / 12;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    out.push(...stroke(pts, w, true));
  }
  return union(out);
}

function chip(x0, y0, w, h) {
  const outer = roundedRect(x0, y0, x0 + w, y0 + h, 1.5);
  const lw = 0.55;
  const xa = x0 + 0.36 * w, xb = x0 + 0.64 * w;
  const lines = union([
    ...rect(xa - lw / 2, y0 - 1, xa + lw / 2, y0 + h + 1),
    ...rect(xb - lw / 2, y0 - 1, xb + lw / 2, y0 + h + 1),
    ...rect(x0 - 1, y0 + h / 3 - lw / 2, xa, y0 + h / 3 + lw / 2),
    ...rect(x0 - 1, y0 + (2 * h) / 3 - lw / 2, xa, y0 + (2 * h) / 3 + lw / 2),
    ...rect(xb, y0 + h / 3 - lw / 2, x0 + w + 1, y0 + h / 3 + lw / 2),
    ...rect(xb, y0 + (2 * h) / 3 - lw / 2, x0 + w + 1, y0 + (2 * h) / 3 + lw / 2),
    ...rect(xa, y0 + h / 2 - lw / 2, xb, y0 + h / 2 + lw / 2),
  ]);
  return { gold: diff(outer, lines), lines: intersect(lines, outer), outer };
}

/** Mirror left-right within the card, so the back reads right when the card is turned over. */
function mirror(paths) {
  const W = Math.round(CARD_W * 1000);
  return paths.map((p) => p.map((q) => ({ X: W - q.X, Y: q.Y })).reverse());
}

/**
 * fonts: { main, bank, sign } (opentype fonts). Returns an object shaped like buildTag's result,
 * so the viewer and the export can use it: parts with paths and z ranges, bounds and stats.
 */
export function buildCard(fonts, input) {
  const S = { ...CARD_DEFAULTS, ...input };
  const W = CARD_W, H = CARD_H;
  const warnings = [];
  const up = (s) => (S.cardUpper ? s.toLocaleUpperCase('sv-SE') : s);
  // Layers, from the plate up (1,4 mm card): the back's colours 0-0,6 mm, the front's colours
  // 0,6-1,2 mm, and the card's own colour alone in the top layer. The two sides never overlap, so
  // every colour is 0,6 mm thick where it shows and has at least 0,6 mm of other material behind
  // it: with less, a light colour shows through to the other side (white text on the front shines
  // through 0,4 mm of orange on the back).
  const T = Math.max(0.6, S.cardThickness);
  const db = S.cardBack ? Math.max(0.2, Math.min(S.cardDepthBack, T - 0.6)) : 0;
  const df = Math.max(0.2, Math.min(S.cardDepthFront, T - db));
  // The colours sit a layer below the card's face, so ironing the topmost surface only touches
  // the card's own colour: ironing several colours side by side leaves the borders rough.
  const emb = Math.max(0, S.cardEmboss);
  const recess = emb > 0 ? 0 : Math.max(0, Math.min(S.cardRecess, df - 0.2));
  // The thinnest colour, and the thinnest material behind a front colour (seen from the back).
  const thinnest = Math.min(df - recess, db || Infinity, T - df);
  if (thinnest < 0.59) warnings.push(`Färgerna, eller materialet bakom dem, blir bara ${thinnest.toFixed(1).replace('.', ',')} mm tjocka. Ljusa färger kan då skimra igenom; 0,6 mm brukar täcka. Gör kortet tjockare (1,4 mm).`);
  const card = roundedRect(0, 0, W, H, CORNER);

  // ---- front ----
  const text = []; // in the text colour
  const gold = [];
  const detail = [];
  const byColor = { text, chip: gold, detail };

  // Bank name with its logo, top left; the card's label, top right.
  const label = textLine(fonts.bank, up(S.cardLabel), 3.0, W - 6, 44.8, { align: 'right', maxW: 26 });
  text.push(...label.paths);
  const logo = logoAt(S.cardLogo, 6.4, 6, 42.9);
  text.push(...logo.paths);
  const bankX = 6 + (logo.w ? logo.w + 1.8 : 0);
  const bankMax = (label.b ? label.b.minX - 4 : W - 6) - bankX;
  const bank = textLine(fonts.bank, S.cardBank, 4.4, bankX, 43.9, { maxW: bankMax });
  text.push(...bank.paths);

  // Chip and the contactless symbol.
  const ch = chip(9.2, 25.2, 11.6, 9);
  gold.push(...ch.gold);
  detail.push(...ch.lines);
  text.push(...contactless(22.6, 29.7, 0.8));

  // The greeting where the card number would be.
  const greeting = textLine(fonts.main, up(fillTemplate(S.cardGreeting, S)), 4.8, 8, 17.2, { maxW: W - 16, spacing: 0.25 });
  text.push(...greeting.paths);
  if (greeting.cap && greeting.cap < 3) warnings.push(`Hälsningen blev bara ${greeting.cap.toFixed(1).replace('.', ',')} mm hög för att få plats. Korta texten eller välj en smalare font.`);

  // The amount, bottom right.
  // The amount, large, right of the chip.
  const amount = textLine(fonts.bank, fillTemplate(S.cardAmountFormat, S), S.cardAmountSize, W - 6, 24, { align: 'right', maxW: W - 6 - 31, maxH: 18 });
  (byColor[S.cardAmountColor] || text).push(...amount.paths);

  // Valid thru, and who it is from.
  // Valid thru, and who it is from, each on a row of its own. Bold and at least 3 mm high: thinner
  // strokes than about 0,5 mm do not come out clearly from a 0,4 mm nozzle.
  const vl = textLine(fonts.bank, up(S.cardValidLabel), 3.0, 8, 10.9, { maxW: 34 });
  text.push(...vl.paths);
  const vx = vl.b ? vl.b.maxX + 2.2 : 8;
  const vd = textLine(fonts.main, S.cardValid, 3.6, vx, 10.9, { maxW: Math.max(4, W - 8 - vx) });
  text.push(...vd.paths);
  const from = textLine(fonts.bank, up(fillTemplate(S.cardFrom, S)), 3.8, 8, 4.4, { maxW: W - 16 });
  text.push(...from.paths);
  if (from.cap && from.cap < 3) warnings.push(`Avsändaren blev bara ${from.cap.toFixed(1).replace('.', ',')} mm hög för att få plats. Korta texten.`);

  // The pattern. Flakes and stars keep well clear of the texts; the wave runs behind them with a thin
  // outline in the card's colour, as if the text were printed on top of it.
  const keep = offset(union([...text, ...gold, ...detail, ...ch.outer]), S.cardPattern === 'band' ? 0.6 : 1.1);
  let pattern = patternPaths(S.cardPattern, keep);
  if (pattern.length) {
    pattern = intersect(diff(pattern, keep), offset(card, -1.2));
    pattern = pattern.filter((p) => Math.abs(pathArea(p)) > 0.15);
    (byColor[S.cardPatternColor] || text).push(...pattern);
  }

  const front = {
    text: diff(union(text), union([...gold, ...detail])),
    chip: diff(union(gold), union(detail)),
    detail: union(detail),
  };

  // ---- back (drawn as seen from behind, then mirrored) ----
  const back = { text: [], detail: [], base: [] };
  if (S.cardBack) {
    back.detail.push(...rect(-1, H - 15.8, W + 1, H - 5.5)); // magnetic stripe
    const fy0 = 28.4, fy1 = 36.8; // signature field, just under the stripe
    const field = rect(6, fy0, 58, fy1);
    const sign = textLine(fonts.sign, fillTemplate(S.cardSign, S), 4.6, 9, 0, { maxW: 46, maxH: 7.2 });
    let signPaths = [];
    if (sign.b) signPaths = translate(sign.paths, 0, (fy0 + fy1) / 2 - (sign.b.minY + sign.b.maxY) / 2);
    back.text.push(...diff(field, signPaths));
    back.detail.push(...signPaths);
    if (String(S.cardCode || '').trim()) {
      const box = rect(60.5, fy0, 74, fy1);
      const code = textLine(fonts.main, S.cardCode, 3.6, 67.25, (fy0 + fy1) / 2 - 1.8, { align: 'center', maxW: 11.5 });
      back.text.push(...diff(box, code.paths));
      back.detail.push(...code.paths);
    }
    // The bank, bottom right.
    const bl = logoAt(S.cardLogo, 5, 0, 0);
    const bn = textLine(fonts.bank, S.cardBank, 4, W - 6, 4, { align: 'right', maxW: 44 });
    let bankLeft = W;
    if (bn.b) {
      back.text.push(...bn.paths);
      bankLeft = bn.b.minX;
      if (bl.w) {
        back.text.push(...translate(bl.paths, bn.b.minX - 1.6 - bl.w, 3.6));
        bankLeft -= 1.6 + bl.w;
      }
    }
    // The text, wrapped onto as many lines as fit between the field and the bottom edge. It
    // keeps its size and wraps instead of shrinking; it only gets smaller (down to 3 mm, still
    // readable from a 0.4 mm nozzle) when there are too many words.
    const paras = String(S.cardBackText || '').split('\n').map((l) => fillTemplate(l, S).trim()).filter(Boolean);
    if (paras.length) {
      const top = fy0 - 2;
      const bankTop = bn.b ? bn.b.maxY + 1.2 : 0;
      let laid = null, cap = Math.max(2, S.cardBackTextSize);
      for (let c = cap; c >= Math.min(cap, 3) - 1e-9 && !laid; c -= 0.2) {
        const step = c * 1.55;
        const base = (i) => top - c - i * step;
        const maxLines = Math.max(1, Math.floor((top - c - 2.2) / step) + 1);
        // A line that would run into the bank name ends before it.
        const widthOf = (i) => (base(i) - 0.35 * c < bankTop ? bankLeft - 4 - 6 : W - 12);
        const lines = wrap(fonts.bank, paras, c, widthOf, maxLines);
        if (lines) laid = { lines, c, base, widthOf };
      }
      if (laid) {
        laid.lines.forEach((ln, i) => back.text.push(...textLine(fonts.bank, ln, laid.c, 6, laid.base(i), { maxW: laid.widthOf(i) }).paths));
        if (laid.c < cap - 0.05 && laid.c < 3.15) warnings.push(`Texten på baksidan fick krympas till ${laid.c.toFixed(1).replace('.', ',')} mm för att få plats.`);
      } else {
        paras.slice(0, 3).forEach((ln, i) => back.text.push(...textLine(fonts.bank, ln, 3, 6, top - 3 - i * 4.6, { maxW: (i === 2 ? bankLeft - 4 : W - 6) - 6 }).paths));
        warnings.push('Texten på baksidan är för lång och blir för liten för att läsas. Korta den.');
      }
    }
    back.text = mirror(diff(union(back.text), union(back.detail)));
    back.detail = mirror(intersect(union(back.detail), card));
  }

  // ---- parts ----
  const parts = [];
  const zt = T;
  const frontAll = union([...front.text, ...front.chip, ...front.detail]);
  const backAll = union([...back.text, ...back.detail]);
  // face: which side of the card a part shows on (null: inside).
  const add = (name, color, paths, z0, z1, face) => {
    const p = intersect(paths, card);
    if (p.length && z1 > z0) parts.push({ name, role: 'card', color, paths: p, z0, z1, face });
  };
  const zf = zt - df; // where the front's colours start
  const deep = db > zf; // the back's colours reach past it where the front has none
  const backUnder = (paths) => (deep ? intersect(paths, frontAll) : paths); // 0..min(db, zf)
  const backFree = (paths) => (deep ? diff(paths, frontAll) : []); // 0..db
  if (db > 0) {
    add('Kort, baksida', S.cardColor, diff(card, backAll), 0, Math.min(db, zf), 'back');
    if (deep) add('Kort', S.cardColor, diff(card, union([...frontAll, ...diff(backAll, frontAll)])), zf, db, null);
  }
  add('Kort', S.cardColor, card, Math.max(db, 0), zf, db > 0 ? null : 'back');
  add('Kort, framsida', S.cardColor, diff(card, frontAll), Math.max(zf, db), zt, 'front');
  add('Text', S.cardTextColor, front.text, zf, zt - recess + emb, 'front');
  add('Chip', S.cardChipColor, front.chip, zf, zt - recess + emb, 'front');
  add('Detaljer', S.cardDetailColor, front.detail, zf, zt - recess + emb, 'front');
  if (db > 0) {
    add('Baksida, text och fält', S.cardTextColor, backFree(back.text), 0, db, 'back');
    add('Baksida, text och fält', S.cardTextColor, backUnder(back.text), 0, Math.min(db, zf), 'back');
    add('Baksida, remsa och signatur', S.cardDetailColor, backFree(back.detail), 0, db, 'back');
    add('Baksida, remsa och signatur', S.cardDetailColor, backUnder(back.detail), 0, Math.min(db, zf), 'back');
  }
  // The card is centred on the origin, like a tag.
  const shift = (p) => translate(p, -W / 2, -H / 2);
  for (const p of parts) p.paths = shift(p.paths);

  let volume = 0;
  for (const p of parts) volume += Math.abs(p.paths.reduce((s, q) => s + pathArea(q), 0)) * (p.z1 - p.z0);
  const b = bounds(parts.flatMap((p) => p.paths));
  return {
    kind: 'card',
    // Ironing: only the card's face when the colours are sunk below it; otherwise every top.
    ironing: recess > 0 ? 'topmost' : 'top',
    recess,
    settings: S,
    parts,
    com: { x: 0, y: 0 },
    loop: null,
    hook: null,
    stand: null,
    hangDeg: 0,
    bounds: b,
    height: zt + emb,
    baseHeight: zt,
    capHeight: greeting.cap,
    stats: { volume, grams: (volume / 1000) * PLA_DENSITY },
    warnings,
  };
}

/** One child per line: "Arvid 500", "Elsa; 500 kr", "Maximilian,1000". Without an amount, fallback. */
export function parseCardBatch(text, fallback = '') {
  return String(text).split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^(.*?)[\s;,:\t]+(\d[\d\s]*)\s*(?:kr|:-|sek)?\.?$/i);
    return m && m[1].trim() ? { name: m[1].trim(), amount: m[2].replace(/\s/g, '') } : { name: l, amount: String(fallback) };
  });
}

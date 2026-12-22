import { DEFAULTS, buildTag } from './geom/tag.js';
import { CARD_DEFAULTS, buildCard, parseCardBatch } from './geom/card.js';
import { tagMeshes } from './geom/mesh.js';
import { PLATES, layoutPlates } from './export/layout.js';
import { build3MF, buildSTL, zipFiles, safeName } from './export/export.js';
import { FONTS, loadFont, cssFamily, addUploadedFont } from './fonts.js';
import { Viewer } from './viewer.js';
import { FlatViewer } from './viewer2d.js';

const STORE = 'namnbricka-v1';
const PALETTE = ['#ffffff', '#1d1d1f', '#e53935', '#f06292', '#ff9800', '#fdd835', '#43a047', '#1f7a4d', '#26a69a', '#1e88e5', '#3949ab', '#8e6cd8', '#b0bec5'];

// Everything the app remembers: the name tag's settings, the gift card's, and which one is shown.
const ALL = { ...DEFAULTS, ...CARD_DEFAULTS, product: 'tag', cardV: 5 };
let state = { ...ALL };
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
  // Cards saved with an older layer layout get the current thickness and depths.
  if (saved && saved.cardV !== ALL.cardV) { delete saved.cardThickness; delete saved.cardDepthFront; delete saved.cardDepthBack; delete saved.cardRecess; delete saved.cardEmboss; }
  if (saved) state = { ...ALL, ...saved };
} catch { /* ignore */ }
if (!FONTS.some((f) => f.id === state.font)) state.font = DEFAULTS.font;
for (const k of ['cardFontMain', 'cardFontBank', 'cardFontSign']) if (!FONTS.some((f) => f.id === state[k])) state[k] = CARD_DEFAULTS[k];
const isCard = () => state.product === 'card';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const fmt = (v, d = 1) => Number(v).toLocaleString('sv-SE', { maximumFractionDigits: d, minimumFractionDigits: 0 });

// The 3D preview needs WebGL. Without it a flat 2D preview is used, and the
// rest of the app (fonts, settings, export) works the same.
let viewer;
try {
  viewer = new Viewer($('#viewer'));
} catch (err) {
  console.warn('3D-förhandsvisningen kunde inte starta, använder 2D', err);
  $('#viewer').innerHTML = '';
  viewer = new FlatViewer($('#viewer'));
}
let current = null;

// ---------- bindings ----------
for (const sel of document.querySelectorAll('select[data-key^=cardFont]')) {
  sel.innerHTML = FONTS.map((f) => `<option value="${f.id}">${f.name} (${f.kind.toLowerCase()})</option>`).join('');
}

function lines() {
  return String(state.text || '').replace(/\|/g, '\n').split('\n').filter((l, i, a) => l.trim() || i < a.length - 1);
}

function derived() {
  return {
    multiline: lines().length > 1,
    loopVisible: state.glassMode === 'hook' || (state.glassMode === 'none' && state.loopEnabled),
    midOrInitial: state.midEnabled || state.layoutMode === 'initial',
    showHat: state.layoutMode !== 'initial' && state.hat !== 'none',
    showCharm: state.layoutMode !== 'initial' && state.charm !== 'none',
    holeChoice: state.baseShape !== 'contour' && (state.glassMode === 'hook' || (state.glassMode === 'none' && state.loopEnabled)),
  };
}

function testShow(expr) {
  const d = derived();
  const m = expr.match(/^(\w+)(!?=)(.+)$/);
  if (!m) return Boolean(expr in d ? d[expr] : state[expr]);
  if (m[1] === 'sizeOnName' && state.layoutMode === 'initial') return false;
  const val = String(state[m[1] === 'sizeOnName' ? 'sizeMode' : m[1]]);
  const hit = m[3].split(',').includes(val);
  return m[2] === '=' ? hit : !hit;
}

function syncUI() {
  for (const el of $$('[data-key]')) {
    const k = el.dataset.key;
    if (el.matches('.seg, .usage')) {
      for (const b of $$('button', el)) b.classList.toggle('on', b.value === String(state[k]));
    } else if (el.type === 'checkbox') {
      el.checked = Boolean(state[k]);
    } else if (document.activeElement !== el) {
      el.value = state[k];
    }
    if (el.type === 'range') updateOutput(el);
  }
  for (const el of $$('[data-show]')) el.hidden = !testShow(el.dataset.show);
  for (const el of $$('[data-product]')) el.hidden = el.dataset.product !== state.product;
  if (currentTab.startsWith('card-') !== isCard()) showTab(firstTab());
  for (const el of $$('[data-color]')) renderSwatches(el);
  renderLineColors();
  renderFontGrid();
  const ap = activePreset();
  for (const b of $$('[data-preset]')) b.classList.toggle('on', b.dataset.preset === ap);
  for (const b of $$('#fontFilter button')) b.classList.toggle('on', b.value === fontKind);
  $('#undo').disabled = !past.length;
  $('#redo').disabled = !future.length;
  const vm = $('#viewMode');
  const hasLoop = state.glassMode === 'hook' || (state.glassMode === 'none' && state.loopEnabled);
  $('button[value=print]', vm).textContent = isCard() ? 'Framsida' : 'Utskrift';
  $('button[value=hang]', vm).disabled = !hasLoop || state.glassMode === 'stand' || state.glassMode === 'clip';
  $('button[value=glass]', vm).disabled = state.glassMode === 'none';
  let mode = viewer.mode;
  if (isCard() ? mode !== 'back' : mode === 'back') mode = 'print';
  else if ((mode === 'hang' && $('button[value=hang]', vm).disabled) || (mode === 'glass' && $('button[value=glass]', vm).disabled)) mode = 'print';
  for (const b of $$('button', vm)) b.classList.toggle('on', b.value === mode);
}

function updateOutput(el) {
  const out = el.closest('.field')?.querySelector('output');
  if (out) out.textContent = `${fmt(el.value, 2)} ${el.dataset.unit || ''}`.trim();
}

// ---------- undo ----------
// One step per burst of changes: dragging a slider is one step, not one per pixel.
const past = [], future = [];
let burst = null;
function remember() {
  if (!burst) {
    past.push(JSON.stringify(state));
    if (past.length > 100) past.shift();
    future.length = 0;
  }
  clearTimeout(burst);
  burst = setTimeout(() => { burst = null; }, 600);
}
function restore(from, to) {
  if (!from.length) return;
  to.push(JSON.stringify(state));
  state = { ...ALL, ...JSON.parse(from.pop()) };
  clearTimeout(burst); burst = null;
  save();
  gridKey = '';
  syncUI();
  schedule();
}
const undo = () => restore(past, future);
const redo = () => restore(future, past);
$('#undo').addEventListener('click', undo);
$('#redo').addEventListener('click', redo);
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey)) return;
  if (e.target.matches('textarea, input[type=text]')) return; // the text box has its own undo
  const k = e.key.toLowerCase();
  if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
  else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
});

function set(k, v) {
  remember();
  state[k] = v;
  save();
  syncUI();
  schedule();
}

function save() {
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* ignore */ }
}

for (const el of $$('[data-key]')) {
  const k = el.dataset.key;
  if (el.matches('.seg, .usage')) {
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) set(k, b.value);
    });
  } else if (el.type === 'checkbox') {
    el.addEventListener('change', () => set(k, el.checked));
  } else {
    el.addEventListener('input', () => {
      const v = el.type === 'range' ? Number(el.value) : el.value;
      if (el.type === 'range') updateOutput(el);
      set(k, v);
    });
  }
}

for (const b of $$('[data-insert]')) {
  b.addEventListener('click', () => {
    const ta = $('textarea[data-key=text]');
    const s = ta.selectionStart ?? ta.value.length, e = ta.selectionEnd ?? s;
    ta.value = ta.value.slice(0, s) + b.dataset.insert + ta.value.slice(e);
    ta.focus();
    ta.selectionStart = ta.selectionEnd = s + b.dataset.insert.length;
    set('text', ta.value);
  });
}

// Style presets: each sets the shape of the tag and leaves the text and font alone.
const STYLE_KEYS = ['layoutMode', 'textDirection', 'lineScale', 'charm', 'hat', 'baseShape', 'cornerRadius', 'rimEnabled', 'loopStyle', 'midEnabled', 'midOffset', 'baseOffset'];
const PRESETS = {
  standard: {},
  outline: { midEnabled: true, midColor: '#1d1d1f', midOffset: 1.6, baseOffset: 3.4, baseColor: '#ffffff', textColor: '#e53935' },
  vertical: { textDirection: 'vertical' },
  pill: { baseShape: 'pill', loopStyle: 'hole', baseOffset: 4 },
  rim: { baseShape: 'rounded', cornerRadius: 5, rimEnabled: true, baseOffset: 4 },
  luggage: { baseShape: 'wavy', cornerRadius: 3, loopStyle: 'hole', lineScale: 0.5, baseOffset: 4 },
  initial: { layoutMode: 'initial', midColor: '#ffffff', textColor: '#e53935', baseColor: '#1e88e5' },
  charm: { charm: 'heart' },
  xmas: { hat: 'santa', baseColor: '#e53935', textColor: '#ffffff', hatColor: '#b71c1c', hatTrimColor: '#ffffff' },
};
// The style whose settings match the current ones is marked as chosen.
function activePreset() {
  for (const [name, pr] of Object.entries(PRESETS)) {
    const want = { ...Object.fromEntries(STYLE_KEYS.map((k) => [k, DEFAULTS[k]])), ...pr };
    if (Object.entries(want).every(([k, v]) => String(state[k]).toLowerCase() === String(v).toLowerCase())) return name;
  }
  return null;
}
for (const b of $$('[data-preset]')) {
  b.addEventListener('click', () => {
    remember();
    for (const k of STYLE_KEYS) state[k] = DEFAULTS[k];
    Object.assign(state, PRESETS[b.dataset.preset]);
    if (state.layoutMode !== 'initial' && state.glassMode === 'none') state.loopEnabled = true;
    set('text', state.text);
  });
}

function renderSwatches(el) {
  const k = el.dataset.color;
  if (!el.dataset.ready) {
    el.dataset.ready = '1';
    el.innerHTML = '';
    for (const c of PALETTE.slice(0, 6)) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'sw'; b.style.background = c; b.title = c; b.dataset.c = c;
      b.addEventListener('click', () => set(k, c));
      el.appendChild(b);
    }
    const inp = document.createElement('input');
    inp.type = 'color'; inp.title = 'Valfri färg';
    inp.addEventListener('input', () => set(k, inp.value));
    el.appendChild(inp);
  }
  for (const b of $$('.sw', el)) b.classList.toggle('on', b.dataset.c.toLowerCase() === String(state[k]).toLowerCase());
  $('input[type=color]', el).value = state[k];
}

function renderLineColors() {
  const box = $('#lineColors');
  const ls = lines();
  if (!state.perLineColor || ls.length < 2) { box.innerHTML = ''; return; }
  const key = ls.join('\n') + state.lineColors.join();
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.innerHTML = '';
  ls.forEach((l, i) => {
    const row = document.createElement('label');
    row.className = 'line-color';
    row.textContent = `Rad ${i + 1}: ${l.trim() || '…'}`;
    const inp = document.createElement('input');
    inp.type = 'color';
    inp.value = state.lineColors[i % state.lineColors.length];
    inp.addEventListener('input', () => {
      const lc = [...state.lineColors];
      while (lc.length <= i) lc.push('#ffffff');
      lc[i] = inp.value;
      set('lineColors', lc);
    });
    row.appendChild(inp);
    box.appendChild(row);
  });
}

let gridKey = '';
let fontKind = '';
$('#fontFilter').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  fontKind = b.value;
  syncUI();
});
function renderFontGrid() {
  const grid = $('#fontGrid');
  const sample = (lines()[0] || '').trim() || 'Namn';
  const key = sample + '|' + state.font + '|' + FONTS.length + '|' + fontKind;
  if (key === gridKey) return;
  gridKey = key;
  grid.innerHTML = '';
  for (const f of FONTS) {
    if (fontKind && f.kind !== fontKind && f.id !== state.font) continue;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'font-tile' + (f.id === state.font ? ' on' : '');
    b.innerHTML = `<span class="sample"></span><span class="fname"></span>`;
    b.querySelector('.sample').textContent = sample.replace(/[♥❤♡]/g, '♥');
    b.querySelector('.sample').style.fontFamily = `${cssFamily(f.id)}, system-ui`;
    b.querySelector('.fname').textContent = `${f.name} · ${f.kind}`;
    b.addEventListener('click', () => set('font', f.id));
    grid.appendChild(b);
  }
}

$('#fontUpload').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const entry = await addUploadedFont(file);
    gridKey = '';
    set('font', entry.id);
  } catch (err) {
    toast(`Kunde inte läsa fonten: ${err.message}`);
  }
});

// ---------- steps ----------
const TAB_STORE = 'namnbricka-tab';
let currentTab = 'text';
const lastTab = { tag: 'text', card: 'card-text' };
try { Object.assign(lastTab, JSON.parse(localStorage.getItem(TAB_STORE + 's') || '{}')); } catch { /* ignore */ }
function firstTab() {
  const t = lastTab[state.product];
  return $(`.tab[data-tab="${t}"]`) ? t : (isCard() ? 'card-text' : 'text');
}
function showTab(name) {
  currentTab = name;
  for (const el of $$('.tab')) el.hidden = el.dataset.tab !== name;
  for (const b of $$('#rail [data-tab]')) b.classList.toggle('on', b.dataset.tab === name);
  $('#panel').scrollTop = 0;
  lastTab[name.startsWith('card') ? 'card' : 'tag'] = name;
  try { localStorage.setItem(TAB_STORE + 's', JSON.stringify(lastTab)); } catch { /* ignore */ }
}
for (const b of $$('#rail [data-tab]')) b.addEventListener('click', () => showTab(b.dataset.tab));
for (const b of $$('[data-goto]')) b.addEventListener('click', () => showTab(b.dataset.goto));
showTab(firstTab());

$('#viewMode').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  viewer.setMode(b.value);
  syncUI();
});
$('#fit').addEventListener('click', () => viewer.fit());
$('#reset').addEventListener('click', (e) => {
  const btn = e.currentTarget;
  if (!btn.dataset.armed) {
    btn.dataset.armed = '1';
    btn.textContent = 'Klicka igen för att återställa';
    setTimeout(() => { delete btn.dataset.armed; btn.textContent = 'Återställ alla inställningar'; }, 3000);
    return;
  }
  delete btn.dataset.armed;
  btn.textContent = 'Återställ alla inställningar';
  remember();
  state = { ...ALL, product: state.product };
  save();
  gridKey = '';
  syncUI();
  schedule();
});

// ---------- build ----------
let timer = null;
let seq = 0;
function schedule() {
  clearTimeout(timer);
  $('#busy').classList.add('on');
  timer = setTimeout(rebuild, 90);
}

async function rebuild() {
  const my = ++seq;
  try {
    let tag;
    if (isCard()) {
      const fonts = await cardFonts();
      if (my !== seq) return;
      tag = buildCard(fonts, state);
    } else {
      const font = await loadFont(state.font);
      if (my !== seq) return;
      tag = buildTag(font, state);
    }
    const meshes = tag.empty ? [] : tagMeshes(tag);
    current = { tag, meshes };
    // Fall back to the print view when the current view does not apply.
    if ((viewer.mode === 'hang' && !tag.loop) || (viewer.mode === 'glass' && !tag.hook && !tag.stand) || (viewer.mode === 'back' && tag.kind !== 'card')) viewer.setMode('print');
    viewer.setTag(tag, meshes);
    renderInfo(tag);
  } catch (err) {
    console.error(err);
    $('#info').innerHTML = `<span class="warn">Fel: ${escapeHtml(err.message)}</span>`;
  } finally {
    if (my === seq) $('#busy').classList.remove('on');
    syncUI();
  }
}

async function cardFonts(S = state) {
  const [main, bank, sign] = await Promise.all([loadFont(S.cardFontMain), loadFont(S.cardFontBank), loadFont(S.cardFontSign)]);
  return { main, bank, sign };
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function renderInfo(tag) {
  const el = $('#info');
  if (tag.empty) { el.innerHTML = `<span class="warn">${tag.warnings.join(' ')}</span>`; return; }
  const b = tag.bounds;
  const rows = [];
  if (tag.kind === 'card') {
    rows.push(`Mått <b>${fmt(b.w)} × ${fmt(b.h)} × ${fmt(tag.height)} mm</b> · ca <b>${fmt(tag.stats.grams)} g</b> PLA`);
    rows.push(tag.ironing === 'topmost'
      ? `Skriv ut med framsidan uppåt. Färgerna ligger ${fmt(tag.recess)} mm under ytan, så strykningen (ironing, översta ytan) tar bara kortets färg.`
      : tag.height > tag.baseHeight + 1e-6
        ? `Skriv ut med framsidan uppåt och strykning (ironing) av alla toppytor (Top surfaces). Färgerna står ${fmt(tag.height - tag.baseHeight)} mm över ytan, som på namnbrickan.`
        : 'Skriv ut med framsidan uppåt och strykning (ironing) av alla toppytor.');
    const used = new Set(tag.parts.map((p) => p.color.toLowerCase()));
    rows.push(`${used.size} färger, en per filament`);
    for (const w of tag.warnings) rows.push(`<span class="warn">${escapeHtml(w)}</span>`);
    el.innerHTML = rows.join('<br>');
    return;
  }
  rows.push(`Mått <b>${fmt(b.w)} × ${fmt(b.h)} × ${fmt(tag.height)} mm</b> · ca <b>${fmt(tag.stats.grams)} g</b> PLA`);
  if (state.sizeMode === 'width') rows.push(`Versalhöjd <b>${fmt(tag.capHeight)} mm</b>`);
  if (tag.loop) {
    const a = Math.abs(tag.hangDeg);
    let txt;
    if (a < 0.5) txt = '<span class="ok">hänger rakt (0°)</span>';
    else if (Math.abs(a - 90) < 0.5) txt = `<span class="ok">hänger lodrätt (${tag.hangDeg < 0 ? 'läses uppifrån och ned' : 'läses nedifrån och upp'})</span>`;
    else txt = `lutar <b>${fmt(tag.hangDeg, 1)}°</b>`;
    rows.push(`Öglan sitter rakt ${tag.loop.dirDeg === 90 ? 'ovanför' : 'i linje med'} tyngdpunkten · ${txt}`);
    rows.push(`Hål <b>Ø ${fmt(tag.loop.r * 2)} mm</b>`);
  }
  if (tag.stand) rows.push(`Klämman nyper på <b>${fmt(tag.stand.gap, 2)} mm</b> och sitter under tyngdpunkten, så taggen står upprätt på kanten`);
  if (tag.hook?.kind === 'clip') rows.push(`Klipset nyper på <b>${fmt(tag.hook.pinchGap, 2)} mm</b> och ligger bredvid taggen på plattan. Skjut in klipsets raka ben i fickan i taggens överkant och tryck ner klipset på glaskanten.`);
  else if (tag.hook) rows.push(`Klämkroken nyper på <b>${fmt(tag.hook.pinchGap, 2)} mm</b> och ligger bredvid taggen på plattan. Skriv ut båda och träd taggen på krokens nedre del.`);
  for (const w of tag.warnings) rows.push(`<span class="warn">${escapeHtml(w)}</span>`);
  el.innerHTML = rows.join('<br>');
}

// ---------- export ----------
// In a sandboxed claude.ai page the browser blocks ordinary downloads, so use
// the platform's downloads capability there. 3MF is not on its list of file
// types, so it is wrapped in a zip.
let platformDownloads = null;
try {
  if (window.claude?.use) Promise.resolve(window.claude.use('downloads')).then((d) => { platformDownloads = d; }).catch(() => {});
} catch { /* no platform downloads here */ }

async function download(data, name, type) {
  if (platformDownloads) {
    let filename = name, payload = data;
    if (name.endsWith('.3mf')) { filename = name.replace(/\.3mf$/, '-3mf.zip'); payload = zipFiles({ [name]: data }); }
    try {
      await platformDownloads.save({ filename, data: new Blob([payload]) });
      if (filename !== name) toast('3MF-filen ligger i en zip. Packa upp den innan du öppnar den i slicern.');
    } catch (err) {
      if (err?.code !== 'declined') toast(`Kunde inte spara filen (${err?.code || err?.message || 'okänt fel'}).`);
    }
    return;
  }
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, 6000);
}

// The tag on one build plate and its glass hook or clip on a plate of its own.
function objectsFor(name, meshes) {
  const strip = (ms) => ms.map((m) => ({ name: m.name, color: m.color, mesh: m.mesh }));
  const tag = meshes.filter((m) => m.role !== 'hook');
  const hook = meshes.filter((m) => m.role === 'hook');
  const out = [{ name, meshes: strip(tag), group: 'tag' }];
  if (hook.length) out.push({ name: `${name} ${hook[0].name.toLowerCase()}`, meshes: strip(hook), group: 'hook', kind: hook[0].name === 'Klips' ? 'clip' : 'hook' });
  return out;
}

// Bambu Studio and OrcaSlicer only read build plates from their own project files, so the tags
// and the hooks go into 3MF files of their own, each centred on the plate; more files when they
// do not fit on one plate.
function plateFiles(base, objects) {
  const plate = PLATES[state.printerPlate] || PLATES.bbl256;
  const { items, plates } = layoutPlates(objects, plate, { separate: true });
  const files = {};
  const suffix = { tag: '', hook: objects.find((o) => o.group === 'hook')?.kind === 'clip' ? '-klips' : '-krokar' };
  plates.forEach((g, i) => {
    const sameGroup = plates.filter((x) => x === g).length;
    const nr = sameGroup > 1 ? `-${plates.slice(0, i + 1).filter((x) => x === g).length}` : '';
    files[`${base}${suffix[g] ?? `-${g}`}${nr}.3mf`] = build3MF(items.filter((it) => it.plate === i + 1));
  });
  return files;
}

// The card asks the slicer to iron its top (ironing_type is an object setting in Bambu Studio
// and OrcaSlicer, read from the 3MF's model settings): the topmost surface only, the card's own
// colour, when the colours are sunk below the face.
const cardFileName = (S = state) => safeName(`julkort ${S.cardName || ''}`.trim());
function cardObject(card, S = state) {
  return {
    name: `Julkort ${S.cardName || ''}`.trim(),
    meshes: tagMeshes(card).map((m) => ({ name: m.name, color: m.color, mesh: m.mesh })),
    group: 'card',
    config: { ironing_type: card.ironing },
  };
}
function cardFiles(base, objects) {
  const plate = PLATES[state.printerPlate] || PLATES.bbl256;
  const { items, plates } = layoutPlates(objects, plate, { separate: true });
  const files = {};
  plates.forEach((g, i) => { files[`${base}${plates.length > 1 ? `-${i + 1}` : ''}.3mf`] = build3MF(items.filter((it) => it.plate === i + 1)); });
  return files;
}

$('#dl3mf').addEventListener('click', () => {
  if (!current || current.tag.empty) return;
  if (current.tag.kind === 'card') {
    const name = cardFileName();
    download(cardFiles(name, [cardObject(current.tag)])[`${name}.3mf`], `${name}.3mf`, 'model/3mf');
    return;
  }
  const name = safeName(state.text);
  const files = plateFiles(name, objectsFor(name, current.meshes));
  const names = Object.keys(files);
  if (names.length === 1) download(files[names[0]], names[0], 'model/3mf');
  else download(zipFiles(files), `${name}-3mf.zip`, 'application/zip');
});

$('#dl3mfPanel').addEventListener('click', () => $('#dl3mf').click());

$('#dlCardPanel').addEventListener('click', () => $('#dl3mf').click());

$('#dlStl').addEventListener('click', () => {
  if (!current || current.tag.empty) return;
  const name = current.tag.kind === 'card' ? cardFileName() : safeName(state.text);
  const files = {};
  for (const m of current.meshes) files[`${name}-${safeName(m.name)}.stl`] = buildSTL([m.mesh]);
  download(zipFiles(files), `${name}-stl.zip`, 'application/zip');
});

$('#dlCardStl').addEventListener('click', () => $('#dlStl').click());

$('#dlCardBatch').addEventListener('click', async () => {
  const kids = parseCardBatch($('#cardBatch').value, state.cardAmount);
  if (!kids.length) { toast('Skriv minst ett namn och ett belopp, ett barn per rad.'); return; }
  const fonts = await cardFonts();
  const files = {};
  const all = [];
  for (const k of kids) {
    const S = { ...state, cardName: k.name, cardAmount: k.amount };
    const obj = cardObject(buildCard(fonts, S), S);
    Object.assign(files, Object.fromEntries(Object.entries(cardFiles(cardFileName(S), [obj])).map(([f, d]) => [`en-och-en/${f}`, d])));
    all.push(obj);
  }
  Object.assign(files, cardFiles('alla-julkort', all));
  download(zipFiles(files), 'julkort.zip', 'application/zip');
});

$('#dlBatch').addEventListener('click', async () => {
  const names = $('#batchNames').value.split('\n').map((s) => s.trim()).filter(Boolean);
  if (!names.length) { toast('Skriv minst ett namn, ett per rad.'); return; }
  const font = await loadFont(state.font);
  // With a total width, every name would get its own letter size, and a short name huge letters.
  // Use one letter height for all instead: the one that makes the longest name the chosen width.
  let opts = { ...state };
  if (state.sizeMode === 'width' && $('#batchSameSize').checked) {
    const caps = names.map((n) => buildTag(font, { ...state, text: n })).filter((t) => !t.empty).map((t) => t.capHeight);
    if (caps.length) opts = { ...state, sizeMode: 'cap', capHeight: Math.min(...caps) };
  }
  const files = {};
  const all = [];
  for (const n of names) {
    const tag = buildTag(font, { ...opts, text: n });
    if (tag.empty) continue;
    const objects = objectsFor(safeName(n), tagMeshes(tag));
    for (const [f, data] of Object.entries(plateFiles(safeName(n), objects))) files[`en-och-en/${f}`] = data;
    all.push(...objects);
  }
  // All tags first, then all hooks, so the hooks get files of their own.
  all.sort((a, b) => (a.group === b.group ? 0 : a.group === 'tag' ? -1 : 1));
  Object.assign(files, plateFiles('alla-namn', all));
  download(zipFiles(files), 'namnbrickor.zip', 'application/zip');
});

// Preload all bundled fonts so the font tiles render in their own typeface.
syncUI();
window.__ntStarted = true;
schedule();
// Load the rest of the bundled fonts so each tile shows its own typeface.
for (const f of FONTS) loadFont(f.id).then(() => { gridKey = ''; renderFontGrid(); }).catch((err) => console.warn(err));

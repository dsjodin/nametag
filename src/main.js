import { DEFAULTS, buildTag } from './geom/tag.js';
import { tagMeshes } from './geom/mesh.js';
import { build3MF, buildSTL, zipFiles, safeName } from './export/export.js';
import { FONTS, loadFont, cssFamily, addUploadedFont } from './fonts.js';
import { Viewer } from './viewer.js';
import { FlatViewer } from './viewer2d.js';

const STORE = 'namnbricka-v1';
const PALETTE = ['#ffffff', '#1d1d1f', '#e53935', '#f06292', '#ff9800', '#fdd835', '#43a047', '#1f7a4d', '#26a69a', '#1e88e5', '#3949ab', '#8e6cd8', '#b0bec5'];

let state = { ...DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
  if (saved) state = { ...DEFAULTS, ...saved };
} catch { /* ignore */ }
if (!FONTS.some((f) => f.id === state.font)) state.font = DEFAULTS.font;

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
function lines() {
  return String(state.text || '').replace(/\|/g, '\n').split('\n').filter((l, i, a) => l.trim() || i < a.length - 1);
}

function derived() {
  return {
    multiline: lines().length > 1,
    loopVisible: state.glassMode === 'hook' || (state.glassMode === 'none' && state.loopEnabled),
  };
}

function testShow(expr) {
  const d = derived();
  const m = expr.match(/^(\w+)(!?=)(.+)$/);
  if (!m) return Boolean(expr in d ? d[expr] : state[expr]);
  const val = String(state[m[1]]);
  const hit = m[3].split(',').includes(val);
  return m[2] === '=' ? hit : !hit;
}

function syncUI() {
  for (const el of $$('[data-key]')) {
    const k = el.dataset.key;
    if (el.classList.contains('seg')) {
      for (const b of $$('button', el)) b.classList.toggle('on', b.value === String(state[k]));
    } else if (el.type === 'checkbox') {
      el.checked = Boolean(state[k]);
    } else if (document.activeElement !== el) {
      el.value = state[k];
    }
    if (el.type === 'range') updateOutput(el);
  }
  for (const el of $$('[data-show]')) el.hidden = !testShow(el.dataset.show);
  for (const el of $$('[data-color]')) renderSwatches(el);
  renderLineColors();
  renderFontGrid();
  const vm = $('#viewMode');
  const hasLoop = state.glassMode === 'hook' || (state.glassMode === 'none' && state.loopEnabled);
  $('button[value=hang]', vm).disabled = !hasLoop || state.glassMode === 'stand' || state.glassMode === 'clip';
  $('button[value=glass]', vm).disabled = state.glassMode === 'none';
  let mode = viewer.mode;
  if ((mode === 'hang' && $('button[value=hang]', vm).disabled) || (mode === 'glass' && $('button[value=glass]', vm).disabled)) mode = 'print';
  for (const b of $$('button', vm)) b.classList.toggle('on', b.value === mode);
}

function updateOutput(el) {
  const out = el.closest('.field')?.querySelector('output');
  if (out) out.textContent = `${fmt(el.value, 2)} ${el.dataset.unit || ''}`.trim();
}

function set(k, v) {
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
  if (el.classList.contains('seg')) {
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
function renderFontGrid() {
  const grid = $('#fontGrid');
  const sample = (lines()[0] || '').trim() || 'Namn';
  const key = sample + '|' + state.font + '|' + FONTS.length;
  if (key === gridKey) return;
  gridKey = key;
  grid.innerHTML = '';
  for (const f of FONTS) {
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
  state = { ...DEFAULTS };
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
    const font = await loadFont(state.font);
    if (my !== seq) return;
    const tag = buildTag(font, state);
    const meshes = tag.empty ? [] : tagMeshes(tag);
    current = { tag, meshes };
    // Fall back to the print view when the current view does not apply.
    if ((viewer.mode === 'hang' && !tag.loop) || (viewer.mode === 'glass' && !tag.hook && !tag.stand)) viewer.setMode('print');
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

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function renderInfo(tag) {
  const el = $('#info');
  if (tag.empty) { el.innerHTML = `<span class="warn">${tag.warnings.join(' ')}</span>`; return; }
  const b = tag.bounds;
  const rows = [];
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

const BED = { x: 100, y: 100 };

function itemFor(name, meshes) {
  return { name, meshes: meshes.map((m) => ({ name: m.name, color: m.color, mesh: m.mesh })) };
}

$('#dl3mf').addEventListener('click', () => {
  if (!current || current.tag.empty) return;
  const name = safeName(state.text);
  const item = { ...itemFor(name, current.meshes), x: BED.x, y: BED.y };
  download(build3MF([item]), `${name}.3mf`, 'model/3mf');
});

$('#dlStl').addEventListener('click', () => {
  if (!current || current.tag.empty) return;
  const name = safeName(state.text);
  const files = {};
  for (const m of current.meshes) files[`${name}-${safeName(m.name)}.stl`] = buildSTL([m.mesh]);
  download(zipFiles(files), `${name}-stl.zip`, 'application/zip');
});

$('#dlBatch').addEventListener('click', async () => {
  const names = $('#batchNames').value.split('\n').map((s) => s.trim()).filter(Boolean);
  if (!names.length) { toast('Skriv minst ett namn, ett per rad.'); return; }
  const font = await loadFont(state.font);
  const files = {};
  const items = [];
  let x = 0, y = 0, rowH = 0;
  const maxW = 220, gap = 6;
  for (const n of names) {
    const tag = buildTag(font, { ...state, text: n });
    if (tag.empty) continue;
    const meshes = tagMeshes(tag);
    const name = safeName(n);
    files[`${name}.3mf`] = build3MF([{ ...itemFor(name, meshes), x: BED.x, y: BED.y }]);
    // Footprint including a glass hook placed next to the tag.
    let minX = tag.bounds.minX, maxX = tag.bounds.maxX, minY = tag.bounds.minY, maxY = tag.bounds.maxY;
    for (const p of tag.parts) if (p.role === 'hook') {
      for (const path of p.paths) for (const q of path) {
        const px = q.X / 1000 + p.dx, py = q.Y / 1000 + p.dy;
        minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py);
      }
    }
    const w = maxX - minX, h = maxY - minY;
    if (x > 0 && x + w > maxW) { x = 0; y += rowH + gap; rowH = 0; }
    items.push({ ...itemFor(name, meshes), x: x - minX, y: -(y + maxY) });
    x += w + gap;
    rowH = Math.max(rowH, h);
  }
  // Shift the combined layout so it starts near the bed corner.
  const shiftY = y + rowH + 10;
  for (const it of items) { it.x += 10; it.y += shiftY; }
  files['alla-namn.3mf'] = build3MF(items);
  download(zipFiles(files), 'namnbrickor.zip', 'application/zip');
});

// Preload all bundled fonts so the font tiles render in their own typeface.
syncUI();
window.__ntStarted = true;
schedule();
// Load the rest of the bundled fonts so each tile shows its own typeface.
for (const f of FONTS) loadFont(f.id).then(() => { gridKey = ''; renderFontGrid(); }).catch((err) => console.warn(err));

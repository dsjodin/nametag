// Bundled fonts (SIL Open Font License / Apache 2.0, from Google Fonts) and user uploads.
import opentype from 'opentype.js';

export const FONTS = [
  { id: 'LeckerliOne-Regular', name: 'Leckerli One', kind: 'Skrivstil' },
  { id: 'Pacifico-Regular', name: 'Pacifico', kind: 'Skrivstil' },
  { id: 'Lobster-Regular', name: 'Lobster', kind: 'Skrivstil' },
  { id: 'KaushanScript-Regular', name: 'Kaushan Script', kind: 'Skrivstil' },
  { id: 'GrandHotel-Regular', name: 'Grand Hotel', kind: 'Skrivstil' },
  { id: 'Courgette-Regular', name: 'Courgette', kind: 'Skrivstil' },
  { id: 'LuckiestGuy-Regular', name: 'Luckiest Guy', kind: 'Fet' },
  { id: 'TitanOne-Regular', name: 'Titan One', kind: 'Fet' },
  { id: 'BowlbyOne-Regular', name: 'Bowlby One', kind: 'Fet' },
  { id: 'ArchivoBlack-Regular', name: 'Archivo Black', kind: 'Fet' },
  { id: 'RubikMonoOne-Regular', name: 'Rubik Mono One', kind: 'Fet' },
  { id: 'Bungee-Regular', name: 'Bungee', kind: 'Fet' },
  { id: 'Chewy-Regular', name: 'Chewy', kind: 'Lekfull' },
  { id: 'Sniglet-ExtraBold', name: 'Sniglet', kind: 'Lekfull' },
  { id: 'Righteous-Regular', name: 'Righteous', kind: 'Lekfull' },
  { id: 'Barlow-Bold', name: 'Barlow Bold', kind: 'Rak' },
  { id: 'Barlow-SemiBold', name: 'Barlow SemiBold', kind: 'Rak' },
  { id: 'SpaceMono-Bold', name: 'Space Mono', kind: 'Rak' },
  { id: 'ShareTechMono-Regular', name: 'Share Tech Mono', kind: 'Rak' },
];

// The font files are bundled into the app itself (base64 inside JavaScript
// chunks), so nothing has to be fetched as a separate file at runtime. Each
// font is its own chunk and is only loaded when it is needed.
const bundled = import.meta.glob('./assets/fonts/*.ttf', { query: '?inline', import: 'default' });

const cache = new Map();

function dataUrlToBuffer(url) {
  const b64 = url.slice(url.indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export async function loadFont(id) {
  if (cache.has(id)) return cache.get(id);
  const p = (async () => {
    const load = bundled[`./assets/fonts/${id}.ttf`];
    if (!load) throw new Error(`Fonten ${id} finns inte i paketet`);
    const buf = dataUrlToBuffer(await load());
    registerCssFont(id, buf);
    return opentype.parse(buf);
  })();
  cache.set(id, p);
  p.catch(() => cache.delete(id));
  return p;
}

export function cssFamily(id) {
  return `nt-${id.replace(/[^a-zA-Z0-9]/g, '')}`;
}

function registerCssFont(id, buf) {
  if (typeof FontFace === 'undefined') return;
  try {
    const ff = new FontFace(cssFamily(id), buf.slice(0));
    ff.load().then((f) => document.fonts.add(f)).catch(() => {});
  } catch { /* ignore */ }
}

/** Register an uploaded font file. Returns its font entry. */
export async function addUploadedFont(file) {
  const buf = await file.arrayBuffer();
  const font = opentype.parse(buf);
  const name = (font.names.fullName && (font.names.fullName.en || Object.values(font.names.fullName)[0])) || file.name;
  const id = `upload-${name.replace(/[^a-zA-Z0-9]/g, '')}-${Date.now() % 100000}`;
  registerCssFont(id, buf);
  cache.set(id, Promise.resolve(font));
  const entry = { id, name, kind: 'Egen', uploaded: true };
  FONTS.push(entry);
  return entry;
}

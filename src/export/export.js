// 3MF (multi-colour, one object per tag with one part per colour) and STL export.
import { zipSync, strToU8 } from 'fflate';

const hex = (c) => (c || '#cccccc').replace('#', '').toUpperCase().padEnd(6, '0').slice(0, 6) + 'FF';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f = (v) => (Math.round(v * 10000) / 10000).toString();

/**
 * items: [{ name, meshes: [{ name, color, mesh }], x, y, plate, config }]
 * config (optional) holds object settings for Bambu Studio and OrcaSlicer, such as { ironing_type: 'top' }.
 * Each item becomes one object made of components, so slicers keep the parts
 * together and let you assign a filament per part. plateNames (optional) lists the build plates
 * for Bambu Studio and OrcaSlicer; item.plate (1-based) says which plate an item is on.
 */
export function build3MF(items, plateNames = null) {
  const colors = [];
  const colorIndex = (c) => {
    const h = hex(c);
    let i = colors.indexOf(h);
    if (i < 0) { colors.push(h); i = colors.length - 1; }
    return i;
  };
  let id = 2; // 1 = basematerials
  const objects = [];
  const build = [];
  const settings = []; // Metadata/model_settings.config: part names and filaments for Bambu Studio and Orca
  const itemIds = [];
  for (const item of items) {
    const compIds = [];
    const parts = [];
    for (const m of item.meshes) {
      const oid = id++;
      parts.push(`<part id="${oid}" subtype="normal_part"><metadata key="name" value="${esc(m.name)}"/><metadata key="extruder" value="${colorIndex(m.color) + 1}"/></part>`);
      const { positions: P, indices: I } = m.mesh;
      const v = [];
      for (let i = 0; i < P.length; i += 3) v.push(`<vertex x="${f(P[i])}" y="${f(P[i + 1])}" z="${f(P[i + 2])}"/>`);
      const t = [];
      for (let i = 0; i < I.length; i += 3) t.push(`<triangle v1="${I[i]}" v2="${I[i + 1]}" v3="${I[i + 2]}"/>`);
      objects.push(
        `<object id="${oid}" name="${esc(m.name)}" type="model" pid="1" pindex="${colorIndex(m.color)}">` +
        `<mesh><vertices>${v.join('')}</vertices><triangles>${t.join('')}</triangles></mesh></object>`,
      );
      compIds.push(oid);
    }
    const pid = id++;
    objects.push(
      `<object id="${pid}" name="${esc(item.name)}" type="model"><components>` +
      compIds.map((c) => `<component objectid="${c}"/>`).join('') + '</components></object>',
    );
    itemIds.push(pid);
    const conf = Object.entries(item.config || {}).map(([k, v]) => `<metadata key="${esc(k)}" value="${esc(v)}"/>`).join('');
    settings.push(`<object id="${pid}"><metadata key="name" value="${esc(item.name)}"/><metadata key="extruder" value="1"/>${conf}${parts.join('')}</object>`);
    build.push(`<item objectid="${pid}" transform="1 0 0 0 1 0 0 0 1 ${f(item.x || 0)} ${f(item.y || 0)} 0"/>`);
  }
  const mats = colors.map((c, i) => `<base name="Färg ${i + 1}" displaycolor="#${c}"/>`).join('');
  const model = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<model unit="millimeter" xml:lang="sv-SE" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">' +
    '<metadata name="Application">Namnbricka</metadata>' +
    `<resources><basematerials id="1">${mats}</basematerials>${objects.join('')}</resources>` +
    `<build>${build.join('')}</build></model>`;
  const contentTypes = '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>' +
    '<Default Extension="config" ContentType="text/xml"/></Types>';
  if (plateNames) {
    plateNames.forEach((pn, i) => {
      const inst = items.map((it, k) => (it.plate === i + 1
        ? `<model_instance><metadata key="object_id" value="${itemIds[k]}"/><metadata key="instance_id" value="0"/><metadata key="identify_id" value="${itemIds[k]}"/></model_instance>`
        : '')).join('');
      settings.push(`<plate><metadata key="plater_id" value="${i + 1}"/><metadata key="plater_name" value="${esc(pn)}"/><metadata key="locked" value="false"/>${inst}</plate>`);
    });
  }
  const config = '<?xml version="1.0" encoding="UTF-8"?>\n<config>' + settings.join('') + '</config>';
  const rels = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
  return zipSync({
    '[Content_Types].xml': strToU8(contentTypes),
    '_rels/.rels': strToU8(rels),
    '3D/3dmodel.model': strToU8(model),
    'Metadata/model_settings.config': strToU8(config),
  }, { level: 6 });
}

/** Binary STL of several meshes merged. */
export function buildSTL(meshes) {
  const nTri = meshes.reduce((s, m) => s + m.indices.length / 3, 0);
  const buf = new ArrayBuffer(84 + nTri * 50);
  const dv = new DataView(buf);
  const header = 'Namnbricka STL';
  for (let i = 0; i < header.length; i++) dv.setUint8(i, header.charCodeAt(i));
  dv.setUint32(80, nTri, true);
  let o = 84;
  for (const { positions: P, indices: I } of meshes) {
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const L = Math.hypot(nx, ny, nz) || 1;
      nx /= L; ny /= L; nz /= L;
      for (const v of [nx, ny, nz]) { dv.setFloat32(o, v, true); o += 4; }
      for (const k of [a, b, c]) for (let j = 0; j < 3; j++) { dv.setFloat32(o, P[k + j], true); o += 4; }
      dv.setUint16(o, 0, true); o += 2;
    }
  }
  return new Uint8Array(buf);
}

export function zipFiles(files) {
  return zipSync(files, { level: 6 });
}

export function safeName(s) {
  return String(s).replace(/[|\n]+/g, '-').replace(/[^\p{L}\p{N}\- _]/gu, '').trim().replace(/\s+/g, '_').slice(0, 40) || 'namnbricka';
}

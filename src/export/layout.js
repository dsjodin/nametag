// Placing objects on build plates for the 3MF, the way Bambu Studio and OrcaSlicer lay out their
// plates: a grid with ceil(sqrt(n)) columns and a gap of a fifth of a plate between plates. The
// slicer puts each object on the plate its position falls in, so the positions have to match.

export const PLATES = {
  a1mini: { w: 180, d: 180, label: 'Bambu A1 mini (180 × 180)' },
  bbl256: { w: 256, d: 256, label: 'Bambu A1, P1, X1 (256 × 256)' },
  h2d: { w: 350, d: 320, label: 'Bambu H2D (350 × 320)' },
};

const GAP = 1 / 5;

export function plateOrigin(index, count, plate) {
  const cols = Math.max(1, Math.ceil(Math.sqrt(count) - 1e-9));
  return [(index % cols) * plate.w * (1 + GAP), -Math.floor(index / cols) * plate.d * (1 + GAP)];
}

function meshBounds(meshes) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const m of meshes) {
    const P = m.mesh.positions;
    for (let i = 0; i < P.length; i += 3) {
      if (P[i] < minX) minX = P[i];
      if (P[i] > maxX) maxX = P[i];
      if (P[i + 1] < minY) minY = P[i + 1];
      if (P[i + 1] > maxY) maxY = P[i + 1];
    }
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

/**
 * objects: [{ name, meshes, group }] where group 'tag' objects come first and every other group
 * starts on a plate of its own. Bambu Studio and OrcaSlicer only honour plates in their own
 * project files, so the app uses separate: true and writes one 3MF per plate. Returns 3MF items with x, y (translation) and plate (1-based),
 * plus the plates' names.
 */
export function layoutPlates(objects, plate, { margin = 8, gap = 5, separate = false } = {}) {
  const groups = [];
  for (const o of objects) {
    let g = groups.find((x) => x.key === o.group);
    if (!g) groups.push((g = { key: o.group, objects: [] }));
    g.objects.push(o);
  }
  const placed = []; // { o, b, plate, x, y } with x, y the bottom-left corner on the plate
  const plateNames = [];
  let plateIndex = -1;
  for (const g of groups) {
    plateIndex++;
    plateNames[plateIndex] = g.key;
    let x = margin, y = margin, rowH = 0;
    for (const o of g.objects) {
      const b = meshBounds(o.meshes);
      if (x > margin && x + b.w > plate.w - margin) { x = margin; y += rowH + gap; rowH = 0; }
      if (y > margin && y + b.h > plate.d - margin) {
        plateIndex++;
        plateNames[plateIndex] = g.key;
        x = margin; y = margin; rowH = 0;
      }
      placed.push({ o, b, plate: plateIndex, x, y });
      x += b.w + gap;
      rowH = Math.max(rowH, b.h);
    }
  }
  const count = plateIndex + 1;
  // Centre each plate's content on the plate.
  const items = [];
  for (let p = 0; p < count; p++) {
    const on = placed.filter((q) => q.plate === p);
    const maxX = Math.max(...on.map((q) => q.x + q.b.w)), maxY = Math.max(...on.map((q) => q.y + q.b.h));
    const sx = (plate.w - (maxX - margin)) / 2 - margin, sy = (plate.d - (maxY - margin)) / 2 - margin;
    // separate: every plate becomes a file of its own, so each sits at the bed's origin.
    const [ox, oy] = separate ? [0, 0] : plateOrigin(p, count, plate);
    for (const q of on) {
      items.push({ name: q.o.name, meshes: q.o.meshes, config: q.o.config, plate: p + 1, x: ox + q.x + sx - q.b.minX, y: oy + q.y + sy - q.b.minY });
    }
  }
  return { items, plates: plateNames.slice(0, count) };
}

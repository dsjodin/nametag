// Flat 2D preview used when the browser cannot start WebGL. Same interface as
// Viewer: mode, setMode(), setTag(), fit().
const SCALE = 1000; // Clipper units per mm

export class FlatViewer {
  constructor(el) {
    this.el = el;
    this.mode = 'print';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'flat';
    el.appendChild(this.canvas);
    const note = document.createElement('p');
    note.className = 'flat-note';
    note.textContent = '2D-vy: webbläsaren kunde inte starta 3D (WebGL). Måtten, öglan och exporten påverkas inte.';
    el.appendChild(note);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.draw()).observe(el);
  }

  setMode(m) { this.mode = m; this.draw(); }
  setTag(tag) { this.tag = tag; this.draw(); }
  fit() { this.draw(); }

  draw() {
    const c = this.canvas, el = this.el;
    const dpr = window.devicePixelRatio || 1;
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    c.width = w * dpr; c.height = h * dpr;
    c.style.width = `${w}px`; c.style.height = `${h}px`;
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const tag = this.tag;
    if (!tag || tag.empty) return;

    const hang = this.mode === 'hang' && tag.loop;
    const showHook = !hang && tag.hook;
    // Bounds of what is drawn, in mm (y up).
    let minX = tag.bounds.minX, maxX = tag.bounds.maxX, minY = tag.bounds.minY, maxY = tag.bounds.maxY;
    if (showHook) {
      const b = tag.hook.plateBounds;
      minX = Math.min(minX, b.minX); maxX = Math.max(maxX, b.maxX); minY = Math.min(minY, b.minY); maxY = Math.max(maxY, b.maxY);
    }
    let rot = 0, px = 0, py = 0;
    if (hang) {
      rot = (tag.hangDeg * Math.PI) / 180;
      px = tag.loop.x; py = tag.loop.y;
      const R = Math.hypot(tag.bounds.w, tag.bounds.h);
      minX = px - R; maxX = px + R; minY = py - R; maxY = py + 14;
      const d = Math.hypot(tag.com.x - px, tag.com.y - py);
      minY = py - Math.max(d * 2, tag.bounds.h) - 6;
      minX = px - Math.max(tag.bounds.w, tag.bounds.h) / 1.6; maxX = px + Math.max(tag.bounds.w, tag.bounds.h) / 1.6;
    }
    const pad = 70;
    const s = Math.min((w - pad * 2) / (maxX - minX), (h - pad * 2 - 40) / (maxY - minY));
    const ox = w / 2 - ((minX + maxX) / 2) * s;
    const oy = h / 2 + ((minY + maxY) / 2) * s - 10;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(s, -s);
    if (hang) { ctx.translate(px, py); ctx.rotate(rot); ctx.translate(-px, -py); }
    const card = tag.kind === 'card';
    const back = card && this.mode === 'back';
    if (back) ctx.scale(-1, 1); // seen from behind
    // A card shows one face: the parts that reach its top, or for the back those on the plate.
    const parts = card ? tag.parts.filter((p) => (back ? p.z0 <= 0.01 : p.z1 >= tag.baseHeight - 0.01)) : tag.parts;
    for (const p of parts) {
      if (p.role === 'hook' && !showHook) continue;
      ctx.save();
      ctx.translate(p.dx || 0, p.dy || 0);
      ctx.beginPath();
      for (const path of p.paths) {
        path.forEach((q, i) => (i ? ctx.lineTo(q.X / SCALE, q.Y / SCALE) : ctx.moveTo(q.X / SCALE, q.Y / SCALE)));
        ctx.closePath();
      }
      ctx.fillStyle = p.color;
      ctx.fill('nonzero');
      ctx.lineWidth = 0.6 / s;
      ctx.strokeStyle = 'rgba(0,0,0,.35)';
      ctx.stroke();
      ctx.restore();
    }
    // Centre of mass marker (not for a card, which lies flat).
    if (!card) {
      ctx.beginPath();
      ctx.arc(tag.com.x, tag.com.y, 4 / s, 0, Math.PI * 2);
      ctx.fillStyle = '#111';
      ctx.fill();
    }
    ctx.restore();

    if (hang) {
      const sx = ox + px * s, sy = oy - py * s;
      ctx.strokeStyle = '#d0302f';
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, h); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#8c959e';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(sx, sy + (tag.loop.r - 0.8) * s * -1); ctx.lineTo(sx, 0); ctx.stroke();
    }
  }
}

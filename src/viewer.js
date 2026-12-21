// three.js preview: build plate, hanging (with balance animation) and on a drinking glass.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const GLASS_R = 38;
const GLASS_H = 95;

function geometryFrom(mesh) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
  g.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  // Split normals for crisp edges.
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  g.dispose();
  return ng;
}

export class Viewer {
  constructor(el) {
    this.el = el;
    this.mode = 'print';
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    el.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#eef1f4');
    this.camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
    this.camera.position.set(0, 140, 170);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#b9c2cc', 1.6));
    const key = new THREE.DirectionalLight('#ffffff', 2.2);
    key.position.set(80, 160, 120);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#ffffff', 0.7);
    rim.position.set(-120, 60, -80);
    this.scene.add(rim);

    this.grid = new THREE.GridHelper(260, 26, '#b8c0c8', '#d6dbe0');
    this.scene.add(this.grid);

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.extras = new THREE.Group();
    this.scene.add(this.extras);

    this.glass = this.makeGlass(3);
    this.scene.add(this.glass);

    this.anim = null;
    this.needsFit = true;
    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
    const loop = (t) => {
      this.tick(t);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  makeGlass(g) {
    this.glassT = g;
    const pts = [
      new THREE.Vector2(0, 4), new THREE.Vector2(GLASS_R - 3 - g, 4), new THREE.Vector2(GLASS_R - g, GLASS_H),
      new THREE.Vector2(GLASS_R, GLASS_H), new THREE.Vector2(GLASS_R - 3, 0), new THREE.Vector2(0, 0),
    ];
    const geo = new THREE.LatheGeometry(pts, 96);
    const mat = new THREE.MeshPhysicalMaterial({
      color: '#cfe6f2', transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0,
      side: THREE.DoubleSide, depthWrite: false,
    });
    const m = new THREE.Mesh(geo, mat);
    m.visible = false;
    m.renderOrder = 10;
    return m;
  }

  resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setTag(tag, meshes) {
    // Frame the view again when what is shown changes kind (a hook or clip comes or goes, or the
    // tag changes size a lot), but not for small edits, so the view does not jump while sliding.
    const sig = (t) => (t && !t.empty ? `${t.hook ? (t.hook.kind || 'hook') : '-'}` : '');
    const size = (t) => (t && !t.empty ? Math.max(t.bounds.w, t.bounds.h) : 0);
    if (this.tag && (sig(this.tag) !== sig(tag) || size(tag) > size(this.tag) * 1.6 || size(tag) < size(this.tag) / 1.6)) this.needsFit = true;
    this.tag = tag;
    for (const c of [...this.root.children]) this.disposeTree(c);
    this.root.clear();
    for (const c of [...this.extras.children]) this.disposeTree(c);
    this.extras.clear();
    this.tagGroup = new THREE.Group();
    this.hookGroup = new THREE.Group();
    for (const g of [this.tagGroup, this.hookGroup]) { g.matrixAutoUpdate = false; this.root.add(g); }
    if (!tag || tag.empty) return;
    for (const p of meshes) {
      // Geometry without plate offset; offsets are applied per view.
      const mesh = p.role === 'hook'
        ? { positions: shift(p.mesh.positions, -p.dx, -p.dy), indices: p.mesh.indices }
        : p.mesh;
      const m = new THREE.Mesh(geometryFrom(mesh), new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.55, metalness: 0.02 }));
      (p.role === 'hook' ? this.hookGroup : this.tagGroup).add(m);
    }
    // Centre-of-mass marker on the top surface.
    const com = new THREE.Group();
    const dot = new THREE.Mesh(new THREE.CircleGeometry(1.1, 32), new THREE.MeshBasicMaterial({ color: '#111' }));
    const ringG = new THREE.RingGeometry(1.6, 2.1, 32);
    const ring = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: '#111' }));
    com.add(dot, ring);
    com.position.set(tag.com.x, tag.com.y, tag.height + 0.4);
    com.renderOrder = 20;
    dot.material.depthTest = ring.material.depthTest = false;
    com.visible = tag.kind !== 'card'; // a card lies flat; its balance does not matter
    this.comMarker = com;
    this.tagGroup.add(com);
    this.applyMode(false);
  }

  disposeTree(o) {
    o.traverse((c) => { c.geometry?.dispose(); c.material?.dispose?.(); });
  }

  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.needsFit = true;
    this.applyMode(true);
  }

  applyMode(animate) {
    const tag = this.tag;
    for (const c of [...this.extras.children]) this.disposeTree(c);
    this.extras.clear();
    this.anim = null;
    if (!tag || tag.empty) return;
    let mode = this.mode;
    if (mode === 'hang' && !tag.loop) mode = 'print';
    if (mode === 'glass' && !(tag.hook || tag.stand)) mode = 'print';
    if (mode === 'back' && tag.kind !== 'card') mode = 'print';
    this.activeMode = mode;
    this.grid.visible = mode === 'print' || mode === 'back';
    const gt = tag.settings.glassThickness;
    if (mode === 'glass' && gt !== this.glassT) {
      this.scene.remove(this.glass);
      this.disposeTree(this.glass);
      this.glass = this.makeGlass(gt);
      this.scene.add(this.glass);
    }
    this.glass.visible = mode === 'glass';
    this.hookGroup.visible = mode === 'print' || (mode === 'glass' && !!tag.hook);

    const M = (g, m) => { g.matrix.copy(m); g.matrixWorldNeedsUpdate = true; };
    if (mode === 'print') {
      const rot = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
      M(this.tagGroup, rot);
      if (tag.hook) M(this.hookGroup, rot.clone().multiply(new THREE.Matrix4().makeTranslation(tag.hook.dx, tag.hook.dy, 0)));
      this.target = new THREE.Vector3(0, 0, 0);
    } else if (mode === 'back') {
      // Turned over left to right, the way you turn a card to read its back.
      const m = new THREE.Matrix4().makeRotationX(-Math.PI / 2)
        .multiply(new THREE.Matrix4().makeTranslation(0, 0, tag.height))
        .multiply(new THREE.Matrix4().makeRotationY(Math.PI));
      M(this.tagGroup, m);
      this.hookGroup.visible = false;
      this.target = new THREE.Vector3(0, 0, 0);
    } else if (mode === 'hang') {
      this.addRingAndPlumb();
      this.hangBase = new THREE.Matrix4();
      this.startSwing(animate);
      const d = Math.hypot(tag.com.x - tag.loop.x, tag.com.y - tag.loop.y);
      this.target = new THREE.Vector3(0, -d * 0.9, 0);
    } else if (mode === 'glass') {
      if (tag.stand) {
        const g = tag.settings.glassThickness;
        const m = new THREE.Matrix4().makeTranslation(GLASS_R - g / 2 - tag.stand.x, GLASS_H - tag.stand.rimY, -tag.height / 2);
        M(this.tagGroup, m);
      } else if (tag.hook.kind === 'clip') {
        const h = tag.hook;
        M(this.hookGroup, new THREE.Matrix4().makeTranslation(GLASS_R, GLASS_H, -h.width / 2));
        // The tag's back lies against the glass, its top edge just under the rim, the pocket on the clip.
        const basis = new THREE.Matrix4().set(0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1);
        this.anim = null;
        M(this.tagGroup, new THREE.Matrix4().makeTranslation(GLASS_R, GLASS_H - h.drop - h.top, h.x).multiply(basis));
      } else {
        const h = tag.hook;
        M(this.hookGroup, new THREE.Matrix4().makeTranslation(GLASS_R, GLASS_H, -tag.settings.hookWidth / 2));
        // Tag hangs on the hook bar, its face pointing away from the glass.
        const holeY = GLASS_H + h.barTop - tag.loop.r;
        const backX = GLASS_R + h.hangX - tag.baseHeight / 2; // the base (the tab in the hook) centred on the lowest point
        const basis = new THREE.Matrix4().set(0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1);
        this.hangBase = new THREE.Matrix4().makeTranslation(backX, holeY, 0).multiply(basis);
        this.startSwing(animate);
      }
      this.target = new THREE.Vector3(GLASS_R, GLASS_H - 10, 0);
    }
    if (this.needsFit) this.fit();
  }

  addRingAndPlumb() {
    const tag = this.tag;
    const ringR = 11, tube = 0.9;
    const torus = new THREE.Mesh(new THREE.TorusGeometry(ringR, tube, 16, 64), new THREE.MeshStandardMaterial({ color: '#b4bcc4', metalness: 0.35, roughness: 0.35 }));
    torus.rotation.y = Math.PI / 2;
    torus.position.set(0, tag.loop.r - tube + ringR, tag.height / 2);
    this.extras.add(torus);
    // Plumb line through the hole: the centre of mass should sit on it.
    const len = Math.max(tag.bounds.w, tag.bounds.h) * 1.4 + 20;
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, tag.height + 0.6), new THREE.Vector3(0, -len, tag.height + 0.6)]);
    const line = new THREE.Line(geo, new THREE.LineDashedMaterial({ color: '#d0302f', dashSize: 2.5, gapSize: 1.8, depthTest: false }));
    line.computeLineDistances();
    line.renderOrder = 30;
    this.extras.add(line);
  }

  startSwing(animate) {
    const final = (this.tag.hangDeg * Math.PI) / 180;
    this.anim = { t0: performance.now(), final, amp: animate ? 0.55 : 0 };
    this.tick(performance.now());
  }

  tick(now) {
    if (!this.anim || !this.tag?.loop) return;
    const tag = this.tag;
    const t = (now - this.anim.t0) / 1000;
    const ang = this.anim.final + this.anim.amp * Math.exp(-t * 1.3) * Math.cos(t * 4.2);
    const m = this.hangBase.clone()
      .multiply(new THREE.Matrix4().makeRotationZ(ang))
      .multiply(new THREE.Matrix4().makeTranslation(-tag.loop.x, -tag.loop.y, 0));
    this.tagGroup.matrix.copy(m);
    this.tagGroup.matrixWorldNeedsUpdate = true;
    if (t > 6) this.anim.amp = 0;
  }

  fit() {
    this.needsFit = false;
    const tag = this.tag;
    if (!tag || tag.empty) return;
    let size = Math.max(tag.bounds.w, tag.bounds.h, 40);
    let wide = tag.bounds.w;
    let target = this.target || new THREE.Vector3();
    if (this.activeMode === 'print' && tag.hook) {
      // Include the glass hook lying next to the tag on the plate.
      const b = tag.bounds, h = tag.hook.plateBounds;
      const minX = Math.min(b.minX, h.minX), maxX = Math.max(b.maxX, h.maxX);
      const minY = Math.min(b.minY, h.minY), maxY = Math.max(b.maxY, h.maxY);
      size = Math.max(maxX - minX, maxY - minY, 40);
      wide = maxX - minX;
      target = new THREE.Vector3((minX + maxX) / 2, 0, -(minY + maxY) / 2);
    }
    let dir;
    if (this.activeMode === 'print' || this.activeMode === 'back') dir = new THREE.Vector3(0, tag.kind === 'card' ? 1.3 : 0.95, 0.75);
    else if (this.activeMode === 'hang') dir = new THREE.Vector3(0.12, 0.08, 1);
    else dir = new THREE.Vector3(0.9, 0.35, 0.75);
    const span = this.activeMode === 'hang'
      ? Math.max(size, Math.hypot(tag.com.x - tag.loop.x, tag.com.y - tag.loop.y) * 2 + 30)
      : Math.max(size, (0.95 * wide) / Math.max(this.camera.aspect, 0.3)); // a narrow view needs more room sideways
    const dist = (this.activeMode === 'glass' ? Math.max(size, 110) * 1.45 : span * 1.85);
    this.camera.position.copy(target).add(dir.normalize().multiplyScalar(dist));
    this.controls.target.copy(target);
    this.controls.update();
  }

  screenshot() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }
}

function shift(P, dx, dy) {
  const out = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) { out[i] = P[i] + dx; out[i + 1] = P[i + 1] + dy; out[i + 2] = P[i + 2]; }
  return out;
}

// Cenário 3D do menu: rua de uma cidade abandonada ao entardecer, com o personagem principal em primeiro plano.
import * as THREE from 'three';
import { Layer, addBuilding, addCar, addCrate, addLamp } from './lbuilder.js';
import { textures, FACADE_DEFS } from './textures.js';
import { Sky } from './sky.js';
import { Character } from './character.js';
import { buildChute } from './vehicles3d.js';
import { mulberry32, lerp } from './util.js';

const NOCOL = { addBox() {}, addCircle() {} };
const WALLS = ['#a79d8c', '#8f6c58', '#8b949a', '#b0a58a', '#7d8878', '#9a7a66'];

export class MenuScene {
  constructor(look) {
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 400);
    this.sky = new Sky(this.scene, null, Math.PI); this.sky.setTime(0.93);
    this.scene.fog.near = 25; this.scene.fog.far = 250; this.scene.fog.color.set('#c98a63'); this.sky.sun.castShadow = false; this.sky.hemi.intensity = 0.8;
    this.t = 0; this.spin = 0; this.spinV = 0; this.frame = { x: 1.9, y: 0, z: 1.0, cx: 0.5, cy: 1.25, cz: 5.4, lx: -0.9, ly: 0.95, lz: -7 }; this.target = { ...this.frame }; this.cur = { ...this.frame };
    this.build(); this.setLook(look);
    const key = new THREE.DirectionalLight(0xffd2a8, 1.1); key.position.set(-4, 4, 6); this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x8fb4ff, 0.55); fill.position.set(5, 2, 3); this.scene.add(fill);
    this.lamp = new THREE.PointLight(0xffa04a, 6, 14, 2); this.lamp.position.set(3.2, 3.6, 0.6); this.scene.add(this.lamp);
  }

  build() {
    const T = textures(), Fs = FACADE_DEFS.map(() => new Layer()), P = new Layer(), RL = new Layer(), r = mulberry32(2024);
    // ruas e calçadas
    const rd = new THREE.PlaneGeometry(14, 320); rd.rotateX(-Math.PI / 2); rd.translate(0, 0.01, -150); const uv = rd.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 20);
    this.scene.add(new THREE.Mesh(rd, new THREE.MeshLambertMaterial({ map: T.road })));
    const gr = new THREE.PlaneGeometry(260, 360); gr.rotateX(-Math.PI / 2); gr.translate(0, -0.04, -150); const gu = gr.attributes.uv; for (let i = 0; i < gu.count; i++) { gu.setX(i, gu.getX(i) * 40); gu.setY(i, gu.getY(i) * 50); }
    this.scene.add(new THREE.Mesh(gr, new THREE.MeshLambertMaterial({ map: T.ground, color: 0x6e695d })));
    for (const s of [-1, 1]) P.box(s * 7 - (s > 0 ? 0 : 3), 0, -320, s * 7 + (s > 0 ? 3 : 0), 0.16, 12, '#7a766d');
    // prédios dos dois lados (fachadas voltadas para a rua)
    for (const s of [-1, 1]) {
      let z = 10;
      while (z > -230) {
        const len = 14 + r() * 14, w = 13 + r() * 8, fl = 3 + Math.floor(r() * 7), x0 = s < 0 ? -10 - w : 10, x1 = s < 0 ? -10 : 10 + w;
        const fi = Math.floor(r() * FACADE_DEFS.length); addBuilding(Fs[fi], P, NOCOL, r, { x0, x1, z0: z - len, z1: z, gy: 0, floors: fl, side: s < 0 ? 1 : 3, color: FACADE_DEFS[fi].base, tint: '#d4cdc6', trim: '#e8dfd2', roof: 'flat', roofColor: '#5a5a60', RL });
        if (r() < 0.35) P.box(x0 + 1, 0, z - len + 1, x1 - 1, 0.01, z - 1, '#000'); // sombra no vão
        z -= len + 1 + r() * 4;
      }
    }
    // escombros, carros queimados, barricadas, postes
    const dark = ['#2c2724', '#3a2b27', '#4a4540', '#20262c'];
    for (let i = 0; i < 16; i++) { const z = -4 - i * 13 - r() * 6, x = (r() < 0.5 ? -1 : 1) * (1.5 + r() * 4); addCar(P, NOCOL, x, z, 0, false, dark[Math.floor(r() * dark.length)]); }
    for (let i = 0; i < 26; i++) { const z = 8 - i * 9 - r() * 5, x = (r() < 0.5 ? -1 : 1) * (4 + r() * 3.5); P.box(x - 0.5, 0, z - 0.5, x + 0.5, 0.2 + r() * 0.6, z + 0.5, '#6e675c'); }
    for (let i = 0; i < 6; i++) { const z = -10 - i * 28, x = (i % 2 ? 1 : -1) * 2.2; P.box(x - 1.3, 0, z, x + 1.3, 0.9, z + 0.6, '#9b958a'); P.box(x - 1.3, 0.9, z, x + 1.3, 1.0, z + 0.6, '#c9892b'); }
    P.box(-4.2, 0, -26, -1.6, 3.2, -15, '#7a6a2a'); P.box(-4.2, 3.2, -26, -1.6, 3.3, -15, '#4a4a4a'); // ônibus abandonado
    for (let i = 0; i < 10; i++) { const z = 6 - i * 24, s = i % 2 ? 1 : -1; addLamp(P, NOCOL, s * 7.6, z, 0); }
    // placa de lajes caídas
    P.quad([2, 0, -12], [6.4, 0, -12], [6.4, 2.6, -16], [2, 2.6, -16], '#8a8780', null, [0, 1, 1]);
    Fs.forEach((L, i) => { if (L.n) this.scene.add(L.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, map: T.facades[i] }), false)); });
    this.scene.add(P.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, map: T.plain }), false));
    // fumaça distante
    this.smoke = [];
    for (let i = 0; i < 9; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.cloud, color: 0x4a4038, transparent: true, opacity: 0.35, depthWrite: false })); sp.userData = { x: (i % 3 - 1) * 40 + r() * 20, z: -120 - r() * 90, ph: r() * 6 };
      sp.scale.set(40, 30, 1); sp.position.set(sp.userData.x, 30, sp.userData.z); this.scene.add(sp); this.smoke.push(sp);
    }
    // poeira / brasas
    const N = 160, pos = new Float32Array(N * 3); this.dust = { N, pos, v: new Float32Array(N * 3) };
    for (let i = 0; i < N; i++) { pos[i * 3] = (r() - 0.5) * 24; pos[i * 3 + 1] = r() * 7; pos[i * 3 + 2] = 6 - r() * 40; this.dust.v[i * 3] = (r() - 0.3) * 0.5; this.dust.v[i * 3 + 1] = 0.1 + r() * 0.35; this.dust.v[i * 3 + 2] = (r() - 0.5) * 0.3; }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dustPts = new THREE.Points(dg, new THREE.PointsMaterial({ map: T.glow, color: 0xffc58a, size: 0.14, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending })); this.dustPts.frustumCulled = false; this.scene.add(this.dustPts);
  }

  setLook(look) {
    this.look = { ...look };
    if (this.char) this.scene.remove(this.char.root);
    this.char = new Character(look.char, look.outfit); this.char.setWeapon('aurora'); this.char.update(0.016, { mode: 'idle', speed: 0, relaxed: true });
    this.scene.add(this.char.root); this.showChute(this.look.showChute);
  }

  showChute(idx) {
    if (this.chute) { this.char.root.remove(this.chute); this.chute = null; }
    if (idx == null) return;
    this.chute = buildChute(idx); this.chute.position.y = 1.83 - 0.3; this.char.root.add(this.chute); this.char.setWeapon(null);
  }
  hideChute() { this.showChute(null); this.char.setWeapon('aurora'); }

  frameFor(mode) {
    const f = { menu: { x: 1.9, z: 1.0, cx: 0.5, cy: 1.25, cz: 5.4, lx: -0.9, ly: 0.95, lz: -7 },
      chute: { x: 1.1, z: 0.0, cx: 0.6, cy: 2.3, cz: 6.6, lx: 0.5, ly: 2.2, lz: 0 },
      custom: { x: 1.1, z: 1.0, cx: 0.6, cy: 1.35, cz: 4.0, lx: 0.4, ly: 1.1, lz: 0 },
      shop: { x: 0.9, z: 1.0, cx: 0.4, cy: 1.35, cz: 4.2, lx: 0.2, ly: 1.15, lz: 0 } }[mode] || null;
    if (f) this.target = { ...this.target, ...f, y: 0 };
  }

  playEmote(id) { this.emote = id; this.emoteT = 0; }
  update(dt) {
    this.t += dt; const c = this.cur, g = this.target, k = Math.min(1, dt * 3.2);
    for (const key of Object.keys(g)) c[key] = lerp(c[key], g[key], k);
    this.spinV *= Math.pow(0.04, dt); this.spin += this.spinV * dt;
    const sway = Math.sin(this.t * 0.35) * 0.18, bob = Math.sin(this.t * 0.7) * 0.025;
    this.camera.position.set(c.cx + sway + (this.px || 0) * 0.25, c.cy + bob + (this.py || 0) * 0.12, c.cz); this.camera.lookAt(c.lx + sway * 0.6, c.ly, c.lz);
    this.char.root.position.set(c.x, 0, c.z); this.char.root.rotation.y = Math.PI - 0.55 + this.spin;
    if (this.emote) { this.emoteT += dt; if (this.emoteT > 4.2) this.emote = null; }
    this.char.update(dt, { mode: 'idle', speed: 0, relaxed: !this.look.showChute, emote: this.emote, emoteT: this.emoteT });
    if (this.chute) { this.chute.rotation.y += dt * 0.2; }
    this.lamp.intensity = 5.2 + Math.sin(this.t * 17) * 0.8 + (Math.sin(this.t * 3.1) > 0.92 ? -3 : 0) + Math.random() * 0.6;
    for (const s of this.smoke) { const u = s.userData; u.ph += dt * 0.12; s.position.y = 30 + Math.sin(u.ph) * 4; s.position.x = u.x + Math.sin(u.ph * 0.7) * 6; s.material.opacity = 0.28 + Math.sin(u.ph * 1.3) * 0.06; }
    const D = this.dust, p = D.pos; for (let i = 0; i < D.N; i++) { p[i * 3] += D.v[i * 3] * dt; p[i * 3 + 1] += D.v[i * 3 + 1] * dt; p[i * 3 + 2] += D.v[i * 3 + 2] * dt; if (p[i * 3 + 1] > 8 || p[i * 3] > 14) { p[i * 3] = -12 + Math.random() * 4; p[i * 3 + 1] = 0; } }
    this.dustPts.geometry.attributes.position.needsUpdate = true;
    this.sky.follow(this.camera.position, this._f || (this._f = new THREE.Vector3(0, 0, -10)), dt);
  }

  pointer(nx, ny) { this.px = nx; this.py = ny; }
  drag(dx) { this.spin += dx * 0.012; this.spinV = dx * 0.9; }
}

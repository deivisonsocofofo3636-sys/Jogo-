// Cenário 3D do menu: rua de uma cidade abandonada ao entardecer, com o personagem principal em primeiro plano.
import * as THREE from 'three';
import { Layer, addBuilding, addCar, addCrate, addLamp } from './lbuilder.js';
import { textures, FACADE_DEFS } from './textures.js';
import { Sky } from './sky.js';
import { Character } from './character.js';
import { CHARACTERS } from './config.js';
import { SAVE } from './storage.js';
import { buildChute } from './vehicles3d.js';
import { mulberry32, lerp } from './util.js';

const NOCOL = { addBox() {}, addCircle() {} };
const WALLS = ['#a79d8c', '#8f6c58', '#8b949a', '#b0a58a', '#7d8878', '#9a7a66'];

export class MenuScene {
  constructor(look) {
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 400);
    this.sky = new Sky(this.scene, null, Math.PI); this.sky.setTime(0.93);
    this.scene.fog.near = 25; this.scene.fog.far = 250; this.scene.fog.color.set('#c98a63'); this.sky.sun.castShadow = false; this.sky.hemi.intensity = 0.8;
    this.t = 0; this.back = 0; this.backOn = false; this.spin = 0; this.spinV = 0; this.frame = { x: 1.9, y: 0, z: 1.0, cx: 0.5, cy: 1.25, cz: 5.4, lx: -0.9, ly: 0.95, lz: -7 }; this.target = { ...this.frame }; this.cur = { ...this.frame };
    this.build(); this.buildStage(); this.setLook(look); this.ready = true; this.idleT = 7;
    const key = new THREE.DirectionalLight(0xffd2a8, 1.1); key.position.set(-4, 4, 6); this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x8fb4ff, 0.55); fill.position.set(5, 2, 3); this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0xff9a3c, 1.5); rim.position.set(3.5, 3, -5); this.scene.add(rim);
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

  // palco sob o personagem: plataforma, anéis de luz, feixe e brilho no chão
  buildStage() {
    const T = textures(), g = (this.stage = new THREE.Group());
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.24, 0.09, 40), new THREE.MeshLambertMaterial({ color: 0x1b1d22 })); base.position.y = 0.045; g.add(base);
    const top = new THREE.Mesh(new THREE.CircleGeometry(1.1, 40), new THREE.MeshBasicMaterial({ color: 0x2a1d12 })); top.rotation.x = -Math.PI / 2; top.position.y = 0.092; g.add(top);
    this.ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.024, 8, 72), new THREE.MeshBasicMaterial({ color: 0xffa23a })); this.ring1.rotation.x = Math.PI / 2; this.ring1.position.y = 0.1; g.add(this.ring1);
    const N = 28, ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.012, 0.16), new THREE.MeshBasicMaterial({ color: 0xffd36e }), N), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; e.set(0, -a, 0); q.setFromEuler(e); m4.compose(new THREE.Vector3(Math.cos(a) * 1.34, 0.02, Math.sin(a) * 1.34), q, new THREE.Vector3(1, 1, 1)); ticks.setMatrixAt(i, m4); }
    this.ticks = ticks; g.add(ticks);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), new THREE.MeshBasicMaterial({ map: T.glow, color: 0xff8a2a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.03; g.add(glow);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.7, 6.5, 28, 1, true), new THREE.MeshBasicMaterial({ color: 0xffb066, transparent: true, opacity: 0.075, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); beam.position.y = 3.3; g.add(beam); this.beam = beam;
    this.flash = new THREE.Mesh(new THREE.TorusGeometry(1, 0.045, 8, 56), new THREE.MeshBasicMaterial({ color: 0xffd08a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); this.flash.rotation.x = Math.PI / 2; this.flash.position.y = 0.12; this.flash.visible = false; g.add(this.flash);
    this.scene.add(g); this.flashT = 0; this.popT = 1;
  }
  // animação ao trocar personagem/roupa e ao comprar/equipar
  pop() { this.popT = 0.0001; this.flashT = 0.0001; this.spinV += 20; }
  celebrate(big) { this.popT = 0.0001; this.flashT = 0.0001; if (big) this.spinV += 12; }

  setLook(look) {
    const changed = this.ready && this.look && (this.look.char !== look.char || this.look.outfit !== look.outfit || this.look.pack !== look.pack || this.look.wskin !== look.wskin);
    this.look = { ...look };
    if (this.char) this.scene.remove(this.char.root);
    this.char = new Character(look.char, look.outfit, { pack: look.pack, wskin: look.wskin }); this.char.setWeapon('aurora'); this.char.update(0.016, { mode: 'idle', speed: 0, relaxed: true });
    this.scene.add(this.char.root); this.showChute(this.look.showChute);
    if (changed) this.pop();
  }

  showChute(idx) {
    if (this.chute) { this.char.root.remove(this.chute); this.chute = null; }
    if (idx == null) return;
    this.chute = buildChute(idx); this.chute.position.y = 1.83 - 0.3; this.char.root.add(this.chute); this.char.setWeapon(null);
  }
  hideChute() { this.showChute(null); this.char.setWeapon('aurora'); }

  frameFor(mode) {
    const f = { menu: { x: 1.9, z: 1.0, cx: 0.5, cy: 1.2, cz: 5.9, lx: -0.9, ly: 0.6, lz: -7 },
      chute: { x: 1.1, z: 0.0, cx: 0.6, cy: 2.3, cz: 6.6, lx: 0.5, ly: 2.2, lz: 0 },
      custom: { x: 1.9, z: 1.0, cx: 0.9, cy: 1.3, cz: 5.2, lx: 0.2, ly: 0.7, lz: 0 },
      shop: { x: 1.7, z: 1.0, cx: 0.8, cy: 1.3, cz: 5.2, lx: 0.2, ly: 0.7, lz: 0 } }[mode] || null;
    this.frameMode = mode; if (f) this.target = { ...this.target, ...f, y: 0 };
  }

  // sorteia uma animação de espera: a do personagem (mais vezes) ou um emote equipado
  idlePick() { const sig = (CHARACTERS[this.look.char] || {}).anim || 'wave', pool = [sig, sig, ...SAVE.emoteSlots]; return pool[Math.floor(Math.random() * pool.length)]; }
  setZone(l, r, W) { this.zone = (r - l >= 90 && W > 0) ? ((l + r) / 2 / W) * 2 - 1 : null; }
  // mostra o personagem de costas (para ver a mochila) ou de frente
  showBack(on) { this.backOn = !!on; }
  playEmote(id) { this.emote = id; this.emoteT = 0; }
  update(dt) {
    this.t += dt; const c = this.cur, g = this.target, k = Math.min(1, dt * 3.2);
    for (const key of Object.keys(g)) c[key] = lerp(c[key], g[key], k);
    this.spinV *= Math.pow(0.04, dt); this.spin += this.spinV * dt;
    const sway = Math.sin(this.t * 0.35) * 0.18, bob = Math.sin(this.t * 0.7) * 0.025;
    this.camera.position.set(c.cx + sway + (this.px || 0) * 0.25, c.cy + bob + (this.py || 0) * 0.12, c.cz); this.camera.lookAt(c.lx + sway * 0.6, c.ly, c.lz);
    // pulo e escala ao trocar de personagem/roupa
    let sc = 1, hop = 0; if (this.popT < 1) { this.popT = Math.min(1, this.popT + dt / 0.6); const x = this.popT - 1, k = 1 + 2.4 * x * x * x + 1.4 * x * x; sc = 0.8 + 0.2 * k; hop = Math.sin(this.popT * Math.PI) * 0.14; }
    // centraliza o personagem na área livre entre a lista e a placa (this.zone = centro em coordenadas -1..1)
    let zo = 0; if (this.zone != null) { this.camera.updateMatrixWorld(); const P = (this._pz || (this._pz = new THREE.Vector3())).set(c.x, 1, c.z), M = this.camera.matrixWorldInverse, depth = -P.clone().applyMatrix4(M).z; P.project(this.camera); zo = (this.zone - P.x) * Math.tan(this.camera.fov * Math.PI / 360) * this.camera.aspect * depth; }
    this.zoff = (this.zoff || 0) + (zo - (this.zoff || 0)) * Math.min(1, dt * 5); const me = this.camera.matrixWorld.elements, zx = me[0] * this.zoff, zz = me[2] * this.zoff;
    this.char.root.scale.setScalar(sc); this.char.root.position.set(c.x + zx, hop, c.z + zz); this.back += ((this.backOn ? 3.3 : 0) - this.back) * Math.min(1, dt * 4.5); this.char.root.rotation.y = Math.PI - 0.55 + this.spin + this.back;
    this.stage.position.set(c.x + zx, 0, c.z + zz); this.stage.visible = this.frameMode !== 'chute'; this.ring1.material.opacity = 0.8 + Math.sin(this.t * 2.4) * 0.2; this.ticks.rotation.y = this.t * 0.35; this.beam.material.opacity = 0.065 + Math.sin(this.t * 1.3) * 0.015;
    if (this.flashT > 0) { this.flashT += dt / 0.75; if (this.flashT >= 1) { this.flashT = 0; this.flash.visible = false; } else { this.flash.visible = true; const f = this.flashT; this.flash.scale.setScalar(0.9 + f * 2.2); this.flash.material.opacity = (1 - f) * 0.9; } }
    // animação de espera: de tempos em tempos o personagem acena, comemora ou faz pose
    this.idleT -= dt; if (this.idleT <= 0) { this.idleT = 9 + Math.random() * 7; if (!this.emote && this.frameMode === 'menu' && Math.abs(this.spinV) < 0.5 && !this.look.showChute) this.playEmote(this.idlePick()); }
    if (this.emote) { this.emoteT += dt; if (this.emoteT > 4.2) this.emote = null; }
    this.char.update(dt, { mode: 'idle', speed: 0, relaxed: !this.look.showChute, emote: this.emote, emoteT: this.emoteT });
    this.char.root.position.set(c.x + zx, hop, c.z + zz); // a animação zera a posição: recoloca o personagem sobre o palco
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

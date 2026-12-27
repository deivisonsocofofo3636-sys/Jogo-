// Efeitos: partículas (impacto, fumaça, sangue), traçantes de tiro e luz de disparo.
import * as THREE from 'three';
import { textures } from './textures.js';

const MAXP = 440;
const COLORS = new Map(); // cores das partículas reaproveitadas (sem lixo de memória a cada tiro)
const PV = `attribute float aSize; attribute vec4 aColor; varying vec4 vC; uniform float uScale;
void main(){ vC = aColor; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aSize * uScale / max(0.5, -mv.z); gl_Position = projectionMatrix * mv; }`;
const PF = `varying vec4 vC; uniform sampler2D uMap; void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vC.rgb, vC.a * t.a); if(gl_FragColor.a < 0.01) discard; }`;

export class FX {
  constructor(scene) {
    this.scene = scene;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAXP * 3); this.size = new Float32Array(MAXP); this.col = new Float32Array(MAXP * 4);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1)); geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4));
    this.mat = new THREE.ShaderMaterial({ vertexShader: PV, fragmentShader: PF, transparent: true, depthWrite: false, uniforms: { uMap: { value: textures().glow }, uScale: { value: 600 } } });
    this.points = new THREE.Points(geo, this.mat); this.points.frustumCulled = false; scene.add(this.points);
    this.p = Array.from({ length: MAXP }, () => ({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, g: 0, s0: 1, s1: 1, r: 1, gc: 1, b: 1, a: 1, x: 0, y: 0, z: 0 }));
    this.next = 0;
    // traçantes
    this.tracers = [];
    const tg = new THREE.BoxGeometry(1, 1, 1); tg.translate(0, 0, 0.5); // o +Z do Mesh aponta para o alvo (lookAt): o traço sai da boca da arma para a frente
    this.tMat = new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.8, depthWrite: false, fog: false });
    for (let i = 0; i < 28; i++) { const m = new THREE.Mesh(tg, this.tMat); m.visible = false; m.frustumCulled = false; scene.add(m); this.tracers.push({ m, life: 0, max: 0.08 }); }
    this.tn = 0;
    // luz de disparo (única, sempre presente = sem recompilar shaders)
    this.flash = new THREE.PointLight(0xffc070, 0, 18, 2); scene.add(this.flash); this.flashT = 0;
    this.live = 0; this.initRings(); // anéis criados já no carregamento: o shader compila antes da primeira explosão
  }

  setScale(h) { this.mat.uniforms.uScale.value = h * 0.9; }

  burst(x, y, z, o) {
    const n = Math.max(1, Math.round((o.n || 6) * (this.density || 1)));
    for (let i = 0; i < n; i++) {
      const p = this.p[this.next]; this.next = (this.next + 1) % MAXP;
      const sp = (o.speed || 3) * (0.3 + Math.random() * 0.9);
      const dx = (o.dir ? o.dir.x : 0) + (Math.random() - 0.5) * (o.spread == null ? 1.5 : o.spread);
      const dy = (o.dir ? o.dir.y : 0) + (Math.random() - 0.3) * (o.spread == null ? 1.5 : o.spread) + (o.up || 0);
      const dz = (o.dir ? o.dir.z : 0) + (Math.random() - 0.5) * (o.spread == null ? 1.5 : o.spread);
      p.x = x; p.y = y; p.z = z; p.vx = dx * sp; p.vy = dy * sp; p.vz = dz * sp; p.g = o.g == null ? 6 : o.g;
      p.life = p.max = (o.life || 0.5) * (0.6 + Math.random() * 0.7); p.s0 = o.s0 || 0.3; p.s1 = o.s1 || 0.1;
      let c = o.color instanceof THREE.Color ? o.color : COLORS.get(o.color || 0xffffff); if (!c) COLORS.set(o.color || 0xffffff, (c = new THREE.Color(o.color || 0xffffff)));
      p.r = c.r; p.gc = c.g; p.b = c.b; p.a = o.a == null ? 0.9 : o.a;
    }
  }

  impact(x, y, z, nx, ny, nz, kind) {
    const dir = { x: nx, y: ny, z: nz };
    if (kind === 'blood') this.burst(x, y, z, { n: 7, dir, speed: 2.5, life: 0.45, s0: 0.35, s1: 0.1, color: 0xb01818, g: 7, a: 0.95 });
    else if (kind === 'ice') { this.burst(x, y, z, { n: 8, dir, speed: 4.2, life: 0.5, s0: 0.22, s1: 0.05, color: 0xcff6ff, g: 8, a: 1 }); this.burst(x, y, z, { n: 3, dir, speed: 1, life: 0.4, s0: 0.4, s1: 0.9, color: 0x9fe8ff, g: -0.2, a: 0.4 }); }
    else if (kind === 'metal') { this.burst(x, y, z, { n: 5, dir, speed: 5, life: 0.25, s0: 0.2, s1: 0.04, color: 0xffd36a, g: 9 }); this.burst(x, y, z, { n: 3, dir, speed: 1, life: 0.6, s0: 0.5, s1: 1.1, color: 0x9a9a9a, g: -0.3, a: 0.45 }); }
    else this.burst(x, y, z, { n: 6, dir, speed: 2.6, life: 0.6, s0: 0.45, s1: 1.0, color: kind === 'dirt' ? 0x8a7650 : 0xa8a49a, g: 0.5, a: 0.55 });
  }

  tracer(a, b, color) {
    const t = this.tracers[this.tn]; this.tn = (this.tn + 1) % this.tracers.length;
    const len = a.distanceTo(b);
    // espessura proporcional à distância da câmera: o traço fica fino na tela, mesmo passando perto dela
    const dc = this.cam ? this.cam.position.distanceTo(a) : 20, th = Math.min(0.06, Math.max(0.008, dc * 0.0028));
    t.m.position.copy(a); t.m.lookAt(b); t.m.scale.set(th, th, Math.min(len, 9)); t.m.visible = true; t.life = 0.07; t.from = a.clone(); t.to = b.clone(); t.len = len;
  }

  dust(x, y, z, color, n = 3, sc = 1) { this.burst(x, y + 0.08, z, { n, speed: 0.9 * sc, spread: 1.8, up: 0.25, life: 0.55 * sc, s0: 0.2 * sc, s1: 0.75 * sc, color, g: -0.25, a: 0.42 }); }
  splash(x, y, z, sc = 1) { this.burst(x, y + 0.05, z, { n: 6, speed: 2.4 * sc, spread: 1.2, up: 1.1, life: 0.45, s0: 0.16 * sc, s1: 0.05, color: 0xe4f7ff, g: 9, a: 0.9 }); this.burst(x, y + 0.05, z, { n: 1, speed: 0.2, spread: 0.3, life: 0.6, s0: 0.5 * sc, s1: 1.4 * sc, color: 0xbfe8ff, g: 0, a: 0.35 }); }
  casing(x, y, z, rx, rz) { this.burst(x, y, z, { n: 1, dir: { x: rx, y: 0.55, z: rz }, speed: 2.6, spread: 0.25, life: 0.55, s0: 0.075, s1: 0.06, color: 0xffcf4a, g: 11, a: 1 }); }
  death(x, y, z) { this.burst(x, y + 0.9, z, { n: 14, speed: 2.2, spread: 2, up: 1.3, life: 0.9, s0: 0.28, s1: 0.05, color: 0xffc14d, g: -1.2, a: 1 }); this.burst(x, y + 0.7, z, { n: 8, speed: 1, spread: 1.4, up: 0.9, life: 1.1, s0: 0.6, s1: 1.5, color: 0xf1f4f8, g: -0.6, a: 0.45 }); }

  explosion(x, y, z) {
    this.shock(x, y, z);
    this.burst(x, y + 0.4, z, { n: 16, speed: 9, spread: 2.2, life: 0.45, s0: 1.3, s1: 2.8, color: 0xffa030, g: -1, a: 1 });
    this.burst(x, y + 0.6, z, { n: 14, speed: 5, spread: 2, up: 0.8, life: 1.4, s0: 1.6, s1: 4.6, color: 0x575c62, g: -0.6, a: 0.65 });
    this.burst(x, y + 0.3, z, { n: 12, speed: 11, spread: 2.4, up: 0.6, life: 0.7, s0: 0.5, s1: 0.2, color: 0x8a7650, g: 12, a: 0.9 });
    this.flash.position.set(x, y + 1.2, z); this.flash.intensity = 40; this.flashT = 0.14;
  }

  initRings() { const g = new THREE.RingGeometry(0.82, 1, 36); g.rotateX(-Math.PI / 2); this.rings = [0, 1, 2].map(() => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })); m.visible = false; this.scene.add(m); return { m, t: 1 }; }); this.rn = 0; }

  // anel de onda de choque no chão
  shock(x, y, z) {
    const r = this.rings[this.rn]; this.rn = (this.rn + 1) % this.rings.length; r.t = 0; r.m.position.set(x, y + 0.12, z); r.m.visible = true;
  }

  muzzle(pos, big) { this.flash.position.copy(pos); this.flash.intensity = big ? 14 : 9; this.flashT = 0.05; this.burst(pos.x, pos.y, pos.z, { n: 2, speed: 1, spread: 0.5, life: 0.35, s0: 0.25, s1: 0.8, color: 0xcccccc, g: -0.2, a: 0.35 }); }

  update(dt) {
    let live = 0;
    for (let i = 0; i < MAXP; i++) {
      const p = this.p[i];
      if (p.life > 0) { live++;
        p.life -= dt; const k = 1 - Math.max(0, p.life) / p.max;
        p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx *= 0.97; p.vz *= 0.97;
        this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
        this.size[i] = p.s0 + (p.s1 - p.s0) * k;
        this.col[i * 4] = p.r; this.col[i * 4 + 1] = p.gc; this.col[i * 4 + 2] = p.b; this.col[i * 4 + 3] = p.a * (1 - k);
      } else { this.size[i] = 0; this.col[i * 4 + 3] = 0; }
    }
    // sem partículas vivas não há o que reenviar à GPU
    if (live || this.live) { const g = this.points.geometry; g.attributes.position.needsUpdate = g.attributes.aSize.needsUpdate = g.attributes.aColor.needsUpdate = true; }
    this.live = live; this.points.visible = live > 0;
    if (this.rings) for (const r of this.rings) if (r.m.visible) { r.t += dt / 0.42; if (r.t >= 1) { r.m.visible = false; continue; } const s = 0.6 + r.t * 7.5; r.m.scale.set(s, 1, s); r.m.material.opacity = (1 - r.t) * 0.75; }
    for (const t of this.tracers) if (t.life > 0) { t.life -= dt; if (t.life <= 0) t.m.visible = false; }
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.flash.intensity = 0; }
  }
}

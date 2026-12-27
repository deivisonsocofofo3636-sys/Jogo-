// Céu, iluminação dinâmica (hora do dia), neblina e nuvens.
import * as THREE from 'three';
import { textures } from './textures.js';
import { lerp, clamp } from './util.js';

const VERT = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }`;
const FRAG = `varying vec3 vDir; uniform vec3 uTop, uHorizon, uGround, uSun, uSunDir;
void main(){
  float h = vDir.y;
  vec3 c = mix(uHorizon, uTop, pow(clamp(h,0.0,1.0), 0.55));
  c = mix(c, uGround, smoothstep(0.0,-0.25,h));
  float s = max(dot(normalize(vDir), uSunDir), 0.0);
  c += uSun * (pow(s, 600.0) * 2.5 + pow(s, 24.0) * 0.28 + pow(s, 5.0) * 0.12);
  gl_FragColor = vec4(c, 1.0);
}`;

const GRAY_TOP = new THREE.Color('#6d7986'), GRAY_HOR = new THREE.Color('#b6bec7'), GRAY_FOG = new THREE.Color('#adb6bf');

// Pontos-chave: t=0 tarde clara → t=1 pôr do sol
const KEYS = [
  { sunEl: 58, sun: '#fff1d0', sunI: 2.5, top: '#2373e8', hor: '#9fd6ff', hemiS: '#a6d0ff', hemiG: '#8fa24e', hemiI: 1.4, fog: '#a4d3fa' },
  { sunEl: 34, sun: '#ffd8a0', sunI: 2.4, top: '#3a6ed6', hor: '#ffd2a0', hemiS: '#a8c4f4', hemiG: '#9a8248', hemiI: 1.25, fog: '#f4d0a4' },
  { sunEl: 12, sun: '#ff8a3c', sunI: 2.1, top: '#4a3cb0', hor: '#ff9658', hemiS: '#a094e0', hemiG: '#80584a', hemiI: 1.1, fog: '#f4945c' },
  // noite (t de 1 a 2): a "luz do sol" vira luar azulado
  { sunEl: 32, sun: '#86a0ff', sunI: 0.6, top: '#050a1e', hor: '#18244e', hemiS: '#4a5ea0', hemiG: '#1d2540', hemiI: 0.72, fog: '#0d1632' },
];

export class Sky {
  constructor(scene, renderer, az = 0.9) {
    this.scene = scene;
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) } },
    }));
    this.dome.frustumCulled = false; this.dome.renderOrder = 1000; // depois do cenário: só pinta os pixels que sobraram (celular agradece) this.dome.scale.setScalar(2500);
    scene.add(this.dome);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2); this.sun.position.set(50, 80, 30); scene.add(this.sun, this.sun.target);
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera; sc.left = sc.bottom = -70; sc.right = sc.top = 70; sc.near = 1; sc.far = 400;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.6;
    scene.fog = new THREE.Fog(0xbcd5ea, 60, 900);
    this.sunDir = new THREE.Vector3();
    this.clouds = [];
    this.az = az; this.t = -1; this.dim = 1; this.gray = 0;
    // estrelas (só aparecem à noite)
    const sp = [], N = 420; for (let i = 0; i < N; i++) { const y = 0.06 + Math.random() * 0.94, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - y * y); sp.push(Math.cos(a) * r, y, Math.sin(a) * r); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.stars.frustumCulled = false; this.stars.renderOrder = -9; this.stars.scale.setScalar(2300); this.stars.visible = false; scene.add(this.stars);
    this.setTime(0);
  }

  // clima: escurece e acinzenta o céu/iluminação
  setWeather(w) { this.dim = w.dim; this.gray = w.gray; const t = this.t; this.t = -1; this.setTime(t < 0 ? 0 : t); }

  setShadows(size) {
    const on = size > 0;
    if (this.sun.castShadow !== on) { this.sun.castShadow = on; }
    const ext = size >= 2048 ? 50 : 60, cam = this.sun.shadow.camera; // área menor = sombra mais nítida
    if (on && cam.right !== ext) { cam.left = cam.bottom = -ext; cam.right = cam.top = ext; cam.updateProjectionMatrix(); }
    if (on && this.sun.shadow.mapSize.x !== size) { this.sun.shadow.mapSize.set(size, size); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } }
  }

  addClouds(n, spread) {
    const tex = textures().cloud;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.5 + Math.random() * 0.3, depthWrite: false, fog: false }));
      m.position.set((Math.random() - 0.5) * spread, 320 + Math.random() * 260, (Math.random() - 0.5) * spread);
      const s = 220 + Math.random() * 320; m.scale.set(s, s * 0.5, 1);
      this.scene.add(m); this.clouds.push(m);
    }
  }

  setTime(t) {
    t = clamp(t, 0, 2);
    if (Math.abs(t - this.t) < 0.002) return;
    this.t = t;
    // 0..1 = tarde → pôr do sol (2 trechos); 1..2 = pôr do sol → noite
    const f = t <= 1 ? t * 2 : 2 + (t - 1), i = Math.min(2, Math.floor(f)), k = f - i, a = KEYS[i], b = KEYS[i + 1];
    const nd = clamp(f - 2, 0, 1), dk = 1 - 0.9 * nd; this.night = nd;
    this.stars.visible = nd > 0.25; this.stars.material.opacity = clamp((nd - 0.25) * 1.6, 0, 1) * (1 - this.gray * 0.8);
    const mix = (x, y) => new THREE.Color(x).lerp(new THREE.Color(y), k);
    const el = lerp(a.sunEl, b.sunEl, k) * Math.PI / 180, az = this.az;
    this.sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
    const gr = this.gray, dim = this.dim;
    this.sun.color.copy(mix(a.sun, b.sun)); this.sun.intensity = lerp(a.sunI, b.sunI, k) * dim;
    this.hemi.color.copy(mix(a.hemiS, b.hemiS)); this.hemi.groundColor.copy(mix(a.hemiG, b.hemiG)); this.hemi.intensity = lerp(a.hemiI, b.hemiI, k) * (1 - (1 - dim) * 0.45);
    const u = this.dome.material.uniforms;
    const gT = GRAY_TOP.clone().multiplyScalar(dk), gH = GRAY_HOR.clone().multiplyScalar(dk), gF = GRAY_FOG.clone().multiplyScalar(dk);
    u.uTop.value.copy(mix(a.top, b.top)).lerp(gT, gr); u.uHorizon.value.copy(mix(a.hor, b.hor)).lerp(gH, gr); u.uGround.value.copy(mix(a.hor, b.hor)).lerp(gH, gr).multiplyScalar(0.55);
    u.uSun.value.copy(mix(a.sun, b.sun)).multiplyScalar(1 - gr); u.uSunDir.value.copy(this.sunDir);
    this.scene.fog.color.copy(mix(a.fog, b.fog)).lerp(gF, gr);
    this.sunColor = this.sun.color;
  }

  // Mantém sol/sombras e domo centrados na câmera/jogador.
  follow(camPos, focus, dt) {
    this.dome.position.copy(camPos); this.stars.position.copy(camPos);
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(this.sunDir, 160);
    if (this.sun.castShadow) { // estabiliza sombras (snap a texels)
      const sz = this.sun.shadow.mapSize.x, w = (this.sun.shadow.camera.right * 2) / sz;
      this.sun.target.position.x = Math.round(this.sun.target.position.x / w) * w;
      this.sun.target.position.z = Math.round(this.sun.target.position.z / w) * w;
      this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 160);
    }
    for (const c of this.clouds) {
      c.position.x += dt * 3.5;
      if (c.position.x - camPos.x > 1800) c.position.x -= 3600;
      if (c.position.z - camPos.z > 1800) c.position.z -= 3600; if (c.position.z - camPos.z < -1800) c.position.z += 3600;
    }
  }
}

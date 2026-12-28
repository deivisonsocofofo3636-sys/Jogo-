// O dragão de três cabeças: malha com esqueleto e as animações do próprio modelo (parado, andar, voar, decolar,
// morder, rugir), mais ajustes feitos por código (mirar o fogo, golpe de cauda, curvas e queda).
// Medidas em unidades do modelo; quem usa multiplica pela escala.
import * as THREE from 'three';
import { DRAGON as D, DRAGON_BIN } from './dragondata.js';
import { clamp, TAU } from './util.js';

const FPS = 30, J = D.joints.length, WALK_SPEED = 2.0, GROUND_Y = -0.35;
const CLIP_T = { bite: 0.8, roar: 0.8, jump: 1.4 }; // ritmo mais lento dá peso de gigante
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

let shared = null;
function load() {
  if (shared) return shared;
  const raw = atob(DRAGON_BIN), bytes = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const view = (T, [off, n]) => new T(bytes.buffer, off, n);
  const clips = {};
  for (const [name, c] of Object.entries(D.clips)) {
    clips[name] = {
      n: c.n, dur: c.dur, w: c.w ? view(Uint8Array, c.w) : null,
      r: c.r.map(([j, a]) => { const s = view(Int16Array, a), f = new Float32Array(s.length); for (let i = 0; i < s.length; i++) f[i] = s[i] / 32767; return [j, f]; }),
      p: c.p.map(([j, a]) => [j, view(Float32Array, a)]),
    };
  }
  const restQ = new Float32Array(J * 4), restP = new Float32Array(J * 3);
  D.joints.forEach(([, , t, r], i) => { restP.set(t, i * 3); restQ.set(r, i * 4); });
  const tex = (url, color) => { const t = new THREE.Texture(), img = new Image(); img.onload = () => { t.image = img; t.needsUpdate = true; }; img.src = url; t.flipY = false; if (color) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  shared = { view, clips, restQ, restP, map: tex(D.map, true), nmap: tex(D.nmap, false) };
  return shared;
}

function geometry(S) {
  const g = new THREE.BufferGeometry(), v = S.view, n = D.nv;
  const pos = v(Int16Array, D.pos), P = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) P[i] = pos[i] / D.q;
  const nor = v(Int8Array, D.nor), N = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) N[i] = nor[i] / 127;
  const uv = v(Uint16Array, D.uv), U = new Float32Array(n * 2); for (let i = 0; i < n * 2; i++) U[i] = D.uv0 + uv[i] * D.uvs;
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(v(Uint8Array, D.ji), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(v(Uint8Array, D.jw), 4, true));
  g.setIndex(new THREE.BufferAttribute(v(Uint16Array, D.idx), 1));
  g.morphAttributes.position = []; g.morphAttributes.normal = []; g.morphTargetsRelative = true; // correção das asas dobradas
  for (const m of D.morph) {
    const ids = v(Uint16Array, m.ids), dp = v(Int16Array, m.dp), dn = v(Int8Array, m.dn), a = new Float32Array(n * 3), b = new Float32Array(n * 3);
    ids.forEach((id, k) => { for (let c = 0; c < 3; c++) { a[id * 3 + c] = dp[k * 3 + c] / 32767; b[id * 3 + c] = dn[k * 3 + c] / 64; } });
    g.morphAttributes.position.push(new THREE.BufferAttribute(a, 3)); g.morphAttributes.normal.push(new THREE.BufferAttribute(b, 3));
  }
  return g;
}

// pose = rotação e posição de cada osso + pesos das correções
const newPose = () => ({ q: new Float32Array(J * 4), p: new Float32Array(J * 3), w: [0, 0] });
function sample(S, name, time, out, loop) {
  const c = S.clips[name]; out.q.set(S.restQ); out.p.set(S.restP);
  let f = (loop ? ((time % c.dur) + c.dur) % c.dur : clamp(time, 0, c.dur)) * FPS; f = clamp(f, 0, c.n - 1);
  const i = Math.floor(f), k = Math.min(c.n - 1, i + 1), u = f - i;
  for (const [j, a] of c.r) {
    const o = j * 4;
    if (a.length === 4) { out.q[o] = a[0]; out.q[o + 1] = a[1]; out.q[o + 2] = a[2]; out.q[o + 3] = a[3]; continue; }
    const x = i * 4, y = k * 4, s = a[x] * a[y] + a[x + 1] * a[y + 1] + a[x + 2] * a[y + 2] + a[x + 3] * a[y + 3] < 0 ? -u : u;
    for (let n = 0; n < 4; n++) out.q[o + n] = a[x + n] * (1 - u) + a[y + n] * s;
  }
  for (const [j, a] of c.p) { const x = a.length === 3 ? 0 : i * 3, y = a.length === 3 ? 0 : k * 3; for (let n = 0; n < 3; n++) out.p[j * 3 + n] = a[x + n] * (1 - u) + a[y + n] * u; }
  if (c.w) { out.w[0] = (c.w[i * 2] * (1 - u) + c.w[k * 2] * u) / 255; out.w[1] = (c.w[i * 2 + 1] * (1 - u) + c.w[k * 2 + 1] * u) / 255; } else out.w[0] = out.w[1] = 0;
  return out;
}
function blend(a, b, t) {
  if (t <= 0) return a;
  const Q = a.q, R = b.q;
  for (let o = 0; o < J * 4; o += 4) {
    const s = Q[o] * R[o] + Q[o + 1] * R[o + 1] + Q[o + 2] * R[o + 2] + Q[o + 3] * R[o + 3] < 0 ? -t : t;
    Q[o] = Q[o] * (1 - t) + R[o] * s; Q[o + 1] = Q[o + 1] * (1 - t) + R[o + 1] * s; Q[o + 2] = Q[o + 2] * (1 - t) + R[o + 2] * s; Q[o + 3] = Q[o + 3] * (1 - t) + R[o + 3] * s;
  }
  for (let i = 0; i < J * 3; i++) a.p[i] += (b.p[i] - a.p[i]) * t;
  a.w[0] += (b.w[0] - a.w[0]) * t; a.w[1] += (b.w[1] - a.w[1]) * t;
  return a;
}

const _q = new THREE.Quaternion(), _v = new THREE.Vector3();

export class DragonModel {
  constructor() {
    const S = (this.S = load());
    this.root = new THREE.Group(); this.pose = new THREE.Group(); this.root.add(this.pose);
    const arm = new THREE.Group(); arm.rotation.y = Math.PI; this.pose.add(arm); // o modelo olha para +Z; o jogo, para -Z
    this.bones = D.joints.map(([name, , t, r]) => { const b = new THREE.Bone(); b.name = name; b.position.fromArray(t); b.quaternion.fromArray(r); return b; });
    D.joints.forEach(([, par], i) => (par >= 0 ? this.bones[par] : arm).add(this.bones[i]));
    const ibm = S.view(Float32Array, D.ibm), inverses = this.bones.map((_, i) => new THREE.Matrix4().fromArray(ibm, i * 16));
    this.mat = new THREE.MeshLambertMaterial({ map: S.map, normalMap: S.nmap, normalScale: new THREE.Vector2(1, -1), side: THREE.DoubleSide });
    this.mat.color.setRGB(2, 1.85, 1.7);
    this.mesh = new THREE.SkinnedMesh(geometry(S), this.mat); this.mesh.frustumCulled = false; arm.add(this.mesh);
    this.mesh.bind(new THREE.Skeleton(this.bones, inverses), new THREE.Matrix4()); this.mesh.updateMorphTargets();

    // eixos do modelo vistos por cada osso (para os ajustes por código)
    const world = [], at = (i) => world[i] || (world[i] = (D.joints[i][1] >= 0 ? at(D.joints[i][1]).clone() : new THREE.Quaternion()).multiply(new THREE.Quaternion().fromArray(D.joints[i][3])));
    this.axis = D.joints.map((_, i) => { const inv = at(i).clone().invert(); return [new THREE.Vector3(1, 0, 0).applyQuaternion(inv), new THREE.Vector3(0, 1, 0).applyQuaternion(inv), new THREE.Vector3(0, 0, 1).applyQuaternion(inv)]; });
    const idx = (n) => D.joints.findIndex((j) => j[0] === n), range = (p, a, b, sfx) => Array.from({ length: b - a + 1 }, (_, k) => idx(p + String(a + k).padStart(2, '0') + sfx));
    const HEADS = { C: '', L: '_c0', R: '_c1' };
    this.necks = {}; this.jaws = []; this.sockets = {}; this.heads = {};
    for (const [k, s] of Object.entries(HEADS)) { this.necks[k] = range('neck_', 1, 5, s); this.jaws.push(idx('jaw' + s)); this.sockets[k] = this.bones[idx('breath_socket' + s)]; this.heads[k] = this.bones[idx('head' + s)]; }
    this.tails = ['', '_c2', '_c3'].map((s) => range('tail_', 1, 10, s));
    this.wings = [idx('upperarm_L'), idx('upperarm_R')];
    this.toes = [this.bones[idx('toe_L')], this.bones[idx('toe_R')]];
    this.rootBone = idx('root');

    this.a = newPose(); this.b = newPose(); this.time = 0; this.phase = 0; this.fly = 0; this.airW = 0; this.moveW = 0; this.one = null; this.oneW = 0; this.oneT = 0;
  }

  mouth(k, out) { return this.sockets[k].getWorldPosition(out); }
  headPos(k, out) { return this.heads[k].getWorldPosition(out); }
  foot(i, out) { return this.toes[i].getWorldPosition(out); }

  turnBone(i, axis, angle) { this.bones[i].quaternion.multiply(_q.setFromAxisAngle(this.axis[i][axis], angle)); }

  // st: speed (unidades do modelo/s), turn (rad/s), air 0|1, vy, act, at, fire 0..1, aimYaw, aimPitch, dead (segundos)
  // devolve os pés que acabaram de tocar o chão
  animate(dt, st) {
    const S = this.S, dead = st.dead || 0, fire = st.fire || 0, speed = st.speed || 0, turn = st.turn || 0, act = st.act;
    this.time += dt * (dead ? Math.max(0, 1 - dead) : 1);
    this.airW += ((st.air ? 1 : 0) - this.airW) * Math.min(1, dt * 2.5);
    const moving = !st.air && (speed > 0.05 || Math.abs(turn) > 0.25);
    this.moveW += ((moving ? 1 : 0) - this.moveW) * Math.min(1, dt * 3);
    // passada no mesmo ritmo do deslocamento, para os pés não escorregarem
    const before = this.phase, dur = S.clips.walk_loop.dur;
    if (moving) this.phase = (this.phase + (dt * Math.max(speed / WALK_SPEED, Math.abs(turn) * 0.25)) / dur) % 1;
    const steps = [];
    if (moving && this.moveW > 0.5) { if (this.phase < before) steps.push(0); if (before < 0.5 && this.phase >= 0.5) steps.push(1); }

    const A = sample(S, 'idle_loop', this.time * 0.6, this.a, true);
    if (this.moveW > 0.01) blend(A, sample(S, 'walk_loop', this.phase * dur, this.b, true), ease(this.moveW));
    if (this.airW > 0.01) { this.fly += dt * (st.vy > 5 ? 0.45 : st.vy < -5 ? 0.2 : 0.32); blend(A, sample(S, 'fly_loop', this.fly, this.b, true), ease(this.airW)); }

    // golpes com animação própria
    let one = null, t = 0, w = 0;
    if (act === 'bite' || act === 'roar') { one = act; t = st.at * CLIP_T[act]; const d = S.clips[act].dur; w = ease(t / 0.2) * ease((d - t) / 0.3); }
    else if (act === 'jump') { one = 'takeoff'; t = st.at * CLIP_T.jump; w = ease(t / 0.3); }
    else if (act === 'land') { one = 'takeoff'; t = 0.62; w = Math.sin(clamp(st.at / 0.9, 0, 1) * Math.PI) * 0.9; }
    if (one) { this.one = one; this.oneT = t; this.oneW = w; } else { this.oneW = Math.max(0, this.oneW - dt * 2.5); if (this.one === 'takeoff') this.oneT += dt; }
    if (this.one && this.oneW > 0.01 && !dead) {
      const B = sample(S, this.one, this.oneT, this.b, false), o = this.rootBone * 3;
      if (this.one === 'takeoff') B.p[o + 1] = Math.min(B.p[o + 1], GROUND_Y); // quem sobe é o jogo, não a animação
      blend(A, B, this.oneW);
    }

    this.bones.forEach((b, i) => { b.quaternion.fromArray(A.q, i * 4).normalize(); b.position.fromArray(A.p, i * 3); });

    // --- ajustes por código ---
    const roaring = act === 'roar' ? 1 : 0;
    const yaw = clamp(st.aimYaw || 0, -0.9, 0.9) * fire, pitch = clamp(st.aimPitch || 0, -0.9, 0.6) * fire, bend = clamp(turn, -1.5, 1.5) * 0.06;
    for (const [k, neck] of Object.entries(this.necks)) {
      const sway = k === 'C' ? 0 : (k === 'L' ? 1 : -1) * Math.sin(this.time * 0.8 + (k === 'L' ? 0 : 2)) * 0.03 * (1 - fire);
      for (const i of neck) { this.turnBone(i, 1, yaw / 5 + bend + sway); this.turnBone(i, 0, -pitch / 5 + (dead ? 0.1 * ease(dead / 2) : 0)); }
    }
    const gape = Math.max(fire * 0.5, dead ? 0.3 : 0, roaring * 0.15);
    if (gape > 0.01) for (const i of this.jaws) this.turnBone(i, 0, gape);
    const spin = act === 'tail' ? ease((st.at - 0.35) / 1.15) : 0, swing = act === 'tail' ? Math.sin(clamp(st.at / 1.8, 0, 1) * Math.PI) : 0;
    this.tails.forEach((tail, t2) => tail.forEach((i, k) => this.turnBone(i, 1, -bend * 0.8 + swing * 0.07 + Math.sin(this.time * 1.1 - k * 0.5 + t2 * 2) * 0.012 * (dead ? 0 : 1))));
    if (dead) this.wings.forEach((i, k) => this.turnBone(i, 2, (k ? -1 : 1) * 0.35 * ease(dead / 1.5)));

    this.mesh.morphTargetInfluences[0] = A.w[0]; this.mesh.morphTargetInfluences[1] = A.w[1];
    const fall = dead ? ease((dead - 0.2) / 1.8) : 0;
    this.pose.rotation.set(0, spin * TAU, fall * fall * 1.3); this.pose.position.y = fall * 0.55;
    return steps;
  }

  dispose() { this.root.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.skeleton.dispose(); this.mat.dispose(); }
}

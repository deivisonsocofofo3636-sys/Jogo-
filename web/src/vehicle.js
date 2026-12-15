// Veículos dirigíveis: física arcade, colisão com o mundo, atropelamento e entrada/saída.
import * as THREE from 'three';
import { buildVehicle, VEHICLE_TYPES } from './vehicles3d.js';
import { clamp, lerp } from './util.js';

const _n = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = { x: 0, z: 0 };

export class Vehicle {
  constructor(scene, kind, x, z, yaw, world) {
    this.kind = kind; this.T = VEHICLE_TYPES[kind]; this.world = world;
    const colors = this.T.colors; this.mesh = buildVehicle(kind, colors[Math.floor(Math.random() * colors.length)]); scene.add(this.mesh);
    this.pos = new THREE.Vector3(x, world.height(x, z), z); this.yaw = yaw; this.speed = 0; this.steer = 0; this.driver = null; this.pitch = 0; this.roll = 0; this.hitCd = 0; this.wheelRot = 0; this.crash = 0;
    this.sync();
  }

  get forward() { return _n.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }

  sync() {
    const h = this.world.height.bind(this.world), fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw), L = this.T.halfL * 0.8, W = this.T.halfW * 0.8;
    const hf = h(this.pos.x + fx * L, this.pos.z + fz * L), hb = h(this.pos.x - fx * L, this.pos.z - fz * L), hl = h(this.pos.x - rx * W, this.pos.z - rz * W), hr = h(this.pos.x + rx * W, this.pos.z + rz * W);
    const tp = Math.atan2(hf - hb, L * 2), tr = Math.atan2(hr - hl, W * 2);
    this.pitch = lerp(this.pitch, tp, 0.25); const lean = this.T.lean ? -this.steer * clamp(Math.abs(this.speed) / 18, 0, 1) * 0.5 : 0; this.roll = lerp(this.roll, tr + lean, 0.25);
    this.pos.y = lerp(this.pos.y, (hf + hb + hl + hr) / 4, 0.5);
    this.mesh.position.copy(this.pos); _e.set(this.pitch, this.yaw, this.roll, 'YXZ'); this.mesh.quaternion.setFromEuler(_e);
    for (const w of this.mesh.userData.wheels) { w.w.rotation.x = this.wheelRot; w.piv.rotation.y = w.front ? -this.steer * 0.45 : 0; }
  }

  // throttle -1..1, steer -1..1 (direita positivo)
  update(dt, throttle, steer, brake, match) {
    const T = this.T;
    if (this.driver) {
      if (throttle > 0) this.speed += (this.speed < 0 ? T.acc * 2.2 : T.acc * (1 - Math.max(0, this.speed) / T.max)) * throttle * dt;
      else if (throttle < 0) this.speed += (this.speed > 0 ? -T.acc * 2.4 : -T.acc * 0.5) * -throttle * dt;
      else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 4 * dt);
      if (brake) this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 22 * dt);
    } else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 8 * dt);
    this.speed = clamp(this.speed, -T.max * 0.3, T.max);
    this.steer = lerp(this.steer, steer, Math.min(1, dt * 8));
    const grip = clamp(Math.abs(this.speed) / 5, 0, 1);
    this.yaw -= this.steer * T.turn * grip * (this.speed >= 0 ? 1 : -1) * dt * (brake ? 1.4 : 1);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), ox = this.pos.x, oz = this.pos.z;
    let nx = ox + fx * this.speed * dt, nz = oz + fz * this.speed * dt;
    const hNew = this.world.height(nx, nz);
    if (hNew < -0.5 || this.world.terrain.slope(nx, nz) > 1.15) { this.speed *= -0.25; nx = ox; nz = oz; }
    // colisão: 3 círculos ao longo do comprimento
    let pushed = 0;
    for (const off of (T.offs || [-1.2, 0, 1.4])) {
      _p.x = nx + fx * off; _p.z = nz + fz * off;
      const bx = _p.x, bz = _p.z; this.world.col.resolve(_p, T.rad || 1.0, this.pos.y, 1.6);
      const dx = _p.x - bx, dz = _p.z - bz; pushed += Math.hypot(dx, dz); nx += dx; nz += dz;
    }
    if (pushed > 0.04) { if (Math.abs(this.speed) > 7 && this.hitCd <= 0 && this.driver) { this.crash = Math.abs(this.speed); this.hitCd = 0.5; } this.speed *= 0.5; }
    this.hitCd -= dt;
    this.pos.x = nx; this.pos.z = nz; this.wheelRot -= this.speed * dt / this.T.wheelR;
    this.sync();
    // atropelamento
    if (Math.abs(this.speed) > 5 && match) for (const a of match.actors) {
      if (!a.alive || a === this.driver || (a.state !== 'ground')) continue;
      if (Math.hypot(a.pos.x - this.pos.x, a.pos.z - this.pos.z) < 1.9 && Math.abs(a.pos.y - this.pos.y) < 2) { a.hurt(match, Math.abs(this.speed) * 5, this.driver, false, 'atropelamento'); a.vel.x += fx * this.speed * 0.4; a.vel.z += fz * this.speed * 0.4; }
    }
  }

  seatWorld(out) { out.copy(this.mesh.userData.seat).applyQuaternion(this.mesh.quaternion).add(this.pos); return out; }
  exitPos(out) { const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw); return out.set(this.pos.x - rx * 2.3, this.pos.y, this.pos.z - rz * 2.3); }
}

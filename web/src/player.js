// Controle do jogador por estado (avião, queda, paraquedas, solo, veículo) e câmera em terceira pessoa.
import * as THREE from 'three';
import { iconKey } from './icons.js';
import { Input } from './input.js';
import { SAVE } from './storage.js';
import { stepGround, stepAir, openChute, land, SPEED } from './movement.js';
import { shoot, rayActors } from './combat.js';
import { tryPickup, useful } from './loot.js';
import { WEAPONS, EMOTE_SLOTS } from './config.js';
import { CRATE_NAME } from './crates.js';
import { save } from './storage.js';
import { VEHICLE_TYPES } from './vehicles3d.js';
import { Audio } from './audio.js';
import { clamp, lerp } from './util.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const KICK = { pistol: 0.012, smg: 0.006, rifle: 0.009, shotgun: 0.05, sniper: 0.075, revolver: 0.032, dmr: 0.04, lmg: 0.0075 };

export class PlayerController {
  constructor(m) {
    this.m = m; this.camYaw = m.plane.yaw; this.camPitch = 0; this.kickAcc = 0; this.fov = 70; this.prevFire = false; this.view = 'in'; this.killer = null;
    this.prompt = null; this.onTarget = false; this.scanT = 0; this.near = null; this.nearVeh = null; this.autoT = 0; this.lastLook = 0; this.scoped = false; this.deadSpin = 0; this.shake = 0; this.cabinYaw = 0; this.cabinPitch = 0;
  }

  kick(d) { const k = KICK[d.snd] || 0.01; this.kickAcc += k; this.camPitch += k; this.camYaw += (Math.random() - 0.5) * k * 0.7; }

  look(dt) {
    const L = Input.consumeLook(); this.L = L; if (L.x || L.y) this.lastLook = this.m.time;
    const zoom = this.scoped ? this.m.player.zoom : 1, sens = Input.lookScale * Input.sens / (zoom > 1 ? zoom * 0.7 : 1);
    this.camYaw -= L.x * sens; this.camPitch -= L.y * sens * (SAVE.settings.invertY ? -1 : 1);
    this.camPitch = clamp(this.camPitch, -1.3, 1.15);
    if (this.kickAcc > 0) { const r = Math.min(this.kickAcc, dt * 0.22); this.kickAcc -= r; this.camPitch -= r * 0.8; }
  }

  update(dt) {
    const m = this.m, p = m.player; Input.vehicleMode = p.state === 'vehicle'; this.wheel = Input.takeWheel();
    if (!p.alive) { this.deadSpin += dt; const sp = m.spectate; if (sp && sp.alive) { const d = Math.atan2(Math.sin(sp.yaw - this.camYaw), Math.cos(sp.yaw - this.camYaw)); this.camYaw += d * Math.min(1, dt * 1.5); this.camPitch += (-0.2 - this.camPitch) * Math.min(1, dt * 2); } else this.camYaw += dt * 0.25; Input.consumeLook(); return; }
    if (p.morph || p.dragon) { Input.vehicleMode = false; this.onTarget = false; this.prompt = null; Input.setRunLock(Input.runLock && !p.morph); Audio.wind(0); m.dragon.control(dt); return; }
    this.look(dt); if (p.state !== 'ground') { this.onTarget = false; Input.setRunLock(false); }
    if (p.state === 'plane') this.planeCtl(dt); else if (p.state === 'fall' || p.state === 'chute') this.airCtl(dt);
    else if (p.state === 'ground') this.groundCtl(dt); else if (p.state === 'vehicle') this.vehCtl(dt); else if (p.state === 'mount') m.war.playerMount();
    if (p.state !== 'mount') Audio.wind(p.state === 'fall' ? clamp(-p.vel.y / 60, 0, 1) : p.state === 'chute' ? 0.12 : 0);
  }

  planeCtl() {
    const m = this.m;
    if (Input.pressed('planeJump') || Input.pressed('jump') || Input.pressed('chute')) m.exitPlane(m.player);
    if (Input.pressed('view')) this.view = this.view === 'in' ? 'out' : 'in';
  }

  airCtl(dt) {
    const m = this.m, p = m.player, my = Input.my, mx = Input.mx;
    const fx = -Math.sin(this.camYaw), fz = -Math.cos(this.camYaw), rx = Math.cos(this.camYaw), rz = -Math.sin(this.camYaw);
    const dx = fx * my + rx * mx, dz = fz * my + rz * mx, len = Math.hypot(dx, dz) || 1, k = Math.min(1, len);
    const agl = stepAir(m, p, dx / len * k, dz / len * k, Math.max(0, my), Math.max(0, -my), dt);
    if (p.speed > 2) p.yaw = Math.atan2(-p.vel.x, -p.vel.z); else p.yaw = this.camYaw;
    if (p.state === 'fall') {
      if (Input.pressed('chute') || Input.pressed('jump') || Input.pressed('planeJump')) { openChute(p); Audio.play('chute'); m.hud.banner('PARAQUEDAS ABERTO', 'Escolha onde pousar', 1800); m.hud.setMode('chute'); }
      else if (agl < 170) { openChute(p); Audio.play('chute'); m.hud.banner('PARAQUEDAS AUTOMÁTICO', 'Altura de segurança', 1800); m.hud.setMode('chute'); }
    } else if (agl <= 0.15) { land(m, p); m.onPlayerLanded(); }
    if (agl <= 0.15 && p.state === 'fall') { openChute(p); }
  }

  // Há um inimigo sob a mira? Mesmo raio do tiro, 14 vezes por segundo.
  scanTarget(dt) {
    this.scanT -= dt; if (this.scanT > 0) return; this.scanT = 0.07;
    const m = this.m, p = m.player, cam = m.camera, wd = p.wdef;
    if (!wd || p.state !== 'ground') { this.onTarget = false; return; }
    const cp = Math.cos(this.camPitch); _a.set(-Math.sin(this.camYaw) * cp, Math.sin(this.camPitch), -Math.cos(this.camYaw) * cp);
    const sk = (this.camDist || 3) * 0.85, ox = cam.position.x + _a.x * sk, oy = cam.position.y + _a.y * sk, oz = cam.position.z + _a.z * sk;
    const tw = m.world.col.raycast(ox, oy, oz, _a.x, _a.y, _a.z, wd.range);
    this.onTarget = !!rayActors(m, p, ox, oy, oz, _a.x, _a.y, _a.z, Math.min(tw, wd.range)).actor;
  }

  groundCtl(dt) {
    const m = this.m, p = m.player, W = m.world, I = Input, wd = p.wdef; this.scanTarget(dt);
    this.scoped = !!(I.held.scope && p.weapon && wd && p.zoom > 1.4);
    const fx = -Math.sin(this.camYaw), fz = -Math.cos(this.camYaw), rx = Math.cos(this.camYaw), rz = -Math.sin(this.camYaw);
    const mag = p.emote ? 0 : Math.min(1, Math.hypot(I.mx, I.my)), dx = fx * I.my + rx * I.mx, dz = fz * I.my + rz * I.mx, l = Math.hypot(dx, dz) || 1;
    // postura: agachar (alterna), deitar (alterna); pular ou correr levanta. Agachar correndo = deslizar.
    p.slideCd = Math.max(0, p.slideCd - dt); if (p.slideT > 0) { p.slideT -= dt; if (p.slideT <= 0 || !p.onGround) { p.slideT = 0; p.setStance('stand'); } }
    if (I.pressed('crouch')) {
      if (p.slideT > 0) { p.slideT = 0; p.setStance('crouch'); }
      else if (p.speed > 6.6 && p.onGround && !p.crouch && !p.prone && p.slideCd <= 0 && p.energy > 8 && p.useT <= 0 && !p.emote) this.startSlide();
      else p.setStance(p.prone ? 'crouch' : p.crouch ? 'stand' : 'crouch');
    }
    if (I.pressed('prone') && p.onGround) { p.slideT = 0; p.setStance(p.prone ? 'stand' : 'prone'); if (p.prone) this.scoped = false; }
    // emotes: roda (botão/B) e atalhos 6-9; qualquer movimento, tiro ou pulo interrompe
    if (I.pressed('emote')) m.hud.toggleEmotes();
    for (let i = 0; i < EMOTE_SLOTS; i++) if (I.pressed('emote' + i)) this.startEmote(i);
    if (I.pressed('trainReset') && m.logic.reset) m.logic.reset();
    if (p.emote) { p.emoteT += dt; if (Math.hypot(I.mx, I.my) > 0.25 || I.held.fire || I.pressed('jump') || p.emoteT > 4.2 || p.useT > 0) p.emote = null; }
    const sprint = I.sprinting && I.my > 0.25 && p.energy > 5 && !p.crouch && !p.prone && !this.scoped && p.useT <= 0 && !I.held.fire;
    let sp = p.prone ? SPEED.prone : p.crouch ? SPEED.crouch : sprint ? SPEED.sprint : SPEED.run; if (p.boost > 0) sp *= 1.08; if (p.ab.spd) sp *= p.ab.spd; if (p.useT > 0 || this.scoped) sp *= 0.55; if (p.reloadT > 0) sp *= 0.85; if (p.opening) sp *= 0.3;
    const jmp = I.pressed('jump'), sliding = p.slideT > 0, wasLow = (p.crouch || p.prone) && !sliding; if (jmp && (wasLow || sliding)) { p.slideT = 0; p.setStance('stand'); } // pular de agachado/deitado só levanta; do deslize, pula
    let wx = (dx / l) * sp * mag, wz = (dz / l) * sp * mag;
    if (p.slideT > 0) { const v = lerp(SPEED.crouch, SPEED.sprint * 1.18, clamp(p.slideT / 0.7, 0, 1)); wx = p.slideDX * v; wz = p.slideDZ * v; } // deslize: embalo na direção em que corria
    stepGround(m, p, wx, wz, dt, jmp && !wasLow);
    p.yaw = this.camYaw; p.pitch = clamp(this.camPitch, -1.1, 1.0);
    if (I.pressed('slot0')) p.switchTo(0); if (I.pressed('slot1')) p.switchTo(1);
    if (this.wheel) p.switchTo(1 - p.cur); // roda do mouse: alterna entre as duas armas
    if (I.pressed('reload') && p.startReload()) Audio.play('reload');
    if (I.pressed('heal')) { if (p.hp < 50 && p.items.medkit) p.startUse('medkit'); else if (p.items.bandage && p.startUse('bandage')) { /* ok */ } else if (p.items.medkit) p.startUse('medkit'); }
    if (I.pressed('throwNade')) this.throwGrenade();
    if (I.pressed('ice')) this.buildIce();
    if (I.pressed('shoulder')) { this.side = -(this.side || 1); }
    if (p.throwPend && p.throwT <= p.throwDur * 0.3) this.releaseGrenade();
    for (const [act, id] of [['useBandage', 'bandage'], ['useMedkit', 'medkit'], ['useEnergy', 'energy']]) if (I.pressed(act) && !p.startUse(id)) m.hud.toast(p.items[id] ? 'Não é necessário agora' : 'Você não tem este item');
    // disparo
    const d = wd, fire = I.held.fire && p.weapon && p.useT <= 0;
    if (fire && (d.auto || !this.prevFire)) this.fire(dt);
    this.prevFire = I.held.fire;
    // interação
    this.nearVeh = null; for (const v of m.vehicles) if (!v.driver && Math.hypot(v.pos.x - p.pos.x, v.pos.z - p.pos.z) < 3.8) { this.nearVeh = v; break; }
    this.autoT -= dt; const list = m.loot.nearby(p.pos.x, p.pos.z, 2.6, []); let best = null;
    for (const it of list) if (useful(p, it) && (!best || it.d < best.d)) best = it;
    this.near = best;
    if (this.autoT <= 0) { this.autoT = 0.15; for (const it of list) if (it.d < 1.4 && it.kind !== 'weapon' && useful(p, it)) tryPickup(p, it, m.loot, true); else if (it.d < 1.4 && it.kind === 'weapon' && (!p.weapons[0] || !p.weapons[1])) tryPickup(p, it, m.loot, true); }
    const mt = m.war && m.war.active ? m.war.nearMount(p) : null; // torreta ou caça ao alcance
    const C = m.crates; this.nearCrate = !p.opening && C ? C.nearest(p.pos.x, p.pos.z, 2.6, p) : null; const nc = this.nearCrate, op = p.opening;
    this.prompt = op ? { text: `Abrindo ${CRATE_NAME[op.kind]}… ${Math.round((op.prog / op.hold) * 100)}%`, kind: 'crate', color: '#f5c542' } : mt ? { text: mt.kind === 'turret' ? 'Usar a torreta' : 'Pilotar o caça', kind: 'veh' } : this.nearVeh ? { text: 'Dirigir ' + VEHICLE_TYPES[this.nearVeh.kind].name, kind: 'veh' } : nc ? { text: `Abrir ${CRATE_NAME[nc.kind]} (${nc.hold} s)`, kind: 'crate', color: '#f5c542' } : best ? { text: 'Pegar ' + best.name, kind: 'item', color: best.color, ico: iconKey(best) } : null;
    if (I.pressed('interact') || I.pressed('vehicle')) { if (op) { /* já abrindo */ } else if (mt) mt.enter(p); else if (this.nearVeh) { m.enterVehicle(p, this.nearVeh); Audio.play('click'); } else if (nc) C.startOpen(nc, p); else if (best) tryPickup(p, best, m.loot, false); }
  }

  startSlide() {
    const p = this.m.player, l = Math.hypot(p.vel.x, p.vel.z) || 1;
    p.slideT = 0.7; p.slideCd = 1.5; p.energy -= 6; p.slideDX = p.vel.x / l; p.slideDZ = p.vel.z / l; p.setStance('crouch'); Audio.play('land', 0.35);
  }

  startEmote(i) {
    const m = this.m, p = m.player; m.hud.toggleEmotes(false);
    const eid = SAVE.emoteSlots[i]; if (!eid || p.state !== 'ground' || p.useT > 0 || p.opening || p.emote) return false;
    p.emote = eid; p.emoteT = 0; p.reloadT = 0; this.scoped = false; Audio.play('click'); SAVE.stats.emotes = (SAVE.stats.emotes || 0) + 1; save(); m.onAch(); return true;
  }

  throwGrenade() {
    const m = this.m, p = m.player;
    if (p.state !== 'ground' || p.throwPend) return false;
    if (!p.items.grenade) { m.hud.toast('Você não tem granadas'); return false; }
    if (p.nadeCd > 0 || p.useT > 0) return false;
    p.items.grenade--; p.nadeCd = 0.9 + p.throwDur; p.throwT = p.throwDur; p.throwPend = true; p.reloadT = 0; p.recoil = 0; return true;
  }

  buildIce() {
    const m = this.m, p = m.player, err = m.ice.tryBuild(p, this.camYaw);
    if (err) { m.hud.toast(err); return false; }
    this.scoped = false; return true;
  }

  releaseGrenade() { // solta a granada no ponto do arremesso da animação
    const m = this.m, p = m.player; p.throwPend = false; if (p.state !== 'ground' || !p.alive) { p.items.grenade++; return; }
    const yaw = this.camYaw, pt = this.camPitch + 0.3, cp = Math.cos(pt);
    m.grenades.throwFrom(p, p.pos.x - Math.sin(yaw) * 0.5, p.pos.y + (p.prone ? 0.5 : p.crouch ? 1.2 : 1.65), p.pos.z - Math.cos(yaw) * 0.5, -Math.sin(yaw) * cp, Math.sin(pt), -Math.cos(yaw) * cp, 25);
  }

  fire() {
    const m = this.m, p = m.player, cam = m.camera, pitch = this.camPitch, yaw = this.camYaw, cp = Math.cos(pitch);
    _a.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    const skip = this.camDist || 3;
    shoot(m, p, cam.position.x + _a.x * skip * 0.85, cam.position.y + _a.y * skip * 0.85, cam.position.z + _a.z * skip * 0.85, _a.x, _a.y, _a.z, this.scoped ? 0.4 : 1);
  }

  vehCtl(dt) {
    const m = this.m, p = m.player, v = p.vehicle, I = Input;
    v.update(dt, I.my, I.mx, I.held.handbrake, m);
    if (v.crash > 0) { p.hurt(m, v.crash * 0.9, null, false, 'colisão', true); v.crash = 0; }
    p.pos.copy(v.pos); p.speed = Math.abs(v.speed);
    if (m.time - this.lastLook > 1.6 && Math.abs(v.speed) > 3) { const t = v.yaw, d = Math.atan2(Math.sin(t - this.camYaw), Math.cos(t - this.camYaw)); this.camYaw += d * Math.min(1, dt * 2.2); this.camPitch += (-0.18 - this.camPitch) * Math.min(1, dt * 2); }
    Audio.engine(true, Math.abs(v.speed) / v.T.max);
    this.prompt = { text: 'Sair do veículo', kind: 'exit' };
    if (I.pressed('interact') || I.pressed('vehicle')) { Audio.engine(false, 0); m.leaveVehicle(p); }
  }

  updateCamera(dt) {
    const w = this.m.war; if (w && w.ownsCamera) { w.camera(dt); return; }
    const dg = this.m.dragon; if (dg && dg.ownsCamera) { dg.camera(dt, this); return; }
    const m = this.m, p = m.player, cam = m.camera, W = m.world; let fovT = 68;
    cam.rotation.order = 'YXZ';
    if (p.state === 'mount' && p.mount) {
      fovT = p.mount.camera(cam, this); if (cam.near !== 0.3) { cam.near = 0.3; cam.updateProjectionMatrix(); }
    } else if (p.state === 'plane') {
      const P = m.plane.mesh; P.updateMatrixWorld();
      if (this.view === 'in') {
        const sway = Math.sin(m.time * 1.3) * 0.02;
        _a.set(1.15, 1.6, 4.6 + sway); P.localToWorld(_a); cam.position.copy(_a);
        _b.set(-1.8 + this.cabinYaw, 1.25 + this.cabinPitch, 0.4); P.localToWorld(_b); cam.lookAt(_b); fovT = 78;
        const L = this.L || { x: 0, y: 0 }; this.cabinYaw = clamp(this.cabinYaw + L.x * 0.004, -3, 3); this.cabinPitch = clamp(this.cabinPitch - L.y * 0.003, -1.2, 1.2);
      } else {
        _b.copy(m.planePos); const cp = Math.cos(this.camPitch + 0.25); _a.set(Math.sin(this.camYaw) * cp, Math.sin(this.camPitch + 0.25), Math.cos(this.camYaw) * cp).multiplyScalar(48); cam.position.copy(_b).add(_a); cam.lookAt(_b); fovT = 60;
      }
    } else {
      const yaw = this.camYaw, pitch = this.camPitch, cp = Math.cos(pitch);
      _a.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp); // frente
      let dist, pivot = _b;
      if (p.state === 'fall') { pivot.set(p.pos.x, p.pos.y + 0.5, p.pos.z); dist = 7.5; fovT = 72 + clamp(-p.vel.y / 55, 0, 1) * 12; }
      else if (p.state === 'chute') { pivot.set(p.pos.x, p.pos.y + 2.2, p.pos.z); dist = 10; fovT = 68; }
      else if (p.state === 'vehicle') { pivot.set(p.pos.x, p.pos.y + 1.7, p.pos.z); dist = 8.5; fovT = 70 + clamp(Math.abs(p.vehicle.speed) / 30, 0, 1) * 8; }
      else if (!p.alive) { const sp = m.spectate && m.spectate.alive ? m.spectate : null; pivot.set((sp || p).pos.x, (sp || p).pos.y + (sp ? 1.7 : 1.0), (sp || p).pos.z); dist = sp ? 4.8 : 5.5; fovT = 62; }
      else {
        // câmera profissional: altura suave entre posturas, ombro trocável, amortecimento do chão (degraus/pouso) e FOV que abre ao correr
        const rx = Math.cos(yaw), rz = -Math.sin(yaw), hT = p.prone ? 0.8 : p.slideT > 0 ? 1.0 : p.crouch ? 1.15 : 1.55;
        if (this.side == null) { this.side = 1; this.sideS = 1; this.camH = hT; this.sy = p.pos.y; }
        this.camH += (hT - this.camH) * Math.min(1, dt * 9); this.sideS += (this.side - this.sideS) * Math.min(1, dt * 10);
        const gy = p.pos.y; this.sy = Math.abs(this.sy - gy) > 4 ? gy : this.sy + (gy - this.sy) * Math.min(1, dt * (gy > this.sy ? 16 : 11));
        const dip = p.landT > 0 ? p.landV * Math.sin(Math.PI * clamp(1 - p.landT / 0.32, 0, 1)) * 0.16 : 0, cm = SAVE.settings.camDist || 1, spr = clamp((p.speed - 6) / 2.2, 0, 1);
        this.shS = this.shS == null ? 0.62 : this.shS + ((this.scoped ? 0.38 : 0.62) - this.shS) * Math.min(1, dt * 12);
        let sh = this.shS * this.sideS;
        // segue o corpo com um leve atraso (tira o tremido dos passos), sem perder o personagem de vista
        if (this.sx == null || Math.hypot(this.sx - p.pos.x, this.sz - p.pos.z) > 3) { this.sx = p.pos.x; this.sz = p.pos.z; }
        this.sx += (p.pos.x - this.sx) * Math.min(1, dt * 24); this.sz += (p.pos.z - this.sz) * Math.min(1, dt * 24);
        const hy = this.sy + this.camH - dip, ss = sh < 0 ? -1 : 1, ts = W.col.raycast(this.sx, hy, this.sz, rx * ss, 0, rz * ss, Math.abs(sh) + 0.25);
        if (ts < Math.abs(sh) + 0.24) sh = ss * Math.max(0, ts - 0.25); // parede ao lado: o ombro encosta, sem atravessar
        pivot.set(this.sx + rx * sh, hy, this.sz + rz * sh);
        // dentro de casa a câmera chega mais perto e abre um pouco o ângulo
        const hit = W.indoor(p.pos.x, p.pos.z), ind = !!hit && p.pos.y < hit.b.gy + 3; this.indoors = ind;
        dist = this.scoped ? (ind ? 1.1 : 1.4) : ind ? 2.35 * cm : (p.prone ? 2.7 : p.crouch ? 3.1 : 3.7) * cm * (1 + spr * 0.08);
        fovT = this.scoped ? 68 / p.zoom : (ind ? 72 : 66) + clamp((p.speed - 4.6) / 3.6, 0, 1) * 6 - dip * 6;
      }
      // parede atrás: aproxima na hora; ao liberar (ou mirar), a distância muda suavemente, sem "pulos"
      const ind = this.indoors && p.state === 'ground';
      const want = dist, t = W.col.raycast(pivot.x, pivot.y, pivot.z, -_a.x, -_a.y, -_a.z, want), hit = t < want - 1e-3, lim = hit ? (ind ? Math.max(0.05, t - 0.22) : Math.max(0.45, t - 0.3)) : want;
      const near = ind ? 0.12 : 0.3; if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); }
      if (this.distS == null || (hit && lim < this.distS)) this.distS = lim; else this.distS += (lim - this.distS) * Math.min(1, dt * 10);
      dist = this.camDist = this.distS; // o tiro parte da distância real da câmera
      cam.position.set(pivot.x - _a.x * dist, pivot.y - _a.y * dist, pivot.z - _a.z * dist);
      const gh = W.height(cam.position.x, cam.position.z) + 0.3; if (cam.position.y < gh) cam.position.y = gh;
      cam.rotation.set(pitch, yaw, 0);
      if (p.state === 'ground' && p.alive) { p.char.root.visible = dist > 0.75; }
    }
    if (this.shake > 0) { cam.rotation.x += (Math.random() - 0.5) * 0.05 * this.shake; cam.rotation.y += (Math.random() - 0.5) * 0.05 * this.shake; this.shake = Math.max(0, this.shake - dt * 1.6); }
    if (Math.abs(cam.fov - fovT) > 0.05) { cam.fov += (fovT - cam.fov) * Math.min(1, dt * 7); cam.updateProjectionMatrix(); }
  }
}
export { WEAPONS };

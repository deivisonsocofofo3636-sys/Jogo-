// Ator = jogador ou bot: estado, inventário, vida, armadura e dano.
import * as THREE from 'three';
import { WEAPONS, AMMO, ARMOR, CONSUMABLES, ZONE_PHASES, ABILITIES, ATTACH } from './config.js';
import { Character } from './character.js';
import { buildChute } from './vehicles3d.js';
import { clamp } from './util.js';

export class Actor {
  constructor(id, name, isPlayer, ci, oi, chute, opts = {}) {
    this.id = id; this.name = name; this.isPlayer = isPlayer; this.isBot = !isPlayer;
    this.ci = ci; this.oi = oi; this.chuteIdx = chute; this.team = id; this.ab = ABILITIES[ci] || {}; this.isDummy = false; this.isZombie = false; this.emote = null; this.emoteT = 0; this.reloadDur = 1;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.pitch = 0; this.vy = 0;
    this.state = 'plane'; this.alive = true; this.onGround = true;
    this.hp = 100; this.energy = 100; this.vest = 0; this.vestDur = 0; this.helmet = 0;
    this.weapons = [null, null]; this.cur = 0;
    this.ammo = { light: 0, medium: 0, shell: 0, heavy: 0 };
    this.items = { bandage: 0, medkit: 0, energy: 0, grenade: 0, ice: 0 }; this.iceCd = 0; this.icesBuilt = 0; this.nadeCd = 0; this.nadeKills = 0;
    this.kills = 0; this.shots = 0; this.hits = 0; this.heads = 0; this.dmgDealt = 0; this.placement = 0; this.deathT = 0;
    this.crouch = false; this.prone = false; this.sprint = false; this.swapT = 0; this.swapDur = 0.42; this.swapFrom = null; this.jumpT = 9; this.landT = 0; this.landV = 0; this.throwT = 0; this.throwDur = 0.55; this.slideT = 0; this.slideCd = 0; this.slideDX = 0; this.slideDZ = 0; this.throwPend = null; this.buildDur = 0.5; this.reloadDur = 1; this.buildT = 0; this.moveAng = 0; this.reloadT = 0; this.fireCd = 0; this.useT = 0; this.useItem = null; this.recoil = 0;
    this.speed = 0; this.boost = 0; this.vehicle = null; this.lastHit = null; this.lastHitT = -99; this.flash = 0;
    this.char = new Character(ci, oi, isPlayer ? opts : { ...opts, lo: true }); this.char.root.userData.actor = this;
    this.chute = buildChute(chute); this.chute.visible = false; this.chuteK = 0;
    this.root = new THREE.Group(); this.root.add(this.char.root, this.chute);
    this.lootedAt = 0; this.stepT = 0;
  }

  get weapon() { return this.weapons[this.cur]; }
  get wdef() { const w = this.weapons[this.cur]; return w ? WEAPONS[w.id] : null; }
  get eyeY() { return this.pos.y + (this.prone ? 0.5 : this.crouch ? 1.15 : 1.58); }
  get height() { return this.prone ? 0.62 : this.crouch ? 1.3 : 1.8; }
  get headY() { return this.prone ? 0.46 : this.crouch ? 1.28 : 1.6; }
  setStance(st) { this.crouch = st === 'crouch'; this.prone = st === 'prone'; } // 'stand' | 'crouch' | 'prone'

  syncVisual() { this.char.setWeapon(this.weapon ? this.weapon.id : null); this.char.setArmor(this.vest, this.helmet); }

  magCap(w = this.weapon) { if (!w) return 0; const d = WEAPONS[w.id]; return Math.round(d.mag * (w.att && w.att.mag ? 1.5 : 1)); }
  get zoom() { const d = this.wdef; if (!d) return 1; return this.weapon.att && this.weapon.att.sight ? Math.max(d.zoom, 2) : d.zoom; }
  // acessórios: encaixa na arma da mão (ou na outra) se servir e ainda não tiver
  canAttach(id) { return this.weapons.some((w) => w && ATTACH[id].ok(WEAPONS[w.id]) && !(w.att && w.att[id])); }
  attach(id) {
    const order = [this.weapons[this.cur], this.weapons[1 - this.cur]];
    for (const w of order) if (w && ATTACH[id].ok(WEAPONS[w.id]) && !(w.att && w.att[id])) { w.att = { ...(w.att || {}), [id]: true }; return true; }
    return false;
  }
  attachList(w) { return w && w.att ? Object.keys(w.att).filter((k) => w.att[k]) : []; }

  giveWeapon(id, mag = null) {
    const slot = this.weapons[0] ? (this.weapons[1] ? -1 : 1) : 0;
    if (slot < 0) return -1;
    this.weapons[slot] = { id, mag: mag == null ? WEAPONS[id].mag : mag, att: {} };
    if (!this.weapons[this.cur]) this.cur = slot;
    this.syncVisual(); return slot;
  }
  swapWeapon(slot, id) { // troca a arma do slot por outra; devolve a antiga
    const old = this.weapons[slot]; this.weapons[slot] = { id, mag: WEAPONS[id].mag, att: {} }; this.cur = slot; this.reloadT = 0; this.syncVisual(); return old;
  }
  switchTo(i) { if (i !== this.cur && this.weapons[i]) { this.swapFrom = this.weapon ? this.weapon.id : null; this.cur = i; this.reloadT = 0; this.fireCd = Math.max(this.fireCd, 0.4); this.swapT = this.swapDur; this.syncVisual(); return true; } return false; }

  addAmmo(type, n) { const a = AMMO[type], room = a.max - this.ammo[type]; const t = Math.min(room, n); this.ammo[type] += t; return t; }
  addItem(id, n) { const c = CONSUMABLES[id], t = Math.min(c.max - this.items[id], n); this.items[id] += t; return t; }
  setVest(l) { this.vest = l; this.vestDur = l ? ARMOR.vest[l].dur : 0; this.syncVisual(); }
  setHelmet(l) { this.helmet = l; this.syncVisual(); }

  startReload() {
    const w = this.weapon; if (!w || this.reloadT > 0) return false;
    const d = WEAPONS[w.id]; if (w.mag >= this.magCap(w) || this.ammo[d.ammo] <= 0) return false;
    this.reloadT = this.reloadDur = d.reload * (this.ab.reload || 1); return true;
  }
  finishReload() {
    const w = this.weapon; if (!w) return; const d = WEAPONS[w.id];
    const need = this.magCap(w) - w.mag, take = Math.min(need, this.ammo[d.ammo]); w.mag += take; this.ammo[d.ammo] -= take;
  }

  startUse(id) {
    const c = CONSUMABLES[id]; if (!c || this.items[id] <= 0 || this.useT > 0) return false;
    if (id !== 'energy' && this.hp >= c.cap) return false;
    if (id === 'energy' && this.energy >= 100) return false;
    this.useItem = id; this.useT = id === 'energy' ? c.time : c.time * (this.ab.heal || 1); this.reloadT = 0; return true;
  }
  finishUse() {
    const id = this.useItem, c = CONSUMABLES[id]; if (!id) return;
    this.items[id]--; if (id === 'energy') { this.energy = 100; this.boost = 15; } else this.hp = Math.min(c.cap, this.hp + c.heal);
    this.useItem = null; this.useT = 0;
  }
  cancelUse() { this.useItem = null; this.useT = 0; }

  // Retorna dano efetivamente aplicado. src = ator atacante ou null (zona/queda)
  hurt(match, dmg, src, head, weaponName, trueDmg = false) {
    if (!this.alive || this.morph) return 0; // durante a transformação o jogador não leva dano
    const war = match.war;
    if (war && war.active) {
      if (war.busy || this.safeT > 0) return 0; // partida pausada (ou acabou de ejetar)
      if (this.dragon) return war.bossHurt(this, dmg, src, weaponName); // vida própria do chefe
      if (this.mount) return this.mount.hurt(match, this, dmg, src, weaponName); // a torreta ou o caça seguram o dano
    }
    if (this.dragon) { dmg *= trueDmg ? 0.3 : 0.08; trueDmg = true; head = false; } // couro do dragão
    if (this.isDummy) { this.hp = 100; this.flash = 0.15; match.onDamage(this, src, dmg, head); if (match.logic && match.logic.dummyHit) match.logic.dummyHit(this, dmg, head, src); return dmg; }
    if (!trueDmg) {
      if (this.ab.armor) dmg *= this.ab.armor;
      if (head && this.helmet) dmg *= 1 - ARMOR.helmet[this.helmet].red;
      if (this.vest) {
        const abs = Math.min(dmg * ARMOR.vest[this.vest].abs, this.vestDur); this.vestDur -= abs; dmg -= abs;
        if (this.vestDur <= 0.01) this.setVest(0);
      }
    }
    this.hp -= dmg; this.flash = 0.15;
    if (this.useT > 0 && !trueDmg) this.cancelUse();
    if (src) { this.lastHit = src; this.lastHitT = match.time; }
    match.onDamage(this, src, dmg, head);
    if (this.hp <= 0 && this.isPlayer && match.mode.revive) { this.hp = 100; this.energy = 100; if (this.vehicle) match.leaveVehicle(this); match.hud.banner('REVIVIDO', 'Sem risco neste modo', 1800); return dmg; }
    if (this.hp <= 0) { this.hp = 0; match.kill(this, src, weaponName || (src ? 'arma' : 'zona')); }
    return dmg;
  }
}

export function zoneDamage(phaseIdx) { return ZONE_PHASES[Math.min(phaseIdx, ZONE_PHASES.length - 1)].dmg; }
export { clamp };

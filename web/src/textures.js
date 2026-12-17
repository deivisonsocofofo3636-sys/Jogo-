// Texturas procedurais (canvas) — sem arquivos externos, tudo funciona offline.
import * as THREE from 'three';
import { mulberry32 } from './util.js';
import { ART } from './arte.js';

function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function finish(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}

function speckle(g, w, h, n, rnd, alpha = 0.07) {
  for (let i = 0; i < n; i++) {
    const v = rnd() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${alpha * rnd()})`;
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3);
  }
}

// Fachadas coloridas: cada variante tem a cor da parede já "assada". 2 colunas x 2 andares por repetição (7 m x 6,8 m).
export const FACADE_DEFS = [
  { id: 'rosa',    base: '#ff9482', base2: '#f27a68', band: '#fff3e6', frame: '#ffffff', glass: ['#b6e0ff', '#4f8fd0'], style: 'shutter', shutter: '#16a394', seed: 101 },
  { id: 'amarelo', base: '#ffd445', base2: '#f7bd25', band: '#d9602f', frame: '#ffffff', glass: ['#c4e6ff', '#5a95d6'], style: 'arch',    shutter: '#1b8a4a', seed: 102 },
  { id: 'azul',    base: '#45c8e0', base2: '#2fb0d2', band: '#ffffff', frame: '#f3fbff', glass: ['#d4f0ff', '#3c7cc4'], style: 'balcony', seed: 103 },
  { id: 'menta',   base: '#8ee6b6', base2: '#6fd79d', band: '#fff1cf', frame: '#ffffff', glass: ['#bfe7ff', '#4f8fd0'], style: 'flower',  seed: 104 },
  { id: 'grafite', base: '#4a5d80', base2: '#35476b', band: '#e8eef7', frame: '#1f2a40', glass: ['#9fe3ff', '#2f7fcc'], style: 'curtain', seed: 105 },
  { id: 'tijolo',  base: '#e0693f', base2: '#cf5530', band: '#ffffff', frame: '#ffffff', glass: ['#9fd0f5', '#2e5c98'], style: 'brick',   seed: 106 },
  { id: 'lilas',   base: '#b79cff', base2: '#a085f5', band: '#ffffff', frame: '#ffffff', glass: ['#cfe8ff', '#5b8fd6'], style: 'shutter', shutter: '#ffcf2e', seed: 107 },
  { id: 'terra',   base: '#ffa24a', base2: '#f28a2a', band: '#fff3df', frame: '#ffffff', glass: ['#cdeaff', '#4a86cc'], style: 'arch',    shutter: '#2b6fd6', seed: 108 },
];

function archPath(g, x, y, w, h, arch) {
  g.beginPath();
  if (arch) { g.moveTo(x, y + h); g.lineTo(x, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w, y + h); } else g.rect(x, y, w, h);
  g.closePath();
}

function glassPane(g, x, y, w, h, v, rnd, arch) {
  const lit = rnd() < 0.16, gr = g.createLinearGradient(x, y, x, y + h);
  gr.addColorStop(0, lit ? '#ffe7a0' : v.glass[0]); gr.addColorStop(1, lit ? '#ffb347' : v.glass[1]);
  g.fillStyle = gr; archPath(g, x, y, w, h, arch); g.fill();
  g.save(); archPath(g, x, y, w, h, arch); g.clip();
  g.fillStyle = 'rgba(255,255,255,0.28)'; g.beginPath(); g.moveTo(x - 4, y + h); g.lineTo(x + w * 0.55, y); g.lineTo(x + w * 0.85, y); g.lineTo(x + w * 0.3, y + h); g.fill();
  if (!lit && rnd() < 0.35) { g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(x, y, w, h * (0.25 + rnd() * 0.3)); }
  g.restore();
}

function frameWin(g, x, y, w, h, v, arch) {
  g.strokeStyle = v.frame; g.lineWidth = 4; archPath(g, x, y, w, h, arch); g.stroke();
  g.fillStyle = v.frame; g.fillRect(x + w / 2 - 1.5, y + (arch ? w / 2 : 0), 3, h - (arch ? w / 2 : 0)); g.fillRect(x, y + h * 0.5, w, 3); g.fillRect(x - 5, y + h, w + 10, 5);
  g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x - 5, y + h + 5, w + 10, 3);
}

function shutterPair(g, x, y, w, h, v) {
  for (const sx of [x - w * 0.5 - 3, x + w + 3]) {
    g.fillStyle = v.shutter; g.fillRect(sx, y, w * 0.5, h);
    g.fillStyle = 'rgba(0,0,0,0.2)'; for (let k = 0; k < h - 6; k += 7) g.fillRect(sx, y + 4 + k, w * 0.5, 2);
    g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(sx, y, 2, h);
  }
}

function facadeTex(v) {
  const rnd = mulberry32(v.seed), c = cv(256, 256), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, v.base); gr.addColorStop(1, v.base2);
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  if (v.style === 'brick') { // tijolos aparentes com juntas claras
    for (let row = 0; row < 32; row++) for (let k = -1; k < 17; k++) {
      const bx = k * 16 + (row % 2 ? 8 : 0), by = row * 8, sh = (rnd() - 0.5) * 26;
      g.fillStyle = `rgb(${Math.max(0, Math.min(255, 224 + sh))},${Math.max(0, Math.min(255, 105 + sh * 0.6))},${Math.max(0, Math.min(255, 63 + sh * 0.4))})`; g.fillRect(bx + 1, by + 1, 14, 6);
    }
    g.fillStyle = 'rgba(255,230,205,0.35)'; for (let row = 0; row < 32; row++) g.fillRect(0, row * 8, 256, 1);
  }
  speckle(g, 256, 256, 900, rnd, 0.05);
  const dirt = g.createLinearGradient(0, 200, 0, 256); dirt.addColorStop(0, 'rgba(0,0,0,0)'); dirt.addColorStop(1, 'rgba(60,40,20,0.12)'); g.fillStyle = dirt; g.fillRect(0, 200, 256, 56);
  if (v.style === 'curtain') {
    for (let cy = 0; cy < 2; cy++) {
      const oy = cy * 128, y = oy + 18, h = 84;
      g.fillStyle = '#26324c'; g.fillRect(0, oy + 102, 256, 26);
      for (let k = 0; k < 8; k++) glassPane(g, 6 + k * 30.5, y, 29, h, v, rnd, false);
      g.fillStyle = v.frame; for (let k = 0; k <= 8; k++) g.fillRect(4 + k * 30.5, y - 2, 3, h + 4); g.fillRect(4, y - 2, 248, 3); g.fillRect(4, y + h - 1, 248, 3);
    }
  } else {
    for (let cy = 0; cy < 2; cy++) for (let cx = 0; cx < 2; cx++) {
      const ox = cx * 128, oy = cy * 128;
      if (v.style === 'shutter' || v.style === 'arch') {
        const arch = v.style === 'arch', w = 40, h = 74, x = ox + 44, y = oy + 22;
        shutterPair(g, x, y, w, h, v); glassPane(g, x, y, w, h, v, rnd, arch); frameWin(g, x, y, w, h, v, arch);
      } else if (v.style === 'flower') {
        const w = 54, h = 66, x = ox + 37, y = oy + 18;
        glassPane(g, x, y, w, h, v, rnd, false); frameWin(g, x, y, w, h, v, false);
        g.fillStyle = '#7a4a2a'; g.fillRect(x - 6, y + h + 9, w + 12, 11);
        for (let k = 0; k < 9; k++) { g.fillStyle = k % 3 === 0 ? '#ff3d5a' : k % 3 === 1 ? '#ff8fb1' : '#ffd23a'; g.beginPath(); g.arc(x - 2 + k * 7.4, y + h + 7, 4.2, 0, 6.3); g.fill(); g.fillStyle = '#2e9a3a'; g.fillRect(x - 3 + k * 7.4, y + h + 9, 3, 4); }
      } else if (v.style === 'balcony') {
        const w = 40, h = 78, x = ox + 44, y = oy + 14;
        glassPane(g, x, y, w, h, v, rnd, false); frameWin(g, x, y, w, h - 8, v, false);
        g.fillStyle = v.band; g.fillRect(ox + 20, y + 62, 88, 7); g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(ox + 20, y + 69, 88, 3);
        g.fillStyle = '#26324c'; for (let k = 0; k < 15; k++) g.fillRect(ox + 23 + k * 6, y + 46, 2, 16); g.fillRect(ox + 20, y + 44, 88, 3);
        if (rnd() < 0.5) { g.fillStyle = '#2f9a3c'; g.beginPath(); g.arc(ox + 30, y + 40, 8, 0, 6.3); g.fill(); g.fillStyle = '#7a4a2a'; g.fillRect(ox + 24, y + 46, 12, 8); }
      } else { // brick
        const w = 46, h = 72, x = ox + 41, y = oy + 22;
        glassPane(g, x, y, w, h, v, rnd, false); frameWin(g, x, y, w, h, v, false); g.fillStyle = v.frame; g.fillRect(x - 8, y - 8, w + 16, 6);
      }
    }
  }
  g.fillStyle = v.band; g.fillRect(0, 0, 256, 5); g.fillRect(0, 125, 256, 6); g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(0, 5, 256, 3); g.fillRect(0, 131, 256, 3);
  const art = ART.facades[v.id];
  if (!art) return finish(c);
  // arte da Higgsfield (512x512, 2 andares): começa com a versão procedural ampliada e troca assim que a imagem carrega
  const big = cv(512, 512), bg = big.getContext('2d'); bg.drawImage(c, 0, 0, 512, 512);
  const tex = finish(big), img = new Image();
  img.onload = () => { bg.drawImage(img, 0, 0, 512, 512); tex.needsUpdate = true; };
  img.src = art;
  return tex;
}

// Telhas e chapa metálica (quase brancas: a cor vem do vértice)
function roofTile() {
  const rnd = mulberry32(61), c = cv(128, 128), g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 8; row++) {
    const y = row * 16, sh = g.createLinearGradient(0, y, 0, y + 16); sh.addColorStop(0, 'rgba(255,255,255,0.0)'); sh.addColorStop(0.7, 'rgba(0,0,0,0.04)'); sh.addColorStop(1, 'rgba(0,0,0,0.34)');
    g.fillStyle = sh; g.fillRect(0, y, 128, 16);
    g.fillStyle = 'rgba(0,0,0,0.20)'; for (let k = 0; k < 8; k++) g.fillRect(k * 16 + (row % 2 ? 8 : 0), y, 1.6, 16);
    g.fillStyle = 'rgba(255,255,255,0.22)'; for (let k = 0; k < 8; k++) g.fillRect(k * 16 + (row % 2 ? 8 : 0) + 2, y + 1, 3, 12);
  }
  speckle(g, 128, 128, 500, rnd, 0.08);
  return finish(c);
}
function roofMetal() {
  const rnd = mulberry32(71), c = cv(128, 128), g = c.getContext('2d');
  for (let k = 0; k < 16; k++) { const gr = g.createLinearGradient(k * 8, 0, k * 8 + 8, 0); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.5, '#d8dde2'); gr.addColorStop(1, '#a9b0b8'); g.fillStyle = gr; g.fillRect(k * 8, 0, 8, 128); }
  g.fillStyle = 'rgba(120,70,30,0.18)'; for (let i = 0; i < 10; i++) g.fillRect(rnd() * 128, rnd() * 100, 2 + rnd() * 4, 12 + rnd() * 40);
  speckle(g, 128, 128, 400, rnd, 0.06);
  return finish(c);
}

function plain() {
  const rnd = mulberry32(21);
  const c = cv(128, 128), g = c.getContext('2d');
  g.fillStyle = '#c9c6bf'; g.fillRect(0, 0, 128, 128);
  speckle(g, 128, 128, 1800, rnd, 0.10);
  return finish(c);
}

function road() {
  const rnd = mulberry32(31);
  const c = cv(128, 256), g = c.getContext('2d');
  g.fillStyle = '#4b4c4f'; g.fillRect(0, 0, 128, 256);
  speckle(g, 128, 256, 3800, rnd, 0.13);
  for (let i = 0; i < 9; i++) { // rachaduras
    g.strokeStyle = 'rgba(15,15,15,0.5)'; g.lineWidth = 1; g.beginPath();
    let x = rnd() * 128, y = rnd() * 256; g.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 22; y += 10 + rnd() * 16; g.lineTo(x, y); }
    g.stroke();
  }
  g.fillStyle = 'rgba(225,225,215,0.6)'; g.fillRect(6, 0, 3, 256); g.fillRect(119, 0, 3, 256);
  g.fillStyle = 'rgba(232,196,70,0.8)'; g.fillRect(61, 16, 6, 96); g.fillRect(61, 144, 6, 96);
  const t = finish(c); t.wrapS = THREE.ClampToEdgeWrapping; return t;
}

function ground() {
  const rnd = mulberry32(41);
  const c = cv(256, 256), g = c.getContext('2d');
  g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const v = 205 + rnd() * 50 | 0;
    g.fillStyle = `rgba(${v},${v},${v},0.45)`;
    const s = 2 + rnd() * 9; g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, s, s * (0.4 + rnd() * 0.5), rnd() * 3, 0, 6.3); g.fill();
  }
  speckle(g, 256, 256, 4000, rnd, 0.12);
  return finish(c);
}

function glow() {
  const c = cv(64, 64), g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return finish(c, false);
}

function cloud() {
  const rnd = mulberry32(51);
  const c = cv(256, 128), g = c.getContext('2d');
  for (let i = 0; i < 26; i++) {
    const x = 40 + rnd() * 176, y = 44 + rnd() * 40, r = 18 + rnd() * 30;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return finish(c, false);
}

let cache = null;
export function textures() {
  if (!cache) cache = { facades: FACADE_DEFS.map(facadeTex), roofTile: roofTile(), roofMetal: roofMetal(), plain: plain(), road: road(), ground: ground(), glow: glow(), cloud: cloud() };
  return cache;
}

export function labelTexture(text, color = '#ffffff') {
  const c = cv(512, 96), g = c.getContext('2d');
  g.font = '800 54px system-ui, Roboto, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 9; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(text, 256, 50);
  g.fillStyle = color; g.fillText(text, 256, 50);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

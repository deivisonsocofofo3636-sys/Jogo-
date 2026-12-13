// Texturas procedurais (canvas) — sem arquivos externos, tudo funciona offline.
import * as THREE from 'three';
import { mulberry32 } from './util.js';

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

// Fachada: 2 colunas x 2 andares de janelas (estados variados: intacta, quebrada, tapada)
function facade() {
  const rnd = mulberry32(11);
  const c = cv(256, 256), g = c.getContext('2d');
  g.fillStyle = '#d3cfc6'; g.fillRect(0, 0, 256, 256);
  speckle(g, 256, 256, 2600, rnd);
  for (let i = 0; i < 26; i++) { // manchas de umidade
    const x = rnd() * 256;
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, 'rgba(60,55,45,0)'); gr.addColorStop(0.5, 'rgba(60,55,45,0.10)'); gr.addColorStop(1, 'rgba(60,55,45,0)');
    g.fillStyle = gr; g.fillRect(x, 0, 2 + rnd() * 6, 256);
  }
  const states = [['ok', 'broken'], ['boarded', 'ok']];
  for (let cy = 0; cy < 2; cy++) for (let cx = 0; cx < 2; cx++) {
    const x = cx * 128 + 26, y = cy * 128 + 20, w = 76, h = 84, st = states[cy][cx];
    g.fillStyle = '#7f7a71'; g.fillRect(x - 5, y - 5, w + 10, h + 10);
    if (st === 'boarded') {
      g.fillStyle = '#5e4a35'; g.fillRect(x, y, w, h);
      g.fillStyle = '#7b6144';
      for (let k = 0; k < 4; k++) g.fillRect(x - 3, y + 6 + k * 21, w + 6, 12);
    } else {
      const gr = g.createLinearGradient(x, y, x + w, y + h);
      gr.addColorStop(0, '#3b4a56'); gr.addColorStop(1, '#161d24');
      g.fillStyle = gr; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(190,215,235,0.16)';
      g.beginPath(); g.moveTo(x + 6, y + h - 6); g.lineTo(x + 40, y + 6); g.lineTo(x + 56, y + 6); g.lineTo(x + 22, y + h - 6); g.fill();
      if (st === 'broken') {
        g.strokeStyle = 'rgba(240,248,255,0.55)'; g.lineWidth = 1.3;
        g.beginPath(); g.moveTo(x + 22, y + 10); g.lineTo(x + 46, y + 44); g.lineTo(x + 70, y + 30);
        g.moveTo(x + 46, y + 44); g.lineTo(x + 30, y + 80); g.moveTo(x + 46, y + 44); g.lineTo(x + 62, y + 76); g.stroke();
      }
      g.fillStyle = '#7f7a71'; g.fillRect(x + w / 2 - 2, y, 4, h); g.fillRect(x, y + h / 2 - 2, w, 4);
    }
    g.fillStyle = '#9a958b'; g.fillRect(x - 8, y + h + 5, w + 16, 6); // peitoril
  }
  g.fillStyle = 'rgba(40,36,30,0.28)'; g.fillRect(0, 126, 256, 4); g.fillRect(0, 0, 256, 3);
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
  g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const v = 150 + rnd() * 105 | 0;
    g.fillStyle = `rgba(${v},${v},${v},0.5)`;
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
  if (!cache) cache = { facade: facade(), plain: plain(), road: road(), ground: ground(), glow: glow(), cloud: cloud() };
  return cache;
}

export function labelTexture(text, color = '#ffffff') {
  const c = cv(512, 96), g = c.getContext('2d');
  g.font = '800 54px system-ui, Roboto, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 9; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(text, 256, 50);
  g.fillStyle = color; g.fillText(text, 256, 50);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

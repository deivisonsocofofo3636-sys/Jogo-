// Empacota src/ em um único HTML (dist/ultima-zona.html) que roda offline no Chrome do Android.
import { build } from 'esbuild';
import fs from 'node:fs';

const dev = process.argv.includes('--dev');
const result = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: !dev,
  format: 'iife',
  target: ['es2020'],
  write: false,
  legalComments: 'none',
  loader: { '.jpg': 'dataurl', '.webp': 'dataurl' },
  logLevel: 'warning',
});

const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = fs.readFileSync('src/styles.css', 'utf8');
let html = fs.readFileSync('src/index.html', 'utf8');
html = html.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);

fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/ultima-zona.html', html);
// variante para publicar como Artifact: sem <html>/<head>/<body> (a plataforma já envolve a página)
const search = 'Jogo Battle Royale 3D para celular e navegador. Você salta de um avião, escolhe onde pousar numa ilha com cidades, florestas e montanhas, procura armas e veículos e enfrenta 10 bots enquanto a zona segura encolhe. Visual escuro com HUD de toque, menu com personalizar, loja e configurações. Parecido com jogos de battle royale, com identidade própria.';
const art = `<title>Última Zona</title>\n<meta name="claude:search" content="${search}">\n<style>${css}</style>\n<canvas id="gl"></canvas>\n<div id="ui"></div>\n<script>${js}</script>\n`;
fs.writeFileSync('dist/ultima-zona.artifact.html', art);
console.log(`dist/ultima-zona.html  ${(html.length / 1024).toFixed(0)} KB${dev ? ' (dev)' : ''}`);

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
const search = 'Jogo Battle Royale 3D para celular e navegador com cinco modos: Battle Royale de 10 a 50 jogadores, Esquadrão 4x4, Zumbis por ondas à noite, Treino e Mundo livre. Salte de um avião, escolha onde pousar numa ilha com cidades, florestas e montanhas, abra baús, cofres e suprimentos, use acessórios nas armas, emotes e habilidades de personagem, com bússola, ranking local, conquistas e cofre diário. Parede de gelo, agachar e deitar, botões personalizáveis e opções gráficas. Menu estilo jogo comercial com patentes, nível, duas moedas (ouro e diamantes), loja por categorias com pré-visualização 3D, inventário, 8 heróis com habilidades que evoluem, passe de temporada de 50 níveis, missões diárias, semanais e especiais, eventos temporários com fichas e troca, presentes, correio, login diário e códigos, perfil com histórico e ranking. HUD de toque ou teclado e mouse, mira configurável. Parecido com jogos de battle royale, com identidade própria.';
const art = `<title>Última Zona</title>\n<meta name="claude:search" content="${search}">\n<style>${css}</style>\n<canvas id="gl"></canvas>\n<div id="ui"></div>\n<script>${js}</script>\n`;
fs.writeFileSync('dist/ultima-zona.artifact.html', art);
console.log(`dist/ultima-zona.html  ${(html.length / 1024).toFixed(0)} KB${dev ? ' (dev)' : ''}`);

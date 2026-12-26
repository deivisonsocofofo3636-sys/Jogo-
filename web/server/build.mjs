import * as esbuild from '../node_modules/esbuild/lib/main.js';
import fs from 'node:fs';
fs.mkdirSync('dist', { recursive: true });
await esbuild.build({ entryPoints: ['src/main.js'], bundle: true, platform: 'node', format: 'esm', target: 'node20', outfile: 'dist/server.mjs', external: ['ws', 'pg'], logLevel: 'warning', charset: 'utf8' });
fs.copyFileSync('map.json', 'dist/map.json');
fs.copyFileSync('package.json', 'dist/package.json');
console.log('dist/server.mjs', Math.round(fs.statSync('dist/server.mjs').size / 1024), 'KB');

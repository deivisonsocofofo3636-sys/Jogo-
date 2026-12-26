import * as esbuild from '../../node_modules/esbuild/lib/main.js';
await esbuild.build({ entryPoints: ['test/server.test.mjs'], bundle: true, platform: 'node', format: 'esm', outfile: 'test/.out.mjs', external: ['ws', 'pg'], logLevel: 'warning' });
await import('./.out.mjs');

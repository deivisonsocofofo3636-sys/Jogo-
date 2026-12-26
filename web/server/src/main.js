import { startServer } from './index.js';
startServer().catch((e) => { console.error('Não deu para iniciar:', e.message); process.exit(1); });

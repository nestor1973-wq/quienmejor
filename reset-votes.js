// Borra todos los votos (por ejemplo, los de prueba antes de publicar):  npm run reset
import { readFileSync } from 'node:fs';
import { init, resetVotes, where } from './db.js';

await init(JSON.parse(readFileSync(new URL('./seed.json', import.meta.url), 'utf8')));
await resetVotes();
console.log(`Votos borrados en ${where}. Todos vuelven a 1500 puntos.`);

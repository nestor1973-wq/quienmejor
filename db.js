// Base de datos: en tu PC usa el archivo data.db; en internet, Turso (gratis) si hay TURSO_DATABASE_URL
import { createClient } from '@libsql/client';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const START = 1500;   // puntuación inicial

const remote = process.env.TURSO_DATABASE_URL;
export const client = createClient(remote
  ? { url: remote, authToken: process.env.TURSO_AUTH_TOKEN }
  : { url: pathToFileURL(process.env.DB_PATH || path.join(ROOT, 'data.db')).href });
export const where = remote ? 'Turso (internet)' : 'data.db (local)';

const plain = (rs) => rs.rows.map((r) => Object.fromEntries(rs.columns.map((c) => [c, r[c]])));

// Consulta preparada con .get / .all / .run asíncronos
export const stmt = (sql) => ({
  sql,
  all: async (...args) => plain(await client.execute({ sql, args })),
  get: async (...args) => plain(await client.execute({ sql, args }))[0],
  run: (...args) => client.execute({ sql, args }),
  with: (...args) => ({ sql, args }),        // para meterla en un batch (transacción)
});

export async function init(seed) {
  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY,
      category TEXT NOT NULL,
      name TEXT NOT NULL,
      subtitle TEXT DEFAULT '',
      icon TEXT DEFAULT '',
      rating REAL NOT NULL DEFAULT ${START},
      wins INTEGER NOT NULL DEFAULT 0,
      losses INTEGER NOT NULL DEFAULT 0,
      UNIQUE(category, name)
    );
    CREATE TABLE IF NOT EXISTS pairs (
      a INTEGER NOT NULL, b INTEGER NOT NULL,
      a_wins INTEGER NOT NULL DEFAULT 0,
      b_wins INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (a, b)
    );
    CREATE TABLE IF NOT EXISTS votes (
      id INTEGER PRIMARY KEY,
      winner INTEGER NOT NULL, loser INTEGER NOT NULL,
      ip TEXT, ts INTEGER NOT NULL
    );
  `);
  // Añade jugadores/coches nuevos de seed.json sin tocar los que ya tienen votos
  const ins = 'INSERT OR IGNORE INTO items (category, name, subtitle, icon) VALUES (?, ?, ?, ?)';
  await client.batch(seed.categories.flatMap((cat) =>
    cat.items.map((it) => ({ sql: ins, args: [cat.id, it.name, it.subtitle || '', it.icon || ''] }))), 'write');
}

// Borra todos los votos y deja a todos con la puntuación inicial
export async function resetVotes() {
  await client.batch([
    'DELETE FROM votes',
    'DELETE FROM pairs',
    `UPDATE items SET rating = ${START}, wins = 0, losses = 0`,
  ], 'write');
}

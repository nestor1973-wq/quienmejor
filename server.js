// ¿Quién es mejor? — servidor
// Arrancar:  npm install  y luego  node server.js   →  http://localhost:3000
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { createHmac, randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { client, stmt, init, where } from './db.js';
import { duelSvg, rankSvg, toPng } from './og.js';
import { statsPage } from './stats.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

// Secreto para firmar los duelos (en internet va en la variable SECRET)
const SECRET_FILE = path.join(ROOT, '.secret');
const SECRET = process.env.SECRET ||
  (existsSync(SECRET_FILE) ? readFileSync(SECRET_FILE, 'utf8') :
    (() => { const s = randomBytes(32).toString('hex'); writeFileSync(SECRET_FILE, s); return s; })());

// Clave de la página de estadísticas (en internet va en la variable STATS_KEY; en tu PC vale "local")
const STATS_KEY = process.env.STATS_KEY || (process.env.RENDER ? '' : 'local');

const K = 24;                   // fuerza del Elo
const VOTES_PER_MIN = 40;        // límite por IP
const TOKEN_TTL = 10 * 60_000;   // un duelo caduca a los 10 min

const seed = JSON.parse(readFileSync(path.join(ROOT, 'seed.json'), 'utf8'));
const config = JSON.parse(readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
if (process.env.SITE_URL) config.siteUrl = process.env.SITE_URL;
await init(seed);

const q = {
  byCat: stmt('SELECT id, name, subtitle, icon, rating, wins, losses FROM items WHERE category = ?'),
  byId: stmt('SELECT * FROM items WHERE id = ?'),
  ranking: stmt(`SELECT id, name, subtitle, icon, ROUND(rating) AS rating, wins, losses
                 FROM items WHERE category = ? ORDER BY rating DESC`),
  pair: stmt('SELECT a_wins, b_wins FROM pairs WHERE a = ? AND b = ?'),
  upPair: stmt(`INSERT INTO pairs (a, b, a_wins, b_wins) VALUES (?, ?, ?, ?)
                ON CONFLICT(a, b) DO UPDATE SET a_wins = a_wins + excluded.a_wins,
                                                b_wins = b_wins + excluded.b_wins`),
  upItem: stmt('UPDATE items SET rating = rating + ?, wins = wins + ?, losses = losses + ? WHERE id = ?'),
  addVote: stmt('INSERT INTO votes (winner, loser, ip, ts) VALUES (?, ?, ?, ?)'),
  total: stmt('SELECT COUNT(*) AS n FROM votes'),
};

// ---------- Lógica ----------
const sign = (s) => createHmac('sha256', SECRET).update(s).digest('hex').slice(0, 32);
const hashIp = (ip) => sign('ip:' + ip).slice(0, 16);
const publicItem = (it) => ({ id: it.id, name: it.name, subtitle: it.subtitle, icon: it.icon });

function signPair(cat, a, b) {
  const ts = Date.now();
  return { category: cat, ts, token: sign(`${cat}|${a.id}|${b.id}|${ts}`), items: [publicItem(a), publicItem(b)] };
}

// Duelo concreto (el de un enlace compartido)
async function getPair(a, b) {
  const [A, B] = await Promise.all([q.byId.get(a), q.byId.get(b)]);
  if (!A || !B || A.id === B.id || A.category !== B.category) return null;
  return [A, B];
}

async function pairStats(A, B) {
  const [lo, hi] = A.id < B.id ? [A.id, B.id] : [B.id, A.id];
  const p = (await q.pair.get(lo, hi)) || { a_wins: 0, b_wins: 0 };
  const total = p.a_wins + p.b_wins;
  const winsA = A.id === lo ? p.a_wins : p.b_wins;
  const pctA = total ? Math.round((winsA / total) * 100) : 0;
  return { total, pctA, pctB: total ? 100 - pctA : 0 };
}

// Elige un duelo: prioriza a los que tienen pocos votos y los empareja con alguien de nivel parecido
async function pickPair(cat) {
  const items = await q.byCat.all(cat);
  if (items.length < 2) return null;
  const weights = items.map((it) => 1 / Math.sqrt(1 + it.wins + it.losses));
  let r = Math.random() * weights.reduce((s, w) => s + w, 0);
  let a = items[items.length - 1];
  for (let i = 0; i < items.length; i++) { r -= weights[i]; if (r <= 0) { a = items[i]; break; } }
  const near = items.filter((it) => it.id !== a.id)
    .sort((x, y) => Math.abs(x.rating - a.rating) - Math.abs(y.rating - a.rating))
    .slice(0, Math.max(4, Math.ceil(items.length / 3)));
  const b = near[Math.floor(Math.random() * near.length)];
  return Math.random() < 0.5 ? signPair(cat, a, b) : signPair(cat, b, a);
}

const usedTokens = new Map();   // token -> caducidad
const ipHits = new Map();       // ip -> [timestamps]

function rateLimited(ip) {
  const now = Date.now();
  const hits = (ipHits.get(ip) || []).filter((t) => now - t < 60_000);
  hits.push(now);
  ipHits.set(ip, hits);
  return hits.length > VOTES_PER_MIN;
}

setInterval(() => {                       // limpieza de memoria
  const now = Date.now();
  for (const [t, exp] of usedTokens) if (exp < now) usedTokens.delete(t);
  for (const [ip, hits] of ipHits) if (!hits.some((t) => now - t < 60_000)) ipHits.delete(ip);
}, 60_000).unref();

async function vote({ category, a, b, ts, token, winner }, ip) {
  if (![a, b, ts, winner].every(Number.isInteger)) return [400, { error: 'Datos no válidos' }];
  if (winner !== a && winner !== b) return [400, { error: 'Ganador no válido' }];
  if (Date.now() - ts > TOKEN_TTL) return [410, { error: 'Duelo caducado' }];
  if (token !== sign(`${category}|${a}|${b}|${ts}`)) return [403, { error: 'Duelo no válido' }];
  if (usedTokens.has(token)) return [409, { error: 'Ya votaste este duelo' }];
  if (rateLimited(ip)) return [429, { error: 'Vas muy rápido, espera un poco' }];
  usedTokens.set(token, ts + TOKEN_TTL);

  const loser = winner === a ? b : a;
  const [W, L] = await Promise.all([q.byId.get(winner), q.byId.get(loser)]);
  if (!W || !L || W.category !== category || L.category !== category)
    return [400, { error: 'Elementos no válidos' }];

  const expW = 1 / (1 + 10 ** ((L.rating - W.rating) / 400));
  const delta = K * (1 - expW);
  const [lo, hi] = winner < loser ? [winner, loser] : [loser, winner];

  // Todo junto en una transacción: o se guarda entero o nada
  await client.batch([
    q.upItem.with(delta, 1, 0, winner),
    q.upItem.with(-delta, 0, 1, loser),
    q.upPair.with(lo, hi, winner === lo ? 1 : 0, winner === hi ? 1 : 0),
    q.addVote.with(winner, loser, hashIp(ip), Date.now()),
  ], 'write');

  // Cuánta gente eligió a cada uno en este duelo concreto
  const p = await q.pair.get(lo, hi);
  const winsOf = (id) => (id === lo ? p.a_wins : p.b_wins);
  const total = p.a_wins + p.b_wins;
  return [200, {
    total,
    pct: { [a]: Math.round((winsOf(a) / total) * 100), [b]: Math.round((winsOf(b) / total) * 100) },
    delta: Math.round(delta),
  }];
}

// ---------- HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8' };

const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};

const clientIp = (req) =>
  (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';

const catExists = (id) => seed.categories.some((c) => c.id === id);
const catOf = (id) => seed.categories.find((c) => c.id === id);

// Dirección pública de la web (config.siteUrl / SITE_URL, o la que use quien visita)
function origin(req) {
  if (config.siteUrl) return config.siteUrl.replace(/\/$/, '');
  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0];
  return `${proto}://${req.headers.host}`;
}
const siteLabel = (req) => origin(req).replace(/^https?:\/\//, '');

// Imágenes en caché 5 minutos (los porcentajes cambian, pero no hace falta dibujarlas en cada visita)
const ogCache = new Map();
async function cachedPng(key, makeSvg) {
  const hit = ogCache.get(key);
  if (hit && hit.exp > Date.now()) return hit.png;
  const png = toPng(await makeSvg());
  if (ogCache.size > 500) ogCache.clear();
  ogCache.set(key, { png, exp: Date.now() + 5 * 60_000 });
  return png;
}

const xmlEsc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// index.html con las etiquetas de vista previa de cada enlace
async function pageWithMeta(res, meta) {
  const html = await readFile(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const tags = `
  <title>${xmlEsc(meta.title)}</title>
  <meta name="description" content="${xmlEsc(meta.description)}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${xmlEsc(meta.title)}">
  <meta property="og:description" content="${xmlEsc(meta.description)}">
  <meta property="og:url" content="${xmlEsc(meta.url)}">
  <meta property="og:image" content="${xmlEsc(meta.image)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${xmlEsc(meta.image)}">`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(html.replace(/<!--META-->[\s\S]*?<!--\/META-->/, tags));
}

const sendPng = (res, png) => {
  res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300' });
  res.end(png);
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;

    if (p === '/healthz') return send(res, 200, { ok: true });

    // Estadísticas privadas:  /stats?clave=...
    if (p === '/stats') {
      if (!STATS_KEY || url.searchParams.get('clave') !== STATS_KEY) return send(res, 404, 'No encontrado', 'text/plain; charset=utf-8');
      return send(res, 200, await statsPage({ yourHash: hashIp(clientIp(req)), categories: seed.categories }),
        'text/html; charset=utf-8');
    }

    if (p === '/api/config') return send(res, 200, {
      ...config,
      totalVotes: (await q.total.get()).n,
      categories: seed.categories.map(({ id, title, emoji, question }) => ({ id, title, emoji, question })),
    });

    if (p === '/api/pair') {
      const ids = (url.searchParams.get('ids') || '').split(',').map(Number);
      if (ids.length === 2) {
        const pair = await getPair(ids[0], ids[1]);
        if (!pair) return send(res, 404, { error: 'Duelo no encontrado' });
        return send(res, 200, signPair(pair[0].category, pair[0], pair[1]));
      }
      const cat = url.searchParams.get('cat');
      if (!catExists(cat)) return send(res, 404, { error: 'Categoría no encontrada' });
      return send(res, 200, await pickPair(cat));
    }

    if (p === '/api/ranking') {
      const cat = url.searchParams.get('cat');
      if (!catExists(cat)) return send(res, 404, { error: 'Categoría no encontrada' });
      return send(res, 200, { category: cat, items: await q.ranking.all(cat) });
    }

    if (p === '/api/vote' && req.method === 'POST') {
      let raw = '';
      for await (const chunk of req) { raw += chunk; if (raw.length > 2000) return send(res, 413, {}); }
      let body;
      try { body = JSON.parse(raw); } catch { return send(res, 400, { error: 'JSON no válido' }); }
      const [code, out] = await vote(body, clientIp(req));
      return send(res, code, out);
    }

    // Enlace de un duelo:  /d/12-34   ·  su imagen:  /og/d-12-34.png
    let m;
    if ((m = p.match(/^\/(d|og\/d)[-/](\d+)-(\d+)(\.png)?$/))) {
      const pair = await getPair(Number(m[2]), Number(m[3]));
      if (pair) {
        const [A, B] = pair;
        const cat = catOf(A.category);
        if (m[1] === 'og/d') {
          return sendPng(res, await cachedPng(`d${A.id}-${B.id}-${siteLabel(req)}`, async () =>
            duelSvg({ question: cat.question, A, B, ...(await pairStats(A, B)), site: siteLabel(req) })));
        }
        const { total, pctA, pctB } = await pairStats(A, B);
        return pageWithMeta(res, {
          title: `¿${A.name} o ${B.name}?`,
          description: total ? `${A.name} ${pctA}% · ${B.name} ${pctB}% (${total} votos). ¿Tú qué dices?`
                             : `${cat.question} Vota tú y mira el ranking en directo.`,
          url: `${origin(req)}/d/${A.id}-${B.id}`,
          image: `${origin(req)}/og/d-${A.id}-${B.id}.png`,
        });
      }
    }

    // Enlace de un ranking:  /r/cracks   ·  su imagen:  /og/r-cracks.png
    if ((m = p.match(/^\/(r|og\/r)[-/]([a-z0-9-]+?)(\.png)?$/)) && catExists(m[2])) {
      const cat = catOf(m[2]);
      if (m[1] === 'og/r') {
        return sendPng(res, await cachedPng(`r${cat.id}-${siteLabel(req)}`, async () =>
          rankSvg({ title: cat.title, items: await q.ranking.all(cat.id), site: siteLabel(req) })));
      }
      const top = (await q.ranking.all(cat.id)).slice(0, 3).map((it) => it.name).join(', ');
      return pageWithMeta(res, {
        title: `Ranking: ${cat.title} — ¿Quién es mejor?`,
        description: `Top 3 ahora mismo: ${top}. Vota tú y cambia el ranking.`,
        url: `${origin(req)}/r/${cat.id}`,
        image: `${origin(req)}/og/r-${cat.id}.png`,
      });
    }

    if (p === '/' || p === '/index.html') return pageWithMeta(res, {
      title: `${config.siteName} — Vota y mira el ranking en directo`,
      description: 'Duelos de futbolistas, leyendas y coches de GTA. Vota quién es mejor y mira cómo cambia el ranking en directo.',
      url: `${origin(req)}/`,
      image: `${origin(req)}/og/r-${seed.categories[0].id}.png`,
    });

    // Archivos estáticos
    const file = path.normalize(path.join(ROOT, 'public', p));
    if (!file.startsWith(path.join(ROOT, 'public'))) return send(res, 403, 'No', 'text/plain');
    try {
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      return res.end(data);
    } catch {
      const data = await readFile(path.join(ROOT, 'public', 'index.html'));
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      return res.end(data);
    }
  } catch (e) {
    console.error(e);
    send(res, 500, { error: 'Error del servidor' });
  }
});

server.listen(PORT, () => console.log(`¿Quién es mejor? → http://localhost:${PORT}  ·  votos en ${where}`));

// Render gratis se duerme tras 15 min sin visitas: la web se visita sola cada 10 min para seguir despierta
if (process.env.RENDER_EXTERNAL_URL) {
  setInterval(() => { fetch(`${process.env.RENDER_EXTERNAL_URL}/healthz`).catch(() => {}); }, 10 * 60_000);
}

// Página privada de estadísticas:  /stats?clave=TU_CLAVE   (la clave va en la variable STATS_KEY)
// "Personas" = dispositivos/redes distintos (huella anónima de la IP), no cuentas.
import { stmt } from './db.js';

const DIAS = 14;
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });       // 2026-11-27
const labelFmt = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'short', day: 'numeric', month: 'short' });
const hourFmt = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });
const dayOf = (ts) => dayFmt.format(ts);

const q = {
  totals: stmt('SELECT COUNT(*) AS votos, COUNT(DISTINCT ip) AS personas, MIN(ts) AS primero, MAX(ts) AS ultimo FROM votes'),
  recent: stmt(`SELECT v.ip, v.ts, i.category FROM votes v JOIN items i ON i.id = v.winner
                WHERE v.ts > ? ORDER BY v.ts`),
  perPerson: stmt('SELECT ip, COUNT(*) AS n, COUNT(DISTINCT CAST(ts / 86400000 AS INTEGER)) AS dias FROM votes GROUP BY ip'),
  byCat: stmt(`SELECT i.category AS cat, COUNT(*) AS votos, COUNT(DISTINCT v.ip) AS personas
               FROM votes v JOIN items i ON i.id = v.winner GROUP BY i.category ORDER BY votos DESC`),
  topPairs: stmt(`SELECT ia.name AS a, ib.name AS b, p.a_wins AS aw, p.b_wins AS bw
                  FROM pairs p JOIN items ia ON ia.id = p.a JOIN items ib ON ib.id = p.b
                  ORDER BY p.a_wins + p.b_wins DESC LIMIT 10`),
  mine: stmt('SELECT COUNT(*) AS n FROM votes WHERE ip = ?'),
};

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmt = (n) => Number(n || 0).toLocaleString('es-ES', { maximumFractionDigits: 1 });

export async function statsPage({ yourHash, categories }) {
  const now = Date.now();
  const [tot, recent, per, byCat, top, mine] = await Promise.all([
    q.totals.get(), q.recent.all(now - (DIAS + 1) * 86400000), q.perPerson.all(),
    q.byCat.all(), q.topPairs.all(), q.mine.get(yourHash),
  ]);

  // Por día (hora de España)
  const days = [];
  for (let i = DIAS - 1; i >= 0; i--) {
    const ts = now - i * 86400000;
    days.push({ key: dayOf(ts), label: labelFmt.format(ts), votos: 0, ips: new Set() });
  }
  const byKey = Object.fromEntries(days.map((d) => [d.key, d]));
  const last7 = { votos: 0, ips: new Set() };
  const last24 = { votos: 0, ips: new Set() };
  for (const v of recent) {
    const d = byKey[dayOf(v.ts)];
    if (d) { d.votos++; d.ips.add(v.ip); }
    if (now - v.ts < 7 * 86400000) { last7.votos++; last7.ips.add(v.ip); }
    if (now - v.ts < 86400000) { last24.votos++; last24.ips.add(v.ip); }
  }
  const today = days[days.length - 1];

  // Cuánto engancha
  const buckets = [['1 voto', 1, 1], ['2–5 votos', 2, 5], ['6–20 votos', 6, 20], ['21–50 votos', 21, 50], ['Más de 50', 51, Infinity]]
    .map(([label, lo, hi]) => ({ label, n: per.filter((p) => p.n >= lo && p.n <= hi).length }));
  const vuelven = per.filter((p) => p.dias > 1).length;
  const personas = tot.personas || 0;
  const media = personas ? tot.votos / personas : 0;

  const maxDay = Math.max(1, ...days.map((d) => d.ips.size));
  const maxBucket = Math.max(1, ...buckets.map((b) => b.n));
  const catName = (id) => categories.find((c) => c.id === id)?.title || id;

  const card = (titulo, valor, sub = '') =>
    `<div class="card"><div class="t">${titulo}</div><div class="v">${valor}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div>`;

  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Estadísticas — ¿Quién es mejor?</title>
<style>
  :root{--bg:#0b0b10;--card:#15161d;--line:#262833;--txt:#f2f2f5;--mut:#9a9cab;--acc:#c6ff3d;--acc2:#5b6cff}
  *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--txt);font:15px/1.45 system-ui,Segoe UI,sans-serif;padding:24px 16px 60px}
  main{max-width:900px;margin:auto}h1{font-size:26px;margin:0 0 4px}h2{font-size:17px;margin:34px 0 12px}
  .mut{color:var(--mut);font-size:13px}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin-top:18px}
  .card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px}
  .card .t{color:var(--mut);font-size:13px}.card .v{font-size:30px;font-weight:800;margin-top:2px}.card .s{color:var(--mut);font-size:12px}
  .card.big .v{color:var(--acc)}
  table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}
  td,th{padding:8px 12px;border-bottom:1px solid var(--line);text-align:left;font-size:14px}th{color:var(--mut);font-weight:600}
  tr:last-child td{border-bottom:0}th.n,td.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  .bar{height:10px;border-radius:5px;background:var(--acc);min-width:2px}.bar.b2{background:var(--acc2)}
  td.w{width:40%}.hoy td{font-weight:700}
  .note{background:#1b1c25;border-left:3px solid var(--acc2);padding:10px 14px;border-radius:8px;color:var(--mut);font-size:13px;margin-top:28px}
</style></head><body><main>
<h1>📊 Estadísticas</h1>
<div class="mut">Actualizado ${esc(hourFmt.format(now))} · recarga la página para ver lo último</div>

<div class="grid">
  ${card('Personas distintas (total)', fmt(personas), `desde ${tot.primero ? esc(labelFmt.format(tot.primero)) : '—'}`).replace('class="card"', 'class="card big"')}
  ${card('Personas hoy', fmt(today.ips.size), `${fmt(today.votos)} votos`)}
  ${card('Personas últimas 24 h', fmt(last24.ips.size), `${fmt(last24.votos)} votos`)}
  ${card('Personas últimos 7 días', fmt(last7.ips.size), `${fmt(last7.votos)} votos`)}
  ${card('Votos en total', fmt(tot.votos))}
  ${card('Votos por persona (media)', fmt(media), 'cuanto más alto, más engancha')}
  ${card('Personas que repiten', fmt(vuelven), 'han votado en más de un día')}
  ${card('Tus votos', fmt(mine?.n), 'desde este móvil/red')}
</div>

<h2>Por día (últimos ${DIAS})</h2>
<table><tr><th>Día</th><th class="w"></th><th class="n">Personas</th><th class="n">Votos</th></tr>
${days.slice().reverse().map((d, i) => `<tr${i === 0 ? ' class="hoy"' : ''}><td>${esc(d.label)}${i === 0 ? ' (hoy)' : ''}</td>
<td class="w"><div class="bar" style="width:${(d.ips.size / maxDay) * 100}%"></div></td><td class="n">${fmt(d.ips.size)}</td><td class="n">${fmt(d.votos)}</td></tr>`).join('')}
</table>

<h2>Cuánto vota cada persona</h2>
<table><tr><th>Ha votado…</th><th class="w"></th><th>Personas</th></tr>
${buckets.map((b) => `<tr><td>${b.label}</td><td class="w"><div class="bar b2" style="width:${(b.n / maxBucket) * 100}%"></div></td><td class="n">${fmt(b.n)}</td></tr>`).join('')}
</table>

<h2>Por categoría</h2>
<table><tr><th>Categoría</th><th>Personas</th><th>Votos</th></tr>
${byCat.map((c) => `<tr><td>${esc(catName(c.cat))}</td><td class="n">${fmt(c.personas)}</td><td class="n">${fmt(c.votos)}</td></tr>`).join('') || '<tr><td colspan="3" class="mut">Sin votos todavía</td></tr>'}
</table>

<h2>Duelos más votados</h2>
<table><tr><th>Duelo</th><th>Resultado</th><th>Votos</th></tr>
${top.map((t) => { const n = t.aw + t.bw; const pa = n ? Math.round((t.aw / n) * 100) : 0;
  return `<tr><td>${esc(t.a)} vs ${esc(t.b)}</td><td>${pa}% – ${100 - pa}%</td><td class="n">${fmt(n)}</td></tr>`; }).join('') || '<tr><td colspan="3" class="mut">Sin votos todavía</td></tr>'}
</table>

<div class="note">“Personas” cuenta móviles/redes distintos, no cuentas. Si varios votan desde el mismo wifi cuentan como 1, y alguien que cambia de wifi a datos puede contar como 2. Es una aproximación buena, no exacta.</div>
</main></body></html>`;
}

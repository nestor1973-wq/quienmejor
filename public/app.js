const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');
let config = null;
let rankTimer = null;
let lastRank = {};             // id -> posición anterior (para flechas ↑↓)
let myVotes = Number(sessionStorage.getItem('myVotes') || 0);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const api = async (url, opts) => {
  const r = await fetch(url, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'Error'), { status: r.status });
  return data;
};

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2200);
}

// Avatar sin fotos: iniciales con color propio + bandera, o el icono grande (coches)
function hue(str) { let h = 0; for (const c of str) h = (h * 31 + c.codePointAt(0)) % 360; return h; }
const isFlag = (s) => /\p{Regional_Indicator}|🏴/u.test(s);
// Windows no dibuja banderas emoji: las convertimos en código de país (FR, ES, ENG…)
function flagCode(s) {
  if (s.includes('🏴')) {
    const tag = [...s].map((c) => c.codePointAt(0)).filter((n) => n >= 0xe0061 && n <= 0xe007a)
      .map((n) => String.fromCharCode(n - 0xe0000)).join('');
    return ({ gbeng: 'ENG', gbsct: 'SCO', gbwls: 'WAL' })[tag] || 'GB';
  }
  return [...s].map((c) => String.fromCharCode(c.codePointAt(0) - 0x1f1e6 + 65)).join('');
}
function avatar(it) {
  const h = hue(it.name);
  const bg = `background: linear-gradient(135deg, hsl(${h} 95% 62%), hsl(${(h + 50) % 360} 95% 52%))`;
  if (it.icon && !isFlag(it.icon)) return `<div class="avatar big-icon" style="${bg}">${esc(it.icon)}</div>`;
  const ini = it.name.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return `<div class="avatar" style="${bg}">${esc(ini)}${it.icon ? `<span class="badge">${esc(flagCode(it.icon))}</span>` : ''}</div>`;
}

const catById = (id) => config.categories.find((c) => c.id === id);

function setNav(active) {
  $('#cats').innerHTML = config.categories.map((c) =>
    `<a href="#/duelo/${c.id}" class="${c.id === active ? 'on' : ''}">${c.emoji} ${esc(c.title)}</a>`).join('');
}

// ---------- Pantallas ----------
function home() {
  setNav(null);
  app.innerHTML = `
    <section class="hero">
      <h1>¿Quién es mejor?</h1>
      <p>${esc(config.tagline)}</p>
    </section>
    <div class="cat-grid">
      ${config.categories.map((c) => `
        <a class="cat-card" href="#/duelo/${c.id}">
          <div class="em">${c.emoji}</div>
          <h2>${esc(c.title)}</h2>
          <p>${esc(c.question)}</p>
        </a>`).join('')}
    </div>`;
}

let nextPair = null;
const loadPair = (cat) => api(`/api/pair?cat=${encodeURIComponent(cat)}`);

async function duel(cat, pairData) {
  const c = catById(cat);
  if (!c) return home();
  setNav(cat);
  let pair;
  try { pair = pairData || await loadPair(cat); }
  catch { app.innerHTML = `<p class="empty">No se pudo cargar el duelo. Recarga la página.</p>`; return; }
  const [A, B] = pair.items;

  app.innerHTML = `
    <h1 class="q-title">${esc(c.question)}</h1>
    <div class="duel">
      ${[A, B].map((it) => `
        <button class="card" data-id="${it.id}" aria-label="Votar por ${esc(it.name)}">
          <div class="bar"></div>
          ${avatar(it)}
          <div class="info"><div class="name">${esc(it.name)}</div><div class="sub">${esc(it.subtitle)}</div></div>
          <div class="pct"></div>
        </button>`).join('')}
      <div class="vs">VS</div>
    </div>
    <div class="streak" id="streak"></div>
    <div class="actions">
      <button class="btn" id="skip">Saltar ↻</button>
      <a class="btn" href="#/ranking/${cat}">Ver ranking 🏆</a>
      <button class="btn" id="share">Compartir</button>
    </div>
    <p class="hint">Pulsa una tarjeta para votar · en ordenador también vale ← y →</p>`;

  nextPair = loadPair(cat).catch(() => null);   // precarga el siguiente
  const go = async () => duel(cat, await nextPair);
  $('#skip').onclick = go;
  $('#share').onclick = () => share(`¿${A.name} o ${B.name}? Vota aquí 👇`, `${location.origin}/d/${A.id}-${B.id}`);

  let voted = false;
  const cards = [...app.querySelectorAll('.card')];
  const doVote = async (winner) => {
    if (voted) return;
    voted = true;
    cards.forEach((b) => b.setAttribute('disabled', ''));
    try {
      const res = await api('/api/vote', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: cat, a: A.id, b: B.id, ts: pair.ts, token: pair.token, winner }),
      });
      cards.forEach((card) => {
        const id = Number(card.dataset.id);
        const p = res.pct[id] ?? 0;
        card.classList.add('result', id === winner ? 'win' : 'lose');
        $('.pct', card).textContent = p + '%';
        requestAnimationFrame(() => { $('.bar', card).style.width = p + '%'; });
      });
      myVotes++;
      sessionStorage.setItem('myVotes', myVotes);
      const milestone = [5, 10, 25, 50, 100, 250, 500].includes(myVotes);
      $('#streak').textContent = res.total === 1
        ? '¡Eres el primero en votar este duelo!'
        : `${res.total} votos en este duelo${milestone ? ` · 🔥 llevas ${myVotes}` : ''}`;
      setTimeout(go, 1600);
    } catch (e) {
      toast(e.message);
      setTimeout(go, 900);
    }
  };
  cards.forEach((card) => { card.onclick = () => doVote(Number(card.dataset.id)); });
  duel.keys = (e) => {
    if (e.key === 'ArrowLeft') doVote(A.id);
    if (e.key === 'ArrowRight') doVote(B.id);
  };
}
document.addEventListener('keydown', (e) => duel.keys && duel.keys(e));

async function ranking(cat) {
  const c = catById(cat);
  if (!c) return home();
  setNav(cat);
  app.innerHTML = `
    <div class="rank-head">
      <div><h1>${c.emoji} Ranking: ${esc(c.title)}</h1><span class="live">EN DIRECTO</span></div>
      <div class="actions" style="margin:0">
        <a class="btn main" href="#/duelo/${cat}">Votar ⚔️</a>
        <button class="btn" id="share">Compartir</button>
      </div>
    </div>
    <ol class="rank" id="rank"><li class="empty">Cargando…</li></ol>`;
  $('#share').onclick = () => share(`Mira el ranking de ${c.title} 🏆`, `${location.origin}/r/${cat}`);

  const medals = ['🥇', '🥈', '🥉'];
  const draw = async () => {
    let data;
    try { data = await api(`/api/ranking?cat=${encodeURIComponent(cat)}`); } catch { return; }
    const prev = lastRank[cat] || {};
    const now = {};
    $('#rank').innerHTML = data.items.map((it, i) => {
      now[it.id] = i;
      const before = prev[it.id];
      const mv = before === undefined || before === i ? ''
        : before > i ? `<span class="move up">▲${before - i}</span>` : `<span class="move down">▼${i - before}</span>`;
      const games = it.wins + it.losses;
      const wr = games ? Math.round((it.wins / games) * 100) : 0;
      return `
        <li class="row ${i < 3 ? 'top' + (i + 1) : ''} ${mv ? 'flash' : ''}">
          <div class="pos">${medals[i] || i + 1}</div>
          ${avatar(it)}
          <div><div class="r-name">${esc(it.name)}${mv}</div><div class="r-sub">${esc(it.subtitle)}</div></div>
          <div class="r-stats"><div class="r-elo">${it.rating}</div>
            <div class="r-wl">${games ? `${wr}% de ${games} duelos` : 'sin votos'}</div></div>
        </li>`;
    }).join('');
    lastRank[cat] = now;
  };
  await draw();
  rankTimer = setInterval(draw, 5000);
}

async function share(text, url) {
  if (navigator.share) { try { await navigator.share({ title: config.siteName, text, url }); } catch {} return; }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast('Enlace copiado'); }
  catch { toast(url); }
}

// ---------- Rutas ----------
function route() {
  clearInterval(rankTimer);
  duel.keys = null;
  // Enlaces compartidos: /d/12-34 (un duelo concreto) y /r/cracks (un ranking)
  if (!location.hash) {
    const d = location.pathname.match(/^\/d\/(\d+)-(\d+)/);
    if (d) return api(`/api/pair?ids=${d[1]},${d[2]}`).then((p) => duel(p.category, p)).catch(home);
    const r = location.pathname.match(/^\/r\/([a-z0-9-]+)/);
    if (r) return ranking(r[1]);
  }
  const [, view, cat] = location.hash.split('/');
  if (view === 'duelo') return duel(cat);
  if (view === 'ranking') return ranking(cat);
  return home();
}

async function start() {
  config = await api('/api/config');
  $('#tagline').textContent = config.tagline;
  $('#total').textContent = config.totalVotes.toLocaleString('es-ES');
  $('#links').innerHTML = config.links.map((l) =>
    `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join('');
  if (config.adsEnabled) $('#ad-bottom').hidden = false;
  window.addEventListener('hashchange', route);
  route();
}
start().catch(() => { app.innerHTML = '<p class="empty">No se pudo conectar con el servidor.</p>'; });

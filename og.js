// Imágenes para compartir (1200×630) que salen al pegar el enlace en WhatsApp, X, Instagram…
import { Resvg } from '@resvg/resvg-js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const FONT = path.join(ROOT, 'fonts', 'ArchivoBlack-Regular.ttf');
const W = 1200, H = 630;
const LIME = '#c6ff00', PINK = '#ff2d95', MUTED = '#9a9ab0', BG = '#0a0a0f';

const x = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);

// Mismos colores que en la web
function hue(str) { let h = 0; for (const c of str) h = (h * 31 + c.codePointAt(0)) % 360; return h; }
function hsl(h, s, l) {
  s /= 100; l /= 100;
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}
const initials = (name) => name.split(/\s+/).filter((w) => /^\p{L}/u.test(w))
  .slice(0, 2).map((w) => w[0]).join('').toUpperCase();

function flagCode(s = '') {
  if (s.includes('🏴')) {
    const tag = [...s].map((c) => c.codePointAt(0)).filter((n) => n >= 0xe0061 && n <= 0xe007a)
      .map((n) => String.fromCharCode(n - 0xe0000)).join('');
    return ({ gbeng: 'ENG', gbsct: 'SCO', gbwls: 'WAL' })[tag] || 'GB';
  }
  if (!/\p{Regional_Indicator}/u.test(s)) return '';
  return [...s].map((c) => String.fromCharCode(c.codePointAt(0) - 0x1f1e6 + 65)).join('');
}

// Tamaño de letra para que el texto quepa en un ancho dado (Archivo Black es ancha: ~0,68 em por letra)
const fit = (text, maxW, maxSize) => Math.min(maxSize, Math.floor(maxW / (0.68 * [...text].length)));

function avatar(it, cx, cy, r, id) {
  const h = hue(it.name);
  const code = flagCode(it.icon);
  const ini = initials(it.name);
  return `
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${hsl(h, 95, 62)}"/><stop offset="1" stop-color="${hsl((h + 50) % 360, 95, 52)}"/>
    </linearGradient></defs>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id})"/>
    <text x="${cx}" y="${cy + r * 0.25}" font-size="${r * 0.72}" fill="#111" text-anchor="middle">${x(ini)}</text>
    ${code ? `
      <rect x="${cx + r * 0.45}" y="${cy + r * 0.62}" width="${r * 0.2 * code.length + r * 0.3}" height="${r * 0.42}"
        rx="${r * 0.21}" fill="${BG}" stroke="#2a2a38" stroke-width="${Math.max(2, r * 0.04)}"/>
      <text x="${cx + r * 0.6 + r * 0.1 * code.length}" y="${cy + r * 0.92}" font-size="${r * 0.24}"
        fill="#f4f4f8" text-anchor="middle">${code}</text>` : ''}`;
}

const frame = (inner) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Archivo Black">
  <defs>
    <radialGradient id="gl" cx="0" cy="0" r="0.8"><stop offset="0" stop-color="${LIME}" stop-opacity="0.16"/><stop offset="1" stop-color="${LIME}" stop-opacity="0"/></radialGradient>
    <radialGradient id="gr" cx="1" cy="0" r="0.8"><stop offset="0" stop-color="${PINK}" stop-opacity="0.16"/><stop offset="1" stop-color="${PINK}" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="${BG}"/>
  <rect width="${W}" height="${H}" fill="url(#gl)"/>
  <rect width="${W}" height="${H}" fill="url(#gr)"/>
  ${inner}
</svg>`;

const footer = (site) => `
  <text x="${W / 2}" y="${H - 26}" font-size="24" fill="${MUTED}" text-anchor="middle">VOTA EN <tspan fill="${LIME}">${x(site.toUpperCase())}</tspan></text>`;

export function duelSvg({ question, A, B, pctA, pctB, total, site }) {
  const side = (it, cx, pct, id, lead) => {
    const fs = fit(it.name, 470, 56);
    return `
      ${avatar(it, cx, 270, 118, id)}
      <text x="${cx}" y="458" font-size="${fs}" fill="#f4f4f8" text-anchor="middle">${x(it.name)}</text>
      <text x="${cx}" y="500" font-size="24" fill="${MUTED}" text-anchor="middle">${x(it.subtitle)}</text>
      ${total ? `<text x="${cx}" y="566" font-size="56" fill="${lead ? LIME : MUTED}" text-anchor="middle">${pct}%</text>` : ''}`;
  };
  const q = question.toUpperCase();
  return frame(`
    <text x="${W / 2}" y="82" font-size="${fit(q, 1080, 44)}" fill="#f4f4f8" text-anchor="middle">${x(q)}</text>
    ${side(A, 300, pctA, 'ga', pctA >= pctB)}
    ${side(B, 900, pctB, 'gb', pctB >= pctA)}
    <circle cx="600" cy="270" r="56" fill="${BG}" stroke="${PINK}" stroke-width="6"/>
    <text x="600" y="286" font-size="40" fill="${PINK}" text-anchor="middle">VS</text>
    ${total ? '' : `<text x="${W / 2}" y="566" font-size="34" fill="${LIME}" text-anchor="middle">¿TÚ QUÉ DICES?</text>`}
    ${footer(site)}`);
}

export function rankSvg({ title, items, site }) {
  const rows = items.slice(0, 5).map((it, i) => {
    const y = 160 + i * 84;
    return `
      <rect x="90" y="${y - 38}" width="1020" height="72" rx="18" fill="#15151d" stroke="${i === 0 ? '#ffd23f' : '#2a2a38'}" stroke-width="2"/>
      <text x="140" y="${y + 13}" font-size="34" fill="${i === 0 ? '#ffd23f' : MUTED}" text-anchor="middle">${i + 1}</text>
      ${avatar({ ...it, icon: '' }, 225, y - 2, 28, 'r' + i)}
      <text x="280" y="${y + 11}" font-size="${fit(it.name, 640, 32)}" fill="#f4f4f8">${x(it.name)}</text>
      <text x="1080" y="${y + 12}" font-size="32" fill="${LIME}" text-anchor="end">${Math.round(it.rating)}</text>`;
  }).join('');
  const t = ('RANKING: ' + title).toUpperCase();
  return frame(`
    <text x="${W / 2}" y="76" font-size="${fit(t, 1080, 46)}" fill="#f4f4f8" text-anchor="middle">${x(t)}</text>
    ${rows}
    ${footer(site)}`);
}

export function toPng(svg) {
  return new Resvg(svg, {
    font: { fontFiles: [FONT], loadSystemFonts: false, defaultFontFamily: 'Archivo Black' },
  }).render().asPng();
}

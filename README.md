# ¿Quién es mejor?

Web de duelos: la gente vota entre dos opciones y el ranking (sistema Elo, como en el ajedrez) se mueve en directo.

## Arrancar en tu PC
```
npm install
node server.js
```
Abre http://localhost:3000. Necesita Node 22.5 o superior.

## Enlaces para compartir (con imagen de vista previa)
- Un duelo: `/d/22-23`. Al pegarlo en WhatsApp, X, etc. sale una imagen con los porcentajes en directo.
- Un ranking: `/r/cracks`, `/r/leyendas`, `/r/gta-coches`. La imagen muestra el top 5.
- Imágenes sueltas (útiles para tus vídeos): `/og/d-22-23.png` y `/og/r-cracks.png`.
- Cuando tengas dominio, pon `"siteUrl": "https://tudominio.com"` en `config.json`.
- Fuente de las imágenes: Archivo Black (licencia libre OFL, en `fonts/`).

## Cambiar cosas
- **Jugadores, coches y categorías:** `seed.json`. Puedes añadir elementos o categorías nuevas y se cargan al reiniciar, sin perder los votos.
- **Nombre, eslogan y enlaces a tus canales:** `config.json`.
- **Anuncios:** cuando Google AdSense te apruebe, pega su script en `public/index.html` y pon `"adsEnabled": true`.

## Datos
- `data.db`: todos los votos (SQLite). Haz copia de seguridad de vez en cuando.
- `.secret`: clave para firmar los duelos. No la compartas.

## Antitrampas incluido
- Cada duelo va firmado y solo se puede votar una vez.
- Límite de 40 votos por minuto por IP.

## Publicarla en internet
Cualquier hosting que ejecute Node y guarde archivos sirve (Render, Railway, Fly.io o un VPS barato).
Comando de arranque: `node server.js`. Variables opcionales: `PORT`, `DB_PATH` (ruta a un disco persistente), `SECRET`.

# Publicar la web gratis (0 €)

Necesitas 3 cuentas gratuitas, **sin tarjeta**: GitHub, Turso y Render.
Las cuentas y contraseñas las creas tú; lo demás lo puede hacer Claude contigo.

## 1. GitHub: guarda el código
1. Crea una cuenta en https://github.com
2. Crea un repositorio nuevo llamado `quienmejor` (puede ser privado).
3. En el repositorio: *Add file* → *Upload files* y arrastra el contenido de la carpeta `web-quien-es-mejor`,
   **menos** `node_modules`, `data.db*` y `.secret`. Luego pulsa *Commit changes*.

## 2. Turso: guarda los votos para siempre
1. Crea una cuenta en https://turso.tech (vale con entrar con GitHub).
2. Crea una base de datos (*Create Database*), con el nombre `quienmejor` y la región más cercana (Europa).
3. Copia dos cosas:
   - **URL** de la base de datos (empieza por `libsql://…`)
   - **Token**: botón *Create Token*.

## 3. Render: enciende la web en internet
1. Crea una cuenta en https://render.com (vale con entrar con GitHub).
2. *New* → *Blueprint* → elige el repositorio `quienmejor`. Render lee `render.yaml` y lo configura solo.
3. Te pedirá dos valores: pega la **URL** en `TURSO_DATABASE_URL` y el **token** en `TURSO_AUTH_TOKEN`.
4. Pulsa *Apply*. En 2–3 minutos tendrás la web en `https://quienmejor.onrender.com` (o un nombre parecido).

## Ten en cuenta (plan gratis)
- Si nadie entra en 15 minutos, la web "se duerme" y la siguiente visita tarda unos 30 s en cargar.
- Los votos **no** se pierden, porque están en Turso.
- Cuando compres dominio: en Render → *Settings* → *Custom Domain*. Añade también la variable `SITE_URL=https://tudominio.com`.

# API de la biblioteca (ejemplo del curso, S26)

API REST en Node.js (Express) sobre el esquema `segura` de S24. Es el punto de partida del laboratorio S26 y el modelo para la API del proyecto.

## Cómo levantarla

Desde `entorno-docker/`:

```bash
# 1. La base: esquema, datos y roles (en postgres/scripts/)
docker compose exec postgres psql -U curso -d curso -f /scripts/S24-biblioteca-segura.sql
docker compose exec postgres psql -U curso -d curso -f /scripts/S24-roles-biblioteca.sql

# 2. El código: copiar el CONTENIDO de esta carpeta en node/proyecto/
#    (package.json debe quedar en node/proyecto/package.json; el "/." final
#    copia el contenido y no la carpeta)
cp -R <ruta>/S26-api-biblioteca/. node/proyecto/

# 3. Arrancar (o reiniciar) el contenedor: hace npm install y npm run dev
docker compose up -d node
docker compose restart node
docker compose logs -f node
```

En los logs debe aparecer:

```
Verificando las conexiones a PostgreSQL...
  autenticador  → rol s24_autenticador
  lector        → rol s24_lector
  bibliotecario → rol s24_bibliotecario
  administrador → rol s24_administrador
  auditor       → rol s24_auditor
API en http://localhost:3000  ·  documentación en http://localhost:3000/docs
```

Si en vez de eso aparece `password authentication failed for user "s24_…"`, falta correr `S24-roles-biblioteca.sql`. Con `npm run dev`, el servidor se reinicia solo cada vez que se guarda un archivo de `src/`. Para eso se usa `nodemon --legacy-watch` (revisa los archivos cada cierto tiempo) y no `node --watch`: con Podman en Mac, y a veces con Docker en Windows, los avisos de cambio de archivos no llegan al contenedor y `node --watch` nunca se entera.

## Cómo probarla

- **En el navegador:** `http://localhost:3000/docs` (Scalar). Hacer `POST /login`, copiar el token, pegarlo en la autenticación (*Bearer*) y probar las demás rutas con "Test Request". La página de Scalar carga sus scripts desde internet.
- **Con la colección:** [`pruebas.http`](pruebas.http), en VS Code con la extensión REST Client.
- **Con curl:**

  ```bash
  curl -s localhost:3000/login -H 'Content-Type: application/json' \
       -d '{"usuario":"marta","contrasena":"biblioteca2026"}'
  # copiar el token
  curl -s localhost:3000/libros?q=borges -H 'Authorization: Bearer <token>'
  ```

Cuentas de prueba (contraseña `biblioteca2026` para todas): `valentina` y `camila` (lector), `marta` (bibliotecario), `jorge` (administrador), `lucia` (auditor).

## Estructura

```
package.json         dependencias con versión exacta; "dev" usa nodemon
public/index.html    aquí va la GUI (mismo origen que la API: sin CORS)
pruebas.http         colección de pruebas
src/
  app.js             arma Express: JSON, documentación, rutas, 404, errores
  db.js              un pool de conexiones por perfil, cada uno con su rol
  auth.js            POST /login, POST /logout y el middleware requiere(...)
  errores.js         errores de PostgreSQL (SQLSTATE) → códigos HTTP
  openapi.js         definición general de OpenAPI (esquemas, respuestas comunes)
  rutas/
    libros.js        GET/POST /libros, GET/PUT/DELETE /libros/{isbn}
    prestamos.js     GET/POST /prestamos
```

## Variables de entorno

| Variable | Por defecto | Para qué |
|---|---|---|
| `PGHOST`, `PGPORT`, `PGDATABASE` | `localhost`, `5432`, `curso` | Servidor y base (el entorno Docker ya las define) |
| `DB_USUARIO_<PERFIL>`, `DB_CLAVE_<PERFIL>` | Los roles `s24_*` | Rol y contraseña de cada perfil: `AUTENTICADOR`, `LECTOR`, `BIBLIOTECARIO`, `ADMINISTRADOR`, `AUDITOR` |
| `PORT` | `3000` | Puerto de la API |

`PGUSER` y `PGPASSWORD` (que en el entorno valen `curso`, superusuario) **no se usan** a propósito. Al arrancar, la API se niega a seguir si algún perfil se conecta como superusuario.

## Decisiones de diseño (para comparar con las del proyecto)

- **Un pool por perfil.** Cada petición usa el rol de PostgreSQL de quien inició sesión. Si una ruta se programa mal, la base responde `permission denied` (403).
- **Las reglas están en la base.** El préstamo se hace con `CALL registrar_prestamo`, no con un `INSERT`. La API no repite validaciones: traduce los errores (`errores.js`).
- **Consultas parametrizadas siempre** (`$1`, `$2`, …). Nunca se pega un dato del cliente al texto del SQL.
- **Sesión simple.** Token aleatorio en memoria; se pierde al reiniciar el servidor (con `npm run dev`, cada vez que se guarda un archivo). El proyecto no pide JWT.
- **Bajas como inactivación.** `DELETE /libros/{isbn}` marca `activo = false`; el rol del bibliotecario no tiene `DELETE`.
- **Fechas como texto.** `db.js` hace que las columnas `date` lleguen como `'2026-12-01'` y no como un `Date` de JavaScript corrido por la zona horaria.
- **Contraseñas en el código solo como valores por defecto de desarrollo.** En un servidor real vendrían de variables de entorno y no se versionarían.

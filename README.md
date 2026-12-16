# Proyecto final Bases de Datos - Sistema de préstamo de biblioteca

## Integrantes

- Andrés Felipe Escobar Buitron
- Miguel Angel Lasso Troncoso
- Juan David Ramirez Arriaga
- Sebastián Arango Belalcazar
## Cómo correr el proyecto

El proyecto corre sobre el entorno Docker del curso (`entorno-docker/`), que trae PostgreSQL y Node.js. Este repositorio tiene tres carpetas que se copian dentro de ese entorno:

| Carpeta del repositorio | Se copia a | Para qué sirve |
|---|---|---|
| `postgres/init/` | `entorno-docker/postgres/init/` | Scripts que crean el esquema, cargan los datos, la programación, las vistas, las cuentas y los roles |
| `postgres/scripts/` | `entorno-docker/postgres/scripts/` | Scripts de carga, pruebas y los CSV semilla (`datos-semilla/`) |
| `api/` (su contenido) | `entorno-docker/node/proyecto/` | API REST y GUI |

**Requisitos:** Docker Desktop encendido y el entorno del curso levantado (`docker compose up -d`). Todos los comandos se ejecutan desde la carpeta `entorno-docker/`.

### 1. Crear el esquema y cargar todo

Ejecutar los seis scripts **en este orden**, uno por uno:

```
docker compose exec postgres psql -U curso -d curso -f /docker-entrypoint-initdb.d/01_esquema.sql
docker compose exec postgres psql -U curso -d curso -f /docker-entrypoint-initdb.d/02_datos.sql
docker compose exec postgres psql -U curso -d curso -f /docker-entrypoint-initdb.d/03_programacion.sql
docker compose exec postgres psql -U curso -d curso -f /docker-entrypoint-initdb.d/04_vistas.sql
docker compose exec postgres psql -U curso -d curso -f /docker-entrypoint-initdb.d/05_cuentas_prueba.sql
docker compose exec postgres psql -U curso -d curso -f /docker-entrypoint-initdb.d/06_roles.sql
```

| Script | Qué hace |
|---|---|
| `01_esquema.sql` | Crea el esquema `biblioteca` (borra el anterior si existía) con sus tablas y vistas |
| `02_datos.sql` | Carga libros, ejemplares, lectores, personal, préstamos y devoluciones de prueba (ver datos semilla) |
| `03_programacion.sql` | Procedimientos `registrar_devolucion` y `registrar_prestamo`, y el trigger `trg_validar_prestamo` |
| `04_vistas.sql` | Vistas y funciones de consulta: catálogo, lectores, los cuatro reportes, `prestamos_de` y `en_mora` |
| `05_cuentas_prueba.sql` | Una cuenta de prueba por perfil, con la contraseña guardada como hash bcrypt |
| `06_roles.sql` | Roles de PostgreSQL por perfil y sus permisos |

El orden importa: los datos se cargan **antes** de la programación, porque el trigger rechazaría los préstamos históricos. Los roles van al final, porque sus permisos se dan sobre todo lo anterior. Solo se recrea el esquema `biblioteca`: no se tocan los demás esquemas del curso. Si se parte de un volumen de PostgreSQL vacío, Docker ejecuta estos scripts automáticamente al crear la base, en orden alfabético.

### 2. Datos semilla

`02_datos.sql` importa los datos semilla de `postgres/scripts/datos-semilla/` con `carga-libros.sql`, `carga-lectores.sql` y `datos-prueba.sql`. Por eso la carpeta `postgres/scripts/` debe estar copiada en el entorno. Quedan cargados:

- 32 libros y 94 ejemplares (`libros_semilla.csv`).
- 20 lectores (`lectores_semilla.csv`) y 4 empleados.
- 24 préstamos y 15 devoluciones. Las fechas son relativas al día de la carga, así que los préstamos vencidos dependen de cuándo se cargó.

Para cargar otro archivo (por ejemplo el CSV propio del equipo, o las versiones con errores intencionales para probar la validación):

```
docker compose exec postgres psql -U curso -d curso -v archivo=/scripts/datos-semilla/libros_propio.csv -f /scripts/carga-libros.sql
docker compose exec postgres psql -U curso -d curso -v archivo=/scripts/datos-semilla/lectores_semilla_con_errores.csv -f /scripts/carga-lectores.sql
```

Las filas mal formadas o repetidas no se cargan: quedan registradas con su motivo en la tabla `carga.rechazo_carga`.

### 3. Levantar la API y la GUI

1. Copiar el **contenido** de la carpeta `api/` en `entorno-docker/node/proyecto/` (el `package.json` debe quedar en `node/proyecto/package.json`):
   - Windows: `xcopy api\* entorno-docker\node\proyecto\ /E /I /Y`
   - Linux o macOS: `cp -r api/. entorno-docker/node/proyecto/`
2. Arrancar el contenedor, que instala las dependencias:
   ```
   docker compose up -d node
   docker compose restart node
   docker compose logs -f node
   ```
   El registro debe terminar con `API en http://localhost:3000 · documentación en http://localhost:3000/docs`.
3. Abrir en el navegador:
   - Interfaz web: http://localhost:3000/
   - Documentación de la API (OpenAPI): http://localhost:3000/docs

La API nunca se conecta con el usuario `curso`: usa los roles `bib_*` (contraseñas en la sección Hito 5).

### Cuentas de prueba

La contraseña de las cuatro es `biblioteca2026` (solo desarrollo).

| Usuario | Perfil | Persona |
|---|---|---|
| `valentina` | Lector | Valentina López Díaz |
| `carolina` | Bibliotecario | Carolina Mejía Soto |
| `elena` | Administrador | Elena Prado Ríos |
| `hector` | Auditor | Héctor Salazar Mora |

Cada perfil ve en la interfaz solo las opciones que le corresponden, y la base de datos refuerza esas restricciones con los permisos de cada rol.

### Pruebas

```
docker compose exec postgres psql -U curso -d curso -f /scripts/pruebas-programacion.sql
docker compose exec postgres psql -U curso -d curso -f /scripts/pruebas-permisos.sql
docker compose exec postgres psql -U curso -d curso -f /scripts/pruebas-cuentas.sql
```

Cada línea imprime `PASA` o `FALLA`, y todas terminan en `ROLLBACK`, así que no dejan datos. Las peticiones de la API, con casos que deben pasar y casos que deben fallar para cada perfil, están en `api/pruebas.http`.

## API REST

La documentación completa y probable desde el navegador está en http://localhost:3000/docs. Los reportes y los errores usan los códigos HTTP habituales: 401 sin sesión, 403 con el perfil equivocado, 404 si no existe, 409 si está repetido y 422 cuando una regla de negocio lo rechaza.

| Método | Ruta | Perfil | Qué hace en la base |
|---|---|---|---|
| POST | `/login` | Público | Llama a `datos_login` y compara con bcrypt |
| POST | `/logout` | Con sesión | Cierra la sesión |
| GET | `/libros` | Lector, bibliotecario | Consulta la vista `catalogo` |
| GET | `/libros/{isbn}` | Lector, bibliotecario | Un libro de la vista `catalogo` |
| POST | `/libros` | Bibliotecario | `INSERT` en `libro` |
| PUT | `/libros/{isbn}` | Bibliotecario | `UPDATE` en `libro` |
| DELETE | `/libros/{isbn}` | Bibliotecario | Baja del libro (`activo = false`) |
| POST | `/libros/{isbn}/ejemplares` | Bibliotecario | `INSERT` en `ejemplar` |
| GET | `/lectores` | Bibliotecario | Vista `lectores` |
| GET | `/lectores/{documento}` | Bibliotecario | Vista `lectores` y función `en_mora` |
| POST | `/lectores` | Bibliotecario | `INSERT` en la vista `lectores` |
| PUT | `/lectores/{documento}` | Bibliotecario | `UPDATE` en la vista `lectores` |
| DELETE | `/lectores/{documento}` | Bibliotecario | Baja del lector (`activo = false`) |
| GET | `/lectores/mis-prestamos` | Lector | Función `prestamos_de` con el documento de la sesión |
| GET | `/prestamos` | Bibliotecario | Lista de préstamos (con `?abiertos=true` solo los abiertos) |
| POST | `/prestamos` | Bibliotecario | `CALL registrar_prestamo` |
| POST | `/prestamos/{id}/devolucion` | Bibliotecario | `CALL registrar_devolucion` |
| GET | `/ejemplares/disponibles` | Bibliotecario | Ejemplares con estado `disponible` |
| GET | `/reportes/top-libros` | Auditor | Vista `top_libros` (los 20 más prestados) |
| GET | `/reportes/lectores-que-mas-leen` | Auditor | Vista `lectores_que_mas_leen` |
| GET | `/reportes/morosos` | Auditor | Vista `morosos` |
| GET | `/reportes/avisos-mora` | Auditor | Vista `avisos_mora` (datos de contacto) |
| GET | `/cuentas` | Administrador | Vista `cuentas_bibliotecario` (sin hashes) |
| POST | `/cuentas` | Administrador | `CALL crear_cuenta_bibliotecario` (el hash bcrypt se calcula en la API) |
| PATCH | `/cuentas/{usuario}/estado` | Administrador | `CALL cambiar_estado_cuenta` |

--- 

## Hito 4: programación en la base de datos

Este hito agrega a la base de datos un procedimiento almacenado y un trigger que hacen cumplir las reglas de negocio del sistema de préstamos.

Definiciones usadas en todo el hito: un préstamo está **abierto** si no tiene una devolución asociada, y un lector está **en mora** si tiene un préstamo abierto cuya `fecha_vencimiento` ya pasó.

### Archivos del hito

- `postgres/scripts/programacion.sql`: procedimiento `registrar_devolucion` y trigger `trg_validar_prestamo`.
- `postgres/scripts/pruebas-programacion.sql`: seis casos de prueba. Todo corre dentro de una transacción que termina en `ROLLBACK`, así que no deja datos.
- `postgres/init/`: `01_esquema.sql` (esquema), `02_datos.sql` (carga de libros, lectores y datos de prueba) y `03_programacion.sql` (procedimiento y trigger), que se ejecutan en ese orden al crear la base.
- `evidencia-hito4/`: captura de la corrida de las pruebas.

### Procedimiento almacenado: `registrar_devolucion`

El procedimiento `registrar_devolucion(p_id_prestamo, p_id_bibliotecario)` se invoca con `CALL` y registra la devolución de un libro prestado. Primero valida que el préstamo exista, que no tenga ya una devolución y que la fecha de devolución no sea anterior a la fecha del préstamo; si alguna condición falla, aborta con `RAISE EXCEPTION` y un mensaje claro. Si todo es válido, inserta una fila en `devolucion` con `fecha_devolucion = CURRENT_DATE` y deja el ejemplar en estado `disponible`. Si la devolución se hace después de `fecha_vencimiento`, emite un `RAISE NOTICE` con los días de mora. No usa `COMMIT`, de modo que puede llamarse dentro de bloques de manejo de errores y transacciones externas.

### Trigger: `trg_validar_prestamo`

El trigger se ejecuta antes de cada `INSERT` en `prestamo` (`BEFORE INSERT ... FOR EACH ROW`) mediante la función `validar_prestamo()`. Hace cumplir las reglas de la sección 3.2 del documento del proyecto: un lector con préstamos en mora no puede pedir nuevos préstamos y puede tener como máximo 3 préstamos abiertos a la vez. Si alguna validación falla, rechaza el préstamo con `RAISE EXCEPTION` y un mensaje claro. Actúa sobre el `INSERT`, no sobre el paso del tiempo. Las validaciones son:

- Quien pide el préstamo debe ser un usuario con rol `lector`, y quien lo registra debe tener rol `bibliotecario`.
- El lector no puede tener préstamos vencidos sin devolver.
- El lector no puede tener ya 3 préstamos abiertos.
- El ejemplar debe existir, estar `disponible` y no tener otro préstamo abierto.

Si todas las validaciones pasan, el trigger deja el ejemplar en estado `prestado`, para mantener consistente el estado guardado en `ejemplar`. Bloquea las filas del lector y del ejemplar para evitar préstamos simultáneos que superen el límite o presten dos veces la misma copia.

### Cómo probarlo

Desde la carpeta del entorno Docker del curso, con la base ya cargada con el esquema y los datos:

```
docker compose exec postgres psql -U curso -d curso -f /scripts/programacion.sql
docker compose exec postgres psql -U curso -d curso -f /scripts/pruebas-programacion.sql
```

Cada prueba imprime `PASA` o `FALLA`:

1. Préstamo válido: se inserta.
2. Lector moroso: el trigger lo rechaza (se muestran sus préstamos antes y después).
3. Cuarto préstamo de un lector con 3 abiertos: el trigger lo rechaza.
4. Devolución en mora: el procedimiento la registra y avisa los días de retraso.
5. Devolución de un préstamo que no existe: el procedimiento la rechaza.
6. Devolución de un préstamo ya devuelto: el procedimiento la rechaza.

Datos usados: lector moroso `id_usuario = 14`, bibliotecario `id_usuario = 21` y lectores `15` y `16` para los casos válidos y el del límite.

### Evidencia

Corrida de `pruebas-programacion.sql` con las seis pruebas en `PASA`:

![Evidencia de las pruebas del Hito 4](evidencia-hito4/evidencia-pruebas.png)

## Hito 5: seguridad (roles y permisos)

Cada perfil de la aplicación se respalda en un rol de PostgreSQL propio, con solo los privilegios que necesita. Ningún rol es superusuario, y la aplicación nunca se conecta con el usuario `curso`.

La matriz completa de permisos, con la justificación de cada decisión, está en [`postgres/matriz-permisos.md`](postgres/matriz-permisos.md).

### Roles y contraseñas de desarrollo

| Rol | Perfil | Contraseña (solo desarrollo) |
|---|---|---|
| `bib_lector` | Lector | `lector2026` |
| `bib_bibliotecario` | Bibliotecario | `bibliotecario2026` |
| `bib_administrador` | Administrador | `administrador2026` |
| `bib_auditor` | Auditor | `auditor2026` |
| `bib_login` | Verifica el login | `login2026` |

Estas contraseñas son de desarrollo. En un despliegue real se cambian y se leen de variables de entorno.

### Archivos

- `postgres/scripts/roles.sql`: crea los roles y da los permisos. Se puede correr varias veces.
- `postgres/scripts/pruebas-permisos.sql`: por cada rol, operaciones que deben pasar y operaciones que deben ser negadas con `permission denied`. Cada línea imprime `PASA` o `FALLA` y termina en `ROLLBACK`.
- `postgres/init/`: los scripts de esta carpeta se ejecutan en orden al crear la base. Los roles van al final, porque sus permisos se dan sobre todo lo anterior.

### Cómo probarlo

```
docker compose exec postgres psql -U curso -d curso -f /scripts/roles.sql
docker compose exec postgres psql -U curso -d curso -f /scripts/pruebas-permisos.sql
```

### Respaldo y restauración

```
docker compose exec postgres pg_dump -U curso -d curso -n biblioteca -Fc -f /tmp/biblioteca.dump
docker compose exec postgres psql -U curso -d curso -c "CREATE DATABASE copia;"
docker compose exec postgres pg_restore -U curso -d copia /tmp/biblioteca.dump
```

Para comprobar el respaldo se cuentan las filas de las tablas en las dos bases y deben coincidir. El archivo `.dump` no se sube al repositorio (está en `.gitignore`).

El respaldo conserva los permisos de cada objeto, pero **no los roles**, porque pertenecen al servidor y no a la base. Para restaurar en otro servidor hay que crear los roles antes, con `roles.sql`, o respaldarlos con `pg_dumpall --roles-only`.

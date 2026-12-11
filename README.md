# Proyecto final Bases de Datos - Sistema de préstamo de biblioteca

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

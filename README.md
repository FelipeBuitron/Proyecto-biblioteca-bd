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

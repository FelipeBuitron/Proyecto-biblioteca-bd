-- pruebas-programacion.sql (Hito 4)
-- Prueba el procedimiento registrar_devolucion y el trigger de prestamos.
-- Todo corre dentro de una transaccion que termina en ROLLBACK: no deja datos.
-- Datos usados (datos-prueba.sql): bibliotecario 21, lector moroso 14
-- (su prestamo con el ejemplar 9780000000005-1 siempre esta vencido),
-- lectores sin prestamos abiertos 15 a 20.
-- SUPUESTO a confirmar con Miguel: CALL registrar_devolucion(id_prestamo, id_bibliotecario)

SET search_path TO biblioteca;
BEGIN;

\echo ===== PRUEBA 1: prestamo valido (debe insertarse) =====
DO $$
BEGIN
  INSERT INTO prestamo (id_ejemplar, id_lector, id_bibliotecario, fecha_prestamo, fecha_vencimiento)
  VALUES ('9780000000017-1', 15, 21, CURRENT_DATE, CURRENT_DATE + 14);
  RAISE NOTICE 'PASA 1: prestamo valido insertado';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'FALLA 1: no se pudo insertar un prestamo valido: %', SQLERRM;
END $$;

\echo ===== PRUEBA 2: lector moroso (14) no puede pedir prestado =====
\echo --- ANTES: prestamos sin devolver del lector 14
SELECT p.id_prestamo, p.id_ejemplar, p.fecha_vencimiento
FROM prestamo p
WHERE p.id_lector = 14
  AND NOT EXISTS (SELECT 1 FROM devolucion d WHERE d.id_prestamo = p.id_prestamo);
DO $$
BEGIN
  INSERT INTO prestamo (id_ejemplar, id_lector, id_bibliotecario, fecha_prestamo, fecha_vencimiento)
  VALUES ('9780000000032-1', 14, 21, CURRENT_DATE, CURRENT_DATE + 14);
  RAISE NOTICE 'FALLA 2: el trigger debio rechazar al lector moroso';
EXCEPTION
  WHEN raise_exception THEN RAISE NOTICE 'PASA 2: rechazado con mensaje: %', SQLERRM;
  WHEN OTHERS THEN RAISE NOTICE 'FALLA 2: error inesperado: %', SQLERRM;
END $$;
\echo --- DESPUES: total de prestamos del lector 14 (debe seguir en 1)
SELECT count(*) AS prestamos_lector_14 FROM prestamo WHERE id_lector = 14;

\echo ===== PRUEBA 3: lector con 3 prestamos activos no puede pedir un cuarto =====
DO $$
BEGIN
  INSERT INTO prestamo (id_ejemplar, id_lector, id_bibliotecario, fecha_prestamo, fecha_vencimiento)
  VALUES ('9780000000001-1', 16, 21, CURRENT_DATE, CURRENT_DATE + 14),
         ('9780000000001-2', 16, 21, CURRENT_DATE, CURRENT_DATE + 14),
         ('9780000000001-3', 16, 21, CURRENT_DATE, CURRENT_DATE + 14);
  BEGIN
    INSERT INTO prestamo (id_ejemplar, id_lector, id_bibliotecario, fecha_prestamo, fecha_vencimiento)
    VALUES ('9780000000014-1', 16, 21, CURRENT_DATE, CURRENT_DATE + 14);
    RAISE NOTICE 'FALLA 3: el trigger debio rechazar el cuarto prestamo';
  EXCEPTION WHEN raise_exception THEN
    RAISE NOTICE 'PASA 3: rechazado con mensaje: %', SQLERRM;
  END;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'FALLA 3: error inesperado: %', SQLERRM;
END $$;

\echo ===== PRUEBA 4: devolucion en mora (prestamo del lector 14, siempre vencido) =====
DO $$
DECLARE v_id integer; n integer; est varchar;
BEGIN
  SELECT id_prestamo INTO v_id FROM prestamo
  WHERE id_lector = 14 AND id_ejemplar = '9780000000005-1';
  CALL registrar_devolucion(v_id, 21);
  SELECT count(*) INTO n FROM devolucion WHERE id_prestamo = v_id;
  SELECT estado INTO est FROM ejemplar WHERE id_ejemplar = '9780000000005-1';
  IF n = 1 AND est = 'disponible' THEN
    RAISE NOTICE 'PASA 4: devolucion registrada y ejemplar disponible';
  ELSE
    RAISE NOTICE 'FALLA 4: devoluciones=%, estado del ejemplar=%', n, est;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'FALLA 4: error inesperado: %', SQLERRM;
END $$;

\echo ===== PRUEBA 5: devolver un prestamo que no existe =====
DO $$
BEGIN
  CALL registrar_devolucion(99999, 21);
  RAISE NOTICE 'FALLA 5: debio fallar porque el prestamo no existe';
EXCEPTION
  WHEN raise_exception THEN RAISE NOTICE 'PASA 5: rechazado con mensaje: %', SQLERRM;
  WHEN OTHERS THEN RAISE NOTICE 'FALLA 5: error inesperado: %', SQLERRM;
END $$;

\echo ===== PRUEBA 6: devolver un prestamo que ya fue devuelto =====
DO $$
DECLARE v_id integer;
BEGIN
  SELECT id_prestamo INTO v_id FROM devolucion ORDER BY id_devolucion LIMIT 1;
  CALL registrar_devolucion(v_id, 21);
  RAISE NOTICE 'FALLA 6: debio fallar porque el prestamo % ya esta devuelto', v_id;
EXCEPTION
  WHEN raise_exception THEN RAISE NOTICE 'PASA 6: rechazado con mensaje: %', SQLERRM;
  WHEN OTHERS THEN RAISE NOTICE 'FALLA 6: error inesperado: %', SQLERRM;
END $$;

ROLLBACK;

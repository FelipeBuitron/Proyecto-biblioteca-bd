-- pruebas-cuentas.sql (Hito 5, Juan David)
-- Prueba registrar_prestamo, las reglas nuevas del trigger, las cuentas de
-- bibliotecario y datos_login. Cada linea imprime PASA o FALLA.
-- Todo corre dentro de BEGIN ... ROLLBACK: no deja datos.
-- Requiere 05_cuentas_prueba.sql. Datos usados: bibliotecario 21,
-- administradora 23, lector sin prestamos 1000000015.
-- Uso: docker compose exec postgres psql -U curso -d curso -f /scripts/pruebas-cuentas.sql

SET search_path TO biblioteca;
BEGIN;

-- Corre una sentencia que debe ser rechazada con un mensaje que contenga p_mensaje.
CREATE FUNCTION pg_temp.debe_fallar(p_caso text, p_sql text, p_mensaje text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%' || p_mensaje || '%' THEN
      RAISE NOTICE 'PASA %: rechazado con mensaje: %', p_caso, SQLERRM;
    ELSE
      RAISE NOTICE 'FALLA %: error distinto: %', p_caso, SQLERRM;
    END IF;
    RETURN;
  END;
  RAISE NOTICE 'FALLA %: debio rechazarse', p_caso;
END $$;

\echo ===== PRUEBA 1: registrar_prestamo crea el prestamo a 14 dias y marca el ejemplar =====
DO $$
DECLARE v_dias integer; v_estado varchar;
BEGIN
  CALL registrar_prestamo('1000000015', '9780000000017-1', 21);
  SELECT p.fecha_vencimiento - p.fecha_prestamo, e.estado INTO v_dias, v_estado
  FROM prestamo p
  JOIN ejemplar e ON e.id_ejemplar = p.id_ejemplar
  WHERE p.id_ejemplar = '9780000000017-1'
    AND NOT EXISTS (SELECT 1 FROM devolucion d WHERE d.id_prestamo = p.id_prestamo);
  IF v_dias = 14 AND v_estado = 'prestado' THEN
    RAISE NOTICE 'PASA 1: prestamo a 14 dias y ejemplar prestado';
  ELSE
    RAISE NOTICE 'FALLA 1: dias=%, estado=%', v_dias, v_estado;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'FALLA 1: error inesperado: %', SQLERRM;
END $$;

\echo ===== PRUEBAS 2 a 5: prestamos que deben rechazarse =====
SELECT pg_temp.debe_fallar('2 (documento que no existe)',
  $$CALL registrar_prestamo('9999999999', '9780000000032-1', 21)$$, 'No existe un lector') \g /dev/null
SELECT pg_temp.debe_fallar('3 (lector moroso)',
  $$CALL registrar_prestamo('1000000014', '9780000000032-1', 21)$$, 'prestamos vencidos') \g /dev/null
UPDATE usuario SET activo = false WHERE documento = '1000000016';
SELECT pg_temp.debe_fallar('4 (lector dado de baja)',
  $$CALL registrar_prestamo('1000000016', '9780000000032-1', 21)$$, 'inactivo') \g /dev/null
UPDATE libro SET activo = false WHERE isbn = '9780000000032';
SELECT pg_temp.debe_fallar('5 (libro dado de baja)',
  $$CALL registrar_prestamo('1000000017', '9780000000032-1', 21)$$, 'dado de baja') \g /dev/null

\echo ===== PRUEBA 6: la administradora crea una cuenta de bibliotecario =====
DO $$
DECLARE v_perfil varchar; v_creada_por varchar;
BEGIN
  CALL crear_cuenta_bibliotecario('prueba_bib', '$2b$10$FXdP60cETqhYxIMS4KOJ8etZ9FN/.atE9TXph5IbUTI/or0o6EeAS',
                                  '2000000099', 'Persona de Prueba', NULL, 23);
  SELECT u.rol, a.nombre_usuario INTO v_perfil, v_creada_por
  FROM cuenta c
  JOIN usuario u ON u.id_usuario = c.id_usuario
  JOIN cuenta  a ON a.id_cuenta  = c.creada_por
  WHERE c.nombre_usuario = 'prueba_bib';
  IF v_perfil = 'bibliotecario' AND v_creada_por = 'elena' THEN
    RAISE NOTICE 'PASA 6: cuenta creada con perfil bibliotecario, creada por elena';
  ELSE
    RAISE NOTICE 'FALLA 6: perfil=%, creada_por=%', v_perfil, v_creada_por;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'FALLA 6: error inesperado: %', SQLERRM;
END $$;

\echo ===== PRUEBAS 7 a 11: cuentas que deben rechazarse =====
SELECT pg_temp.debe_fallar('7 (contrasena en texto plano)',
  $$CALL crear_cuenta_bibliotecario('otra', 'biblioteca2026', '2000000098', 'Otra', NULL, 23)$$, 'bcrypt') \g /dev/null
SELECT pg_temp.debe_fallar('8 (la crea un bibliotecario, no un administrador)',
  $$CALL crear_cuenta_bibliotecario('otra', '$2b$10$FXdP60cETqhYxIMS4KOJ8etZ9FN/.atE9TXph5IbUTI/or0o6EeAS', '2000000098', 'Otra', NULL, 21)$$, 'Solo un administrador') \g /dev/null
SELECT pg_temp.debe_fallar('9 (el documento es de un lector)',
  $$CALL crear_cuenta_bibliotecario('otra', '$2b$10$FXdP60cETqhYxIMS4KOJ8etZ9FN/.atE9TXph5IbUTI/or0o6EeAS', '1000000001', 'Otra', NULL, 23)$$, 'ya pertenece') \g /dev/null
SELECT pg_temp.debe_fallar('10 (nombre de usuario repetido)',
  $$CALL crear_cuenta_bibliotecario('carolina', '$2b$10$FXdP60cETqhYxIMS4KOJ8etZ9FN/.atE9TXph5IbUTI/or0o6EeAS', '2000000098', 'Otra', NULL, 23)$$, 'cuenta_nombre_usuario_key') \g /dev/null
SELECT pg_temp.debe_fallar('11 (desactivar la cuenta de la administradora)',
  format('CALL cambiar_estado_cuenta(%s, false)', (SELECT id_cuenta FROM cuenta WHERE nombre_usuario = 'elena')), 'no existe') \g /dev/null

\echo ===== PRUEBA 12: desactivar una cuenta se refleja en datos_login y en la vista =====
DO $$
DECLARE v_id integer; v_login boolean; v_vista boolean;
BEGIN
  SELECT id_cuenta INTO v_id FROM cuentas_bibliotecario WHERE nombre_usuario = 'prueba_bib';
  CALL cambiar_estado_cuenta(v_id, false);
  SELECT activa INTO v_login FROM datos_login('prueba_bib');
  SELECT activa INTO v_vista FROM cuentas_bibliotecario WHERE id_cuenta = v_id;
  IF v_login = false AND v_vista = false THEN
    RAISE NOTICE 'PASA 12: la cuenta quedo desactivada';
  ELSE
    RAISE NOTICE 'FALLA 12: datos_login=%, vista=%', v_login, v_vista;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'FALLA 12: error inesperado: %', SQLERRM;
END $$;

\echo ===== PRUEBA 13: hay una cuenta por perfil y todas guardan hash bcrypt con salt distinto =====
DO $$
DECLARE v_perfiles integer; v_cuentas integer; v_hashes integer;
BEGIN
  SELECT count(DISTINCT u.rol), count(*),
         count(DISTINCT c.contrasena) FILTER (WHERE c.contrasena LIKE '$2b$10$%')
  INTO v_perfiles, v_cuentas, v_hashes
  FROM cuenta c
  JOIN usuario u ON u.id_usuario = c.id_usuario
  WHERE c.nombre_usuario IN ('valentina', 'carolina', 'elena', 'hector');
  IF v_perfiles = 4 AND v_cuentas = 4 AND v_hashes = 4 THEN
    RAISE NOTICE 'PASA 13: 4 perfiles, 4 hashes distintos';
  ELSE
    RAISE NOTICE 'FALLA 13: perfiles=%, cuentas=%, hashes=%', v_perfiles, v_cuentas, v_hashes;
  END IF;
END $$;

ROLLBACK;

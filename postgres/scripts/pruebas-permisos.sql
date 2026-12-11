-- pruebas-permisos.sql (Hito 5)
-- Por cada rol: operaciones que deben ser negadas (permission denied)
-- y operaciones que deben pasar. Cada linea imprime PASA o FALLA.
-- Todo corre dentro de BEGIN ... ROLLBACK: no deja datos.
-- Uso: docker compose exec postgres psql -U curso -d curso -f /scripts/pruebas-permisos.sql

SET search_path TO biblioteca;
BEGIN;

\echo ===== Ningun rol es superusuario (rolsuper debe ser false en las cinco filas) =====
SELECT rolname, rolsuper FROM pg_roles WHERE rolname LIKE 'bib\_%' ORDER BY rolname;

\echo ===== LECTOR: todo lo siguiente debe ser NEGADO =====
SET ROLE bib_lector;
DO $$
DECLARE s text;
BEGIN
  FOREACH s IN ARRAY ARRAY[
    'SELECT 1 FROM libro LIMIT 1',
    'SELECT 1 FROM prestamo LIMIT 1',
    'CALL registrar_devolucion(24, 21)'
  ] LOOP
    BEGIN
      EXECUTE s;
      RAISE NOTICE 'FALLA (debia negarse): %', s;
    EXCEPTION
      WHEN insufficient_privilege THEN RAISE NOTICE 'PASA (negado): %', s;
      WHEN OTHERS THEN RAISE NOTICE 'FALLA (otro error: %): %', SQLERRM, s;
    END;
  END LOOP;
END $$;
RESET ROLE;

\echo ===== BIBLIOTECARIO: lo siguiente debe PASAR =====
SET ROLE bib_bibliotecario;
DO $$
DECLARE s text;
BEGIN
  FOREACH s IN ARRAY ARRAY[
    'SELECT 1 FROM libro LIMIT 1',
    'SELECT 1 FROM prestamo LIMIT 1'
  ] LOOP
    BEGIN
      EXECUTE s;
      RAISE NOTICE 'PASA (permitido): %', s;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'FALLA (%): %', SQLERRM, s;
    END;
  END LOOP;
END $$;
RESET ROLE;

\echo ===== BIBLIOTECARIO: lo siguiente debe ser NEGADO =====
SET ROLE bib_bibliotecario;
DO $$
DECLARE s text;
BEGIN
  FOREACH s IN ARRAY ARRAY[
    'SELECT 1 FROM usuario LIMIT 1',
    'DELETE FROM libro WHERE isbn = ''0''',
    'INSERT INTO prestamo (id_ejemplar, id_lector, id_bibliotecario, fecha_prestamo, fecha_vencimiento) VALUES (''9780000000017-1'', 15, 21, CURRENT_DATE, CURRENT_DATE + 14)',
    'UPDATE ejemplar SET estado = ''perdido'' WHERE id_ejemplar = ''0'''
  ] LOOP
    BEGIN
      EXECUTE s;
      RAISE NOTICE 'FALLA (debia negarse): %', s;
    EXCEPTION
      WHEN insufficient_privilege THEN RAISE NOTICE 'PASA (negado): %', s;
      WHEN OTHERS THEN RAISE NOTICE 'FALLA (otro error: %): %', SQLERRM, s;
    END;
  END LOOP;
END $$;
RESET ROLE;

\echo ===== ADMINISTRADOR: todo lo siguiente debe ser NEGADO =====
SET ROLE bib_administrador;
DO $$
DECLARE s text;
BEGIN
  FOREACH s IN ARRAY ARRAY[
    'SELECT 1 FROM cuenta LIMIT 1',
    'SELECT 1 FROM usuario LIMIT 1',
    'SELECT 1 FROM libro LIMIT 1',
    'CALL registrar_devolucion(24, 21)'
  ] LOOP
    BEGIN
      EXECUTE s;
      RAISE NOTICE 'FALLA (debia negarse): %', s;
    EXCEPTION
      WHEN insufficient_privilege THEN RAISE NOTICE 'PASA (negado): %', s;
      WHEN OTHERS THEN RAISE NOTICE 'FALLA (otro error: %): %', SQLERRM, s;
    END;
  END LOOP;
END $$;
RESET ROLE;

\echo ===== AUDITOR: todo lo siguiente debe ser NEGADO =====
SET ROLE bib_auditor;
DO $$
DECLARE s text;
BEGIN
  FOREACH s IN ARRAY ARRAY[
    'SELECT 1 FROM libro LIMIT 1',
    'SELECT 1 FROM prestamo LIMIT 1',
    'CALL registrar_devolucion(24, 21)'
  ] LOOP
    BEGIN
      EXECUTE s;
      RAISE NOTICE 'FALLA (debia negarse): %', s;
    EXCEPTION
      WHEN insufficient_privilege THEN RAISE NOTICE 'PASA (negado): %', s;
      WHEN OTHERS THEN RAISE NOTICE 'FALLA (otro error: %): %', SQLERRM, s;
    END;
  END LOOP;
END $$;
RESET ROLE;

\echo ===== LOGIN: nadie lee la tabla cuenta (donde estan los hashes) =====
SET ROLE bib_login;
DO $$
DECLARE s text;
BEGIN
  FOREACH s IN ARRAY ARRAY[
    'SELECT contrasena FROM cuenta LIMIT 1',
    'SELECT 1 FROM usuario LIMIT 1'
  ] LOOP
    BEGIN
      EXECUTE s;
      RAISE NOTICE 'FALLA (debia negarse): %', s;
    EXCEPTION
      WHEN insufficient_privilege THEN RAISE NOTICE 'PASA (negado): %', s;
      WHEN OTHERS THEN RAISE NOTICE 'FALLA (otro error: %): %', SQLERRM, s;
    END;
  END LOOP;
END $$;
RESET ROLE;

-- =====================================================================
-- PARTE 2: quitar los "/*" del inicio y los "*/" del final cuando existan
-- los objetos de Miguel y Juan David (y se hayan descomentado en roles.sql).
-- =====================================================================
/*
SET ROLE bib_lector;
DO $$
DECLARE s text;
BEGIN
  FOREACH s IN ARRAY ARRAY[
    'SELECT 1 FROM catalogo LIMIT 1',
    'SELECT 1 FROM prestamos_de(''1000000008'')'
  ] LOOP
    BEGIN
      EXECUTE s;
      RAISE NOTICE 'PASA (lector permitido): %', s;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'FALLA (%): %', SQLERRM, s;
    END;
  END LOOP;
END $$;
RESET ROLE;

-- Bibliotecario: el trigger del Hito 4 se dispara con un rol que NO es curso.
-- El moroso (lector 14) debe ser RECHAZADO POR LA REGLA, no por permisos.
-- El lector 15 debe pasar (el trigger actualiza ejemplar: necesita SECURITY DEFINER).
SET ROLE bib_bibliotecario;
DO $$
BEGIN
  BEGIN
    CALL registrar_prestamo('1000000014', '9780000000032-1', 21);
    RAISE NOTICE 'FALLA: el trigger debio rechazar al moroso';
  EXCEPTION
    WHEN raise_exception THEN RAISE NOTICE 'PASA (rechazado por la regla): %', SQLERRM;
    WHEN OTHERS THEN RAISE NOTICE 'FALLA (error distinto: %)', SQLERRM;
  END;
  BEGIN
    CALL registrar_prestamo('1000000015', '9780000000017-1', 21);
    RAISE NOTICE 'PASA (prestamo valido registrado por el procedimiento)';
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'FALLA (%)', SQLERRM;
  END;
  BEGIN
    CALL registrar_devolucion(24, 21);
    RAISE NOTICE 'PASA (devolucion registrada por el procedimiento)';
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'FALLA (%)', SQLERRM;
  END;
END $$;
RESET ROLE;

SET ROLE bib_administrador;
DO $$
BEGIN
  PERFORM 1 FROM cuentas_bibliotecario LIMIT 1;
  RAISE NOTICE 'PASA (administrador lee cuentas_bibliotecario)';
  BEGIN
    CALL cambiar_estado_cuenta(99999, false);
    RAISE NOTICE 'FALLA: debio decir que la cuenta no existe';
  EXCEPTION
    WHEN raise_exception THEN RAISE NOTICE 'PASA (rechazado por la regla): %', SQLERRM;
    WHEN OTHERS THEN RAISE NOTICE 'FALLA (error distinto: %)', SQLERRM;
  END;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'FALLA (%)', SQLERRM;
END $$;
RESET ROLE;

SET ROLE bib_auditor;
DO $$
DECLARE s text;
BEGIN
  FOREACH s IN ARRAY ARRAY[
    'SELECT 1 FROM top_libros LIMIT 1',
    'SELECT 1 FROM lectores_que_mas_leen LIMIT 1',
    'SELECT 1 FROM morosos LIMIT 1',
    'SELECT 1 FROM avisos_mora LIMIT 1'
  ] LOOP
    BEGIN
      EXECUTE s;
      RAISE NOTICE 'PASA (auditor permitido): %', s;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'FALLA (%): %', SQLERRM, s;
    END;
  END LOOP;
END $$;
RESET ROLE;

SET ROLE bib_login;
DO $$
BEGIN
  PERFORM 1 FROM datos_login('no_existe');
  RAISE NOTICE 'PASA (login ejecuta datos_login)';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'FALLA (%)', SQLERRM;
END $$;
RESET ROLE;
*/

ROLLBACK;

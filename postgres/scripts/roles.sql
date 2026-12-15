-- roles.sql (Hito 5)
-- Roles de PostgreSQL por perfil, con privilegios minimos.
-- Implementa la matriz de postgres/matriz-permisos.md.
-- Se puede correr varias veces. Va despues de crear todo lo del esquema.
-- Las contrasenas son de DESARROLLO y estan documentadas en el README.

\set ON_ERROR_STOP on
SET search_path TO biblioteca;

-- BLOQUE 1. Crear los roles si no existen (ninguno es superusuario ni dueno de nada)
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['bib_lector', 'bib_bibliotecario', 'bib_administrador',
                           'bib_auditor', 'bib_login']
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN', r);
    END IF;
  END LOOP;
END $$;

ALTER ROLE bib_lector        WITH LOGIN PASSWORD 'lector2026'        NOSUPERUSER NOCREATEDB NOCREATEROLE;
ALTER ROLE bib_bibliotecario WITH LOGIN PASSWORD 'bibliotecario2026' NOSUPERUSER NOCREATEDB NOCREATEROLE;
ALTER ROLE bib_administrador WITH LOGIN PASSWORD 'administrador2026' NOSUPERUSER NOCREATEDB NOCREATEROLE;
ALTER ROLE bib_auditor       WITH LOGIN PASSWORD 'auditor2026'       NOSUPERUSER NOCREATEDB NOCREATEROLE;
ALTER ROLE bib_login         WITH LOGIN PASSWORD 'login2026'         NOSUPERUSER NOCREATEDB NOCREATEROLE;

-- BLOQUE 2. Recoger todas las llaves (para poder correr el script varias veces)
REVOKE ALL ON SCHEMA biblioteca FROM bib_lector, bib_bibliotecario, bib_administrador, bib_auditor, bib_login;
REVOKE ALL ON ALL TABLES IN SCHEMA biblioteca FROM bib_lector, bib_bibliotecario, bib_administrador, bib_auditor, bib_login;
REVOKE ALL ON ALL ROUTINES IN SCHEMA biblioteca FROM bib_lector, bib_bibliotecario, bib_administrador, bib_auditor, bib_login;

-- Ninguna rutina es ejecutable por cualquiera: solo quien reciba un GRANT
REVOKE EXECUTE ON ALL ROUTINES IN SCHEMA biblioteca FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA biblioteca REVOKE EXECUTE ON ROUTINES FROM PUBLIC;

-- BLOQUE 3. Entrar al edificio: USAGE sobre el esquema, para los cinco roles
GRANT USAGE ON SCHEMA biblioteca
  TO bib_lector, bib_bibliotecario, bib_administrador, bib_auditor, bib_login;

-- BLOQUE 4. Bibliotecario, sobre lo que ya existe
GRANT SELECT, INSERT, UPDATE ON libro TO bib_bibliotecario;
GRANT SELECT, INSERT         ON ejemplar TO bib_bibliotecario;
GRANT SELECT ON prestamo, devolucion TO bib_bibliotecario;
GRANT EXECUTE ON PROCEDURE registrar_devolucion(integer, integer) TO bib_bibliotecario;

-- =====================================================================
-- PARTE 2: permisos sobre las vistas y funciones nuevas
-- =====================================================================
-- Objetos de Miguel (04_vistas.sql)
GRANT SELECT ON catalogo TO bib_lector, bib_bibliotecario;
GRANT EXECUTE ON FUNCTION prestamos_de(varchar) TO bib_lector;
GRANT SELECT, INSERT, UPDATE ON lectores TO bib_bibliotecario;
GRANT EXECUTE ON FUNCTION en_mora(integer) TO bib_bibliotecario;
GRANT SELECT ON top_libros, lectores_que_mas_leen, morosos, avisos_mora TO bib_auditor;

-- Objetos de Juan David: quitar los "--" cuando existan (las firmas pueden cambiar)
-- GRANT EXECUTE ON PROCEDURE registrar_prestamo(varchar, varchar, integer) TO bib_bibliotecario;
-- GRANT SELECT  ON cuentas_bibliotecario TO bib_administrador;
-- GRANT EXECUTE ON PROCEDURE crear_cuenta_bibliotecario(varchar, varchar, varchar, varchar, varchar, integer) TO bib_administrador;
-- GRANT EXECUTE ON PROCEDURE cambiar_estado_cuenta(integer, boolean) TO bib_administrador;
-- GRANT EXECUTE ON FUNCTION datos_login(varchar) TO bib_login;

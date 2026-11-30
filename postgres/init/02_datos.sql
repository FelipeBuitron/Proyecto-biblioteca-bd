-- 02_datos.sql (Hito 4)
-- Carga los datos del proyecto, en este orden:
--   1. libros y ejemplares (CSV semilla)
--   2. lectores (CSV semilla)
--   3. personal, prestamos y devoluciones de prueba
-- Va despues de 01_esquema.sql y antes de 03_programacion.sql: si el trigger
-- ya existiera, rechazaria los prestamos historicos de datos-prueba.sql.
-- Requiere que la carpeta /scripts del contenedor tenga estos archivos.

\set ON_ERROR_STOP on

\i /scripts/carga-libros.sql
;
\unset archivo

\i /scripts/carga-lectores.sql
;
\unset archivo

\i /scripts/datos-prueba.sql
;

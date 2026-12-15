-- 05_cuentas_prueba.sql (Hito 5, Juan David)
-- Una cuenta de prueba por perfil, sobre personas que ya cargo 02_datos.sql.
-- Contrasena de las cuatro (solo desarrollo): biblioteca2026
--
--   usuario     perfil          persona
--   valentina   lector          Valentina Lopez Diaz   (1000000003)
--   carolina    bibliotecario   Carolina Mejia Soto    (2000000001)
--   elena       administrador   Elena Prado Rios       (2000000003)
--   hector      auditor         Hector Salazar Mora    (2000000004)
--
-- Los hashes son bcrypt de costo 10, generados con bcryptjs (la libreria de la
-- API). Los cuatro son distintos aunque la contrasena sea la misma, porque cada
-- hash lleva su propio salt.
-- Se puede correr varias veces: si la cuenta ya existe, no la toca.
--   docker compose exec postgres psql -U curso -d curso -f /docker-entrypoint-initdb.d/05_cuentas_prueba.sql

\set ON_ERROR_STOP on
SET search_path TO biblioteca;

-- 1. Cuentas que no crea nadie desde la aplicacion (creada_por queda en NULL)
INSERT INTO cuenta (nombre_usuario, contrasena, id_usuario)
SELECT v.nombre_usuario, v.hash, u.id_usuario
FROM (VALUES
    ('elena',     '$2b$10$O0CYUhUo06WVieO6C59FxOWyycRPxkIbvATEBd84DQPGjRv9SOt..', '2000000003'),
    ('hector',    '$2b$10$FgsGtHK2tVbDnxizRns0/.rHPGt44pdN40bFPWxy5Lb/A3h2pOQhK', '2000000004'),
    ('valentina', '$2b$10$4XtIm0DmhTUE3km.LIZOL.VCUfIgGZurr439VpBihs4k5EXzDUrQ2', '1000000003')
) AS v (nombre_usuario, hash, documento)
JOIN usuario u ON u.documento = v.documento
ON CONFLICT DO NOTHING;

-- 2. La cuenta de la bibliotecaria la crea la administradora (elena)
INSERT INTO cuenta (nombre_usuario, contrasena, id_usuario, creada_por)
SELECT 'carolina',
       '$2b$10$FXdP60cETqhYxIMS4KOJ8etZ9FN/.atE9TXph5IbUTI/or0o6EeAS',
       u.id_usuario,
       a.id_cuenta
FROM usuario u
JOIN cuenta a ON a.nombre_usuario = 'elena'
WHERE u.documento = '2000000001'
ON CONFLICT DO NOTHING;

-- Resumen: deben salir las cuatro cuentas
SELECT c.nombre_usuario, u.rol AS perfil, u.nombre, c.activa
FROM cuenta c
JOIN usuario u ON u.id_usuario = c.id_usuario
ORDER BY c.id_cuenta;

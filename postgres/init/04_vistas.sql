-- vistas.sql (Hito 5): vistas, reportes y funciones de consulta.
-- Va despues de 03_programacion.sql y antes de los roles.
-- Se puede correr varias veces.
-- Uso: docker compose exec postgres psql -U curso -d curso -f /scripts/vistas.sql
--
-- Las vistas corren con los permisos de su dueno: por eso un rol puede leer la
-- vista sin tener permiso sobre las tablas de debajo.
-- Criterio de mora (el mismo del Hito 2): sin devolucion y fecha_vencimiento
-- anterior a hoy.

\set ON_ERROR_STOP on
SET search_path TO biblioteca;

-- ===== Lector: catalogo (solo libros activos) =====
CREATE OR REPLACE VIEW catalogo AS
SELECT l.isbn,
       l.titulo,
       l.autor,
       l.categoria,
       count(e.id_ejemplar) FILTER (WHERE e.estado = 'disponible') AS ejemplares_disponibles
FROM libro l
LEFT JOIN ejemplar e ON e.isbn = l.isbn
WHERE l.activo
GROUP BY l.isbn, l.titulo, l.autor, l.categoria;

-- ===== Bibliotecario: solo usuarios con rol 'lector' =====
-- WITH CHECK OPTION impide insertar o cambiar una fila para que deje de ser lector.
CREATE OR REPLACE VIEW lectores AS
SELECT id_usuario, documento, nombre, direccion, telefono, correo, rol, activo
FROM usuario
WHERE rol = 'lector'
WITH CHECK OPTION;

ALTER VIEW lectores ALTER COLUMN rol SET DEFAULT 'lector';

-- ===== Auditor: los cuatro reportes del Hito 2 =====
CREATE OR REPLACE VIEW top_libros AS
SELECT l.isbn, l.titulo, l.autor, count(*) AS total_prestamos
FROM prestamo p
JOIN ejemplar e ON e.id_ejemplar = p.id_ejemplar
JOIN libro    l ON l.isbn = e.isbn
GROUP BY l.isbn, l.titulo, l.autor
ORDER BY total_prestamos DESC, l.titulo
LIMIT 20;

CREATE OR REPLACE VIEW lectores_que_mas_leen AS
WITH lecturas AS (
    SELECT u.id_usuario, u.documento, u.nombre, count(*) AS libros_leidos
    FROM prestamo p
    JOIN devolucion d ON d.id_prestamo = p.id_prestamo
    JOIN usuario    u ON u.id_usuario  = p.id_lector
    GROUP BY u.id_usuario, u.documento, u.nombre
)
SELECT documento, nombre, libros_leidos
FROM lecturas
WHERE libros_leidos = (SELECT max(libros_leidos) FROM lecturas)
ORDER BY nombre;

CREATE OR REPLACE VIEW morosos AS
SELECT u.documento,
       u.nombre,
       count(*)                                AS prestamos_en_mora,
       max(current_date - p.fecha_vencimiento) AS dias_mora_maximo
FROM prestamo p
JOIN usuario u ON u.id_usuario = p.id_lector
LEFT JOIN devolucion d ON d.id_prestamo = p.id_prestamo
WHERE d.id_prestamo IS NULL
  AND p.fecha_vencimiento < current_date
GROUP BY u.id_usuario, u.documento, u.nombre
ORDER BY dias_mora_maximo DESC, u.nombre;

CREATE OR REPLACE VIEW avisos_mora AS
SELECT p.id_prestamo,
       u.nombre,
       u.correo,
       u.telefono,
       l.titulo,
       p.fecha_vencimiento,
       current_date - p.fecha_vencimiento AS dias_mora
FROM prestamo p
JOIN usuario  u ON u.id_usuario  = p.id_lector
JOIN ejemplar e ON e.id_ejemplar = p.id_ejemplar
JOIN libro    l ON l.isbn        = e.isbn
LEFT JOIN devolucion d ON d.id_prestamo = p.id_prestamo
WHERE d.id_prestamo IS NULL
  AND p.fecha_vencimiento < current_date
ORDER BY dias_mora DESC, u.nombre;

-- ===== Funciones =====
-- SECURITY DEFINER: corren con los permisos del dueno. search_path fijo para
-- que nadie pueda colar una tabla falsa con el mismo nombre.
CREATE OR REPLACE FUNCTION en_mora(p_id_lector integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM prestamo p
        WHERE p.id_lector = p_id_lector
          AND p.fecha_vencimiento < current_date
          AND NOT EXISTS (SELECT 1 FROM devolucion d
                          WHERE d.id_prestamo = p.id_prestamo)
    );
$$;

CREATE OR REPLACE FUNCTION prestamos_de(p_documento varchar)
RETURNS TABLE (
    id_prestamo       integer,
    titulo            varchar,
    autor             varchar,
    fecha_prestamo    date,
    fecha_vencimiento date,
    fecha_devolucion  date,
    en_mora           boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
    SELECT p.id_prestamo, l.titulo, l.autor,
           p.fecha_prestamo, p.fecha_vencimiento, d.fecha_devolucion,
           (d.id_prestamo IS NULL AND p.fecha_vencimiento < current_date)
    FROM prestamo p
    JOIN usuario  u ON u.id_usuario  = p.id_lector
    JOIN ejemplar e ON e.id_ejemplar = p.id_ejemplar
    JOIN libro    l ON l.isbn        = e.isbn
    LEFT JOIN devolucion d ON d.id_prestamo = p.id_prestamo
    WHERE u.documento = p_documento
      AND u.rol = 'lector'
    ORDER BY p.fecha_prestamo DESC, p.id_prestamo DESC;
$$;

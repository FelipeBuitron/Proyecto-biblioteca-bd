SET search_path TO biblioteca;

-- ===== Procedimiento (Miguel) =====
-- registrar_devolucion: registra la devolución de un préstamo y deja el ejemplar disponible.
-- Uso: CALL registrar_devolucion(p_id_prestamo, p_id_bibliotecario);

CREATE OR REPLACE PROCEDURE registrar_devolucion(
    p_id_prestamo      integer,
    p_id_bibliotecario integer
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_id_ejemplar       varchar;
    v_fecha_prestamo    date;
    v_fecha_vencimiento date;
    v_dias_mora         integer;
BEGIN
    -- 1. El préstamo debe existir
    SELECT id_ejemplar, fecha_prestamo, fecha_vencimiento
      INTO v_id_ejemplar, v_fecha_prestamo, v_fecha_vencimiento
      FROM prestamo
     WHERE id_prestamo = p_id_prestamo;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El préstamo % no existe', p_id_prestamo;
    END IF;

    -- 2. El préstamo no debe tener ya una devolución
    IF EXISTS (SELECT 1 FROM devolucion WHERE id_prestamo = p_id_prestamo) THEN
        RAISE EXCEPTION 'El préstamo % ya fue devuelto', p_id_prestamo;
    END IF;

    -- 3. La fecha de devolución no puede ser anterior a la del préstamo
    IF CURRENT_DATE < v_fecha_prestamo THEN
        RAISE EXCEPTION 'La fecha de devolución (%) es anterior a la fecha del préstamo (%)',
            CURRENT_DATE, v_fecha_prestamo;
    END IF;

    -- Registrar la devolución
    INSERT INTO devolucion (id_prestamo, id_bibliotecario, fecha_devolucion)
    VALUES (p_id_prestamo, p_id_bibliotecario, CURRENT_DATE);

    -- Dejar el ejemplar disponible
    UPDATE ejemplar
       SET estado = 'disponible'
     WHERE id_ejemplar = v_id_ejemplar;

    -- Aviso opcional si la devolución fue en mora
    IF CURRENT_DATE > v_fecha_vencimiento THEN
        v_dias_mora := CURRENT_DATE - v_fecha_vencimiento;
        RAISE NOTICE 'Devolución en mora: el préstamo % se devolvió con % día(s) de retraso',
            p_id_prestamo, v_dias_mora;
    END IF;
END;
$$;
-- ===== Trigger (Juan David) =====
-- Hito 4: validacion y registro de prestamos.
-- Un prestamo esta abierto si no tiene una devolucion asociada.

CREATE OR REPLACE FUNCTION validar_prestamo()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO biblioteca
AS $$
DECLARE
    cantidad_prestamos INTEGER;
    estado_ejemplar VARCHAR;
BEGIN
    -- Validar el rol del lector y bloquear su fila para evitar
    -- prestamos simultaneos que superen el limite permitido.
    PERFORM 1
    FROM usuario
    WHERE id_usuario = NEW.id_lector
      AND rol = 'lector'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El usuario no es un lector valido';
    END IF;

    -- Validar el rol del bibliotecario que registra el prestamo.
    PERFORM 1
    FROM usuario
    WHERE id_usuario = NEW.id_bibliotecario
      AND rol = 'bibliotecario';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El usuario no es un bibliotecario valido';
    END IF;

    -- Rechazar lectores con prestamos vencidos y sin devolucion.
    IF EXISTS (
        SELECT 1
        FROM prestamo p
        WHERE p.id_lector = NEW.id_lector
          AND p.fecha_vencimiento < CURRENT_DATE
          AND NOT EXISTS (
              SELECT 1
              FROM devolucion d
              WHERE d.id_prestamo = p.id_prestamo
          )
    ) THEN
        RAISE EXCEPTION 'El lector tiene prestamos vencidos pendientes';
    END IF;

    -- Contar todos los prestamos abiertos, sin usar prestamo.estado.
    SELECT COUNT(*)
    INTO cantidad_prestamos
    FROM prestamo p
    WHERE p.id_lector = NEW.id_lector
      AND NOT EXISTS (
          SELECT 1
          FROM devolucion d
          WHERE d.id_prestamo = p.id_prestamo
      );

    IF cantidad_prestamos >= 3 THEN
        RAISE EXCEPTION 'El lector ya tiene tres prestamos pendientes';
    END IF;

    -- Bloquear el ejemplar para evitar prestamos simultaneos.
    SELECT estado
    INTO estado_ejemplar
    FROM ejemplar
    WHERE id_ejemplar = NEW.id_ejemplar
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El ejemplar no existe';
    END IF;

    IF estado_ejemplar <> 'disponible' THEN
        RAISE EXCEPTION 'El ejemplar no esta disponible';
    END IF;

    -- Comprobar que no haya otro prestamo abierto del mismo ejemplar,
    -- incluso si su estado almacenado estuviera desactualizado.
    IF EXISTS (
        SELECT 1
        FROM prestamo p
        WHERE p.id_ejemplar = NEW.id_ejemplar
          AND NOT EXISTS (
              SELECT 1
              FROM devolucion d
              WHERE d.id_prestamo = p.id_prestamo
          )
    ) THEN
        RAISE EXCEPTION 'El ejemplar ya tiene un prestamo abierto';
    END IF;

    -- Mantener consistente el estado almacenado del ejemplar.
    UPDATE ejemplar
    SET estado = 'prestado'
    WHERE id_ejemplar = NEW.id_ejemplar;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validar_prestamo ON prestamo;

CREATE TRIGGER trg_validar_prestamo
BEFORE INSERT ON prestamo
FOR EACH ROW
EXECUTE FUNCTION validar_prestamo();

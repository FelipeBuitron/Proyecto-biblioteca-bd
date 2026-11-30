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
    v_id_ejemplar       integer;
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

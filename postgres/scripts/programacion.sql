SET search_path TO biblioteca;

-- ===== Procedimiento (Miguel) =====
-- registrar_devolucion: registra la devolución de un préstamo y deja el ejemplar disponible.
-- Uso: CALL registrar_devolucion(p_id_prestamo, p_id_bibliotecario);

CREATE OR REPLACE PROCEDURE registrar_devolucion(
    p_id_prestamo      integer,
    p_id_bibliotecario integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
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
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
DECLARE
    cantidad_prestamos INTEGER;
    estado_ejemplar VARCHAR;
    lector_activo BOOLEAN;
BEGIN
    -- Validar el rol del lector y bloquear su fila para evitar
    -- prestamos simultaneos que superen el limite permitido.
    SELECT activo
    INTO lector_activo
    FROM usuario
    WHERE id_usuario = NEW.id_lector
      AND rol = 'lector'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El usuario no es un lector valido';
    END IF;

    -- Hito 5: un lector dado de baja no puede pedir prestamos.
    IF NOT lector_activo THEN
        RAISE EXCEPTION 'El lector esta inactivo';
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

    -- Hito 5: no se prestan copias de un libro dado de baja.
    IF EXISTS (
        SELECT 1
        FROM ejemplar e
        JOIN libro l ON l.isbn = e.isbn
        WHERE e.id_ejemplar = NEW.id_ejemplar
          AND NOT l.activo
    ) THEN
        RAISE EXCEPTION 'El libro esta dado de baja';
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

-- =====================================================================
-- Hito 5 (Juan David): prestamos, cuentas y login
-- SECURITY DEFINER: corren con los permisos del dueno, asi el rol que los
-- llama no necesita permisos sobre las tablas. El search_path fijo impide que
-- alguien cuele una tabla falsa con el mismo nombre.
-- =====================================================================

-- registrar_prestamo: busca al lector por su documento y crea el prestamo.
-- Las reglas (mora, maximo 3, ejemplar disponible...) las valida el trigger
-- trg_validar_prestamo, que se dispara con este INSERT.
-- Uso: CALL registrar_prestamo('1000000015', '9780000000017-1', 21);
CREATE OR REPLACE PROCEDURE registrar_prestamo(
    p_documento        varchar,
    p_id_ejemplar      varchar,
    p_id_bibliotecario integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
DECLARE
    v_id_lector integer;
BEGIN
    SELECT id_usuario
    INTO v_id_lector
    FROM usuario
    WHERE documento = p_documento
      AND rol = 'lector';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe un lector con el documento %', p_documento;
    END IF;

    -- Plazo estandar: 14 dias.
    INSERT INTO prestamo (id_ejemplar, id_lector, id_bibliotecario,
                          fecha_prestamo, fecha_vencimiento)
    VALUES (p_id_ejemplar, v_id_lector, p_id_bibliotecario,
            CURRENT_DATE, CURRENT_DATE + 14);
END;
$$;

-- crear_cuenta_bibliotecario: crea el usuario (rol bibliotecario) y su cuenta.
-- Si la persona ya es bibliotecaria pero no tiene cuenta, solo crea la cuenta.
-- p_hash: la contrasena YA con hash bcrypt (lo calcula la API).
-- p_creada_por: id_usuario del administrador de la sesion. La columna
--   cuenta.creada_por guarda un id_cuenta, por eso aqui se traduce.
CREATE OR REPLACE PROCEDURE crear_cuenta_bibliotecario(
    p_nombre_usuario varchar,
    p_hash           varchar,
    p_documento      varchar,
    p_nombre         varchar,
    p_correo         varchar,
    p_creada_por     integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
DECLARE
    v_cuenta_admin integer;
    v_id_usuario   integer;
    v_rol          varchar;
BEGIN
    -- 1. Nunca guardar una contrasena en texto plano.
    IF p_hash IS NULL OR p_hash !~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$' THEN
        RAISE EXCEPTION 'La contraseña debe llegar con hash bcrypt';
    END IF;

    -- 2. Quien crea la cuenta debe ser un administrador.
    SELECT c.id_cuenta
    INTO v_cuenta_admin
    FROM cuenta c
    JOIN usuario u ON u.id_usuario = c.id_usuario
    WHERE u.id_usuario = p_creada_por
      AND u.rol = 'administrador';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Solo un administrador puede crear cuentas de bibliotecario';
    END IF;

    -- 3. Buscar a la persona por documento, o registrarla.
    SELECT id_usuario, rol
    INTO v_id_usuario, v_rol
    FROM usuario
    WHERE documento = p_documento;

    IF NOT FOUND THEN
        INSERT INTO usuario (documento, nombre, correo, rol)
        VALUES (p_documento, p_nombre, p_correo, 'bibliotecario')
        RETURNING id_usuario INTO v_id_usuario;
    ELSIF v_rol <> 'bibliotecario' THEN
        RAISE EXCEPTION 'El documento % ya pertenece a un usuario con rol %', p_documento, v_rol;
    ELSIF EXISTS (SELECT 1 FROM cuenta WHERE id_usuario = v_id_usuario) THEN
        RAISE EXCEPTION 'El bibliotecario con documento % ya tiene una cuenta', p_documento;
    END IF;

    -- 4. Crear la cuenta. Si el nombre de usuario ya existe, falla el UNIQUE
    --    y se deshace todo, incluido el usuario recien insertado.
    INSERT INTO cuenta (nombre_usuario, contrasena, id_usuario, creada_por)
    VALUES (p_nombre_usuario, p_hash, v_id_usuario, v_cuenta_admin);
END;
$$;

-- cambiar_estado_cuenta: activa o desactiva una cuenta de bibliotecario.
-- Las cuentas de otros perfiles se tratan como si no existieran.
CREATE OR REPLACE PROCEDURE cambiar_estado_cuenta(
    p_id_cuenta integer,
    p_activa    boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
BEGIN
    UPDATE cuenta c
    SET activa = p_activa
    FROM usuario u
    WHERE u.id_usuario = c.id_usuario
      AND u.rol = 'bibliotecario'
      AND c.id_cuenta = p_id_cuenta;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La cuenta de bibliotecario % no existe', p_id_cuenta;
    END IF;
END;
$$;

-- datos_login: lo que la API necesita para verificar UNA cuenta. Es la unica
-- puerta al hash: ningun rol puede leer la tabla cuenta.
-- activa es false si se desactivo la cuenta o si se dio de baja al usuario.
CREATE OR REPLACE FUNCTION datos_login(p_nombre_usuario varchar)
RETURNS TABLE (
    id_usuario integer,
    contrasena varchar,
    perfil     varchar,
    activa     boolean,
    documento  varchar
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
    SELECT u.id_usuario, c.contrasena, u.rol, (c.activa AND u.activo), u.documento
    FROM cuenta c
    JOIN usuario u ON u.id_usuario = c.id_usuario
    WHERE c.nombre_usuario = p_nombre_usuario;
$$;

-- cuentas_bibliotecario: lo que ve el administrador, SIN el hash.
CREATE OR REPLACE VIEW cuentas_bibliotecario AS
SELECT c.id_cuenta, c.nombre_usuario, u.nombre, u.correo, c.activa
FROM cuenta c
JOIN usuario u ON u.id_usuario = c.id_usuario
WHERE u.rol = 'bibliotecario';

-- PostgreSQL deja ejecutar a todos (PUBLIC) cualquier rutina recien creada.
-- Se quita aqui para que datos_login nunca quede abierta; los permisos de
-- cada rol se dan en roles.sql.
REVOKE EXECUTE ON ALL ROUTINES IN SCHEMA biblioteca FROM PUBLIC;

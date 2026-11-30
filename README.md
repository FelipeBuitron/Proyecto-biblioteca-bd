# Proyecto-biblioteca-bd
Proyecto final Bases de Datos - Sistema de préstamo de biblioteca





======================== Miguel ===================================
Procedimiento almacenado: registrar_devolucion

El procedimiento registrar_devolucion(p_id_prestamo, p_id_bibliotecario) se invoca con CALL y registra la devolución de un libro prestado. Primero valida que el préstamo exista, que no tenga ya una devolución y que la fecha de devolución no sea anterior a la fecha del préstamo; si alguna condición falla, aborta con RAISE EXCEPTION y un mensaje claro. Si todo es válido, inserta una fila en devolucion con fecha_devolucion = CURRENT_DATE y deja el ejemplar en estado disponible. Si la devolución se hace después de fecha_vencimiento, emite un RAISE NOTICE con los días de mora. No usa COMMIT, de modo que puede llamarse dentro de bloques de manejo de errores y transacciones externas.

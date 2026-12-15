// Recurso /prestamos: el mostrador (bibliotecario).
//
// El préstamo y la devolución NO se hacen con un INSERT desde aquí: se llama a
// los procedimientos registrar_prestamo y registrar_devolucion, que validan las
// reglas dentro de la base y son la única puerta a esas tablas. Si una regla
// falla, la base lanza RAISE EXCEPTION y errores.js lo convierte en un 422 con
// el mismo mensaje.
//
// El id del bibliotecario sale siempre de la sesión, nunca de la petición: así
// nadie puede registrar un préstamo a nombre de otro.
import { Router } from 'express';
import { requiere } from '../auth.js';

export const rutasPrestamos = Router();

// Los datos del lector salen de la vista "lectores": el rol bib_bibliotecario
// no puede leer la tabla usuario.
const PRESTAMOS = `
  SELECT p.id_prestamo, p.id_ejemplar, l.titulo,
         u.documento, u.nombre AS lector,
         p.fecha_prestamo, p.fecha_vencimiento, d.fecha_devolucion,
         GREATEST(COALESCE(d.fecha_devolucion, current_date) - p.fecha_vencimiento, 0) AS dias_mora
  FROM   prestamo p
  JOIN   ejemplar e ON e.id_ejemplar = p.id_ejemplar
  JOIN   libro    l ON l.isbn        = e.isbn
  JOIN   lectores u ON u.id_usuario  = p.id_lector
  LEFT JOIN devolucion d ON d.id_prestamo = p.id_prestamo`;

/**
 * @openapi
 * /prestamos:
 *   get:
 *     tags: [Préstamos]
 *     summary: Listar préstamos
 *     description: Solo bibliotecario. Del más reciente al más antiguo.
 *     parameters:
 *       - in: query
 *         name: abiertos
 *         schema: { type: boolean }
 *         description: Si es true, solo los préstamos sin devolver
 *     responses:
 *       200:
 *         description: Lista de préstamos
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/Prestamo' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasPrestamos.get('/prestamos', requiere('bibliotecario'), async (req, res) => {
  const soloAbiertos = req.query.abiertos === 'true';
  const { rows } = await req.db.query(
    `${PRESTAMOS}
     WHERE  NOT $1::boolean OR d.id_prestamo IS NULL
     ORDER BY p.fecha_prestamo DESC, p.id_prestamo DESC`,
    [soloAbiertos]);
  res.json(rows);
});

/**
 * @openapi
 * /prestamos:
 *   post:
 *     tags: [Préstamos]
 *     summary: Registrar un préstamo
 *     description: >
 *       Llama al procedimiento registrar_prestamo. Solo bibliotecario.
 *       Responde 422 si se viola una regla de negocio (lector inexistente,
 *       inactivo o en mora, máximo de 3 préstamos abiertos, ejemplar
 *       inexistente o no disponible).
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [documento, id_ejemplar]
 *             properties:
 *               documento: { type: string, example: '1000000015' }
 *               id_ejemplar: { type: string, example: '9780000000017-1' }
 *     responses:
 *       201:
 *         description: Préstamo registrado
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Prestamo' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       422: { $ref: '#/components/responses/ReglaNegocio' }
 */
rutasPrestamos.post('/prestamos', requiere('bibliotecario'), async (req, res) => {
  const { documento, id_ejemplar } = req.body ?? {};
  if (!documento || !id_ejemplar) {
    return res.status(400).json({ error: 'Se requieren documento e id_ejemplar' });
  }
  await req.db.query('CALL registrar_prestamo($1, $2, $3)',
    [documento, id_ejemplar, req.sesion.id_usuario]);

  // Un ejemplar tiene como mucho un préstamo abierto: es el que se acaba de crear.
  const { rows } = await req.db.query(
    `${PRESTAMOS} WHERE p.id_ejemplar = $1 AND d.id_prestamo IS NULL`, [id_ejemplar]);
  res.status(201).json(rows[0]);
});

/**
 * @openapi
 * /prestamos/{id}/devolucion:
 *   post:
 *     tags: [Préstamos]
 *     summary: Registrar la devolución de un préstamo
 *     description: >
 *       Llama al procedimiento registrar_devolucion, que guarda la devolución
 *       con la fecha de hoy y deja el ejemplar disponible. Solo bibliotecario.
 *       Responde 422 si el préstamo no existe o ya fue devuelto.
 *     parameters:
 *       - $ref: '#/components/parameters/IdPrestamo'
 *     responses:
 *       200:
 *         description: El préstamo, ya devuelto (con los días de mora, si hubo)
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Prestamo' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       422: { $ref: '#/components/responses/ReglaNegocio' }
 */
rutasPrestamos.post('/prestamos/:id/devolucion', requiere('bibliotecario'), async (req, res) => {
  await req.db.query('CALL registrar_devolucion($1, $2)',
    [req.params.id, req.sesion.id_usuario]);
  const { rows } = await req.db.query(`${PRESTAMOS} WHERE p.id_prestamo = $1`, [req.params.id]);
  res.json(rows[0]);
});

/**
 * @openapi
 * /ejemplares/disponibles:
 *   get:
 *     tags: [Préstamos]
 *     summary: Copias que se pueden prestar hoy
 *     description: Solo bibliotecario. Copias disponibles de libros activos.
 *     responses:
 *       200:
 *         description: Lista de ejemplares
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   id_ejemplar: { type: string, example: '9780000000017-1' }
 *                   titulo: { type: string }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasPrestamos.get('/ejemplares/disponibles', requiere('bibliotecario'), async (req, res) => {
  const { rows } = await req.db.query(
    `SELECT e.id_ejemplar, l.titulo
     FROM   ejemplar e
     JOIN   libro l ON l.isbn = e.isbn
     WHERE  e.estado = 'disponible' AND l.activo
     ORDER BY l.titulo, e.id_ejemplar`);
  res.json(rows);
});

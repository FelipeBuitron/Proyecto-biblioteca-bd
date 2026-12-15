// Recurso /lectores: gestion (bibliotecario) e historial propio (lector).
// El bibliotecario trabaja sobre la vista "lectores", nunca sobre "usuario".
import { Router } from 'express';
import { requiere } from '../auth.js';

export const rutasLectores = Router();

const COLUMNAS = 'id_usuario, documento, nombre, direccion, telefono, correo, activo';

/**
 * @openapi
 * /lectores/mis-prestamos:
 *   get:
 *     tags: [Lectores]
 *     summary: Historial de préstamos del lector en sesión
 *     description: Solo lector. El documento sale de la sesión, no de la petición.
 *     responses:
 *       200: { description: Préstamos del lector }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasLectores.get('/lectores/mis-prestamos', requiere('lector'), async (req, res) => {
  const { rows } = await req.db.query('SELECT * FROM prestamos_de($1)', [req.sesion.documento]);
  res.json(rows);
});

/**
 * @openapi
 * /lectores:
 *   get:
 *     tags: [Lectores]
 *     summary: Listar lectores
 *     description: Solo bibliotecario.
 *     parameters:
 *       - in: query
 *         name: q
 *         schema: { type: string }
 *         description: Texto a buscar en el nombre o el documento
 *     responses:
 *       200:
 *         description: Lista de lectores
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/Lector' }
 */
rutasLectores.get('/lectores', requiere('bibliotecario'), async (req, res) => {
  const q = req.query.q ?? '';
  const { rows } = await req.db.query(
    `SELECT ${COLUMNAS} FROM lectores
     WHERE  nombre ILIKE '%' || $1 || '%' OR documento LIKE '%' || $1 || '%'
     ORDER BY nombre`,
    [q]);
  res.json(rows);
});

/**
 * @openapi
 * /lectores/{documento}:
 *   get:
 *     tags: [Lectores]
 *     summary: Consultar un lector y saber si está en mora
 *     parameters:
 *       - { in: path, name: documento, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: El lector }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLectores.get('/lectores/:documento', requiere('bibliotecario'), async (req, res) => {
  const { rows } = await req.db.query(
    `SELECT ${COLUMNAS}, en_mora(id_usuario) AS en_mora FROM lectores WHERE documento = $1`,
    [req.params.documento]);
  if (rows.length === 0) {
    return res.status(404).json({ error: 'No existe un lector con ese documento' });
  }
  res.json(rows[0]);
});

/**
 * @openapi
 * /lectores:
 *   post:
 *     tags: [Lectores]
 *     summary: Registrar un lector
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Lector' }
 *     responses:
 *       201: { description: Lector creado }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       409: { $ref: '#/components/responses/Conflicto' }
 */
rutasLectores.post('/lectores', requiere('bibliotecario'), async (req, res) => {
  const { documento, nombre, direccion, telefono, correo } = req.body ?? {};
  if (!documento || !nombre) {
    return res.status(400).json({ error: 'Se requieren documento y nombre' });
  }
  const { rows } = await req.db.query(
    `INSERT INTO lectores (documento, nombre, direccion, telefono, correo)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${COLUMNAS}`,
    [documento, nombre, direccion, telefono, correo]);
  res.status(201).location(`/lectores/${rows[0].documento}`).json(rows[0]);
});

/**
 * @openapi
 * /lectores/{documento}:
 *   put:
 *     tags: [Lectores]
 *     summary: Actualizar un lector
 *     description: Solo cambia los campos que se envían. Con activo=true se reactiva.
 *     parameters:
 *       - { in: path, name: documento, required: true, schema: { type: string } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Lector' }
 *     responses:
 *       200: { description: Lector actualizado }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLectores.put('/lectores/:documento', requiere('bibliotecario'), async (req, res) => {
  const { nombre, direccion, telefono, correo, activo } = req.body ?? {};
  const { rows } = await req.db.query(
    `UPDATE lectores
     SET    nombre    = COALESCE($2, nombre),
            direccion = COALESCE($3, direccion),
            telefono  = COALESCE($4, telefono),
            correo    = COALESCE($5, correo),
            activo    = COALESCE($6, activo)
     WHERE  documento = $1
     RETURNING ${COLUMNAS}`,
    [req.params.documento, nombre, direccion, telefono, correo, activo]);
  if (rows.length === 0) {
    return res.status(404).json({ error: 'No existe un lector con ese documento' });
  }
  res.json(rows[0]);
});

/**
 * @openapi
 * /lectores/{documento}:
 *   delete:
 *     tags: [Lectores]
 *     summary: Dar de baja un lector (activo = false)
 *     parameters:
 *       - { in: path, name: documento, required: true, schema: { type: string } }
 *     responses:
 *       204: { description: Lector dado de baja }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLectores.delete('/lectores/:documento', requiere('bibliotecario'), async (req, res) => {
  const { rowCount } = await req.db.query(
    'UPDATE lectores SET activo = false WHERE documento = $1 AND activo', [req.params.documento]);
  if (rowCount === 0) {
    return res.status(404).json({ error: 'No existe un lector activo con ese documento' });
  }
  res.status(204).end();
});

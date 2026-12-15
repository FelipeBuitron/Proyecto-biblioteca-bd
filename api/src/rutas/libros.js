// Recurso /libros: catálogo (lector y bibliotecario) y gestión (bibliotecario).
//
// Regla de oro de este archivo: los datos que llegan del cliente NUNCA se
// pegan dentro del texto del SQL. Van como parámetros ($1, $2, ...) en el
// segundo argumento de query(); el driver los envía aparte y PostgreSQL los
// trata siempre como valores, nunca como código (S24, sección 5.4).
import { Router } from 'express';
import { requiere } from '../auth.js';

export const rutasLibros = Router();

/**
 * @openapi
 * /libros:
 *   get:
 *     tags: [Libros]
 *     summary: Consultar el catálogo
 *     description: Libros activos con ejemplares y disponibilidad. Perfiles lector y bibliotecario.
 *     parameters:
 *       - in: query
 *         name: q
 *         schema: { type: string }
 *         description: Texto a buscar en el título o el autor
 *         example: borges
 *     responses:
 *       200:
 *         description: Lista de libros
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/LibroCatalogo' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasLibros.get('/libros', requiere('lector', 'bibliotecario'), async (req, res) => {
  const q = req.query.q ?? '';
  const { rows } = await req.db.query(
    `SELECT * FROM catalogo
     WHERE  titulo ILIKE '%' || $1 || '%' OR autor ILIKE '%' || $1 || '%'
     ORDER BY titulo`,
    [q]);
  res.json(rows);
});

/**
 * @openapi
 * /libros/{isbn}:
 *   get:
 *     tags: [Libros]
 *     summary: Consultar un libro
 *     parameters:
 *       - $ref: '#/components/parameters/Isbn'
 *     responses:
 *       200:
 *         description: El libro
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/LibroCatalogo' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLibros.get('/libros/:isbn', requiere('lector', 'bibliotecario'), async (req, res) => {
  const { rows } = await req.db.query('SELECT * FROM catalogo WHERE isbn = $1', [req.params.isbn]);
  if (rows.length === 0) {
    return res.status(404).json({ error: 'No existe un libro activo con ese ISBN' });
  }
  res.json(rows[0]);
});

/**
 * @openapi
 * /libros:
 *   post:
 *     tags: [Libros]
 *     summary: Registrar un libro
 *     description: Solo bibliotecario.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Libro' }
 *     responses:
 *       201:
 *         description: Libro creado
 *         headers:
 *           Location: { schema: { type: string }, description: URL del libro creado }
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Libro' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       409: { $ref: '#/components/responses/Conflicto' }
 */
rutasLibros.post('/libros', requiere('bibliotecario'), async (req, res) => {
  const { isbn, titulo, autor, categoria, editorial, ano } = req.body ?? {};
  const { rows } = await req.db.query(
    `INSERT INTO libro (isbn, titulo, autor, categoria, editorial, ano)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING isbn, titulo, autor, categoria, editorial, ano, activo`,
    [isbn, titulo, autor, categoria, editorial, ano]);
  res.status(201).location(`/libros/${rows[0].isbn}`).json(rows[0]);
});

/**
 * @openapi
 * /libros/{isbn}:
 *   put:
 *     tags: [Libros]
 *     summary: Modificar un libro
 *     description: Reemplaza título, autor y categoría. Solo bibliotecario.
 *     parameters:
 *       - $ref: '#/components/parameters/Isbn'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Libro' }
 *     responses:
 *       200:
 *         description: Libro modificado
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Libro' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLibros.put('/libros/:isbn', requiere('bibliotecario'), async (req, res) => {
  const { titulo, autor, categoria } = req.body ?? {};
  const { rows } = await req.db.query(
    `UPDATE libro SET titulo = $2, autor = $3, categoria = $4
     WHERE  isbn = $1
     RETURNING isbn, titulo, autor, categoria, activo`,
    [req.params.isbn, titulo, autor, categoria]);
  if (rows.length === 0) {
    return res.status(404).json({ error: 'No existe un libro con ese ISBN' });
  }
  res.json(rows[0]);
});

/**
 * @openapi
 * /libros/{isbn}:
 *   delete:
 *     tags: [Libros]
 *     summary: Dar de baja un libro
 *     description: >
 *       No borra la fila: la marca como inactiva, para conservar el historial
 *       de préstamos (S21, sección 3.2). El rol del bibliotecario ni siquiera
 *       tiene permiso DELETE sobre la tabla.
 *     parameters:
 *       - $ref: '#/components/parameters/Isbn'
 *     responses:
 *       204: { description: Libro dado de baja }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLibros.delete('/libros/:isbn', requiere('bibliotecario'), async (req, res) => {
  const { rowCount } = await req.db.query(
    'UPDATE libro SET activo = false WHERE isbn = $1 AND activo', [req.params.isbn]);
  if (rowCount === 0) {
    return res.status(404).json({ error: 'No existe un libro activo con ese ISBN' });
  }
  res.status(204).end();
});

/**
 * @openapi
 * /libros/{isbn}/ejemplares:
 *   post:
 *     tags: [Libros]
 *     summary: Registrar un ejemplar (copia física) de un libro
 *     parameters:
 *       - $ref: '#/components/parameters/Isbn'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [id_ejemplar]
 *             properties:
 *               id_ejemplar: { type: string, example: '9780000000010-1' }
 *     responses:
 *       201: { description: Ejemplar creado }
 *       409: { $ref: '#/components/responses/Conflicto' }
 */
rutasLibros.post('/libros/:isbn/ejemplares', requiere('bibliotecario'), async (req, res) => {
  const { id_ejemplar } = req.body ?? {};
  const { rows } = await req.db.query(
    'INSERT INTO ejemplar (id_ejemplar, isbn) VALUES ($1, $2) RETURNING id_ejemplar, isbn, estado',
    [id_ejemplar, req.params.isbn]);
  res.status(201).json(rows[0]);
});

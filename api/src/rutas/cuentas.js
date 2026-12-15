// Recurso /cuentas: cuentas de bibliotecario (solo administrador).
//
// El administrador lee la vista cuentas_bibliotecario, que no tiene el hash, y
// escribe solo con los procedimientos crear_cuenta_bibliotecario y
// cambiar_estado_cuenta. No tiene permiso sobre las tablas usuario ni cuenta.
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { cerrarSesionesDe, requiere } from '../auth.js';

export const rutasCuentas = Router();

const COSTO_BCRYPT = 10;

async function buscarCuenta(db, usuario) {
  const { rows } = await db.query(
    'SELECT * FROM cuentas_bibliotecario WHERE nombre_usuario = $1', [usuario]);
  return rows[0];
}

/**
 * @openapi
 * /cuentas:
 *   get:
 *     tags: [Cuentas]
 *     summary: Listar las cuentas de bibliotecario
 *     description: Solo administrador. Nunca incluye la contraseña ni su hash.
 *     responses:
 *       200:
 *         description: Lista de cuentas
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/Cuenta' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasCuentas.get('/cuentas', requiere('administrador'), async (req, res) => {
  const { rows } = await req.db.query('SELECT * FROM cuentas_bibliotecario ORDER BY nombre');
  res.json(rows);
});

/**
 * @openapi
 * /cuentas:
 *   post:
 *     tags: [Cuentas]
 *     summary: Crear una cuenta de bibliotecario
 *     description: >
 *       Solo administrador. La API calcula el hash bcrypt y a la base solo
 *       llega el hash. Si la persona ya es bibliotecaria pero no tiene cuenta,
 *       se le crea; responde 422 si el documento es de otro perfil o ya tiene
 *       cuenta, y 409 si el nombre de usuario ya existe.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CuentaBibliotecario' }
 *     responses:
 *       201:
 *         description: Cuenta creada
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Cuenta' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       409: { $ref: '#/components/responses/Conflicto' }
 *       422: { $ref: '#/components/responses/ReglaNegocio' }
 */
rutasCuentas.post('/cuentas', requiere('administrador'), async (req, res) => {
  const { usuario, contrasena, documento, nombre, correo } = req.body ?? {};
  if (!usuario || !documento || !nombre || typeof contrasena !== 'string') {
    return res.status(400).json({ error: 'Se requieren usuario, contrasena, documento y nombre' });
  }
  // bcrypt solo usa los primeros 72 bytes: más largo sería ignorar una parte.
  if (contrasena.length < 8 || Buffer.byteLength(contrasena) > 72) {
    return res.status(400).json({ error: 'La contraseña debe tener entre 8 y 72 caracteres' });
  }

  const hash = await bcrypt.hash(contrasena, COSTO_BCRYPT);
  await req.db.query('CALL crear_cuenta_bibliotecario($1, $2, $3, $4, $5, $6)',
    [usuario, hash, documento, nombre, correo || null, req.sesion.id_usuario]);
  res.status(201).json(await buscarCuenta(req.db, usuario));
});

/**
 * @openapi
 * /cuentas/{usuario}/estado:
 *   patch:
 *     tags: [Cuentas]
 *     summary: Activar o desactivar una cuenta de bibliotecario
 *     description: Solo administrador. Al desactivarla se cierran sus sesiones abiertas.
 *     parameters:
 *       - $ref: '#/components/parameters/UsuarioCuenta'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [activa]
 *             properties:
 *               activa: { type: boolean, example: false }
 *     responses:
 *       200:
 *         description: La cuenta con su nuevo estado
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Cuenta' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasCuentas.patch('/cuentas/:usuario/estado', requiere('administrador'), async (req, res) => {
  const { activa } = req.body ?? {};
  if (typeof activa !== 'boolean') {
    return res.status(400).json({ error: 'Se requiere activa (true o false)' });
  }
  const cuenta = await buscarCuenta(req.db, req.params.usuario);
  if (!cuenta) {
    return res.status(404).json({ error: 'No existe una cuenta de bibliotecario con ese usuario' });
  }
  await req.db.query('CALL cambiar_estado_cuenta($1, $2)', [cuenta.id_cuenta, activa]);
  if (!activa) cerrarSesionesDe(cuenta.nombre_usuario);
  res.json({ ...cuenta, activa });
});

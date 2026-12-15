// Login y control de acceso por perfil.
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { pools } from './db.js';

const sesiones = new Map();   // token → { id_usuario, usuario, perfil, documento }

export const rutasAuth = Router();

/**
 * @openapi
 * /login:
 *   post:
 *     tags: [Sesión]
 *     summary: Iniciar sesión
 *     description: Verifica usuario y contraseña contra el hash bcrypt guardado y devuelve un token.
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [usuario, contrasena]
 *             properties:
 *               usuario: { type: string, example: carolina }
 *               contrasena: { type: string, example: biblioteca2026 }
 *     responses:
 *       200:
 *         description: Sesión iniciada
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 token: { type: string }
 *                 perfil: { type: string, enum: [lector, bibliotecario, administrador, auditor] }
 *                 id_usuario: { type: integer }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403:
 *         description: La contraseña es correcta, pero la cuenta está desactivada
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 */
rutasAuth.post('/login', async (req, res) => {
  const { usuario, contrasena } = req.body ?? {};
  if (typeof usuario !== 'string' || typeof contrasena !== 'string') {
    return res.status(400).json({ error: 'Se requieren usuario y contrasena' });
  }

  // Consulta la función datos_login(nombre_usuario) definida en PostgreSQL
  const { rows } = await pools.autenticador.query(
    'SELECT id_usuario, contrasena, perfil, activa, documento FROM datos_login($1)',
    [usuario]
  );

  const cuenta = rows[0];
  if (!cuenta || !(await bcrypt.compare(contrasena, cuenta.contrasena))) {
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
  }
  // Se avisa solo a quien ya demostró saber la contraseña.
  if (!cuenta.activa) {
    return res.status(403).json({ error: 'La cuenta está desactivada' });
  }

  const token = randomUUID();
  sesiones.set(token, {
    id_usuario: cuenta.id_usuario,
    usuario,
    perfil: cuenta.perfil,
    documento: cuenta.documento,
  });

  res.json({
    token,
    perfil: cuenta.perfil,
    id_usuario: cuenta.id_usuario,
  });
});

/**
 * @openapi
 * /logout:
 *   post:
 *     tags: [Sesión]
 *     summary: Cerrar sesión
 *     responses:
 *       204: { description: Sesión cerrada }
 */
rutasAuth.post('/logout', (req, res) => {
  sesiones.delete(tokenDe(req));
  res.status(204).end();
});

function tokenDe(req) {
  const [tipo, token] = (req.get('Authorization') ?? '').split(' ');
  return tipo === 'Bearer' ? token : undefined;
}

// Cierra todas las sesiones de un usuario (al desactivar su cuenta): si no,
// seguiría trabajando con el token que ya tiene.
export function cerrarSesionesDe(usuario) {
  for (const [token, sesion] of sesiones) {
    if (sesion.usuario === usuario) sesiones.delete(token);
  }
}

// Middleware: deja pasar solo a los perfiles indicados, y deja en req.db el
// pool del perfil.
export function requiere(...perfiles) {
  return (req, res, next) => {
    const sesion = sesiones.get(tokenDe(req));
    if (!sesion) {
      return res.status(401).json({ error: 'Debe iniciar sesión' });
    }
    if (!perfiles.includes(sesion.perfil)) {
      return res.status(403).json({ error: `El perfil ${sesion.perfil} no puede hacer esta operación` });
    }
    req.sesion = sesion;
    req.db = pools[sesion.perfil];
    next();
  };
}
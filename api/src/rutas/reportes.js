// Recurso /reportes: los cuatro reportes, cada uno es una vista (solo auditor).
import { Router } from 'express';
import { requiere } from '../auth.js';

export const rutasReportes = Router();

// El nombre de la vista sale de esta lista fija, nunca del cliente.
const REPORTES = {
  'top-libros': 'top_libros',
  'lectores-que-mas-leen': 'lectores_que_mas_leen',
  'morosos': 'morosos',
  'avisos-mora': 'avisos_mora',
};

/**
 * @openapi
 * /reportes/top-libros:
 *   get:
 *     tags: [Reportes]
 *     summary: Los 20 libros más prestados
 *     responses:
 *       200: { description: Filas del reporte }
 *       403: { $ref: '#/components/responses/Prohibido' }
 * /reportes/lectores-que-mas-leen:
 *   get:
 *     tags: [Reportes]
 *     summary: Lectores con más préstamos devueltos
 *     responses:
 *       200: { description: Filas del reporte }
 *       403: { $ref: '#/components/responses/Prohibido' }
 * /reportes/morosos:
 *   get:
 *     tags: [Reportes]
 *     summary: Lectores en mora
 *     responses:
 *       200: { description: Filas del reporte }
 *       403: { $ref: '#/components/responses/Prohibido' }
 * /reportes/avisos-mora:
 *   get:
 *     tags: [Reportes]
 *     summary: Préstamos en mora con datos de contacto
 *     responses:
 *       200: { description: Filas del reporte }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
for (const [ruta, vista] of Object.entries(REPORTES)) {
  rutasReportes.get(`/reportes/${ruta}`, requiere('auditor'), async (req, res) => {
    const { rows } = await req.db.query(`SELECT * FROM ${vista}`);
    res.json(rows);
  });
}

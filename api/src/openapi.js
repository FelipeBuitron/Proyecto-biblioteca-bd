// Documentación OpenAPI 3: swagger-jsdoc arma el documento a partir de esta
// definición general y de los comentarios @openapi de cada ruta. Scalar
// (en app.js) lo muestra como una página interactiva en /docs.
import swaggerJSDoc from 'swagger-jsdoc';
import { fileURLToPath } from 'node:url';

const archivos = [
  fileURLToPath(new URL('./auth.js', import.meta.url)),
  fileURLToPath(new URL('./rutas/*.js', import.meta.url)),
];

const error = {
  type: 'object',
  properties: {
    error: { type: 'string' },
    detalle: { type: 'string' },
  },
};

function respuesta(descripcion) {
  return {
    description: descripcion,
    content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
  };
}

export const especificacion = swaggerJSDoc({
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'API del Sistema de Biblioteca Universitaria',
      version: '1.0.0',
      description:
        'API REST sobre el esquema `biblioteca` en PostgreSQL con control de acceso por roles (`bib_*`). ' +
        'Para probar: ejecutar `POST /login` con las credenciales de prueba, copiar el `token` ' +
        'devuelto y enviarlo como cabecera `Authorization: Bearer <token>` en las demás peticiones.',
    },
    servers: [{ url: '/' }],
    security: [{ token: [] }],
    components: {
      securitySchemes: {
        token: { type: 'http', scheme: 'bearer' },
      },
      parameters: {
        Isbn: {
          in: 'path', name: 'isbn', required: true,
          schema: { type: 'string', pattern: '^[0-9]{13}$' }, example: '9780000000007',
        },
        IdPrestamo: {
          in: 'path', name: 'id', required: true,
          schema: { type: 'integer' }, example: 1,
        },
        UsuarioCuenta: {
          in: 'path', name: 'usuario', required: true,
          schema: { type: 'string' }, example: 'carlos_bib',
        },
      },
      schemas: {
        Error: error,
        Libro: {
          type: 'object',
          required: ['isbn', 'titulo', 'autor', 'ano'],
          properties: {
            isbn: { type: 'string', example: '9780000000010' },
            titulo: { type: 'string', example: 'La vorágine' },
            autor: { type: 'string', example: 'José Eustasio Rivera' },
            categoria: { type: 'string', example: 'Novela' },
            editorial: { type: 'string', nullable: true, example: 'Losada' },
            ano: { type: 'integer', example: 1924 },
            activo: { type: 'boolean', readOnly: true },
          },
        },
        LibroCatalogo: {
          type: 'object',
          properties: {
            isbn: { type: 'string' },
            titulo: { type: 'string' },
            autor: { type: 'string' },
            categoria: { type: 'string' },
            ejemplares_disponibles: { type: 'integer' },
          },
        },
        Lector: {
          type: 'object',
          required: ['documento', 'nombre'],
          properties: {
            documento: { type: 'string', example: '1000000007' },
            nombre: { type: 'string', example: 'Laura Ríos Castaño' },
            direccion: { type: 'string', nullable: true, example: 'Calle 13 # 100-00' },
            correo: { type: 'string', example: 'laura.rios@correo-ejemplo.edu.co' },
            telefono: { type: 'string', nullable: true, example: '3001000007' },
            activo: { type: 'boolean', readOnly: true },
          },
        },
        Prestamo: {
          type: 'object',
          properties: {
            id_prestamo: { type: 'integer' },
            id_ejemplar: { type: 'string', example: '9780000000017-1' },
            titulo: { type: 'string' },
            documento: { type: 'string', description: 'Documento del lector' },
            lector: { type: 'string', description: 'Nombre del lector' },
            fecha_prestamo: { type: 'string', format: 'date' },
            fecha_vencimiento: { type: 'string', format: 'date' },
            fecha_devolucion: { type: 'string', format: 'date', nullable: true },
            dias_mora: { type: 'integer', description: '0 si no hay atraso' },
          },
        },
        CuentaBibliotecario: {
          type: 'object',
          required: ['documento', 'nombre', 'usuario', 'contrasena'],
          properties: {
            documento: { type: 'string', example: '2000000099' },
            nombre: { type: 'string', example: 'Carlos Pérez' },
            correo: { type: 'string', nullable: true, example: 'carlos.perez@biblioteca-ejemplo.edu.co' },
            usuario: { type: 'string', example: 'carlos_bib' },
            contrasena: { type: 'string', minLength: 8, example: 'biblioteca2026' },
          },
        },
        Cuenta: {
          type: 'object',
          properties: {
            id_cuenta: { type: 'integer' },
            nombre_usuario: { type: 'string' },
            nombre: { type: 'string' },
            correo: { type: 'string', nullable: true },
            activa: { type: 'boolean' },
          },
        },
      },
      responses: {
        Invalido: respuesta('Datos inválidos (400)'),
        NoAutenticado: respuesta('Falta iniciar sesión o las credenciales no son válidas (401)'),
        Prohibido: respuesta('El perfil no puede hacer esta operación (403)'),
        NoEncontrado: respuesta('No existe (404)'),
        Conflicto: respuesta('Choca con datos existentes: clave repetida o en uso (409)'),
        ReglaNegocio: respuesta('Viola una regla de negocio de la base de datos (422)'),
      },
    },
  },
  apis: archivos,
});
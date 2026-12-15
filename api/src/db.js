// Conexión a PostgreSQL: un pool por perfil, cada uno con su propio rol.
import pg from 'pg';

pg.types.setTypeParser(1082, (valor) => valor);

const comun = {
  host: process.env.PGHOST ?? 'localhost',
  port: Number(process.env.PGPORT ?? 5432),
  database: process.env.PGDATABASE ?? 'curso',
  max: 5,
  // Todo vive en el esquema "biblioteca"
  options: '-c search_path=biblioteca',
};

function pool(perfil, usuario, clave) {
  const p = new pg.Pool({
    ...comun,
    user: process.env[`DB_USUARIO_${perfil}`] ?? usuario,
    password: process.env[`DB_CLAVE_${perfil}`] ?? clave,
  });
  p.on('error', (err) => console.error(`[pool ${perfil}]`, err.message));
  return p;
}

export const pools = {
  autenticador:  pool('AUTENTICADOR',  'bib_login',        'login2026'),
  lector:        pool('LECTOR',        'bib_lector',        'lector2026'),
  bibliotecario: pool('BIBLIOTECARIO', 'bib_bibliotecario', 'bibliotecario2026'),
  administrador: pool('ADMINISTRADOR', 'bib_administrador', 'administrador2026'),
  auditor:       pool('AUDITOR',       'bib_auditor',       'auditor2026'),
};

// Al arrancar: comprobar que cada rol entra y que ninguno es superusuario
export async function verificarConexiones() {
  for (const [perfil, p] of Object.entries(pools)) {
    const { rows } = await p.query(
      'SELECT current_user AS rol, rolsuper FROM pg_roles WHERE rolname = current_user');
    const { rol, rolsuper } = rows[0];
    if (rolsuper) {
      throw new Error(`El perfil ${perfil} se conecta como ${rol}, que es superusuario`);
    }
    console.log(`  ${perfil.padEnd(13)} → rol ${rol}`);
  }
}
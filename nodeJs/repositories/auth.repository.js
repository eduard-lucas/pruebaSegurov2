// =============================================================================
// (Capa de Infraestructura / Persistencia)
// CAPA DE INFRAESTRUCTURA — PERSISTENCIA
// Archivo: repositories/auth.repository.js
// Responsabilidad: Acceso directo a la base de datos para el módulo de
//   autenticación. No contiene lógica de negocio ni conoce req/res.
// =============================================================================

import { pool } from '../config/database.js';

// ─── Buscar un usuario por su dirección de correo ────────────────────────────
export const findUsuarioByEmail = async (email) => {
  const result = await pool.query(
    'SELECT * FROM usuarios WHERE email = $1',
    [email]
  );
  return result.rows[0] || null;
};

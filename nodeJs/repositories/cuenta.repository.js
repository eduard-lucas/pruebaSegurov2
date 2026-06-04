// =============================================================================
// (Capa de Infraestructura / Persistencia)
// CAPA DE INFRAESTRUCTURA — PERSISTENCIA
// Archivo: repositories/cuenta.repository.js
// Responsabilidad: Acceso directo a la base de datos para el catálogo de
//   cuentas contables. No contiene lógica de negocio ni conoce req/res.
// =============================================================================

import { pool } from '../config/database.js';

// ─── Obtener todas las cuentas contables ordenadas por ID ────────────────────
export const findAllCuentas = async () => {
  const result = await pool.query(
    'SELECT * FROM cuentas_contables ORDER BY id ASC'
  );
  return result.rows;
};

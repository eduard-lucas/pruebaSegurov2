// =============================================================================
// (Capa de Aplicación / Lógica Pura)
// CAPA DE APLICACIÓN — SERVICIO
// Archivo: services/cuenta.service.js
// Responsabilidad: Lógica de negocio del catálogo de cuentas contables.
//   Orquesta las llamadas al repositorio. NO conoce req/res de Express.
// =============================================================================

import { findAllCuentas } from '../repositories/cuenta.repository.js';

// ─── Servicio: Obtener todas las cuentas contables ───────────────────────────
export const obtenerCuentas = async () => {
  return findAllCuentas();
};

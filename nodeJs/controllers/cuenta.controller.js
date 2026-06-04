// =============================================================================
// (Capa de Infraestructura / Adaptador HTTP)
// CAPA DE INFRAESTRUCTURA — CONTROLADOR HTTP
// Archivo: controllers/cuenta.controller.js
// Responsabilidad: Recibir la petición HTTP, delegar al servicio y devolver
//   la respuesta. NO contiene consultas SQL ni lógica de negocio.
// =============================================================================

import { obtenerCuentas } from '../services/cuenta.service.js';

// ─── GET /api/cuentas ────────────────────────────────────────────────────────
export const getCuentas = async (req, res) => {
  try {
    const cuentas = await obtenerCuentas();
    res.json(cuentas);
  } catch (error) {
    console.error('Error al obtener cuentas contables:', error);
    res.status(500).json({ error: 'Error del servidor al obtener las cuentas contables.' });
  }
};

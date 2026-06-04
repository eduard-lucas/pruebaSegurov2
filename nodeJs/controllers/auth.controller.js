// =============================================================================
// (Capa de Infraestructura / Adaptador HTTP)
// CAPA DE INFRAESTRUCTURA — CONTROLADOR HTTP
// Archivo: controllers/auth.controller.js
// Responsabilidad: Recibir la petición HTTP, extraer parámetros, delegar al
//   servicio de autenticación y devolver la respuesta al cliente.
//   NO contiene lógica de negocio ni acceso directo a la base de datos.
// =============================================================================

import { loginService } from '../services/auth.service.js';

// ─── POST /api/auth/login ─────────────────────────────────────────────────────
export const login = async (req, res) => {
  const { email, clave } = req.body;

  if (!email || !clave) {
    return res.status(400).json({ error: 'Se requieren el correo electrónico y la contraseña.' });
  }

  try {
    const resultado = await loginService({ email, clave });
    res.json(resultado);
  } catch (error) {
    console.error('Error en el login:', error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({ error: error.message || 'Error interno del servidor durante el inicio de sesión.' });
  }
};

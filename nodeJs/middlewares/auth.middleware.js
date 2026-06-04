// =============================================================================
// (Capa de Infraestructura / Adaptador HTTP)
// CAPA DE INFRAESTRUCTURA — MIDDLEWARE
// Archivo: middlewares/auth.middleware.js
// Responsabilidad: Interceptar peticiones HTTP para verificar el token JWT
//   y controlar el acceso por rol. No contiene lógica de negocio.
// =============================================================================

import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';

dotenv.config();

const JWT_SECRET = process.env.JWT_SECRET || 'supersecretjwtkeyviamatica2026';

// ─── Verificar que la petición lleva un token JWT válido ─────────────────────
export const verificarToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  if (!authHeader) {
    return res.status(401).json({ error: 'Token de autenticación requerido.' });
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Formato de token inválido. Debe ser Bearer <token>.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(403).json({ error: 'Token inválido o expirado.' });
  }
};

// ─── Verificar que el usuario autenticado tiene uno de los roles permitidos ───
export const requerirRol = (rolesPermitidos) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Usuario no autenticado.' });
    }

    if (!rolesPermitidos.includes(req.user.role)) {
      return res.status(403).json({ error: 'Acceso denegado. No tienes los permisos necesarios.' });
    }

    next();
  };
};

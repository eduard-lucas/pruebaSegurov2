// =============================================================================
// (Capa de Aplicación / Lógica Pura)
// CAPA DE APLICACIÓN — SERVICIO
// Archivo: services/auth.service.js
// Responsabilidad: Lógica pura de autenticación (verificación de contraseña
//   y firma del token JWT). NO conoce req/res de Express.
// =============================================================================

import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import { findUsuarioByEmail } from '../repositories/auth.repository.js';

dotenv.config();

const JWT_SECRET  = process.env.JWT_SECRET || 'supersecretjwtkeyviamatica2026';
const JWT_EXPIRES = '24h';

// ─── Servicio: Autenticar usuario con email y contraseña ─────────────────────
export const loginService = async ({ email, clave }) => {
  // 1. Buscar el usuario en la base de datos
  const usuario = await findUsuarioByEmail(email);
  if (!usuario) {
    const err = new Error('Credenciales inválidas. Usuario no registrado.');
    err.statusCode = 400;
    throw err;
  }

  // 2. Comparar la contraseña proporcionada con el hash almacenado
  const passwordMatch = await bcrypt.compare(clave, usuario.clave);
  if (!passwordMatch) {
    const err = new Error('Credenciales inválidas. Contraseña incorrecta.');
    err.statusCode = 400;
    throw err;
  }

  // 3. Firmar y devolver el token JWT
  const token = jwt.sign(
    { id: usuario.id, email: usuario.email, role: usuario.role },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES }
  );

  return {
    token,
    usuario: {
      id:    usuario.id,
      email: usuario.email,
      role:  usuario.role,
    },
  };
};

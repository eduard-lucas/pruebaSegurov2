// =============================================================================
// (Capa de Infraestructura / Adaptador HTTP)
// CAPA DE INFRAESTRUCTURA — RUTAS
// Archivo: routes/auth.routes.js
// Responsabilidad: Definir los endpoints del módulo de autenticación
//   y conectarlos con su controlador correspondiente.
// =============================================================================

import { Router } from 'express';
import { login } from '../controllers/auth.controller.js';

const router = Router();

// Iniciar sesión y obtener token JWT
router.post('/login', login);

export default router;

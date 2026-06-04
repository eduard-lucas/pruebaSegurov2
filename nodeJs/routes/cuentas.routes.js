// =============================================================================
// (Capa de Infraestructura / Adaptador HTTP)
// CAPA DE INFRAESTRUCTURA — RUTAS
// Archivo: routes/cuentas.routes.js
// Responsabilidad: Definir los endpoints del catálogo de cuentas contables
//   y aplicar los middlewares de protección correspondientes.
// =============================================================================

import { Router } from 'express';
import { getCuentas } from '../controllers/cuenta.controller.js';
import { verificarToken } from '../middlewares/auth.middleware.js';

const router = Router();

// Listar todas las cuentas contables (Auxiliar o Contador)
router.get('/', verificarToken, getCuentas);

export default router;

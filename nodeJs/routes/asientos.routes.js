//(Capa de Infraestructura / Adaptador HTTP)
// routes/asientos.routes.js
import { Router } from 'express';
import {
  getAsientos,
  getAsientoLineas,
  crearAsiento,
  cambiarEstadoAsiento,
  contabilizarAsiento,
} from '../controllers/asiento.controller.js';
import { verificarToken, requerirRol } from '../middlewares/auth.middleware.js';

const router = Router();

// Listar todos los asientos (Auxiliar o Contador)
router.get('/', verificarToken, getAsientos);

// Obtener líneas de un asiento (Auxiliar o Contador)
router.get('/:id/lineas', verificarToken, getAsientoLineas);

// Crear un asiento (Auxiliar o Contador)
router.post('/', verificarToken, crearAsiento);

// Cambiar estado del asiento (Solo Contador)
router.put('/:id/estado', verificarToken, requerirRol(['contador']), cambiarEstadoAsiento);

// Contabilizar asiento (Solo Contador)
router.put('/:id/contabilizar', verificarToken, requerirRol(['contador']), contabilizarAsiento);

export default router;

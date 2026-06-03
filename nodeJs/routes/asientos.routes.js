const express = require('express');
const router = express.Router();
const asientoController = require('../controllers/asiento.controller');
const { verificarToken, requerirRol } = require('../middlewares/auth.middleware');

// Listar todos los asientos (Auxiliar o Contador)
router.get('/', verificarToken, asientoController.getAsientos);

// Obtener líneas de un asiento (Auxiliar o Contador)
router.get('/:id/lineas', verificarToken, asientoController.getAsientoLineas);

// Crear un asiento (Auxiliar o Contador)
router.post('/', verificarToken, asientoController.crearAsiento);

// Cambiar estado del asiento (Solo Contador)
router.put('/:id/estado', verificarToken, requerirRol(['contador']), asientoController.cambiarEstadoAsiento);

// Contabilizar asiento (Solo Contador)
router.put('/:id/contabilizar', verificarToken, requerirRol(['contador']), asientoController.contabilizarAsiento);

module.exports = router;

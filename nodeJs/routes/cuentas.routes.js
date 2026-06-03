const express = require('express');
const router = express.Router();
const cuentaController = require('../controllers/cuenta.controller');
const { verificarToken } = require('../middlewares/auth.middleware');

router.get('/', verificarToken, cuentaController.getCuentas);

module.exports = router;

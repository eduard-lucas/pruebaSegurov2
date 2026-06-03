const { pool } = require('../config/database');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
require('dotenv').config();

const login = async (req, res) => {
  const { email, clave } = req.body;

  if (!email || !clave) {
    return res.status(400).json({ error: 'Se requieren el correo electrónico y la contraseña.' });
  }

  try {
    const result = await pool.query('SELECT * FROM usuarios WHERE email = $1', [email]);
    if (result.rows.length === 0) {
      return res.status(400).json({ error: 'Credenciales inválidas. Usuario no registrado.' });
    }

    const usuario = result.rows[0];
    const passwordMatch = await bcrypt.compare(clave, usuario.clave);
    if (!passwordMatch) {
      return res.status(400).json({ error: 'Credenciales inválidas. Contraseña incorrecta.' });
    }

    // Firmar token JWT
    const token = jwt.sign(
      { id: usuario.id, email: usuario.email, role: usuario.role },
      process.env.JWT_SECRET || 'supersecretjwtkeyviamatica2026',
      { expiresIn: '24h' }
    );

    res.json({
      token,
      usuario: {
        id: usuario.id,
        email: usuario.email,
        role: usuario.role,
      },
    });
  } catch (error) {
    console.error('Error en el login:', error);
    res.status(500).json({ error: 'Error interno del servidor durante el inicio de sesión.' });
  }
};

module.exports = {
  login,
};

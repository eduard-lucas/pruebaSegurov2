const { query } = require('../config/database');

const getCuentas = async (req, res) => {
  try {
    const result = await query('SELECT * FROM cuentas_contables ORDER BY id ASC');
    res.json(result.rows);
  } catch (error) {
    console.error('Error al obtener cuentas contables:', error);
    res.status(500).json({ error: 'Error del servidor al obtener las cuentas contables.' });
  }
};

module.exports = {
  getCuentas,
};

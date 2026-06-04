// config/database.js
import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

const pool = new Pool({
  user:     process.env.PGUSER,
  host:     process.env.PGHOST,
  database: process.env.PGDATABASE,
  password: process.env.PGPASSWORD,
  port:     process.env.PGPORT || 5432,
});

pool.on('connect', () => {
  console.log('Base de datos conectada exitosamente.');
});

pool.on('error', (err) => {
  console.error('Error inesperado en el cliente inactivo de PostgreSQL:', err);
  process.exit(-1);
});

export { pool };
export const query = (text, params) => pool.query(text, params);

// server.js
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { initDatabase } from './config/initDb.js';
import authRoutes from './routes/auth.routes.js';
import cuentasRoutes from './routes/cuentas.routes.js';
import asientosRoutes from './routes/asientos.routes.js';

dotenv.config();

const app  = express();
const PORT = process.env.PORT || 3000;

// Middlewares globales
app.use(cors({
  origin:         '*', // Permitir peticiones desde cualquier origen (para desarrollo)
  methods:        ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(express.json());

// Rutas
app.use('/api/auth',     authRoutes);
app.use('/api/cuentas',  cuentasRoutes);
app.use('/api/asientos', asientosRoutes);

// Endpoint de prueba de salud
app.get('/health', (req, res) => {
  res.json({ status: 'OK', message: 'Servidor contable corriendo perfectamente.' });
});

// Inicializar base de datos y arrancar el servidor
const startServer = async () => {
  try {
    // Inicializar base de datos (tablas y semillas)
    await initDatabase();

    app.listen(PORT, () => {
      console.log(`=================================================`);
      console.log(` Servidor corriendo en el puerto: ${PORT}`);
      console.log(` API base: http://localhost:${PORT}/api`);
      console.log(`=================================================`);
    });
  } catch (error) {
    console.error('Error fatal al iniciar el servidor:', error);
    process.exit(1);
  }
};

startServer();

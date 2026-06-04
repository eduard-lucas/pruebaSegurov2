// config/initDb.js
import { pool } from './database.js';
import bcrypt from 'bcryptjs';

const initDatabase = async () => {
  const client = await pool.connect();
  try {
    console.log('Iniciando verificación e inicialización de la base de datos...');

    // 1. Tabla de Usuarios
    await client.query(`
      CREATE TABLE IF NOT EXISTS usuarios (
        id SERIAL PRIMARY KEY,
        role VARCHAR(20) NOT NULL CHECK (role IN ('auxiliar', 'contador')),
        email VARCHAR(100) UNIQUE NOT NULL,
        clave VARCHAR(255) NOT NULL
      );
    `);

    // 2. Tabla de Cuentas Contables (Catálogo)
    await client.query(`
      CREATE TABLE IF NOT EXISTS cuentas_contables (
        id SERIAL PRIMARY KEY,
        name VARCHAR(150) NOT NULL,
        account_type VARCHAR(10) NOT NULL CHECK (account_type IN ('Debe', 'Haber'))
      );
    `);

    // 3. Tabla de Periodos Contables
    await client.query(`
      CREATE TABLE IF NOT EXISTS periodos_contables (
        id SERIAL PRIMARY KEY,
        anio INT NOT NULL,
        mes INT NOT NULL CHECK (mes BETWEEN 1 AND 12),
        fecha_inicio DATE NOT NULL,
        fecha_fin DATE NOT NULL,
        estado VARCHAR(15) DEFAULT 'abierto' CHECK (estado IN ('abierto', 'cerrado')),
        CONSTRAINT uq_periodo UNIQUE (anio, mes)
      );
    `);

    // 4. Tabla de Cabecera de Asientos Contables
    await client.query(`
      CREATE TABLE IF NOT EXISTS asientos_contables (
        id SERIAL PRIMARY KEY,
        numero_secuencial VARCHAR(50) UNIQUE,
        tipo VARCHAR(15) NOT NULL CHECK (tipo IN ('Ingreso', 'Egreso', 'Diario')),
        fecha_registro TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        estado VARCHAR(20) DEFAULT 'Borrador' CHECK (estado IN ('Borrador', 'Contabilizado', 'Anulado')),
        periodo_contable_id INT REFERENCES periodos_contables(id),
        asiento_origen_id INT REFERENCES asientos_contables(id) DEFAULT NULL,
        descripcion_glosa TEXT
      );
    `);

    // 5. Tabla de Detalle (Líneas de Asiento)
    await client.query(`
      CREATE TABLE IF NOT EXISTS lineas_asiento (
        id SERIAL PRIMARY KEY,
        asiento_contable_id INT REFERENCES asientos_contables(id) ON DELETE CASCADE,
        cuenta_contable_id INT REFERENCES cuentas_contables(id),
        debe NUMERIC(14,2) NOT NULL DEFAULT 0.00,
        haber NUMERIC(14,2) NOT NULL DEFAULT 0.00
      );
    `);

    // 6. Tabla de Historial y Auditoría de Estados
    await client.query(`
      CREATE TABLE IF NOT EXISTS historial_asiento_contable (
        id SERIAL PRIMARY KEY,
        asiento_contable_id INT REFERENCES asientos_contables(id) ON DELETE CASCADE,
        estado VARCHAR(20) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        created_by INT REFERENCES usuarios(id)
      );
    `);

    console.log('Tablas creadas o verificadas exitosamente.');

    // Sembrar usuarios iniciales
    const userRes = await client.query('SELECT COUNT(*) FROM usuarios');
    if (parseInt(userRes.rows[0].count) === 0) {
      console.log('Sembrando usuarios iniciales...');
      const hashedPassword = await bcrypt.hash('123456', 10);
      await client.query(`
        INSERT INTO usuarios (role, email, clave) VALUES
        ('auxiliar', 'auxiliar@viamatica.com', $1),
        ('contador', 'contador@viamatica.com', $1);
      `, [hashedPassword]);
      console.log('Usuarios sembrados.');
    }

    // Sembrar cuentas contables
    const accountsRes = await client.query('SELECT COUNT(*) FROM cuentas_contables');
    if (parseInt(accountsRes.rows[0].count) === 0) {
      console.log('Sembrando cuentas contables por defecto...');
      await client.query(`
        INSERT INTO cuentas_contables (name, account_type) VALUES
        ('Caja Chica', 'Debe'),
        ('Banco Pichincha', 'Debe'),
        ('Gasto Luz', 'Debe'),
        ('Gasto Agua', 'Debe'),
        ('Inventario de Suministros', 'Debe'),
        ('Cuentas por Pagar Comerciales', 'Haber'),
        ('Capital Social', 'Haber'),
        ('Ingresos por Servicios Prestados', 'Haber');
      `);
      console.log('Cuentas contables sembradas.');
    }

    // Sembrar periodos contables
    const periodsRes = await client.query('SELECT COUNT(*) FROM periodos_contables');
    if (parseInt(periodsRes.rows[0].count) === 0) {
      console.log('Sembrando periodos contables por defecto...');
      await client.query(`
        INSERT INTO periodos_contables (anio, mes, fecha_inicio, fecha_fin, estado) VALUES
        (2026, 5, '2026-05-01', '2026-05-31', 'cerrado'),
        (2026, 6, '2026-06-01', '2026-06-30', 'abierto'),
        (2026, 7, '2026-07-01', '2026-07-31', 'abierto');
      `);
      console.log('Periodos contables sembrados.');
    }

    console.log('Inicialización de base de datos completada con éxito.');
  } catch (err) {
    console.error('Error al inicializar la base de datos:', err);
    throw err;
  } finally {
    client.release();
  }
};

export { initDatabase };

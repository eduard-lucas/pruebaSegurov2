// =============================================================================
// CAPA DE INFRAESTRUCTURA — PERSISTENCIA
// Archivo: repositories/asiento.repository.js
// Responsabilidad: Acceso directo a la base de datos (queries SQL).
//   No contiene lógica de negocio ni conoce los objetos req/res de Express.
// =============================================================================

import { pool } from '../config/database.js';

// ─── Helper: Generador de correlativo secuencial ──────────────────────────────
// REGLA CONTABLE INTACTA: genera el número de secuencial con prefijo según
// tipo + año + mes y un correlativo de 3 dígitos incremental.
export const generarSecuencial = async (tipo, fechaRegistro, client) => {
  const prefijos = {
    'Ingreso': 'ING',
    'Egreso':  'EGR',
    'Diario':  'DIA',
  };
  const prefijoTipo    = prefijos[tipo] || 'DIA';
  const fecha          = new Date(fechaRegistro);
  const anio           = fecha.getFullYear();
  const mes            = String(fecha.getMonth() + 1).padStart(2, '0');
  const prefijoCompleto = `${prefijoTipo}-${anio}${mes}-`;

  const queryText = `
    SELECT numero_secuencial 
    FROM asientos_contables 
    WHERE numero_secuencial LIKE $1 
    ORDER BY numero_secuencial DESC 
    LIMIT 1
  `;
  const res = await client.query(queryText, [prefijoCompleto + '%']);

  let correlativo = 1;
  if (res.rows.length > 0) {
    const ultimoSecuencial  = res.rows[0].numero_secuencial;
    const partes            = ultimoSecuencial.split('-');
    const ultimoCorrelativo = parseInt(partes[partes.length - 1], 10);
    if (!isNaN(ultimoCorrelativo)) {
      correlativo = ultimoCorrelativo + 1;
    }
  }

  const correlativoStr = String(correlativo).padStart(3, '0');
  return `${prefijoCompleto}${correlativoStr}`;
};

// ─── Helper: Validar que el periodo contable esté abierto ────────────────────
// REGLA CONTABLE INTACTA: lanza error si el periodo no existe o está cerrado.
export const validarPeriodoAbierto = async (fechaRegistro, client) => {
  const fecha = new Date(fechaRegistro);
  const anio  = fecha.getFullYear();
  const mes   = fecha.getMonth() + 1;

  const res = await client.query(
    'SELECT * FROM periodos_contables WHERE anio = $1 AND mes = $2',
    [anio, mes]
  );

  if (res.rows.length === 0) {
    throw new Error(`No existe un periodo contable creado para el año ${anio} y mes ${mes}.`);
  }

  const periodo = res.rows[0];
  if (periodo.estado === 'cerrado') {
    throw new Error(`El periodo contable ${mes}/${anio} está cerrado.`);
  }

  return periodo;
};

// ─── Obtener todos los asientos con sus líneas e historial ───────────────────
export const findAllAsientos = async () => {
  const result = await pool.query(`
    SELECT ac.*, pc.anio, pc.mes,
      (SELECT JSON_AGG(la) FROM (
        SELECT la.*, cc.name AS cuenta_nombre, cc.account_type AS cuenta_tipo
        FROM lineas_asiento la
        JOIN cuentas_contables cc ON la.cuenta_contable_id = cc.id
        WHERE la.asiento_contable_id = ac.id
      ) la) AS lineas,
      (SELECT JSON_AGG(hac) FROM (
        SELECT hac.*, u.email AS usuario_email
        FROM historial_asiento_contable hac
        JOIN usuarios u ON hac.created_by = u.id
        WHERE hac.asiento_contable_id = ac.id
        ORDER BY hac.created_at DESC
      ) hac) AS historial
    FROM asientos_contables ac
    JOIN periodos_contables pc ON ac.periodo_contable_id = pc.id
    ORDER BY ac.fecha_registro DESC, ac.id DESC
  `);
  return result.rows;
};

// ─── Obtener líneas de un asiento específico ─────────────────────────────────
export const findLineasByAsientoId = async (id) => {
  const result = await pool.query(`
    SELECT la.*, cc.name AS cuenta_nombre, cc.account_type AS cuenta_tipo
    FROM lineas_asiento la
    JOIN cuentas_contables cc ON la.cuenta_contable_id = cc.id
    WHERE la.asiento_contable_id = $1
    ORDER BY la.id ASC
  `, [id]);
  return result.rows;
};

// ─── Obtener un asiento por su ID (dentro o fuera de transacción) ────────────
export const findAsientoById = async (id, client) => {
  const dbClient = client || pool;
  const res = await dbClient.query(
    'SELECT * FROM asientos_contables WHERE id = $1',
    [id]
  );
  return res.rows[0] || null;
};

// ─── Obtener líneas de asiento (dentro de transacción) ───────────────────────
export const findLineasByAsientoIdTx = async (asientoId, client) => {
  const res = await client.query(
    'SELECT * FROM lineas_asiento WHERE asiento_contable_id = $1',
    [asientoId]
  );
  return res.rows;
};

// ─── Obtener datos de cuentas contables para validar naturaleza ──────────────
export const findCuentasByIds = async (ids, clientOrPool) => {
  const placeholders = ids.map((_, i) => `$${i + 1}`).join(', ');
  const res = await clientOrPool.query(
    `SELECT id, name, account_type FROM cuentas_contables WHERE id IN (${placeholders})`,
    ids
  );
  return res.rows;
};

// ─── Insertar cabecera de asiento en estado Borrador ─────────────────────────
export const insertAsiento = async ({ secuencial, tipo, fechaRegistro, periodoId, glosa }, client) => {
  const res = await client.query(`
    INSERT INTO asientos_contables
      (numero_secuencial, tipo, fecha_registro, estado, periodo_contable_id, descripcion_glosa)
    VALUES ($1, $2, $3, 'Borrador', $4, $5)
    RETURNING id
  `, [secuencial, tipo, fechaRegistro, periodoId, glosa]);
  return res.rows[0].id;
};

// ─── Insertar cabecera de asiento con estado y asiento_origen_id ─────────────
export const insertAsientoCompleto = async (
  { secuencial, tipo, fechaRegistro, estado, periodoId, origenId, glosa },
  client
) => {
  const res = await client.query(`
    INSERT INTO asientos_contables
      (numero_secuencial, tipo, fecha_registro, estado, periodo_contable_id, asiento_origen_id, descripcion_glosa)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    RETURNING id
  `, [secuencial, tipo, fechaRegistro, estado, periodoId, origenId, glosa]);
  return res.rows[0].id;
};

// ─── Insertar una línea de asiento ───────────────────────────────────────────
export const insertLinea = async ({ asientoId, cuentaId, debe, haber }, client) => {
  await client.query(`
    INSERT INTO lineas_asiento (asiento_contable_id, cuenta_contable_id, debe, haber)
    VALUES ($1, $2, $3, $4)
  `, [asientoId, cuentaId, debe, haber]);
};

// ─── Actualizar estado de asiento ────────────────────────────────────────────
export const updateEstadoAsiento = async (id, nuevoEstado, client) => {
  await client.query(
    'UPDATE asientos_contables SET estado = $1 WHERE id = $2',
    [nuevoEstado, id]
  );
};

// ─── Insertar registro de historial ──────────────────────────────────────────
export const insertHistorial = async ({ asientoId, estado, creadoPor }, client) => {
  await client.query(`
    INSERT INTO historial_asiento_contable (asiento_contable_id, estado, created_by)
    VALUES ($1, $2, $3)
  `, [asientoId, estado, creadoPor]);
};

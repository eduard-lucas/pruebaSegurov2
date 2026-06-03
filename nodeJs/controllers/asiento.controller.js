const { pool } = require('../config/database');

// Helper para generar el correlativo de forma secuencial
const generarSecuencial = async (tipo, fechaRegistro, client) => {
  const prefijos = {
    'Ingreso': 'ING',
    'Egreso': 'EGR',
    'Diario': 'DIA'
  };
  const prefijoTipo = prefijos[tipo] || 'DIA';
  const fecha = new Date(fechaRegistro);
  const anio = fecha.getFullYear();
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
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
    const ultimoSecuencial = res.rows[0].numero_secuencial;
    const partes = ultimoSecuencial.split('-');
    const ultimoCorrelativo = parseInt(partes[partes.length - 1], 10);
    if (!isNaN(ultimoCorrelativo)) {
      correlativo = ultimoCorrelativo + 1;
    }
  }
  const correlativoStr = String(correlativo).padStart(3, '0');
  return `${prefijoCompleto}${correlativoStr}`;
};

// Helper para validar si el periodo contable está abierto
const validarPeriodoAbierto = async (fechaRegistro, client) => {
  const fecha = new Date(fechaRegistro);
  const anio = fecha.getFullYear();
  const mes = fecha.getMonth() + 1;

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

// Listar todos los asientos con sus detalles generales
const getAsientos = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT ac.*, pc.anio, pc.mes,
        (SELECT JSON_AGG(la) FROM (
          SELECT la.*, cc.name as cuenta_nombre, cc.account_type as cuenta_tipo
          FROM lineas_asiento la
          JOIN cuentas_contables cc ON la.cuenta_contable_id = cc.id
          WHERE la.asiento_contable_id = ac.id
        ) la) as lineas,
        (SELECT JSON_AGG(hac) FROM (
          SELECT hac.*, u.email as usuario_email
          FROM historial_asiento_contable hac
          JOIN usuarios u ON hac.created_by = u.id
          WHERE hac.asiento_contable_id = ac.id
          ORDER BY hac.created_at DESC
        ) hac) as historial
      FROM asientos_contables ac
      JOIN periodos_contables pc ON ac.periodo_contable_id = pc.id
      ORDER BY ac.fecha_registro DESC, ac.id DESC
    `);
    res.json(result.rows);
  } catch (error) {
    console.error('Error al obtener asientos:', error);
    res.status(500).json({ error: 'Error del servidor al obtener asientos contables.' });
  }
};

// Obtener líneas de un asiento específico
const getAsientoLineas = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(`
      SELECT la.*, cc.name as cuenta_nombre, cc.account_type as cuenta_tipo
      FROM lineas_asiento la
      JOIN cuentas_contables cc ON la.cuenta_contable_id = cc.id
      WHERE la.asiento_contable_id = $1
      ORDER BY la.id ASC
    `, [id]);
    res.json(result.rows);
  } catch (error) {
    console.error('Error al obtener líneas del asiento:', error);
    res.status(500).json({ error: 'Error al obtener líneas de asiento.' });
  }
};

// ─── Helper: normalización de sinónimos de naturaleza contable ───────────────
const SINONIMOS_DEBE = ['debe', 'activos', 'activo', 'gastos', 'gasto'];
const SINONIMOS_HABER = ['haber', 'pasivos', 'pasivo', 'patrimonio', 'ingresos', 'ingreso'];

const normalizarNaturaleza = (accountType) => {
  const tipo = (accountType || '').toLowerCase().trim();
  if (SINONIMOS_DEBE.includes(tipo)) return 'debe';
  if (SINONIMOS_HABER.includes(tipo)) return 'haber';
  return null; // naturaleza desconocida → no bloqueamos
};

// Helper reutilizable para validar la naturaleza y consistencia de las líneas de un asiento
const validarLineasNaturaleza = async (lineas, clientOrPool) => {
  const idsUnicos = [...new Set(lineas.map(l => l.cuenta_contable_id).filter(Boolean))];
  if (idsUnicos.length === 0) return;

  const placeholders = idsUnicos.map((_, i) => `$${i + 1}`).join(', ');
  const cuentasRes = await clientOrPool.query(
    `SELECT id, name, account_type FROM cuentas_contables WHERE id IN (${placeholders})`,
    idsUnicos
  );
  const mapaCuentas = {};
  cuentasRes.rows.forEach(c => { mapaCuentas[c.id] = c; });

  for (let idx = 0; idx < lineas.length; idx++) {
    const linea   = lineas[idx];
    const cuenta  = mapaCuentas[linea.cuenta_contable_id];
    if (!cuenta) continue;

    const debe   = parseFloat(linea.debe  || 0);
    const haber  = parseFloat(linea.haber || 0);
    const nroLinea = idx + 1;

    if (debe === 0 && haber === 0) {
      throw new Error(`Línea ${nroLinea}: Debe registrar un monto mayor a cero en Debe o Haber.`);
    }

    if (debe > 0 && haber > 0) {
      throw new Error(`Línea ${nroLinea}: No puede registrar montos en Debe y Haber simultáneamente en la misma línea.`);
    }

    const nombre = (cuenta.name || '').toLowerCase();
    const esBancoOCaja = nombre.includes('banco') || nombre.includes('caja');

    if (esBancoOCaja) {
      // Bancos y Cajas pueden tener movimientos en ambas columnas (Debe o Haber)
      continue;
    }

    const nat = normalizarNaturaleza(cuenta.account_type);
    if (!nat) continue;

    if (nat === 'debe' && (debe <= 0 || haber !== 0)) {
      throw new Error(`Línea ${nroLinea}: La cuenta "${cuenta.name}" es de naturaleza DEBE. El monto debe registrarse en la columna Debe y Haber debe ser 0.`);
    }
    if (nat === 'haber' && (haber <= 0 || debe !== 0)) {
      throw new Error(`Línea ${nroLinea}: La cuenta "${cuenta.name}" es de naturaleza HABER. El monto debe registrarse en la columna Haber y Debe debe ser 0.`);
    }
  }
};

// ─── Crear asiento (POST /api/asientos) ──────────────────────────────────────
const crearAsiento = async (req, res) => {
  const { tipo, fecha_registro, descripcion_glosa, lineas } = req.body;
  const usuarioId = req.user.id;

  if (!tipo || !fecha_registro || !lineas || !Array.isArray(lineas) || lineas.length === 0) {
    return res.status(400).json({ error: 'Datos incompletos. Se requieren tipo, fecha, glosa y líneas de detalle.' });
  }

  // 1. Validar partida doble
  const sumaDebe = lineas.reduce((sum, l) => sum + parseFloat(l.debe || 0), 0);
  const sumaHaber = lineas.reduce((sum, l) => sum + parseFloat(l.haber || 0), 0);
  if (Math.abs(sumaDebe - sumaHaber) > 0.009) {
    return res.status(400).json({
      error: `El asiento no está cuadrado. Suma Debe: $${sumaDebe.toFixed(2)}, Suma Haber: $${sumaHaber.toFixed(2)}.`
    });
  }

  // 2. ── VALIDACIÓN DE SEGURIDAD: naturaleza de cada cuenta ─────────────────
  try {
    await validarLineasNaturaleza(lineas, pool);
  } catch (validErr) {
    return res.status(400).json({ error: validErr.message });
  }
  // ──────────────────────────────────────────────────────────────────────────

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 3. Validar que el periodo esté abierto
    let periodo;
    try {
      periodo = await validarPeriodoAbierto(fecha_registro, client);
    } catch (perErr) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: perErr.message });
    }

    // 4. Generar secuencial automático
    const secuencial = await generarSecuencial(tipo, fecha_registro, client);

    // 5. Insertar Cabecera de Asiento (estado Borrador)
    const cabRes = await client.query(`
      INSERT INTO asientos_contables (numero_secuencial, tipo, fecha_registro, estado, periodo_contable_id, descripcion_glosa)
      VALUES ($1, $2, $3, 'Borrador', $4, $5)
      RETURNING id
    `, [secuencial, tipo, fecha_registro, periodo.id, descripcion_glosa]);

    const asientoId = cabRes.rows[0].id;

    // 6. Insertar Líneas de Asiento
    for (let linea of lineas) {
      if (!linea.cuenta_contable_id) {
        throw new Error('Cada línea debe tener una cuenta contable asociada.');
      }
      await client.query(`
        INSERT INTO lineas_asiento (asiento_contable_id, cuenta_contable_id, debe, haber)
        VALUES ($1, $2, $3, $4)
      `, [asientoId, linea.cuenta_contable_id, linea.debe || 0, linea.haber || 0]);
    }

    // 7. Registrar Historial
    await client.query(`
      INSERT INTO historial_asiento_contable (asiento_contable_id, estado, created_by)
      VALUES ($1, 'Borrador', $2)
    `, [asientoId, usuarioId]);

    await client.query('COMMIT');
    res.status(201).json({ message: 'Asiento creado exitosamente en modo Borrador.', id: asientoId, numero_secuencial: secuencial });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al crear asiento:', error);
    res.status(500).json({ error: error.message || 'Error interno al crear el asiento contable.' });
  } finally {
    client.release();
  }
};


// Cambiar estado de asiento y manejar flujo de reverso (PUT /api/asientos/:id/estado)
const cambiarEstadoAsiento = async (req, res) => {
  const { id } = req.params;
  const { nuevoEstado, nuevoAsiento } = req.body;
  const usuarioId = req.user.id;
  const usuarioRole = req.user.role;

  // Sólo el contador puede cambiar estados
  if (usuarioRole !== 'contador') {
    return res.status(403).json({ error: 'Acceso denegado. Solo los usuarios con rol de Contador pueden cambiar el estado.' });
  }

  if (!nuevoEstado) {
    return res.status(400).json({ error: 'Se requiere el campo nuevoEstado.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Consultar el estado actual del asiento
    const asientoRes = await client.query('SELECT * FROM asientos_contables WHERE id = $1', [id]);
    if (asientoRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Asiento contable no encontrado.' });
    }

    const asiento = asientoRes.rows[0];

    // Caso A: De Borrador a Contabilizado
    if (asiento.estado === 'Borrador' && nuevoEstado === 'Contabilizado') {
      // 1. Validar periodo abierto
      try {
        await validarPeriodoAbierto(asiento.fecha_registro, client);
      } catch (perErr) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `No se puede contabilizar: ${perErr.message}` });
      }

      // 2. Obtener líneas y verificar cuadre final por seguridad
      const lineasRes = await client.query('SELECT * FROM lineas_asiento WHERE asiento_contable_id = $1', [id]);
      const sumaDebe = lineasRes.rows.reduce((sum, l) => sum + parseFloat(l.debe || 0), 0);
      const sumaHaber = lineasRes.rows.reduce((sum, l) => sum + parseFloat(l.haber || 0), 0);
      if (Math.abs(sumaDebe - sumaHaber) > 0.009) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'El asiento no está cuadrado y no se puede contabilizar.' });
      }

      // Validar la naturaleza de cada cuenta antes de contabilizar
      try {
        await validarLineasNaturaleza(lineasRes.rows, client);
      } catch (validErr) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `No se puede contabilizar: ${validErr.message}` });
      }

      // 3. Actualizar estado
      await client.query('UPDATE asientos_contables SET estado = \'Contabilizado\' WHERE id = $1', [id]);
      await client.query(
        'INSERT INTO historial_asiento_contable (asiento_contable_id, estado, created_by) VALUES ($1, \'Contabilizado\', $2)',
        [id, usuarioId]
      );

      await client.query('COMMIT');
      return res.status(200).json({ message: 'Asiento contabilizado exitosamente.' });
    }

    // Caso B: De Contabilizado a Anulado (Operación de Reverso y Corrección)
    if (asiento.estado === 'Contabilizado' && nuevoEstado === 'Anulado') {
      if (!nuevoAsiento || !nuevoAsiento.lineas || nuevoAsiento.lineas.length === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Se requieren los datos del nuevo asiento de corrección para anular el asiento actual.' });
      }

      // Validar periodo del asiento original
      try {
        await validarPeriodoAbierto(asiento.fecha_registro, client);
      } catch (perErr) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `No se puede anular: ${perErr.message}` });
      }

      // 1. CAMBIAR ESTADO DEL ORIGINAL A ANULADO
      await client.query(`UPDATE asientos_contables SET estado = 'Anulado' WHERE id = $1`, [id]);
      await client.query(
        `INSERT INTO historial_asiento_contable (asiento_contable_id, estado, created_by) VALUES ($1, 'Anulado', $2)`,
        [id, usuarioId]
      );

      // 2. LEER LÍNEAS ORIGINALES PARA GENERAR EL REVERSO MATEMÁTICO (Asiento 11)
      const lineasOriginales = await client.query(
        `SELECT * FROM lineas_asiento WHERE asiento_contable_id = $1`, [id]
      );

      const secuencialReverso = await generarSecuencial('Diario', asiento.fecha_registro, client);
      const resCabReverso = await client.query(
        `INSERT INTO asientos_contables (numero_secuencial, tipo, fecha_registro, estado, periodo_contable_id, asiento_origen_id, descripcion_glosa) 
         VALUES ($1, 'Diario', $2, 'Contabilizado', $3, $4, $5) RETURNING id`,
        [
          secuencialReverso,
          asiento.fecha_registro,
          asiento.periodo_contable_id,
          id,
          `Reverso automático por anulación del asiento [ID: ${id}] (${asiento.numero_secuencial})`
        ]
      );
      const reversoId = resCabReverso.rows[0].id;

      // Insertar líneas del reverso invirtiendo columnas (Debe -> Haber, Haber -> Debe)
      for (let linea of lineasOriginales.rows) {
        await client.query(
          `INSERT INTO lineas_asiento (asiento_contable_id, cuenta_contable_id, debe, haber) VALUES ($1, $2, $3, $4)`,
          [reversoId, linea.cuenta_contable_id, linea.haber, linea.debe]
        );
      }

      await client.query(
        `INSERT INTO historial_asiento_contable (asiento_contable_id, estado, created_by) VALUES ($1, 'Contabilizado', $2)`,
        [reversoId, usuarioId]
      );

      // 3. CREAR EL NUEVO ASIENTO CON LA CORRECCIÓN REAL (Asiento 12)
      // Validar cuadre de la corrección
      const sumaCorrDebe = nuevoAsiento.lineas.reduce((sum, l) => sum + parseFloat(l.debe || 0), 0);
      const sumaCorrHaber = nuevoAsiento.lineas.reduce((sum, l) => sum + parseFloat(l.haber || 0), 0);
      if (Math.abs(sumaCorrDebe - sumaCorrHaber) > 0.009) {
        throw new Error(`El nuevo asiento de corrección no está cuadrado. Debe: $${sumaCorrDebe.toFixed(2)}, Haber: $${sumaCorrHaber.toFixed(2)}`);
      }

      // Validar la naturaleza de cada cuenta de la corrección antes de registrar
      await validarLineasNaturaleza(nuevoAsiento.lineas, client);

      const secuencialCorreccion = await generarSecuencial(nuevoAsiento.tipo, asiento.fecha_registro, client);
      const resCabCorreccion = await client.query(
        `INSERT INTO asientos_contables (numero_secuencial, tipo, fecha_registro, estado, periodo_contable_id, asiento_origen_id, descripcion_glosa) 
         VALUES ($1, $2, $3, 'Contabilizado', $4, $5, $6) RETURNING id`,
        [
          secuencialCorreccion,
          nuevoAsiento.tipo,
          asiento.fecha_registro,
          asiento.periodo_contable_id,
          id,
          nuevoAsiento.descripcion_glosa || `Corrección del asiento [ID: ${id}] (${asiento.numero_secuencial})`
        ]
      );
      const correccionId = resCabCorreccion.rows[0].id;

      // Insertar líneas de la corrección
      for (let linea of nuevoAsiento.lineas) {
        if (!linea.cuenta_contable_id) {
          throw new Error('Cada línea de corrección debe tener una cuenta contable asociada.');
        }
        await client.query(
          `INSERT INTO lineas_asiento (asiento_contable_id, cuenta_contable_id, debe, haber) VALUES ($1, $2, $3, $4)`,
          [correccionId, linea.cuenta_contable_id, linea.debe || 0, linea.haber || 0]
        );
      }

      await client.query(
        `INSERT INTO historial_asiento_contable (asiento_contable_id, estado, created_by) VALUES ($1, 'Contabilizado', $2)`,
        [correccionId, usuarioId]
      );

      await client.query('COMMIT');
      return res.status(200).json({
        message: 'Proceso de reverso y corrección completado con éxito.',
        reversoId,
        correccionId
      });
    }

    // Cualquier otro cambio de estado directo
    await client.query('ROLLBACK');
    return res.status(400).json({ error: `Transición de estado no soportada o inválida: de ${asiento.estado} a ${nuevoEstado}.` });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al cambiar de estado:', error);
    res.status(500).json({ error: error.message || 'Error interno al cambiar el estado del asiento.' });
  } finally {
    client.release();
  }
};

// Contabilizar asiento directamente (PUT /api/asientos/:id/contabilizar)
const contabilizarAsiento = async (req, res) => {
  const { id } = req.params;
  const usuarioId = req.user.id;

  // - Validación de Rol
  if (req.user.role !== 'contador') {
    return res.status(403).send('No autorizado');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Consultar el asiento
    const asientoRes = await client.query('SELECT * FROM asientos_contables WHERE id = $1', [id]);
    if (asientoRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Asiento contable no encontrado.' });
    }

    const asiento = asientoRes.rows[0];

    if (asiento.estado !== 'Borrador') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'El asiento no está en estado Borrador.' });
    }

    // Validar periodo abierto
    try {
      await validarPeriodoAbierto(asiento.fecha_registro, client);
    } catch (perErr) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `No se puede contabilizar: ${perErr.message}` });
    }

    // Obtener líneas y verificar cuadre
    const lineasRes = await client.query('SELECT * FROM lineas_asiento WHERE asiento_contable_id = $1', [id]);
    const sumaDebe = lineasRes.rows.reduce((sum, l) => sum + parseFloat(l.debe || 0), 0);
    const sumaHaber = lineasRes.rows.reduce((sum, l) => sum + parseFloat(l.haber || 0), 0);

    // - Validación: Comprobar que suma(debe) === suma(haber)
    if (sumaDebe.toFixed(2) !== sumaHaber.toFixed(2)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'El asiento no está cuadrado y no se puede contabilizar.' });
    }

    // Validar la naturaleza de cada cuenta
    try {
      await validarLineasNaturaleza(lineasRes.rows, client);
    } catch (validErr) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `No se puede contabilizar: ${validErr.message}` });
    }

    // - Cambio de estado en DB
    await client.query("UPDATE asientos_contables SET estado = 'Contabilizado' WHERE id = $1", [id]);
    
    // Insertar registro de historial
    await client.query(
      'INSERT INTO historial_asiento_contable (asiento_contable_id, estado, created_by) VALUES ($1, \'Contabilizado\', $2)',
      [id, usuarioId]
    );

    await client.query('COMMIT');
    res.status(200).json({ message: 'Asiento contabilizado exitosamente.', id });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al contabilizar asiento:', error);
    res.status(500).json({ error: error.message || 'Error interno al contabilizar el asiento.' });
  } finally {
    client.release();
  }
};

module.exports = {
  getAsientos,
  getAsientoLineas,
  crearAsiento,
  cambiarEstadoAsiento,
  contabilizarAsiento,
};

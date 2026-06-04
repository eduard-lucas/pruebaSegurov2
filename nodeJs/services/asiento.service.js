// =============================================================================
//Capa de Aplicación / Lógica Pura)
// CAPA DE APLICACIÓN — SERVICIO
// Archivo: services/asiento.service.js
// Responsabilidad: Lógica contable pura (partida doble, validación de
//   naturaleza, flujo de reverso). NO conoce req/res de Express.
//   Orquesta las llamadas al repositorio dentro de transacciones.
// =============================================================================

import { pool } from '../config/database.js';
import {
  generarSecuencial,
  validarPeriodoAbierto,
  findAllAsientos,
  findLineasByAsientoId,
  findAsientoById,
  findLineasByAsientoIdTx,
  findCuentasByIds,
  insertAsiento,
  insertAsientoCompleto,
  insertLinea,
  updateEstadoAsiento,
  insertHistorial,
} from '../repositories/asiento.repository.js';

// ─── Sinónimos de naturaleza contable ────────────────────────────────────────
// REGLA CONTABLE INTACTA: estas listas determinan si una cuenta
// registra en Debe o Haber.
const SINONIMOS_DEBE = ['debe', 'activos', 'activo', 'gastos', 'gasto'];
const SINONIMOS_HABER = ['haber', 'pasivos', 'pasivo', 'patrimonio', 'ingresos', 'ingreso'];

const normalizarNaturaleza = (accountType) => {
  const tipo = (accountType || '').toLowerCase().trim();
  if (SINONIMOS_DEBE.includes(tipo)) return 'debe';
  if (SINONIMOS_HABER.includes(tipo)) return 'haber';
  return null; // naturaleza desconocida → no bloqueamos
};

// ─── Validar la naturaleza y consistencia de las líneas ──────────────────────
// REGLA CONTABLE INTACTA: banco/caja son neutros; el resto respeta su
// naturaleza (debe o haber) y no puede tener monto 0 o doble columna.
const validarLineasNaturaleza = async (lineas, clientOrPool) => {
  const idsUnicos = [...new Set(lineas.map(l => l.cuenta_contable_id).filter(Boolean))];
  if (idsUnicos.length === 0) return;

  const cuentas = await findCuentasByIds(idsUnicos, clientOrPool);
  const mapaCuentas = {};
  cuentas.forEach(c => { mapaCuentas[c.id] = c; });

  for (let idx = 0; idx < lineas.length; idx++) {
    const linea = lineas[idx];
    const cuenta = mapaCuentas[linea.cuenta_contable_id];
    if (!cuenta) continue;

    const debe = parseFloat(linea.debe || 0);
    const haber = parseFloat(linea.haber || 0);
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

// ─── Servicio: Obtener todos los asientos ────────────────────────────────────
export const obtenerAsientos = async () => {
  return findAllAsientos();
};

// ─── Servicio: Obtener líneas de un asiento ──────────────────────────────────
export const obtenerLineasAsiento = async (id) => {
  return findLineasByAsientoId(id);
};

// ─── Servicio: Crear asiento (estado Borrador) ───────────────────────────────
// REGLA CONTABLE INTACTA: valida partida doble, naturaleza de cuentas
// y periodo abierto antes de insertar.
export const crearAsientoService = async ({ tipo, fecha_registro, descripcion_glosa, lineas, usuarioId }) => {
  // 1. Validar partida doble
  const sumaDebe = lineas.reduce((sum, l) => sum + parseFloat(l.debe || 0), 0);
  const sumaHaber = lineas.reduce((sum, l) => sum + parseFloat(l.haber || 0), 0);
  if (Math.abs(sumaDebe - sumaHaber) > 0.009) {
    throw new Error(`El asiento no está cuadrado. Suma Debe: $${sumaDebe.toFixed(2)}, Suma Haber: $${sumaHaber.toFixed(2)}.`);
  }

  // 2. Validar naturaleza de cuentas (sin transacción, sólo lectura)
  await validarLineasNaturaleza(lineas, pool);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 3. Validar periodo abierto
    const periodo = await validarPeriodoAbierto(fecha_registro, client);

    // 4. Generar secuencial automático
    const secuencial = await generarSecuencial(tipo, fecha_registro, client);

    // 5. Insertar cabecera (estado Borrador)
    const asientoId = await insertAsiento(
      { secuencial, tipo, fechaRegistro: fecha_registro, periodoId: periodo.id, glosa: descripcion_glosa },
      client
    );

    // 6. Insertar líneas
    for (const linea of lineas) {
      if (!linea.cuenta_contable_id) {
        throw new Error('Cada línea debe tener una cuenta contable asociada.');
      }
      await insertLinea(
        { asientoId, cuentaId: linea.cuenta_contable_id, debe: linea.debe || 0, haber: linea.haber || 0 },
        client
      );
    }

    // 7. Registrar historial
    await insertHistorial({ asientoId, estado: 'Borrador', creadoPor: usuarioId }, client);

    await client.query('COMMIT');
    return { id: asientoId, numero_secuencial: secuencial };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

// ─── Servicio: Contabilizar asiento (Borrador → Contabilizado) ───────────────
// REGLA CONTABLE INTACTA: re-verifica cuadre y naturaleza antes de cambiar
// el estado para garantizar integridad incluso si los datos fueron alterados.
export const contabilizarAsientoService = async ({ id, usuarioId }) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const asiento = await findAsientoById(id, client);
    if (!asiento) {
      const err = new Error('Asiento contable no encontrado.');
      err.statusCode = 404;
      throw err;
    }

    if (asiento.estado !== 'Borrador') {
      const err = new Error('El asiento no está en estado Borrador.');
      err.statusCode = 400;
      throw err;
    }

    // Validar periodo abierto
    await validarPeriodoAbierto(asiento.fecha_registro, client);

    // Obtener líneas y verificar cuadre
    const lineas = await findLineasByAsientoIdTx(id, client);
    const sumaDebe = lineas.reduce((sum, l) => sum + parseFloat(l.debe || 0), 0);
    const sumaHaber = lineas.reduce((sum, l) => sum + parseFloat(l.haber || 0), 0);

    if (sumaDebe.toFixed(2) !== sumaHaber.toFixed(2)) {
      const err = new Error('El asiento no está cuadrado y no se puede contabilizar.');
      err.statusCode = 400;
      throw err;
    }

    // Validar naturaleza de cuentas
    await validarLineasNaturaleza(lineas, client);

    // Cambiar estado y registrar historial
    await updateEstadoAsiento(id, 'Contabilizado', client);
    await insertHistorial({ asientoId: id, estado: 'Contabilizado', creadoPor: usuarioId }, client);

    await client.query('COMMIT');
    return { id };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

// ─── Servicio: Cambiar estado (Borrador→Contabilizado y Reverso) ──────────────
// REGLA CONTABLE INTACTA: el flujo de reverso invierte matemáticamente las
// columnas Debe↔Haber del asiento original y crea el asiento de corrección.
export const cambiarEstadoAsientoService = async ({ id, nuevoEstado, nuevoAsiento, usuarioId }) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const asiento = await findAsientoById(id, client);
    if (!asiento) {
      const err = new Error('Asiento contable no encontrado.');
      err.statusCode = 404;
      throw err;
    }

    // ── Caso A: Borrador → Contabilizado ──────────────────────────────────
    if (asiento.estado === 'Borrador' && nuevoEstado === 'Contabilizado') {
      await validarPeriodoAbierto(asiento.fecha_registro, client);

      const lineas = await findLineasByAsientoIdTx(id, client);
      const sumaDebe = lineas.reduce((sum, l) => sum + parseFloat(l.debe || 0), 0);
      const sumaHaber = lineas.reduce((sum, l) => sum + parseFloat(l.haber || 0), 0);

      if (Math.abs(sumaDebe - sumaHaber) > 0.009) {
        const err = new Error('El asiento no está cuadrado y no se puede contabilizar.');
        err.statusCode = 400;
        throw err;
      }

      await validarLineasNaturaleza(lineas, client);
      await updateEstadoAsiento(id, 'Contabilizado', client);
      await insertHistorial({ asientoId: id, estado: 'Contabilizado', creadoPor: usuarioId }, client);

      await client.query('COMMIT');
      return { caso: 'contabilizado' };
    }

    // ── Caso B: Contabilizado → Anulado (Reverso + Corrección) ────────────
    if (asiento.estado === 'Contabilizado' && nuevoEstado === 'Anulado') {
      if (!nuevoAsiento || !nuevoAsiento.lineas || nuevoAsiento.lineas.length === 0) {
        const err = new Error('Se requieren los datos del nuevo asiento de corrección para anular el asiento actual.');
        err.statusCode = 400;
        throw err;
      }

      // Validar periodo del asiento original
      await validarPeriodoAbierto(asiento.fecha_registro, client);

      // 1. Marcar original como Anulado
      await updateEstadoAsiento(id, 'Anulado', client);
      await insertHistorial({ asientoId: id, estado: 'Anulado', creadoPor: usuarioId }, client);

      // 2. REVERSO MATEMÁTICO: invertir Debe↔Haber del original
      const lineasOriginales = await findLineasByAsientoIdTx(id, client);
      const secuencialReverso = await generarSecuencial('Diario', asiento.fecha_registro, client);
      const reversoId = await insertAsientoCompleto(
        {
          secuencial: secuencialReverso,
          tipo: 'Diario',
          fechaRegistro: asiento.fecha_registro,
          estado: 'Contabilizado',
          periodoId: asiento.periodo_contable_id,
          origenId: id,
          glosa: `Reverso automático por anulación del asiento [ID: ${id}] (${asiento.numero_secuencial})`,
        },
        client
      );

      // Invertir columnas (Debe → Haber, Haber → Debe)
      for (const linea of lineasOriginales) {
        await insertLinea(
          { asientoId: reversoId, cuentaId: linea.cuenta_contable_id, debe: linea.haber, haber: linea.debe },
          client
        );
      }
      await insertHistorial({ asientoId: reversoId, estado: 'Contabilizado', creadoPor: usuarioId }, client);

      // 3. ASIENTO DE CORRECCIÓN REAL
      const sumaCorrDebe = nuevoAsiento.lineas.reduce((sum, l) => sum + parseFloat(l.debe || 0), 0);
      const sumaCorrHaber = nuevoAsiento.lineas.reduce((sum, l) => sum + parseFloat(l.haber || 0), 0);
      if (Math.abs(sumaCorrDebe - sumaCorrHaber) > 0.009) {
        throw new Error(`El nuevo asiento de corrección no está cuadrado. Debe: $${sumaCorrDebe.toFixed(2)}, Haber: $${sumaCorrHaber.toFixed(2)}`);
      }

      // Validar naturaleza de la corrección
      await validarLineasNaturaleza(nuevoAsiento.lineas, client);

      const secuencialCorreccion = await generarSecuencial(nuevoAsiento.tipo, asiento.fecha_registro, client);
      const correccionId = await insertAsientoCompleto(
        {
          secuencial: secuencialCorreccion,
          tipo: nuevoAsiento.tipo,
          fechaRegistro: asiento.fecha_registro,
          estado: 'Contabilizado',
          periodoId: asiento.periodo_contable_id,
          origenId: id,
          glosa: nuevoAsiento.descripcion_glosa || `Corrección del asiento [ID: ${id}] (${asiento.numero_secuencial})`,
        },
        client
      );

      for (const linea of nuevoAsiento.lineas) {
        if (!linea.cuenta_contable_id) {
          throw new Error('Cada línea de corrección debe tener una cuenta contable asociada.');
        }
        await insertLinea(
          { asientoId: correccionId, cuentaId: linea.cuenta_contable_id, debe: linea.debe || 0, haber: linea.haber || 0 },
          client
        );
      }
      await insertHistorial({ asientoId: correccionId, estado: 'Contabilizado', creadoPor: usuarioId }, client);

      await client.query('COMMIT');
      return { caso: 'anulado', reversoId, correccionId };
    }

    // Transición no soportada
    const err = new Error(`Transición de estado no soportada o inválida: de ${asiento.estado} a ${nuevoEstado}.`);
    err.statusCode = 400;
    await client.query('ROLLBACK');
    throw err;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

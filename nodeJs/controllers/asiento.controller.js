// =============================================================================
// CAPA DE INFRAESTRUCTURA — CONTROLADOR HTTP
// Archivo: controllers/asiento.controller.js
// Responsabilidad: Recibir la petición HTTP, extraer parámetros, delegar
//   al Servicio de Aplicación y devolver la respuesta al cliente.
//   NO contiene lógica contable ni acceso directo a la base de datos.
// =============================================================================

import {
  obtenerAsientos,
  obtenerLineasAsiento,
  crearAsientoService,
  contabilizarAsientoService,
  cambiarEstadoAsientoService,
} from '../services/asiento.service.js';

// ─── GET /api/asientos ───────────────────────────────────────────────────────
export const getAsientos = async (req, res) => {
  try {
    const asientos = await obtenerAsientos();
    res.json(asientos);
  } catch (error) {
    console.error('Error al obtener asientos:', error);
    res.status(500).json({ error: 'Error del servidor al obtener asientos contables.' });
  }
};

// ─── GET /api/asientos/:id/lineas ────────────────────────────────────────────
export const getAsientoLineas = async (req, res) => {
  const { id } = req.params;
  try {
    const lineas = await obtenerLineasAsiento(id);
    res.json(lineas);
  } catch (error) {
    console.error('Error al obtener líneas del asiento:', error);
    res.status(500).json({ error: 'Error al obtener líneas de asiento.' });
  }
};

// ─── POST /api/asientos ──────────────────────────────────────────────────────
export const crearAsiento = async (req, res) => {
  const { tipo, fecha_registro, descripcion_glosa, lineas } = req.body;
  const usuarioId = req.user.id;

  if (!tipo || !fecha_registro || !lineas || !Array.isArray(lineas) || lineas.length === 0) {
    return res.status(400).json({
      error: 'Datos incompletos. Se requieren tipo, fecha, glosa y líneas de detalle.',
    });
  }

  try {
    const resultado = await crearAsientoService({
      tipo,
      fecha_registro,
      descripcion_glosa,
      lineas,
      usuarioId,
    });
    res.status(201).json({
      message:           'Asiento creado exitosamente en modo Borrador.',
      id:                resultado.id,
      numero_secuencial: resultado.numero_secuencial,
    });
  } catch (error) {
    console.error('Error al crear asiento:', error);
    const statusCode = error.statusCode || 400;
    res.status(statusCode).json({ error: error.message || 'Error interno al crear el asiento contable.' });
  }
};

// ─── PUT /api/asientos/:id/contabilizar ──────────────────────────────────────
export const contabilizarAsiento = async (req, res) => {
  const { id }    = req.params;
  const usuarioId = req.user.id;

  if (req.user.role !== 'contador') {
    return res.status(403).send('No autorizado');
  }

  try {
    await contabilizarAsientoService({ id, usuarioId });
    res.status(200).json({ message: 'Asiento contabilizado exitosamente.', id });
  } catch (error) {
    console.error('Error al contabilizar asiento:', error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({ error: error.message || 'Error interno al contabilizar el asiento.' });
  }
};

// ─── PUT /api/asientos/:id/estado ────────────────────────────────────────────
export const cambiarEstadoAsiento = async (req, res) => {
  const { id }                        = req.params;
  const { nuevoEstado, nuevoAsiento } = req.body;
  const usuarioId                     = req.user.id;
  const usuarioRole                   = req.user.role;

  // Sólo el contador puede cambiar estados
  if (usuarioRole !== 'contador') {
    return res.status(403).json({
      error: 'Acceso denegado. Solo los usuarios con rol de Contador pueden cambiar el estado.',
    });
  }

  if (!nuevoEstado) {
    return res.status(400).json({ error: 'Se requiere el campo nuevoEstado.' });
  }

  try {
    const resultado = await cambiarEstadoAsientoService({
      id,
      nuevoEstado,
      nuevoAsiento,
      usuarioId,
    });

    if (resultado.caso === 'contabilizado') {
      return res.status(200).json({ message: 'Asiento contabilizado exitosamente.' });
    }

    if (resultado.caso === 'anulado') {
      return res.status(200).json({
        message:      'Proceso de reverso y corrección completado con éxito.',
        reversoId:    resultado.reversoId,
        correccionId: resultado.correccionId,
      });
    }
  } catch (error) {
    console.error('Error al cambiar de estado:', error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({ error: error.message || 'Error interno al cambiar el estado del asiento.' });
  }
};

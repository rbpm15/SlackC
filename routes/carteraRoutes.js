'use strict';

const { Router } = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const jwt = require('jsonwebtoken');
const CarteraItem = require('../models/CarteraItem');
const CarteraMeta = require('../models/CarteraMeta');
const CarteraAsignacion = require('../models/CarteraAsignacion');
const { importarExcelCartera, recalcularMetaCartera, normalizarClave } = require('../services/carteraService');
const { listServerScanners, scanOnServer, getWindowsBridgeBat, checkEsclScanner, discoverEsclScanners, scanEsclByIp } = require('../services/scannerService');

const router = Router();

const uploadExcel = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /\.(xlsx|xls|csv)$/i.test(file.originalname || '');
    if (!ok) return cb(new Error('Solo se permiten archivos Excel (.xlsx, .xls)'));
    cb(null, true);
  },
});

const CARTERA_UPLOAD_DIR = path.join(__dirname, '../public/uploads/cartera');
if (!fs.existsSync(CARTERA_UPLOAD_DIR)) {
  fs.mkdirSync(CARTERA_UPLOAD_DIR, { recursive: true });
}

const uploadEstadoCuenta = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, CARTERA_UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '');
      const base = path.basename(file.originalname || 'estado_cuenta', ext).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60);
      cb(null, `${Date.now()}_${Math.round(Math.random() * 1e6)}_${base}${ext}`);
    },
  }),
  limits: { fileSize: 20 * 1024 * 1024 },
});

function requireCarteraAuth(req, res, next) {
  const syncKey = process.env.CARTERA_SYNC_KEY || 'SlacIA_Cartera_Sync_2026';
  const providedKey = req.headers['x-cartera-key'];
  if (providedKey && providedKey === syncKey) {
    req.isAutomatedSync = true;
    return next();
  }

  const token = req.cookies?.slacia_auth;
  const jwtSecret = process.env.JWT_SECRET || 'super_secret_slacia_key_2026';
  if (token) {
    try {
      jwt.verify(token, jwtSecret);
      return next();
    } catch {
      // cae a 401
    }
  }

  return res.status(401).json({ ok: false, error: 'No autorizado. Inicia sesión o envía x-cartera-key válida.' });
}

router.use(requireCarteraAuth);

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const VALID_CONVENIOS = ['DIARIO', 'SEMANAL', 'QUINCENAL', 'MENSUAL'];
const VALID_DIAS = ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];
const VALID_COLORES = ['', 'verde', 'amarillo', 'azul', 'rojo', 'morado'];

// Condición automática "PAGOS de hoy": atraso > 26 y < 36, capitalVencido > 0 y moratorio == 0
const PAGOS_HOY_COND = {
  diasAtraso: { $gt: 1, $lt: 150 },
  capitalVencido: { $gt: 0 },
  interes: { $gt: 0 },
  moratorio: 0,
};

// GET /api/cartera — lista completa sin paginación, con filtros de atraso, convenios y ordenamiento por cualquier columna
router.get('/', async (req, res) => {
  try {
    const {
      cartera = 'SO1',
      convenio = 'TODOS',
      diaSemana = 'TODOS',
      estadoAtraso = 'TODOS',
      search = '',
      sortBy = 'diasAtraso',
      sortDir = 'desc',
    } = req.query;

    const baseMatch = {};
    const cUpper = String(cartera).toUpperCase();
    if (cUpper === 'SO1' || cUpper === 'SO2') {
      baseMatch.cartera = cUpper;
    }

    const eaUpper = String(estadoAtraso).toUpperCase();
    if (eaUpper === 'GTE_30' || eaUpper === 'MORA_CRITICA') {
      baseMatch.diasAtraso = { $gte: 30 };
    } else if (eaUpper === 'GTE_15') {
      baseMatch.diasAtraso = { $gte: 15 };
    } else if (eaUpper === 'LTE_7') {
      baseMatch.diasAtraso = { $lte: 7 };
    } else if (eaUpper === 'CON_ATRASO') {
      baseMatch.diasAtraso = { $gt: 0 };
    } else if (eaUpper === 'SIN_ATRASO' || eaUpper === 'AL_CORRIENTE') {
      baseMatch.diasAtraso = { $lte: 0 };
    } else if (eaUpper === 'VENCIDOS') {
      baseMatch.capitalVencido = { $gt: 0 };
    }

    const q = String(search || '').trim();
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      baseMatch.$or = [
        { nombre: rx },
        { socio: rx },
        { prestamo: rx },
        { telefono: rx },
        { direccion: rx },
      ];
    }

    const match = { ...baseMatch };
    const convUpper = String(convenio).toUpperCase();
    const diaUpper = String(diaSemana).toUpperCase();

    if (convUpper === 'PROMOCION') {
      match.creditoPromocion = true;
    } else if (convUpper === 'PAGOS_HOY') {
      match.$and = [...(match.$and || []), PAGOS_HOY_COND];
    } else if (convUpper === 'SEGUIMIENTO') {
      match.seguimientoCobranza = true;
    } else if (VALID_CONVENIOS.includes(convUpper)) {
      match.convenioTipo = convUpper;
      if (convUpper === 'SEMANAL' && VALID_DIAS.includes(diaUpper)) {
        match.convenioDia = diaUpper;
      }
    }

    const allowedSorts = {
      cartera: 'cartera',
      socio: 'socio',
      prestamo: 'prestamo',
      nombre: 'nombre',
      saldo: 'saldo',
      diasAtraso: 'diasAtraso',
      capitalVencido: 'capitalVencido',
      interes: 'interes',
      moratorio: 'moratorio',
      iva: 'iva',
      totalPago: 'totalPago',
      ultimoAbono: 'ultimoAbonoDate',
      direccion: 'direccion',
      telefono: 'telefono',
      monto: 'monto',
    };
    const sortField = allowedSorts[sortBy] || 'diasAtraso';
    const dir = String(sortDir).toLowerCase() === 'asc' ? 1 : -1;
    const sortObj = { [sortField]: dir, _id: 1 };

    const [items, totalBase, convAgg, diasAgg, promoCount, pagosHoyCount, seguimientoCount, metas] = await Promise.all([
      CarteraItem.find(match).sort(sortObj).lean(),
      CarteraItem.countDocuments(baseMatch),
      CarteraItem.aggregate([
        { $match: { ...baseMatch, convenioTipo: { $in: VALID_CONVENIOS } } },
        { $group: { _id: '$convenioTipo', count: { $sum: 1 } } },
      ]),
      CarteraItem.aggregate([
        { $match: { ...baseMatch, convenioTipo: 'SEMANAL' } },
        { $group: { _id: '$convenioDia', count: { $sum: 1 } } },
      ]),
      CarteraItem.countDocuments({ ...baseMatch, creditoPromocion: true }),
      CarteraItem.countDocuments({ ...baseMatch, $and: [...(baseMatch.$and || []), PAGOS_HOY_COND] }),
      CarteraItem.countDocuments({ ...baseMatch, seguimientoCobranza: true }),
      CarteraMeta.find().sort({ cartera: 1 }).lean(),
    ]);

    const conteoConvenios = {
      TODOS: totalBase,
      DIARIO: 0,
      SEMANAL: 0,
      QUINCENAL: 0,
      MENSUAL: 0,
      PROMOCION: promoCount,
      PAGOS_HOY: pagosHoyCount,
      SEGUIMIENTO: seguimientoCount,
    };
    convAgg.forEach(c => {
      if (c._id && conteoConvenios[c._id] !== undefined) {
        conteoConvenios[c._id] = c.count;
      }
    });

    const conteoDiasSemanal = {
      TODOS: conteoConvenios.SEMANAL,
      LUNES: 0,
      MARTES: 0,
      MIERCOLES: 0,
      JUEVES: 0,
      VIERNES: 0,
      SABADO: 0,
    };
    diasAgg.forEach(d => {
      if (d._id && conteoDiasSemanal[d._id] !== undefined) {
        conteoDiasSemanal[d._id] = d.count;
      }
    });

    res.json({
      ok: true,
      items,
      total: items.length,
      stats: {
        totalCreditos: items.length,
        conteoConvenios,
        conteoDiasSemanal,
      },
      metas,
    });
  } catch (err) {
    console.error('[Cartera] GET /api/cartera:', err.message);
    res.status(500).json({ ok: false, error: 'Error consultando la cartera.' });
  }
});

// POST /api/cartera/upload — subida manual o sincronización automática desde servidores SO1 y SO2
router.post('/upload', (req, res) => {
  uploadExcel.single('file')(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ ok: false, error: err.message || 'Error subiendo archivo Excel.' });
    }
    if (!req.file) {
      return res.status(400).json({ ok: false, error: 'No se recibió ningún archivo Excel.' });
    }

    try {
      const carteraForzada = req.body?.cartera && req.body.cartera !== 'AUTO' ? req.body.cartera : '';
      const importadoPor = req.isAutomatedSync
        ? `Sync Automático (${req.body?.servidor || 'Servidor'})`
        : (req.body?.usuario || 'Usuario');

      const resultado = await importarExcelCartera({
        buffer: req.file.buffer,
        filename: req.file.originalname,
        carteraForzada,
        importadoPor,
      });

      const io = req.app.get('io');
      if (io) {
        io.emit('cartera_actualizada', {
          cartera: resultado.cartera,
          importados: resultado.importados,
          fechaCorteTexto: resultado.meta?.fechaCorteTexto || '',
          updatedAt: new Date().toISOString(),
        });
      }

      res.json({ ok: true, data: resultado });
    } catch (importErr) {
      console.error('[Cartera] POST /upload:', importErr.message);
      res.status(400).json({ ok: false, error: importErr.message });
    }
  });
});

// PATCH /api/cartera/:id/convenio — agregar/mover/quitar un crédito en Listas por Convenio y/o Crédito Promoción
router.patch('/:id/convenio', async (req, res) => {
  try {
    const existing = await CarteraItem.findById(req.params.id).lean();
    if (!existing) return res.status(404).json({ ok: false, error: 'Registro no encontrado.' });

    const rawTipo = req.body?.convenioTipo !== undefined
      ? String(req.body.convenioTipo || '').toUpperCase().trim()
      : (existing.convenioTipo || '');
    const rawDia = req.body?.convenioDia !== undefined
      ? String(req.body.convenioDia || '').toUpperCase().trim()
      : (existing.convenioDia || '');
    const finalPromo = req.body?.creditoPromocion !== undefined
      ? Boolean(req.body.creditoPromocion)
      : Boolean(existing.creditoPromocion);
    const rawColor = req.body?.colorFila !== undefined
      ? String(req.body.colorFila || '').toLowerCase().trim()
      : (existing.colorFila || '');
    const finalSeguimiento = req.body?.seguimientoCobranza !== undefined
      ? Boolean(req.body.seguimientoCobranza)
      : Boolean(existing.seguimientoCobranza);
    const finalNotas = req.body?.notasSeguimiento !== undefined
      ? String(req.body.notasSeguimiento || '').trim()
      : (existing.notasSeguimiento || '');

    if (rawTipo !== '' && !VALID_CONVENIOS.includes(rawTipo)) {
      return res.status(400).json({ ok: false, error: 'Tipo de convenio inválido.' });
    }
    if (!VALID_COLORES.includes(rawColor)) {
      return res.status(400).json({ ok: false, error: 'Color de fila inválido.' });
    }

    let finalDia = '';
    if (rawTipo === 'SEMANAL') {
      finalDia = VALID_DIAS.includes(rawDia) ? rawDia : 'LUNES';
    }

    const doc = await CarteraItem.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          convenioTipo: rawTipo,
          convenioDia: finalDia,
          creditoPromocion: finalPromo,
          colorFila: rawColor,
          seguimientoCobranza: finalSeguimiento,
          notasSeguimiento: finalNotas,
        },
      },
      { new: true }
    ).lean();

    // Respaldo permanente en CarteraAsignacion para que nunca se pierda al subir una nueva versión del Excel
    const socioNorm = normalizarClave(doc.socio);
    const prestamoNorm = normalizarClave(doc.prestamo);
    const tieneEstadoCuenta = Boolean(doc.estadoCuenta && doc.estadoCuenta.url);
    const tieneHistorial =
      (Array.isArray(doc.historialNotas) && doc.historialNotas.length > 0) ||
      (Array.isArray(doc.historialEstadosCuenta) && doc.historialEstadosCuenta.length > 0);
    if (rawTipo || finalPromo || rawColor || finalSeguimiento || finalNotas || tieneEstadoCuenta || tieneHistorial) {
      await CarteraAsignacion.findOneAndUpdate(
        { cartera: doc.cartera, prestamoNorm, socioNorm },
        {
          $set: {
            cartera: doc.cartera,
            prestamoNorm,
            socioNorm,
            convenioTipo: rawTipo,
            convenioDia: finalDia,
            creditoPromocion: finalPromo,
            colorFila: rawColor,
            seguimientoCobranza: finalSeguimiento,
            notasSeguimiento: finalNotas,
          },
        },
        { upsert: true }
      );
    } else {
      await CarteraAsignacion.deleteOne({ cartera: doc.cartera, prestamoNorm, socioNorm });
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('cartera_actualizada', { cartera: doc.cartera, itemId: doc._id.toString() });
    }

    res.json({ ok: true, data: doc });
  } catch (err) {
    console.error('[Cartera] PATCH /:id/convenio:', err.message);
    res.status(500).json({ ok: false, error: 'Error guardando convenio.' });
  }
});

// PATCH /api/cartera/:id/tipo-pago — compatibilidad
router.patch('/:id/tipo-pago', async (req, res) => {
  try {
    const { tipoPago } = req.body;
    const tp = String(tipoPago || '').toUpperCase();
    if (!['DIARIO', 'SEMANAL', 'QUINCENAL', 'MENSUAL', 'OTRO'].includes(tp)) {
      return res.status(400).json({ ok: false, error: 'Tipo de pago inválido.' });
    }

    const doc = await CarteraItem.findByIdAndUpdate(
      req.params.id,
      { $set: { tipoPago: tp, tipoPagoManual: true } },
      { new: true }
    ).lean();

    if (!doc) return res.status(404).json({ ok: false, error: 'Registro no encontrado.' });

    await recalcularMetaCartera(doc.cartera);
    res.json({ ok: true, data: doc });
  } catch (err) {
    console.error('[Cartera] PATCH /:id/tipo-pago:', err.message);
    res.status(500).json({ ok: false, error: 'Error actualizando tipo de pago.' });
  }
});

// POST /api/cartera/:id/notas — agregar nota al historial con fecha y usuario
router.post('/:id/notas', async (req, res) => {
  try {
    const texto = String(req.body?.texto || '').trim();
    const usuario = String(req.body?.usuario || '').trim();
    if (!texto) {
      return res.status(400).json({ ok: false, error: 'Escribe una nota antes de guardar.' });
    }

    const existing = await CarteraItem.findById(req.params.id).lean();
    if (!existing) return res.status(404).json({ ok: false, error: 'Registro no encontrado.' });

    const nuevaNota = {
      texto,
      fecha: new Date(),
      usuario,
    };

    const historialPrev = Array.isArray(existing.historialNotas) ? existing.historialNotas : [];
    // Migrar nota legacy si existía y aún no había historial
    const baseHistorial =
      historialPrev.length === 0 && existing.notasSeguimiento
        ? [{ texto: existing.notasSeguimiento, fecha: existing.updatedAt || new Date(), usuario: '' }]
        : historialPrev;

    const historialNotas = [nuevaNota, ...baseHistorial];

    const doc = await CarteraItem.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          historialNotas,
          notasSeguimiento: texto,
          seguimientoCobranza: true,
        },
      },
      { new: true }
    ).lean();

    const socioNorm = normalizarClave(doc.socio);
    const prestamoNorm = normalizarClave(doc.prestamo);
    await CarteraAsignacion.findOneAndUpdate(
      { cartera: doc.cartera, prestamoNorm, socioNorm },
      {
        $set: {
          cartera: doc.cartera,
          prestamoNorm,
          socioNorm,
          historialNotas: doc.historialNotas,
          notasSeguimiento: texto,
          seguimientoCobranza: true,
        },
      },
      { upsert: true }
    );

    const io = req.app.get('io');
    if (io) {
      io.emit('cartera_actualizada', { cartera: doc.cartera, itemId: doc._id.toString() });
    }

    res.json({ ok: true, data: doc });
  } catch (err) {
    console.error('[Cartera] POST /:id/notas:', err.message);
    res.status(500).json({ ok: false, error: 'Error guardando nota.' });
  }
});

// PATCH /api/cartera/:id/notas/:notaId — editar una nota existente registrando fecha, hora y usuario
router.patch('/:id/notas/:notaId', async (req, res) => {
  try {
    const texto = String(req.body?.texto || '').trim();
    const usuario = String(req.body?.usuario || '').trim() || 'Usuario';
    if (!texto) {
      return res.status(400).json({ ok: false, error: 'La nota no puede quedar vacía.' });
    }

    const existing = await CarteraItem.findById(req.params.id).lean();
    if (!existing) return res.status(404).json({ ok: false, error: 'Registro no encontrado.' });

    let encontrada = false;
    const historialNotas = (existing.historialNotas || []).map(n => {
      if (String(n._id) === String(req.params.notaId)) {
        encontrada = true;
        return {
          ...n,
          texto,
          editadoPor: usuario,
          fechaEdicion: new Date(),
        };
      }
      return n;
    });

    if (!encontrada) {
      return res.status(404).json({ ok: false, error: 'Nota no encontrada.' });
    }

    const ultimaNota = historialNotas[0]?.texto || '';
    const doc = await CarteraItem.findByIdAndUpdate(
      req.params.id,
      { $set: { historialNotas, notasSeguimiento: ultimaNota } },
      { new: true }
    ).lean();

    const socioNorm = normalizarClave(doc.socio);
    const prestamoNorm = normalizarClave(doc.prestamo);
    await CarteraAsignacion.findOneAndUpdate(
      { cartera: doc.cartera, prestamoNorm, socioNorm },
      { $set: { historialNotas: doc.historialNotas, notasSeguimiento: ultimaNota } }
    );

    const io = req.app.get('io');
    if (io) {
      io.emit('cartera_actualizada', { cartera: doc.cartera, itemId: doc._id.toString() });
    }

    res.json({ ok: true, data: doc });
  } catch (err) {
    console.error('[Cartera] PATCH /:id/notas/:notaId:', err.message);
    res.status(500).json({ ok: false, error: 'Error editando nota.' });
  }
});

// DELETE /api/cartera/:id/notas/:notaId — eliminar una nota del historial
router.delete('/:id/notas/:notaId', async (req, res) => {
  try {
    const existing = await CarteraItem.findById(req.params.id).lean();
    if (!existing) return res.status(404).json({ ok: false, error: 'Registro no encontrado.' });

    const historialNotas = (existing.historialNotas || []).filter(
      n => String(n._id) !== String(req.params.notaId)
    );
    const ultimaNota = historialNotas[0]?.texto || '';

    const doc = await CarteraItem.findByIdAndUpdate(
      req.params.id,
      { $set: { historialNotas, notasSeguimiento: ultimaNota } },
      { new: true }
    ).lean();

    const socioNorm = normalizarClave(doc.socio);
    const prestamoNorm = normalizarClave(doc.prestamo);
    await CarteraAsignacion.findOneAndUpdate(
      { cartera: doc.cartera, prestamoNorm, socioNorm },
      { $set: { historialNotas: doc.historialNotas, notasSeguimiento: ultimaNota } }
    );

    const io = req.app.get('io');
    if (io) {
      io.emit('cartera_actualizada', { cartera: doc.cartera, itemId: doc._id.toString() });
    }

    res.json({ ok: true, data: doc });
  } catch (err) {
    console.error('[Cartera] DELETE /:id/notas/:notaId:', err.message);
    res.status(500).json({ ok: false, error: 'Error eliminando nota.' });
  }
});

// POST /api/cartera/:id/estado-cuenta — adjuntar estado de cuenta al historial para seguimiento de cobranza
router.post('/:id/estado-cuenta', (req, res) => {
  uploadEstadoCuenta.single('archivo')(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    if (!req.file) {
      return res.status(400).json({ ok: false, error: 'No se recibió ningún archivo.' });
    }
    try {
      const existing = await CarteraItem.findById(req.params.id).lean();
      if (!existing) {
        fs.unlink(req.file.path, () => {});
        return res.status(404).json({ ok: false, error: 'Registro no encontrado.' });
      }

      const estadoCuenta = {
        url: `/uploads/cartera/${req.file.filename}`,
        nombre: req.file.originalname,
        mimetype: req.file.mimetype,
        tamano: req.file.size,
        fechaSubida: new Date(),
      };

      const prevArchivos = Array.isArray(existing.historialEstadosCuenta) ? existing.historialEstadosCuenta : [];
      const baseArchivos =
        prevArchivos.length === 0 && existing.estadoCuenta && existing.estadoCuenta.url
          ? [existing.estadoCuenta]
          : prevArchivos;

      const historialEstadosCuenta = [estadoCuenta, ...baseArchivos];

      const doc = await CarteraItem.findByIdAndUpdate(
        req.params.id,
        { $set: { estadoCuenta, historialEstadosCuenta, seguimientoCobranza: true } },
        { new: true }
      ).lean();

      const socioNorm = normalizarClave(doc.socio);
      const prestamoNorm = normalizarClave(doc.prestamo);
      await CarteraAsignacion.findOneAndUpdate(
        { cartera: doc.cartera, prestamoNorm, socioNorm },
        {
          $set: {
            cartera: doc.cartera,
            prestamoNorm,
            socioNorm,
            estadoCuenta,
            historialEstadosCuenta: doc.historialEstadosCuenta,
            seguimientoCobranza: true,
          },
        },
        { upsert: true }
      );

      const io = req.app.get('io');
      if (io) {
        io.emit('cartera_actualizada', { cartera: doc.cartera, itemId: doc._id.toString() });
      }

      res.json({ ok: true, data: doc });
    } catch (uploadErr) {
      console.error('[Cartera] POST /:id/estado-cuenta:', uploadErr.message);
      res.status(500).json({ ok: false, error: 'Error guardando estado de cuenta.' });
    }
  });
});

// DELETE /api/cartera/:id/estado-cuenta/:archivoId — eliminar un archivo específico del historial
router.delete('/:id/estado-cuenta/:archivoId', async (req, res) => {
  try {
    const existing = await CarteraItem.findById(req.params.id).lean();
    if (!existing) return res.status(404).json({ ok: false, error: 'Registro no encontrado.' });

    const prevArchivos = Array.isArray(existing.historialEstadosCuenta) ? existing.historialEstadosCuenta : [];
    const target = prevArchivos.find(a => String(a._id) === String(req.params.archivoId));
    if (target && target.url) {
      const filePath = path.join(__dirname, '../public', target.url);
      fs.unlink(filePath, () => {});
    }

    const historialEstadosCuenta = prevArchivos.filter(
      a => String(a._id) !== String(req.params.archivoId)
    );
    const ultimo = historialEstadosCuenta[0] || { url: '', nombre: '', mimetype: '', tamano: 0, fechaSubida: null };

    const doc = await CarteraItem.findByIdAndUpdate(
      req.params.id,
      { $set: { historialEstadosCuenta, estadoCuenta: ultimo } },
      { new: true }
    ).lean();

    const socioNorm = normalizarClave(doc.socio);
    const prestamoNorm = normalizarClave(doc.prestamo);
    await CarteraAsignacion.findOneAndUpdate(
      { cartera: doc.cartera, prestamoNorm, socioNorm },
      { $set: { historialEstadosCuenta: doc.historialEstadosCuenta, estadoCuenta: ultimo } }
    );

    const io = req.app.get('io');
    if (io) {
      io.emit('cartera_actualizada', { cartera: doc.cartera, itemId: doc._id.toString() });
    }

    res.json({ ok: true, data: doc });
  } catch (err) {
    console.error('[Cartera] DELETE /:id/estado-cuenta/:archivoId:', err.message);
    res.status(500).json({ ok: false, error: 'Error eliminando archivo.' });
  }
});

// DELETE /api/cartera/:id/estado-cuenta — quitar estado de cuenta adjunto
router.delete('/:id/estado-cuenta', async (req, res) => {
  try {
    const existing = await CarteraItem.findById(req.params.id).lean();
    if (!existing) return res.status(404).json({ ok: false, error: 'Registro no encontrado.' });

    if (existing.estadoCuenta && existing.estadoCuenta.url) {
      const prevPath = path.join(__dirname, '../public', existing.estadoCuenta.url);
      fs.unlink(prevPath, () => {});
    }

    const emptyEstado = { url: '', nombre: '', mimetype: '', tamano: 0, fechaSubida: null };
    const doc = await CarteraItem.findByIdAndUpdate(
      req.params.id,
      { $set: { estadoCuenta: emptyEstado } },
      { new: true }
    ).lean();

    const socioNorm = normalizarClave(doc.socio);
    const prestamoNorm = normalizarClave(doc.prestamo);
    if (doc.convenioTipo || doc.creditoPromocion || doc.colorFila || doc.seguimientoCobranza || doc.notasSeguimiento) {
      await CarteraAsignacion.findOneAndUpdate(
        { cartera: doc.cartera, prestamoNorm, socioNorm },
        { $set: { estadoCuenta: emptyEstado } }
      );
    } else {
      await CarteraAsignacion.deleteOne({ cartera: doc.cartera, prestamoNorm, socioNorm });
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('cartera_actualizada', { cartera: doc.cartera, itemId: doc._id.toString() });
    }

    res.json({ ok: true, data: doc });
  } catch (err) {
    console.error('[Cartera] DELETE /:id/estado-cuenta:', err.message);
    res.status(500).json({ ok: false, error: 'Error eliminando estado de cuenta.' });
  }
});

// GET /api/cartera/scanner/devices — listar escáneres locales y de red (192.168.0.120-254)
router.get('/scanner/devices', async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === '1';
    const [info, netScanners] = await Promise.all([
      listServerScanners(),
      discoverEsclScanners({ forceRefresh }),
    ]);
    const combined = [...(info.devices || []), ...(netScanners || [])];
    res.json({ ok: true, platform: info.platform, devices: combined });
  } catch (err) {
    res.status(500).json({ ok: false, devices: [], error: err.message });
  }
});

// GET /api/cartera/scanner/test-ip — probar conexión directa eSCL a una IP de impresora desde el servidor
router.get('/scanner/test-ip', async (req, res) => {
  try {
    const ip = String(req.query.ip || '').trim();
    const result = await checkEsclScanner(ip);
    res.json(result);
  } catch (err) {
    res.json({ ok: false, error: err.message });
  }
});

// GET /api/cartera/scanner/windows-bridge — descargar instalador automático WIA para Windows (1 sola vez)
router.get('/scanner/windows-bridge', (_req, res) => {
  const batContent = getWindowsBridgeBat();
  res.setHeader('Content-Type', 'application/bat; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="slackc-instalar-escaner-windows.bat"');
  res.send(batContent);
});

// POST /api/cartera/:id/escanear — capturar documento desde escáner del servidor o por IP (eSCL)
router.post('/:id/escanear', async (req, res) => {
  try {
    const existing = await CarteraItem.findById(req.params.id).lean();
    if (!existing) return res.status(404).json({ ok: false, error: 'Registro no encontrado.' });

    const { deviceId = '', printerIp = '', dpi = 200, mode = 'Color', nombreArchivo = '' } = req.body || {};
    const safeBase = String(nombreArchivo || `Escaneo_${existing.socio || 'doc'}`)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 50);
    const ext = printerIp ? '.jpg' : '.png';
    const mime = printerIp ? 'image/jpeg' : 'image/png';
    const filename = `${Date.now()}_${Math.round(Math.random() * 1e6)}_${safeBase}${ext}`;
    const destPath = path.join(CARTERA_UPLOAD_DIR, filename);

    if (printerIp) {
      await scanEsclByIp({ ip: printerIp, dpi, mode, destPath });
    } else {
      await scanOnServer({ deviceId, dpi, mode, destPath });
    }
    const stat = fs.statSync(destPath);

    const estadoCuenta = {
      url: `/uploads/cartera/${filename}`,
      nombre: `${safeBase}${ext}`,
      mimetype: mime,
      tamano: stat.size,
      fechaSubida: new Date(),
    };

    const prevArchivos = Array.isArray(existing.historialEstadosCuenta) ? existing.historialEstadosCuenta : [];
    const baseArchivos =
      prevArchivos.length === 0 && existing.estadoCuenta && existing.estadoCuenta.url
        ? [existing.estadoCuenta]
        : prevArchivos;

    const historialEstadosCuenta = [estadoCuenta, ...baseArchivos];

    const doc = await CarteraItem.findByIdAndUpdate(
      req.params.id,
      { $set: { estadoCuenta, historialEstadosCuenta, seguimientoCobranza: true } },
      { new: true }
    ).lean();

    const socioNorm = normalizarClave(doc.socio);
    const prestamoNorm = normalizarClave(doc.prestamo);
    await CarteraAsignacion.findOneAndUpdate(
      { cartera: doc.cartera, prestamoNorm, socioNorm },
      {
        $set: {
          cartera: doc.cartera,
          prestamoNorm,
          socioNorm,
          estadoCuenta,
          historialEstadosCuenta: doc.historialEstadosCuenta,
          seguimientoCobranza: true,
        },
      },
      { upsert: true }
    );

    const io = req.app.get('io');
    if (io) {
      io.emit('cartera_actualizada', { cartera: doc.cartera, itemId: doc._id.toString() });
    }

    res.json({ ok: true, data: doc });
  } catch (err) {
    console.error('[Cartera] POST /:id/escanear:', err.message);
    res.status(500).json({ ok: false, error: err.message || 'No se pudo escanear el documento.' });
  }
});

module.exports = router;

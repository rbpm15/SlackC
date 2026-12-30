'use strict';

const { Router } = require('express');
const multer = require('multer');
const jwt = require('jsonwebtoken');
const CarteraItem = require('../models/CarteraItem');
const CarteraMeta = require('../models/CarteraMeta');
const CarteraAsignacion = require('../models/CarteraAsignacion');
const { importarExcelCartera, recalcularMetaCartera, normalizarClave } = require('../services/carteraService');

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

    const [items, totalBase, convAgg, diasAgg, promoCount, pagosHoyCount, metas] = await Promise.all([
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
      { $set: { convenioTipo: rawTipo, convenioDia: finalDia, creditoPromocion: finalPromo, colorFila: rawColor } },
      { new: true }
    ).lean();

    // Respaldo permanente en CarteraAsignacion para que nunca se pierda al subir una nueva versión del Excel
    const socioNorm = normalizarClave(doc.socio);
    const prestamoNorm = normalizarClave(doc.prestamo);
    if (rawTipo || finalPromo || rawColor) {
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

module.exports = router;

'use strict';

const { Router } = require('express');
const multer = require('multer');
const jwt = require('jsonwebtoken');
const CarteraItem = require('../models/CarteraItem');
const CarteraMeta = require('../models/CarteraMeta');
const { importarExcelCartera, recalcularMetaCartera } = require('../services/carteraService');

const router = Router();

// Multer en memoria para procesar Excels (.xlsx / .xls) al vuelo sin ensuciar disco
const uploadExcel = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }, // 25 MB máx
  fileFilter: (_req, file, cb) => {
    const ok = /\.(xlsx|xls|csv)$/i.test(file.originalname || '');
    if (!ok) return cb(new Error('Solo se permiten archivos Excel (.xlsx, .xls)'));
    cb(null, true);
  },
});

// Middleware híbrido: acepta sesión web normal (cookie slacia_auth) O API Key (x-cartera-key) desde servidores SO1/SO2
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

// GET /api/cartera — consulta paginada, filtrada y con resumen KPI instantáneo
router.get('/', async (req, res) => {
  try {
    const {
      cartera = 'SO1',
      tipoPago = 'TODOS',
      estadoAtraso = 'TODOS',
      search = '',
      sortBy = 'diasAtraso',
      sortDir = 'desc',
      page = '1',
      limit = '50',
    } = req.query;

    const match = {};
    const cUpper = String(cartera).toUpperCase();
    if (cUpper === 'SO1' || cUpper === 'SO2') {
      match.cartera = cUpper;
    }

    const tpUpper = String(tipoPago).toUpperCase();
    if (['DIARIO', 'SEMANAL', 'QUINCENAL', 'MENSUAL', 'OTRO'].includes(tpUpper)) {
      match.tipoPago = tpUpper;
    }

    const eaUpper = String(estadoAtraso).toUpperCase();
    if (eaUpper === 'CON_ATRASO') {
      match.diasAtraso = { $gt: 0 };
    } else if (eaUpper === 'SIN_ATRASO' || eaUpper === 'AL_CORRIENTE') {
      match.diasAtraso = { $lte: 0 };
    } else if (eaUpper === 'VENCIDOS') {
      match.capitalVencido = { $gt: 0 };
    } else if (eaUpper === 'MORA_CRITICA') {
      match.diasAtraso = { $gt: 30 };
    }

    const q = String(search || '').trim();
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      match.$or = [
        { nombre: rx },
        { socio: rx },
        { prestamo: rx },
        { telefono: rx },
        { direccion: rx },
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(10, parseInt(limit, 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const allowedSorts = {
      diasAtraso: 'diasAtraso',
      saldo: 'saldo',
      totalPago: 'totalPago',
      monto: 'monto',
      capitalVencido: 'capitalVencido',
      moratorio: 'moratorio',
      nombre: 'nombre',
      socio: 'socio',
    };
    const sortField = allowedSorts[sortBy] || 'diasAtraso';
    const dir = String(sortDir).toLowerCase() === 'asc' ? 1 : -1;
    const sortObj = { [sortField]: dir, _id: 1 };

    // Match base (solo cartera + búsqueda + atraso, sin tipoPago) para contar chips de tipoPago dinámicamente
    const matchSinTipo = { ...match };
    delete matchSinTipo.tipoPago;

    const [items, totalFiltrados, statsAgg, tiposAgg, metas] = await Promise.all([
      CarteraItem.find(match).sort(sortObj).skip(skip).limit(limitNum).lean(),
      CarteraItem.countDocuments(match),
      CarteraItem.aggregate([
        { $match: match },
        {
          $group: {
            _id: null,
            sumaMonto: { $sum: '$monto' },
            sumaSaldo: { $sum: '$saldo' },
            sumaCapitalVencido: { $sum: '$capitalVencido' },
            sumaMoratorio: { $sum: '$moratorio' },
            sumaTotalPago: { $sum: '$totalPago' },
          },
        },
      ]),
      CarteraItem.aggregate([
        { $match: matchSinTipo },
        { $group: { _id: '$tipoPago', count: { $sum: 1 } } },
      ]),
      CarteraMeta.find().sort({ cartera: 1 }).lean(),
    ]);

    const conteoTipos = { TODOS: 0, DIARIO: 0, SEMANAL: 0, QUINCENAL: 0, MENSUAL: 0, OTRO: 0 };
    tiposAgg.forEach(t => {
      if (t._id && conteoTipos[t._id] !== undefined) {
        conteoTipos[t._id] = t.count;
      }
      conteoTipos.TODOS += t.count;
    });

    const kpi = statsAgg[0] || {
      sumaMonto: 0,
      sumaSaldo: 0,
      sumaCapitalVencido: 0,
      sumaMoratorio: 0,
      sumaTotalPago: 0,
    };

    res.json({
      ok: true,
      items,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: totalFiltrados,
        totalPages: Math.max(1, Math.ceil(totalFiltrados / limitNum)),
      },
      stats: {
        totalCreditos: totalFiltrados,
        sumaMonto: kpi.sumaMonto,
        sumaSaldo: kpi.sumaSaldo,
        sumaCapitalVencido: kpi.sumaCapitalVencido,
        sumaMoratorio: kpi.sumaMoratorio,
        sumaTotalPago: kpi.sumaTotalPago,
        conteoTipos,
      },
      metas,
    });
  } catch (err) {
    console.error('[Cartera] GET /api/cartera:', err.message);
    res.status(500).json({ ok: false, error: 'Error consultando la cartera.' });
  }
});

// POST /api/cartera/upload — subida manual desde UI o sincronización automática desde servidores SO1 y SO2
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

// PATCH /api/cartera/:id/tipo-pago — reclasificar tipo de pago manualmente (DIARIO, SEMANAL, QUINCENAL, MENSUAL)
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


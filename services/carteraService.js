'use strict';

const XLSX = require('xlsx');
const CarteraItem = require('../models/CarteraItem');
const CarteraMeta = require('../models/CarteraMeta');
const CarteraAsignacion = require('../models/CarteraAsignacion');

function limpiarTextoCelda(val) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/^'+/, '').replace(/\s+/g, ' ').trim();
}

function normalizarClave(val) {
  return limpiarTextoCelda(val).replace(/[-\s]+$/g, '').toUpperCase();
}

function parsearNumero(val) {
  if (typeof val === 'number') return isFinite(val) ? val : 0;
  if (!val) return 0;
  const limpio = String(val).replace(/[^0-9.-]/g, '');
  const n = parseFloat(limpio);
  return isFinite(n) ? n : 0;
}

function parsearFechaCelda(val) {
  if (!val) return { texto: '', date: null };
  let d = null;
  if (val instanceof Date && !isNaN(val.getTime())) {
    d = val;
  } else if (typeof val === 'number') {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed) {
      d = new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d, 12, 0, 0));
    }
  } else if (typeof val === 'string') {
    const str = limpiarTextoCelda(val);
    if (!str) return { texto: '', date: null };
    // Intentar M/D/YYYY o DD/MM/YYYY o YYYY-MM-DD
    const parts = str.split(/[/-]/);
    if (parts.length === 3) {
      let y, m, day;
      if (parts[0].length === 4) {
        y = parseInt(parts[0], 10);
        m = parseInt(parts[1], 10);
        day = parseInt(parts[2], 10);
      } else {
        // En el Excel de cartera viene M/D/YYYY cuando es cadena exportada de EE.UU., o D/M/YYYY
        const p0 = parseInt(parts[0], 10);
        const p1 = parseInt(parts[1], 10);
        y = parseInt(parts[2], 10);
        if (p0 > 12) {
          day = p0;
          m = p1;
        } else {
          m = p0;
          day = p1;
        }
      }
      if (y && m && day) {
        d = new Date(Date.UTC(y, m - 1, day, 12, 0, 0));
      }
    }
    if (!d || isNaN(d.getTime())) {
      const tryD = new Date(str);
      if (!isNaN(tryD.getTime())) d = tryD;
    }
    if (!d || isNaN(d.getTime())) return { texto: str, date: null };
  }

  if (!d || isNaN(d.getTime())) return { texto: '', date: null };
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return { texto: `${dd}/${mm}/${yyyy}`, date: d };
}

function normalizarTipoPagoExplicito(texto) {
  const t = limpiarTextoCelda(texto).toUpperCase();
  if (!t) return null;
  if (t.includes('DIAR')) return 'DIARIO';
  if (t.includes('SEMAN')) return 'SEMANAL';
  if (t.includes('QUINC') || t.includes('CATORC')) return 'QUINCENAL';
  if (t.includes('MENS')) return 'MENSUAL';
  return null;
}

function calcularTipoPago(fechaInicio, fechaFin, numAmortizaciones, textoExplicito) {
  const explicito = normalizarTipoPagoExplicito(textoExplicito);
  if (explicito) return explicito;

  if (fechaInicio && fechaFin && numAmortizaciones > 0) {
    const diffDias = (fechaFin.getTime() - fechaInicio.getTime()) / 86400000;
    if (diffDias > 0) {
      const diasPorPago = Math.round(diffDias / numAmortizaciones);
      if (diasPorPago <= 3) return 'DIARIO';
      if (diasPorPago <= 10) return 'SEMANAL';
      if (diasPorPago <= 18) return 'QUINCENAL';
      if (diasPorPago <= 45) return 'MENSUAL';
      return 'OTRO';
    }
  }
  return 'MENSUAL';
}

function detectarCartera(rows, filename = '', carteraForzada = '') {
  const cf = String(carteraForzada || '').toUpperCase().trim();
  if (cf === 'SO1' || cf === 'SO2') return cf;

  const textoCabecera = rows
    .slice(0, 6)
    .map(r => (Array.isArray(r) ? r.join(' ') : ''))
    .join(' ')
    .toUpperCase();

  const fnUpper = String(filename || '').toUpperCase();
  const combinado = `${textoCabecera} ${fnUpper}`;

  if (/S\.?\s*O\.?\s*1\b/.test(combinado) || /\bSO1\b/.test(combinado)) return 'SO1';
  if (/S\.?\s*O\.?\s*2\b/.test(combinado) || /\bSO2\b/.test(combinado)) return 'SO2';

  return null;
}

/**
 * Importa un archivo Excel (.xlsx / .xls) de Cartera (SO1 o SO2) de manera atómica y eficiente.
 */
async function importarExcelCartera({ buffer, filePath, filename = '', carteraForzada = '', importadoPor = 'Sistema' }) {
  const wb = buffer
    ? XLSX.read(buffer, { type: 'buffer', cellDates: true })
    : XLSX.readFile(filePath, { cellDates: true });

  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    throw new Error('El archivo Excel no contiene hojas.');
  }

  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
  if (!rows || rows.length < 5) {
    throw new Error('El archivo Excel no tiene suficientes filas para ser una base de cartera válida.');
  }

  const cartera = detectarCartera(rows, filename, carteraForzada);
  if (!cartera) {
    throw new Error('No se pudo identificar si el archivo pertenece a SO1 o SO2. Selecciona la cartera manualmente.');
  }

  // Extraer encabezados informativos superiores (empresa, título, fecha de corte)
  const topTexts = rows
    .slice(0, 6)
    .map(r => limpiarTextoCelda((r || []).find(c => limpiarTextoCelda(c) !== '') || ''))
    .filter(Boolean);

  const empresa = topTexts[0] || '';
  const tituloReporte = topTexts.find(t => /CARTERA/i.test(t)) || `BASE DE CARTERA ${cartera}`;
  const fechaCorteTexto = topTexts.find(t => /SALDOS|CORTE|DIA|FECHA/i.test(t) && !/SOCIO/i.test(t)) || '';

  // Localizar fila de encabezados de columnas (busca 'Socio' y 'Prestamo' o 'Nombre')
  let headerRowIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const r = (rows[i] || []).map(c => limpiarTextoCelda(c).toLowerCase());
    if (r.includes('socio') && (r.some(c => c.includes('prestamo') || c.includes('préstamo')) || r.includes('nombre'))) {
      headerRowIdx = i;
      break;
    }
  }
  if (headerRowIdx === -1) {
    throw new Error('No se encontró la fila de encabezados (Socio, Prestamo, Nombre...) en el Excel.');
  }

  const headerRow = rows[headerRowIdx].map(c => limpiarTextoCelda(c).toLowerCase());

  // Mapear índices de columnas (soportando las 2 columnas llamadas "Venc.")
  const findCol = (pred, startFrom = 0) => {
    for (let idx = startFrom; idx < headerRow.length; idx++) {
      if (pred(headerRow[idx])) return idx;
    }
    return -1;
  };

  const idxSocio = findCol(h => h === 'socio' || h.includes('socio'));
  const idxPrestamo = findCol(h => h.includes('prestamo') || h.includes('préstamo') || h.includes('credito') || h.includes('crédito'));
  const idxNombre = findCol(h => h.includes('nombre'));
  const idxFecha = findCol(h => h === 'fecha' || h.includes('otorg'));
  const idxVenc1 = findCol(h => h.startsWith('venc'));
  const idxMonto = findCol(h => h === 'monto' || h.includes('monto'));
  const idxSaldo = findCol(h => h === 'saldo' || h.includes('saldo'));
  const idxAtraso = findCol(h => h.includes('atraso') || h.includes('mora'));
  const idxVenc2 = idxVenc1 !== -1 ? findCol(h => h.startsWith('venc'), idxVenc1 + 1) : -1;
  const idxAmort = findCol(h => h.includes('amort') || h.includes('pagos') || h.includes('plazo'));
  const idxCapVenc = findCol(h => h.includes('capital'));
  const idxInteres = findCol(h => h.includes('interes') || h.includes('interés'));
  const idxMoratorio = findCol(h => h.includes('moratorio'));
  const idxIva = findCol(h => h.includes('i.v.a') || h === 'iva');
  const idxTotalPago = findCol(h => h.includes('total'));
  const idxUltimoAbono = findCol(h => h.includes('ultimo') || h.includes('último') || h.includes('abono'));
  const idxDireccion = findCol(h => h.includes('direc') || h.includes('domicilio'));
  const idxTelefono = findCol(h => h.includes('telef') || h.includes('teléf') || h.includes('cel'));
  const idxTipoPago = findCol(h => h.includes('frecuencia') || h.includes('periodicidad') || h.includes('tipo pago') || h.includes('tipo de pago') || h.includes('modalidad'));

  // Preservar clasificaciones manuales, convenios y Crédito Promoción al subir una nueva versión del Excel
  const [prevItems, prevAsignaciones] = await Promise.all([
    CarteraItem.find(
      {
        cartera,
        $or: [
          { tipoPagoManual: true },
          { convenioTipo: { $nin: ['', null] } },
          { creditoPromocion: true },
          { colorFila: { $nin: ['', null] } },
          { seguimientoCobranza: true },
          { notasSeguimiento: { $nin: ['', null] } },
          { 'estadoCuenta.url': { $nin: ['', null] } },
          { 'historialNotas.0': { $exists: true } },
          { 'historialEstadosCuenta.0': { $exists: true } },
        ],
      },
      {
        socio: 1,
        prestamo: 1,
        tipoPago: 1,
        tipoPagoManual: 1,
        convenioTipo: 1,
        convenioDia: 1,
        creditoPromocion: 1,
        colorFila: 1,
        seguimientoCobranza: 1,
        notasSeguimiento: 1,
        estadoCuenta: 1,
        historialNotas: 1,
        historialEstadosCuenta: 1,
      }
    ).lean(),
    CarteraAsignacion.find({ cartera }).lean(),
  ]);

  const manualMap = new Map();
  const asignacionMap = new Map(); // clave: socioNorm||prestamoNorm y también fallback por prestamoNorm

  prevItems.forEach(doc => {
    const sNorm = normalizarClave(doc.socio);
    const pNorm = normalizarClave(doc.prestamo);
    if (doc.tipoPagoManual) {
      manualMap.set(`${sNorm}||${pNorm}`, doc.tipoPago);
    }
    if (
      doc.convenioTipo ||
      doc.creditoPromocion ||
      doc.colorFila ||
      doc.seguimientoCobranza ||
      doc.notasSeguimiento ||
      (doc.estadoCuenta && doc.estadoCuenta.url) ||
      (Array.isArray(doc.historialNotas) && doc.historialNotas.length > 0) ||
      (Array.isArray(doc.historialEstadosCuenta) && doc.historialEstadosCuenta.length > 0)
    ) {
      const info = {
        convenioTipo: doc.convenioTipo || '',
        convenioDia: doc.convenioDia || '',
        creditoPromocion: Boolean(doc.creditoPromocion),
        colorFila: doc.colorFila || '',
        seguimientoCobranza: Boolean(doc.seguimientoCobranza),
        notasSeguimiento: doc.notasSeguimiento || '',
        estadoCuenta: doc.estadoCuenta && doc.estadoCuenta.url ? doc.estadoCuenta : undefined,
        historialNotas: Array.isArray(doc.historialNotas) ? doc.historialNotas : [],
        historialEstadosCuenta: Array.isArray(doc.historialEstadosCuenta) ? doc.historialEstadosCuenta : [],
      };
      asignacionMap.set(`${sNorm}||${pNorm}`, info);
      if (pNorm) asignacionMap.set(`P::${pNorm}`, info);
    }
  });

  // CarteraAsignacion tiene prioridad como respaldo permanente
  prevAsignaciones.forEach(asig => {
    const info = {
      convenioTipo: asig.convenioTipo || '',
      convenioDia: asig.convenioDia || '',
      creditoPromocion: Boolean(asig.creditoPromocion),
      colorFila: asig.colorFila || '',
      seguimientoCobranza: Boolean(asig.seguimientoCobranza),
      notasSeguimiento: asig.notasSeguimiento || '',
      estadoCuenta: asig.estadoCuenta && asig.estadoCuenta.url ? asig.estadoCuenta : undefined,
      historialNotas: Array.isArray(asig.historialNotas) ? asig.historialNotas : [],
      historialEstadosCuenta: Array.isArray(asig.historialEstadosCuenta) ? asig.historialEstadosCuenta : [],
    };
    asignacionMap.set(`${asig.socioNorm}||${asig.prestamoNorm}`, info);
    if (asig.prestamoNorm) asignacionMap.set(`P::${asig.prestamoNorm}`, info);
  });

  const itemsParsed = [];
  const conteoPorTipoPago = { DIARIO: 0, SEMANAL: 0, QUINCENAL: 0, MENSUAL: 0, OTRO: 0 };
  let sumaMonto = 0;
  let sumaSaldo = 0;
  let sumaCapitalVencido = 0;
  let sumaMoratorio = 0;
  let sumaTotalPago = 0;

  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!Array.isArray(r)) continue;

    const socio = idxSocio !== -1 ? limpiarTextoCelda(r[idxSocio]) : '';
    const prestamo = idxPrestamo !== -1 ? limpiarTextoCelda(r[idxPrestamo]) : '';
    const nombre = idxNombre !== -1 ? limpiarTextoCelda(r[idxNombre]) : '';

    // Saltar filas vacías o filas de totales al pie
    if (!prestamo && !socio) continue;
    if (/^total/i.test(socio) || /^total/i.test(nombre)) continue;

    const fOtorg = idxFecha !== -1 ? parsearFechaCelda(r[idxFecha]) : { texto: '', date: null };
    const fVenc = idxVenc1 !== -1 ? parsearFechaCelda(r[idxVenc1]) : { texto: '', date: null };
    const fUltAbono = idxUltimoAbono !== -1 ? parsearFechaCelda(r[idxUltimoAbono]) : { texto: '', date: null };

    const monto = idxMonto !== -1 ? parsearNumero(r[idxMonto]) : 0;
    const saldo = idxSaldo !== -1 ? parsearNumero(r[idxSaldo]) : 0;
    const diasAtraso = idxAtraso !== -1 ? Math.round(parsearNumero(r[idxAtraso])) : 0;
    const montoVencido = idxVenc2 !== -1 ? parsearNumero(r[idxVenc2]) : 0;
    const numAmortizaciones = idxAmort !== -1 ? Math.round(parsearNumero(r[idxAmort])) : 0;
    const capitalVencido = idxCapVenc !== -1 ? parsearNumero(r[idxCapVenc]) : 0;
    const interes = idxInteres !== -1 ? parsearNumero(r[idxInteres]) : 0;
    const moratorio = idxMoratorio !== -1 ? parsearNumero(r[idxMoratorio]) : 0;
    const iva = idxIva !== -1 ? parsearNumero(r[idxIva]) : 0;
    const totalPago = idxTotalPago !== -1 ? parsearNumero(r[idxTotalPago]) : 0;
    const direccion = idxDireccion !== -1 ? limpiarTextoCelda(r[idxDireccion]) : '';
    const telefono = idxTelefono !== -1 ? limpiarTextoCelda(r[idxTelefono]) : '';
    const textoTipoExplicito = idxTipoPago !== -1 ? r[idxTipoPago] : '';

    const sNorm = normalizarClave(socio);
    const pNorm = normalizarClave(prestamo);
    const normKey = `${sNorm}||${pNorm}`;
    const tieneManual = manualMap.has(normKey);
    const tipoPago = tieneManual
      ? manualMap.get(normKey)
      : calcularTipoPago(fOtorg.date, fVenc.date, numAmortizaciones, textoTipoExplicito);

    const asigPrev = asignacionMap.get(normKey) || (pNorm ? asignacionMap.get(`P::${pNorm}`) : null);

    conteoPorTipoPago[tipoPago] = (conteoPorTipoPago[tipoPago] || 0) + 1;
    sumaMonto += monto;
    sumaSaldo += saldo;
    sumaCapitalVencido += capitalVencido;
    sumaMoratorio += moratorio;
    sumaTotalPago += totalPago;

    itemsParsed.push({
      cartera,
      socio,
      prestamo: prestamo || `SIN-FOLIO-${i}`,
      nombre,
      fechaOtorgamiento: fOtorg.texto,
      fechaOtorgamientoDate: fOtorg.date,
      fechaVencimiento: fVenc.texto,
      fechaVencimientoDate: fVenc.date,
      monto,
      saldo,
      diasAtraso,
      montoVencido,
      numAmortizaciones,
      capitalVencido,
      interes,
      moratorio,
      iva,
      totalPago,
      ultimoAbono: fUltAbono.texto,
      ultimoAbonoDate: fUltAbono.date,
      direccion,
      telefono,
      tipoPago,
      tipoPagoManual: tieneManual,
      convenioTipo: asigPrev ? asigPrev.convenioTipo : '',
      convenioDia: asigPrev ? asigPrev.convenioDia : '',
      creditoPromocion: asigPrev ? Boolean(asigPrev.creditoPromocion) : false,
      colorFila: asigPrev ? (asigPrev.colorFila || '') : '',
      seguimientoCobranza: asigPrev ? Boolean(asigPrev.seguimientoCobranza) : false,
      notasSeguimiento: asigPrev ? (asigPrev.notasSeguimiento || '') : '',
      estadoCuenta:
        asigPrev && asigPrev.estadoCuenta && asigPrev.estadoCuenta.url
          ? asigPrev.estadoCuenta
          : { url: '', nombre: '', mimetype: '', tamano: 0, fechaSubida: null },
      historialNotas: asigPrev && Array.isArray(asigPrev.historialNotas) ? asigPrev.historialNotas : [],
      historialEstadosCuenta:
        asigPrev && Array.isArray(asigPrev.historialEstadosCuenta) ? asigPrev.historialEstadosCuenta : [],
    });
  }

  if (itemsParsed.length === 0) {
    throw new Error('No se encontraron registros válidos de préstamos en el archivo.');
  }

  // Reemplazo limpio y eficiente de la cartera (SO1 o SO2) preservando convenios y Crédito Promoción:
  // 1) Upsert masivo por lotes de 500
  const BATCH_SIZE = 500;
  for (let i = 0; i < itemsParsed.length; i += BATCH_SIZE) {
    const chunk = itemsParsed.slice(i, i + BATCH_SIZE);
    const ops = chunk.map(item => ({
      updateOne: {
        filter: { cartera: item.cartera, prestamo: item.prestamo, socio: item.socio },
        update: { $set: item },
        upsert: true,
      },
    }));
    await CarteraItem.bulkWrite(ops, { ordered: false });
  }

  // 2) Eliminar préstamos antiguos de esa cartera que ya no están en el Excel actual (liquidados)
  const clavesVigentes = new Set(itemsParsed.map(it => `${it.socio}||${it.prestamo}`));
  const existentes = await CarteraItem.find({ cartera }, { _id: 1, socio: 1, prestamo: 1 }).lean();
  const idsEliminar = existentes
    .filter(doc => !clavesVigentes.has(`${doc.socio}||${doc.prestamo}`))
    .map(doc => doc._id);

  if (idsEliminar.length > 0) {
    await CarteraItem.deleteMany({ _id: { $in: idsEliminar } });
  }

  // 3) Guardar metadatos de la cartera
  const meta = await CarteraMeta.findOneAndUpdate(
    { cartera },
    {
      $set: {
        cartera,
        empresa,
        tituloReporte,
        fechaCorteTexto,
        archivoOrigen: filename || (filePath ? filePath.split('/').pop() : ''),
        totalCreditos: itemsParsed.length,
        sumaMonto,
        sumaSaldo,
        sumaCapitalVencido,
        sumaMoratorio,
        sumaTotalPago,
        conteoPorTipoPago,
        importadoPor,
      },
    },
    { upsert: true, new: true }
  ).lean();

  return {
    cartera,
    importados: itemsParsed.length,
    eliminadosLiquidados: idsEliminar.length,
    meta,
  };
}

async function recalcularMetaCartera(cartera) {
  const agg = await CarteraItem.aggregate([
    { $match: { cartera } },
    {
      $group: {
        _id: '$tipoPago',
        count: { $sum: 1 },
        sumaMonto: { $sum: '$monto' },
        sumaSaldo: { $sum: '$saldo' },
        sumaCapitalVencido: { $sum: '$capitalVencido' },
        sumaMoratorio: { $sum: '$moratorio' },
        sumaTotalPago: { $sum: '$totalPago' },
      },
    },
  ]);

  const conteoPorTipoPago = { DIARIO: 0, SEMANAL: 0, QUINCENAL: 0, MENSUAL: 0, OTRO: 0 };
  let totalCreditos = 0;
  let sumaMonto = 0;
  let sumaSaldo = 0;
  let sumaCapitalVencido = 0;
  let sumaMoratorio = 0;
  let sumaTotalPago = 0;

  agg.forEach(g => {
    if (g._id && conteoPorTipoPago[g._id] !== undefined) {
      conteoPorTipoPago[g._id] = g.count;
    }
    totalCreditos += g.count;
    sumaMonto += g.sumaMonto;
    sumaSaldo += g.sumaSaldo;
    sumaCapitalVencido += g.sumaCapitalVencido;
    sumaMoratorio += g.sumaMoratorio;
    sumaTotalPago += g.sumaTotalPago;
  });

  return CarteraMeta.findOneAndUpdate(
    { cartera },
    {
      $set: {
        totalCreditos,
        sumaMonto,
        sumaSaldo,
        sumaCapitalVencido,
        sumaMoratorio,
        sumaTotalPago,
        conteoPorTipoPago,
      },
    },
    { new: true }
  ).lean();
}

module.exports = {
  importarExcelCartera,
  recalcularMetaCartera,
  normalizarClave,
};


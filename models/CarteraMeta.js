'use strict';

const mongoose = require('mongoose');

const CarteraMetaSchema = new mongoose.Schema(
  {
    cartera: {
      type: String,
      enum: ['SO1', 'SO2'],
      required: true,
      unique: true,
    },
    empresa: { type: String, default: '' },
    tituloReporte: { type: String, default: '' },
    fechaCorteTexto: { type: String, default: '' },
    archivoOrigen: { type: String, default: '' },
    totalCreditos: { type: Number, default: 0 },
    sumaMonto: { type: Number, default: 0 },
    sumaSaldo: { type: Number, default: 0 },
    sumaCapitalVencido: { type: Number, default: 0 },
    sumaMoratorio: { type: Number, default: 0 },
    sumaTotalPago: { type: Number, default: 0 },
    conteoPorTipoPago: {
      DIARIO: { type: Number, default: 0 },
      SEMANAL: { type: Number, default: 0 },
      QUINCENAL: { type: Number, default: 0 },
      MENSUAL: { type: Number, default: 0 },
      OTRO: { type: Number, default: 0 },
    },
    importadoPor: { type: String, default: 'Sistema' },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

module.exports = mongoose.model('CarteraMeta', CarteraMetaSchema);


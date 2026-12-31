'use strict';

const mongoose = require('mongoose');

/**
 * Respaldo permanente de asignaciones manuales de Convenio y Crédito Promoción.
 * Garantiza que al subir nuevas versiones del Excel de SO1 o SO2 nunca se pierda
 * ni se mueva el convenio ni la marca de Crédito Promoción de ningún socio/préstamo.
 */
const CarteraAsignacionSchema = new mongoose.Schema(
  {
    cartera: {
      type: String,
      enum: ['SO1', 'SO2'],
      required: true,
    },
    prestamoNorm: {
      type: String,
      required: true,
      trim: true,
    },
    socioNorm: {
      type: String,
      default: '',
      trim: true,
    },
    convenioTipo: {
      type: String,
      enum: ['', 'DIARIO', 'SEMANAL', 'QUINCENAL', 'MENSUAL'],
      default: '',
    },
    convenioDia: {
      type: String,
      enum: ['', 'LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'],
      default: '',
    },
    creditoPromocion: {
      type: Boolean,
      default: false,
    },
    colorFila: {
      type: String,
      enum: ['', 'verde', 'amarillo', 'azul', 'rojo', 'morado'],
      default: '',
    },
    seguimientoCobranza: {
      type: Boolean,
      default: false,
    },
    notasSeguimiento: {
      type: String,
      default: '',
      trim: true,
    },
    estadoCuenta: {
      url: { type: String, default: '' },
      nombre: { type: String, default: '' },
      mimetype: { type: String, default: '' },
      tamano: { type: Number, default: 0 },
      fechaSubida: { type: Date, default: null },
    },
    historialNotas: [
      {
        texto: { type: String, required: true, trim: true },
        fecha: { type: Date, default: Date.now },
        usuario: { type: String, default: '' },
        editadoPor: { type: String, default: '' },
        fechaEdicion: { type: Date, default: null },
      },
    ],
    historialEstadosCuenta: [
      {
        url: { type: String, required: true },
        nombre: { type: String, default: '' },
        mimetype: { type: String, default: '' },
        tamano: { type: Number, default: 0 },
        fechaSubida: { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

CarteraAsignacionSchema.index({ cartera: 1, prestamoNorm: 1, socioNorm: 1 }, { unique: true });

module.exports = mongoose.model('CarteraAsignacion', CarteraAsignacionSchema);


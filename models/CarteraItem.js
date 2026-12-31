'use strict';

const mongoose = require('mongoose');

const CarteraItemSchema = new mongoose.Schema(
  {
    cartera: {
      type: String,
      enum: ['SO1', 'SO2'],
      required: true,
      index: true,
    },
    socio: {
      type: String,
      default: '',
      trim: true,
      index: true,
    },
    prestamo: {
      type: String,
      required: true,
      trim: true,
    },
    nombre: {
      type: String,
      default: '',
      trim: true,
      index: true,
    },
    fechaOtorgamiento: { type: String, default: '' },
    fechaOtorgamientoDate: { type: Date, default: null },
    fechaVencimiento: { type: String, default: '' },
    fechaVencimientoDate: { type: Date, default: null },
    monto: { type: Number, default: 0 },
    saldo: { type: Number, default: 0 },
    diasAtraso: { type: Number, default: 0, index: true },
    montoVencido: { type: Number, default: 0 },
    numAmortizaciones: { type: Number, default: 0 },
    capitalVencido: { type: Number, default: 0 },
    interes: { type: Number, default: 0 },
    moratorio: { type: Number, default: 0 },
    iva: { type: Number, default: 0 },
    totalPago: { type: Number, default: 0 },
    ultimoAbono: { type: String, default: '' },
    ultimoAbonoDate: { type: Date, default: null },
    direccion: { type: String, default: '', trim: true },
    telefono: { type: String, default: '', trim: true },

    // Frecuencia / Tipo de pago: DIARIO | SEMANAL | QUINCENAL | MENSUAL | OTRO
    tipoPago: {
      type: String,
      enum: ['DIARIO', 'SEMANAL', 'QUINCENAL', 'MENSUAL', 'OTRO'],
      default: 'MENSUAL',
      index: true,
    },
    tipoPagoManual: {
      type: Boolean,
      default: false,
    },

    // Listas por Convenio: '' | 'DIARIO' | 'SEMANAL' | 'QUINCENAL' | 'MENSUAL'
    convenioTipo: {
      type: String,
      enum: ['', 'DIARIO', 'SEMANAL', 'QUINCENAL', 'MENSUAL'],
      default: '',
      index: true,
    },
    // Subdivisión de días cuando convenioTipo === 'SEMANAL'
    convenioDia: {
      type: String,
      enum: ['', 'LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'],
      default: '',
      index: true,
    },
    // Categoría Crédito Promoción
    creditoPromocion: {
      type: Boolean,
      default: false,
      index: true,
    },
    // Color de subrayado manual de la fila
    colorFila: {
      type: String,
      enum: ['', 'verde', 'amarillo', 'azul', 'rojo', 'morado'],
      default: '',
    },
    // Seguimiento de cobranza (lista, notas y estado de cuenta adjunto)
    seguimientoCobranza: {
      type: Boolean,
      default: false,
      index: true,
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

// Clave única por cartera + préstamo + socio para upserts masivos sin duplicados
CarteraItemSchema.index({ cartera: 1, prestamo: 1, socio: 1 }, { unique: true });
CarteraItemSchema.index({ cartera: 1, tipoPago: 1, diasAtraso: -1 });

module.exports = mongoose.model('CarteraItem', CarteraItemSchema);


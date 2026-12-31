/**
 * agenda.js
 * Responsabilidad: renderizado de la agenda y mini-calendario.
 * La detección server-side ya ocurre en socketHandler.js.
 * Este módulo solo pinta tarjetas y gestiona el switch n8n/local.
 */
'use strict';

/* ════════════════════════════════════════════════════════════════
   N8N
════════════════════════════════════════════════════════════════ */
const N8N_WEBHOOK_URL = 'https://tu-instancia.n8n.io/webhook/slacia-evento';

/* ════════════════════════════════════════════════════════════════
   REFS DOM
════════════════════════════════════════════════════════════════ */
const agendaBodyEl  = document.getElementById('agendaBody');
const agendaCountEl = document.getElementById('agendaCount');
const agendaDateEl  = document.getElementById('agendaDate');

/* ════════════════════════════════════════════════════════════════
   FECHA DE HOY EN HEADER
════════════════════════════════════════════════════════════════ */
(function setDate() {
  const DIAS  = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
  const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const hoy   = new Date();
  agendaDateEl.textContent = `${DIAS[hoy.getDay()]}, ${hoy.getDate()} de ${MESES[hoy.getMonth()]}`;
})();

/* ════════════════════════════════════════════════════════════════
   UTILIDADES DE FECHAS EN ESPAÑOL
════════════════════════════════════════════════════════════════ */
const MESES_MAP = {
  enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5,
  julio: 6, agosto: 7, septiembre: 8, setiembre: 8, octubre: 9,
  noviembre: 10, diciembre: 11
};

function parsearFechaTexto(textoFecha, baseDate = new Date()) {
  if (!textoFecha || typeof textoFecha !== 'string') return null;
  const texto = textoFecha.toLowerCase().trim();

  // 1. ISO YYYY-MM-DD
  const matchISO = texto.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (matchISO) {
    return { anio: parseInt(matchISO[1], 10), mes: parseInt(matchISO[2], 10) - 1, dia: parseInt(matchISO[3], 10) };
  }

  // 2. "24 de julio de 2026" o "24 de julio"
  const matchMes = texto.match(/(\d{1,2})\s+(?:de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?:\s+(?:de|del)?\s*(\d{4}))?/i);
  if (matchMes) {
    const dia = parseInt(matchMes[1], 10);
    const mes = MESES_MAP[matchMes[2].toLowerCase()];
    const anio = matchMes[3] ? parseInt(matchMes[3], 10) : baseDate.getFullYear();
    return { dia, mes, anio };
  }

  // 3. "24/07/2026" o "24/07"
  const matchNum = texto.match(/(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{4}))?/);
  if (matchNum) {
    return {
      dia: parseInt(matchNum[1], 10),
      mes: parseInt(matchNum[2], 10) - 1,
      anio: matchNum[3] ? parseInt(matchNum[3], 10) : baseDate.getFullYear()
    };
  }

  // 4. "Día 23"
  const matchDia = texto.match(/(?:día|dia)\s*(\d{1,2})\b/i);
  if (matchDia) {
    return { dia: parseInt(matchDia[1], 10), mes: baseDate.getMonth(), anio: baseDate.getFullYear() };
  }

  return null;
}

/* ════════════════════════════════════════════════════════════════
   MINI CALENDARIO (estado vacío profesional y navegación)
════════════════════════════════════════════════════════════════ */
function crearMiniCalendarioHtml() {
  const hoy     = new Date();
  const anio    = AgendaModule.currentYear !== undefined ? AgendaModule.currentYear : hoy.getFullYear();
  const mes     = AgendaModule.currentMonth !== undefined ? AgendaModule.currentMonth : hoy.getMonth();
  const diaHoy  = hoy.getDate();
  const esMesActual = (anio === hoy.getFullYear() && mes === hoy.getMonth());

  const DIAS_CORTO = ['D','L','M','X','J','V','S'];
  const MESES_ES   = ['Enero','Febrero','Marzo','Abril','Mayo','Junio',
                      'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

  // Primer día del mes y total de días
  const primerDia  = new Date(anio, mes, 1).getDay();
  const totalDias  = new Date(anio, mes + 1, 0).getDate();

  // Generar celdas
  let celdas = '';
  for (let i = 0; i < primerDia; i++) {
    celdas += `<span class="cal-cell empty"></span>`;
  }
  for (let d = 1; d <= totalDias; d++) {
    const esHoy = esMesActual && d === diaHoy;
    celdas += `<span class="cal-cell${esHoy ? ' today' : ''}" id="cal-day-${d}" onclick="window.AgendaModule.filtrarPorDia(${d})">${d}</span>`;
  }

  return `
    <div class="mini-calendar" id="miniCalendarWrapper">
      <div class="mini-cal-header" style="display: flex; justify-content: space-between; align-items: center;">
        <button onclick="AgendaModule.cambiarMes(-1)" style="flex-shrink:0; width: 24px; height:24px; background: none; border: none; cursor: pointer; color: var(--slack-primary); font-size: 16px; border-radius: 4px;" onmouseover="this.style.background='rgba(0,0,0,0.05)';" onmouseout="this.style.background='none';">◀</button>
        <span>${MESES_ES[mes]} ${anio}</span>
        <button onclick="AgendaModule.cambiarMes(1)" style="flex-shrink:0; width: 24px; height:24px; background: none; border: none; cursor: pointer; color: var(--slack-primary); font-size: 16px; border-radius: 4px;" onmouseover="this.style.background='rgba(0,0,0,0.05)';" onmouseout="this.style.background='none';">▶</button>
      </div>
      <div class="mini-cal-days">
        ${DIAS_CORTO.map(d => `<span class="cal-day-label">${d}</span>`).join('')}
      </div>
      <div class="mini-cal-grid">${celdas}</div>
    </div>
    <div id="miniCalendarTools">
      <div style="margin: 16px 20px 8px; font-size: 14px; font-weight: 700; color: var(--text-main); border-bottom: 1px solid var(--border-color); padding-bottom: 4px; display: flex; justify-content: space-between; align-items: center;">
        <span>Próximos eventos</span>
        <button onclick="AgendaModule.abrirModalRegistro()" title="Registrar nuevo evento" style="background:none; border:none; color:var(--slack-primary); cursor:pointer; font-size:20px; font-weight:bold; display:flex; align-items:center; justify-content:center; width:24px; height:24px; border-radius:4px; line-height:1; transition:background 0.2s;" onmouseover="this.style.background='rgba(0,0,0,0.05)';" onmouseout="this.style.background='none';">+</button>
      </div>
      <div id="emptyEventsContainer" style="display: none; text-align: center; padding: 20px 10px;">
        <p id="emptyEventsText" class="mini-cal-empty-text" style="display:block; margin-bottom: 12px;">Sin eventos registrados</p>
        <button id="btnRegistrarAhora" class="name-modal-btn" style="display: none; margin: 0 auto; padding: 6px 12px; font-size: 13px; width: auto;" onclick="AgendaModule.abrirModalRegistro()">Registrar ahora</button>
      </div>
    </div>
  `;
}

// Insertar calendario al arrancar
function initCalendarDOM() {
  const prevCal = document.getElementById('miniCalendarWrapper');
  const prevTools = document.getElementById('miniCalendarTools');
  if (prevCal) prevCal.remove();
  if (prevTools) prevTools.remove();

  // Eliminar estado vacío inicial de EJS para que no rompa el layout
  const initEmpty = document.getElementById('agendaEmpty');
  if (initEmpty) initEmpty.remove();

  const wrap = document.createElement('div');
  wrap.innerHTML = crearMiniCalendarioHtml();
  // Insertar al inicio para que las tarjetas de eventos queden debajo
  agendaBodyEl.insertBefore(wrap.querySelector('#miniCalendarTools'), agendaBodyEl.firstChild);
  agendaBodyEl.insertBefore(wrap.querySelector('#miniCalendarWrapper'), agendaBodyEl.firstChild);
}

// Insertar calendario al arrancar (solo estructura, luego se sobreescribe el state)
// Se llama initCalendarDOM después, pues AgendaModule debe instanciarse.

/* ════════════════════════════════════════════════════════════════
   CONTADOR
════════════════════════════════════════════════════════════════ */
function actualizarContador() {
  const total = document.querySelectorAll('.event-card').length;
  agendaCountEl.textContent = `${total} evento${total !== 1 ? 's' : ''}`;

  // Si no hay eventos, asegurarse de que el calendario exista y mostrar el texto vacío
  if (total === 0) {
    if (!document.getElementById('miniCalendarWrapper')) {
      initCalendarDOM();
    } else {
      const emptyCont = agendaBodyEl.querySelector('#emptyEventsContainer');
      if (emptyCont) {
        emptyCont.style.display = 'block';
        document.getElementById('emptyEventsText').textContent = 'Sin eventos registrados';
        document.getElementById('btnRegistrarAhora').style.display = 'none';
      }
    }
  } else {
    const selectedDay = document.querySelector('.cal-cell.selected-day');
    if (!selectedDay) {
      const emptyCont = agendaBodyEl.querySelector('#emptyEventsContainer');
      if (emptyCont) emptyCont.style.display = 'none';
    }
  }
}

/* ════════════════════════════════════════════════════════════════
   ORDENAMIENTO Y RENDERIZADO DE TARJETAS DE EVENTO
════════════════════════════════════════════════════════════════ */

/**
 * Calcula el timestamp exacto de un evento para ordenamiento cronológico.
 * Eventos más próximos tienen un timestamp menor.
 */
function obtenerTimestampEvento(ev) {
  let anio = (ev.anio !== undefined && ev.anio !== null) ? Number(ev.anio) : null;
  let mes = (ev.mes !== undefined && ev.mes !== null) ? Number(ev.mes) : null;
  let diaNum = (ev.diaNum !== undefined && ev.diaNum !== null) ? Number(ev.diaNum) : null;

  // Si ev.dia tiene fecha en texto, extraerla si nos falta algún dato
  if ((!diaNum || mes === null || !anio) && ev.dia) {
    const p = parsearFechaTexto(ev.dia);
    if (p) {
      if (!diaNum) diaNum = p.dia;
      if (mes === null) mes = p.mes;
      if (!anio) anio = p.anio;
    }
  }

  // Si aún no tenemos día/mes/año, extraer de fechaEvento
  if ((!diaNum || mes === null || !anio) && ev.fechaEvento) {
    const f = new Date(ev.fechaEvento);
    if (!isNaN(f.getTime())) {
      if (!anio) anio = f.getFullYear();
      if (mes === null) mes = f.getMonth();
      if (!diaNum) diaNum = f.getDate();
    }
  }

  let horas = 12;
  let minutos = 0;

  if (ev.hora) {
    const matchHora = ev.hora.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
    if (matchHora) {
      horas = parseInt(matchHora[1], 10);
      minutos = matchHora[2] ? parseInt(matchHora[2], 10) : 0;
      const meridian = matchHora[3]?.toLowerCase();
      if (meridian === 'pm' && horas < 12) horas += 12;
      if (meridian === 'am' && horas === 12) horas = 0;
    }
  }

  if (diaNum && mes !== null && anio) {
    return new Date(anio, mes, diaNum, horas, minutos, 0).getTime();
  }

  if (ev.fechaEvento) {
    const f = new Date(ev.fechaEvento);
    if (!isNaN(f.getTime())) return f.getTime();
  }

  if (ev.fechaExpiracion) {
    const f = new Date(ev.fechaExpiracion);
    if (!isNaN(f.getTime())) return f.getTime();
  }

  if (ev.createdAt) {
    return new Date(ev.createdAt).getTime() + 7 * 24 * 60 * 60 * 1000;
  }

  return Number.MAX_SAFE_INTEGER;
}

const _recordatoriosNotificados = new Set();

/**
 * Elimina automáticamente de la vista tarjetas de eventos cuya fecha ya haya pasado (días anteriores a hoy).
 */
function purgarEventosPasados() {
  if (!AgendaModule.cachedEvents || AgendaModule.cachedEvents.length === 0) return;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  let cambios = false;

  AgendaModule.cachedEvents = AgendaModule.cachedEvents.filter(ev => {
    let finDelDia = null;
    let anio = ev.anio;
    let mes = ev.mes;
    let diaNum = ev.diaNum;

    if (diaNum && mes !== null && mes !== undefined && anio) {
      finDelDia = new Date(anio, mes, diaNum, 23, 59, 59);
    } else if (ev.fechaEvento) {
      finDelDia = new Date(ev.fechaEvento);
    }

    if (finDelDia && finDelDia < hoy) {
      const card = document.getElementById(`ev-${ev.id || ev._id}`);
      if (card) card.remove();
      cambios = true;
      return false;
    }
    return true;
  });

  if (cambios) {
    AgendaModule.recalcularMarcadoresCalendario();
    actualizarContador();
  }
}

/**
 * Verificador periódico en el cliente para disparar la alerta cuando
 * el reloj del sistema alcance la fecha y hora exacta del evento.
 */
function verificarRecordatoriosLocales() {
  purgarEventosPasados();
  if (!AgendaModule.cachedEvents || AgendaModule.cachedEvents.length === 0) return;
  const ahora = Date.now();

  AgendaModule.cachedEvents.forEach(ev => {
    const id = (ev.id || ev._id || '').toString();
    if (!id || _recordatoriosNotificados.has(id)) return;

    const ts = obtenerTimestampEvento(ev);
    if (!ts || ts === Number.MAX_SAFE_INTEGER) return;

    const diff = ahora - ts;
    // Dispara si estamos en la ventana exacta (entre 0 y 90 segundos desde el inicio)
    if (diff >= 0 && diff <= 90 * 1000) {
      _recordatoriosNotificados.add(id);
      if (typeof mostrarAlertaEvento === 'function') {
        mostrarAlertaEvento(ev);
      }
    }
  });
}

// Revisar cada 20 segundos en segundo plano
setInterval(verificarRecordatoriosLocales, 20 * 1000);

/**
 * Inserta la tarjeta en la posición ordenada:
 * del evento más reciente/próximo al que tarde más.
 */
function insertarTarjetaOrdenada(card, timestamp) {
  card.dataset.timestamp = timestamp;

  const existingCards = Array.from(agendaBodyEl.querySelectorAll('.event-card'));
  let inserted = false;

  for (const existing of existingCards) {
    if (existing === card) continue;
    const existingTs = parseInt(existing.dataset.timestamp, 10);
    const compTs = isNaN(existingTs) ? Number.MAX_SAFE_INTEGER : existingTs;
    if (timestamp < compTs) {
      agendaBodyEl.insertBefore(card, existing);
      inserted = true;
      break;
    }
  }

  if (!inserted) {
    agendaBodyEl.appendChild(card);
  }
}

const ESTADO_LABELS = {
  pendiente:    '⏳ Pendiente',
  en_proceso:   '🔄 En proceso',
  completado:   '✅ Completado',
  reprogramado: '📆 Reprogramado',
};

function renderizarEvento(evento, animado = true) {
  const evId = `ev-${evento.id}`;
  const isGcal = String(evento.id).startsWith('gcal-') || evento.fuente === 'gcal';
  const estado = evento.estado || 'pendiente';
  const notas = (evento.notasSeguimiento || '').trim();

  const horaCreado = new Date(evento.updatedAt || evento.createdAt || Date.now()).toLocaleTimeString('es-MX', {
    hour: '2-digit', minute: '2-digit',
  });
  const svgUser = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" style="flex-shrink:0;"><path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z"/></svg>';
  const svgUsers = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style="flex-shrink:0;"><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/></svg>';
  const svgCal = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#2563EB" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>';
  const svgClock = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0D9488" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>';

  const esIA = !evento.fuente || evento.fuente === 'local';
  let autorHtml = '';
  if (esIA) {
    autorHtml = `<span class="event-pill src-local">🤖 IA</span>`;
  } else if (evento.autor) {
    const autores = evento.autor.split(',').map(a => a.trim()).filter(Boolean);
    if (autores.length === 1) {
      autorHtml = `<span class="event-pill event-pill-user">${svgUser}<span>${escapeHtml(autores[0])}</span></span>`;
    } else {
      autorHtml = `<span class="event-pill event-pill-user tooltip" style="cursor:pointer;" onclick="alert('Escrito por:\\n${escapeHtml(autores.join('\\n'))}')" title="Haz clic para ver quiénes">${svgUsers}<span>${autores.length} personas</span></span>`;
    }
  }

  let fuenteHtml = '';
  if (evento.fuente === 'n8n') {
    fuenteHtml = `<span class="event-pill src-n8n">⚡ n8n</span>`;
  } else if (evento.fuente === 'gcal') {
    fuenteHtml = `<span class="event-pill src-gcal" style="background:#e8f0fe; color:#1967d2;">📅 G-Calendar</span>`;
  }

  const notasHtml = notas
    ? `<div class="event-followup-notes">📝 ${escapeHtml(notas)}</div>`
    : '';

  const editIcon = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>';
  const editBtnHtml = !isGcal && !String(evento.id).startsWith('local_')
    ? `<button type="button" class="event-card-edit" onclick="AgendaModule.abrirModalEdicion('${evento.id}')" title="Editar evento">${editIcon}</button>`
    : '';
  const followupBtnHtml = !isGcal && !String(evento.id).startsWith('local_')
    ? `<button type="button" class="event-followup-btn" onclick="AgendaModule.abrirModalSeguimiento('${evento.id}')" title="Actualizar estado y notas">Seguimiento</button>`
    : '';

  const cardHtml = `
    <div class="event-card-header">
      <span class="event-card-title">${escapeHtml(evento.titulo)}</span>
      <span class="event-card-header-actions">
        ${editBtnHtml}
        <button class="event-card-delete"
          onclick="AgendaModule.eliminarEvento('${evento.id}')"
          title="Eliminar">×</button>
      </span>
    </div>
    <div class="event-datetime-line">
      <span class="event-dt-date">${svgCal}<span>${escapeHtml(evento.dia)}</span></span>
      <span class="event-dt-sep"></span>
      <span class="event-dt-time">${svgClock}<span>${escapeHtml(evento.hora)}</span></span>
    </div>
    <div class="event-pills-row">
      <span class="event-pill status-${escapeHtml(estado)}">${ESTADO_LABELS[estado] || ESTADO_LABELS.pendiente}</span>
      ${autorHtml}
      ${fuenteHtml}
    </div>
    ${notasHtml}
    <div class="event-card-footer-row">
      <span class="event-card-footer" style="margin:0;">Actualizado a las ${horaCreado}</span>
      ${followupBtnHtml}
    </div>
  `;

  const timestamp = obtenerTimestampEvento(evento);
  const filtroActivo = AgendaModule.currentFilter || 'todos';
  const visiblePorFiltro =
    filtroActivo === 'todos' ||
    (filtroActivo === 'pendiente' && estado !== 'completado') ||
    (filtroActivo === 'completado' && estado === 'completado');

  let card = document.getElementById(evId);
  if (card) {
    // Actualizar tarjeta existente, clases y recolocar en orden
    card.className = `event-card estado-${estado}`;
    card.style.display = visiblePorFiltro ? '' : 'none';
    card.innerHTML = cardHtml;
    card.dataset.diaNum = (evento.diaNum !== undefined && evento.diaNum !== null) ? evento.diaNum : '';
    card.dataset.mes = (evento.mes !== undefined && evento.mes !== null) ? evento.mes : '';
    card.dataset.anio = (evento.anio !== undefined && evento.anio !== null) ? evento.anio : '';
    card.dataset.estado = estado;
    insertarTarjetaOrdenada(card, timestamp);
    if (animado) {
      card.classList.add('flash-new');
      setTimeout(() => card.classList.remove('flash-new'), 2000);
    }
    return;
  }

  card = document.createElement('div');
  card.id        = evId;
  card.className = `event-card estado-${estado}` + (animado ? ' anim-slide-right' : '');
  card.style.display = visiblePorFiltro ? '' : 'none';
  card.dataset.diaNum = (evento.diaNum !== undefined && evento.diaNum !== null) ? evento.diaNum : '';
  card.dataset.mes = (evento.mes !== undefined && evento.mes !== null) ? evento.mes : '';
  card.dataset.anio = (evento.anio !== undefined && evento.anio !== null) ? evento.anio : '';
  card.dataset.estado = estado;
  card.innerHTML = cardHtml;

  insertarTarjetaOrdenada(card, timestamp);
  actualizarContador();

  // Marcar punto en el calendario si tenemos día numérico y corresponde al mes actual en vista
  if (evento.diaNum && evento.mes === AgendaModule.currentMonth && evento.anio === AgendaModule.currentYear) {
    const cell = document.getElementById(`cal-day-${evento.diaNum}`);
    if (cell && !cell.querySelector('.event-indicator')) {
      cell.innerHTML += `<div class="event-indicator"></div>`;
    }
  }

  if (animado) {
    requestAnimationFrame(() => {
      card.classList.add('flash-new');
      setTimeout(() => card.classList.remove('flash-new'), 2000);
    });
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

/* ════════════════════════════════════════════════════════════════
   SWITCH N8N / IA LOCAL (ahora en panel Superadmin)
════════════════════════════════════════════════════════════════ */
const n8nSwitchEl       = document.getElementById('n8nSwitch');
const n8nLabelEl        = document.getElementById('n8nLabel');
const integrationDotEl  = document.getElementById('integrationDot');
const integrationTextEl = document.getElementById('integrationStatusText');
let n8nActivo = localStorage.getItem('slackc_n8n_enabled') === 'true';

function aplicarEstadoN8n(activo) {
  n8nActivo = Boolean(activo);
  localStorage.setItem('slackc_n8n_enabled', n8nActivo ? 'true' : 'false');
  if (n8nSwitchEl) n8nSwitchEl.checked = n8nActivo;
  if (n8nActivo) {
    if (n8nLabelEl)        n8nLabelEl.textContent        = 'n8n activo';
    if (integrationDotEl)  integrationDotEl.className    = 'integration-dot n8n';
    if (integrationTextEl) integrationTextEl.textContent = 'Enviando eventos a n8n';
  } else {
    if (n8nLabelEl)        n8nLabelEl.textContent        = 'IA Local';
    if (integrationDotEl)  integrationDotEl.className    = 'integration-dot local';
    if (integrationTextEl) integrationTextEl.textContent = 'IA Local activa';
  }
}

aplicarEstadoN8n(n8nActivo);

if (n8nSwitchEl) {
  n8nSwitchEl.addEventListener('change', () => {
    aplicarEstadoN8n(n8nSwitchEl.checked);
  });
}

async function enviarAN8n(payload) {
  try {
    const res = await fetch(N8N_WEBHOOK_URL, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(payload),
      signal:  AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/* ════════════════════════════════════════════════════════════════
   API PÚBLICA
════════════════════════════════════════════════════════════════ */
const AgendaModule = {
  currentMonth: new Date().getMonth(),
  currentYear: new Date().getFullYear(),
  cachedEvents: [],

  cambiarMes(delta) {
    this.currentMonth += delta;
    if (this.currentMonth < 0) {
      this.currentMonth = 11;
      this.currentYear--;
    } else if (this.currentMonth > 11) {
      this.currentMonth = 0;
      this.currentYear++;
    }
    
    // Obtener los eventos seleccionados si los hubiera y restablecerlos
    this.selectedDate = null;
    document.querySelectorAll('.event-card').forEach(c => c.style.display = 'block');
    
    initCalendarDOM();
    
    // Volver a calcular marcadores de eventos
    this.recalcularMarcadoresCalendario();
    actualizarContador();
  },

  recalcularMarcadoresCalendario() {
    // Quitar todos los puntos
    document.querySelectorAll('.event-indicator').forEach(i => i.remove());
    // Añadir puntos para los eventos que apliquen
    document.querySelectorAll('.event-card').forEach(c => {
      const d = parseInt(c.dataset.diaNum, 10);
      const m = parseInt(c.dataset.mes, 10);
      const a = parseInt(c.dataset.anio, 10);
      if (!isNaN(d) && !isNaN(m) && !isNaN(a) && m === this.currentMonth && a === this.currentYear) {
        const cell = document.getElementById(`cal-day-${d}`);
        if (cell && !cell.querySelector('.event-indicator')) {
          cell.innerHTML += `<div class="event-indicator"></div>`;
        }
      }
    });
  },

  /** Llamado por app.js cuando el servidor confirma un evento via socket */
  async recibirEventoSocket(ev) {
    const hoy = new Date();
    hoy.setHours(0,0,0,0);

    let diaNumEv = (ev.diaNum !== undefined && ev.diaNum !== null) ? Number(ev.diaNum) : null;
    let mesEv = (ev.mes !== undefined && ev.mes !== null) ? Number(ev.mes) : null;
    let anioEv = (ev.anio !== undefined && ev.anio !== null) ? Number(ev.anio) : null;

    if (ev.dia) {
      const parsed = parsearFechaTexto(ev.dia, hoy);
      if (parsed) {
        if (!diaNumEv) diaNumEv = parsed.dia;
        if (mesEv === null) mesEv = parsed.mes;
        if (anioEv === null) anioEv = parsed.anio;
      }
    }

    let fechaReal = ev.fechaEvento ? new Date(ev.fechaEvento) : null;
    if (fechaReal && !diaNumEv) {
      mesEv = fechaReal.getMonth();
      anioEv = fechaReal.getFullYear();
      diaNumEv = fechaReal.getDate();
    }

    if (mesEv === null) mesEv = this.currentMonth;
    if (anioEv === null) anioEv = this.currentYear;

    let finDelDia = null;
    if (diaNumEv) {
      finDelDia = new Date(anioEv, mesEv, diaNumEv, 23, 59, 59);
    } else if (fechaReal) {
      finDelDia = fechaReal;
    }

    // Si la fecha ya pasó (ayer o antes), no agregar como evento futuro
    if (finDelDia && finDelDia < hoy) return;

    const evento = {
      id:        ev._id || ev.id,
      titulo:    ev.titulo,
      dia:       ev.dia,
      diaNum:    diaNumEv,
      mes:       mesEv,
      anio:      anioEv,
      hora:      ev.hora,
      autor:     ev.autor || '',
      fuente:    ev.fuente || 'local',
      estado:    ev.estado || 'pendiente',
      notasSeguimiento: ev.notasSeguimiento || '',
      fechaEvento: ev.fechaEvento || (finDelDia ? finDelDia.toISOString() : null),
      createdAt: ev.createdAt || new Date().toISOString(),
    };

    // Si n8n está activo, también enviar al webhook
    if (n8nActivo) {
      const ok = await enviarAN8n(evento);
      if (ok) evento.fuente = 'n8n';
    }

    // Evitar duplicado si ya existe en cachedEvents (mismo ID) o si coincide con un optimista local_ pendiente
    const idxExistente = this.cachedEvents.findIndex(e => String(e.id) === String(evento.id));
    if (idxExistente !== -1) {
      this.cachedEvents[idxExistente] = evento;
    } else {
      const idxLocal = this.cachedEvents.findIndex(e =>
        String(e.id).startsWith('local_') &&
        e.dia === evento.dia &&
        e.hora === evento.hora &&
        (e.titulo === evento.titulo || (evento.titulo && e.titulo && evento.titulo.startsWith(e.titulo)))
      );
      if (idxLocal !== -1) {
        const tmpId = this.cachedEvents[idxLocal].id;
        const oldCard = document.getElementById(`ev-${tmpId}`);
        if (oldCard) oldCard.remove();
        if (window.OfflineDB) {
          OfflineDB.deleteEvent(tmpId).catch(() => {});
        }
        this.cachedEvents[idxLocal] = evento;
      } else {
        this.cachedEvents.push(evento);
      }
    }

    this.cachedEvents.sort((a, b) => obtenerTimestampEvento(a) - obtenerTimestampEvento(b));
    renderizarEvento(evento, true);
    actualizarContador();
  },

  /** Cargar historial de eventos desde la API al iniciar */
  cargarDesdeServidor(eventos = []) {
    const hoy = new Date();
    hoy.setHours(0,0,0,0);
    
    this.cachedEvents = [];
    
    // Limpiar tarjetas de eventos existentes para evitar duplicados u obsoletos
    agendaBodyEl.querySelectorAll('.event-card').forEach(c => c.remove());

    const eventosValidos = [];

    eventos.forEach(ev => {
      let diaNumEv = (ev.diaNum !== undefined && ev.diaNum !== null) ? Number(ev.diaNum) : null;
      let mesEv = (ev.mes !== undefined && ev.mes !== null) ? Number(ev.mes) : null;
      let anioEv = (ev.anio !== undefined && ev.anio !== null) ? Number(ev.anio) : null;

      if (ev.dia) {
        const parsed = parsearFechaTexto(ev.dia, ev.createdAt ? new Date(ev.createdAt) : hoy);
        if (parsed) {
          if (!diaNumEv) diaNumEv = parsed.dia;
          if (mesEv === null) mesEv = parsed.mes;
          if (anioEv === null) anioEv = parsed.anio;
        }
      }

      let fechaReal = ev.fechaEvento ? new Date(ev.fechaEvento) : null;
      if (fechaReal && !diaNumEv) {
        mesEv = fechaReal.getMonth();
        anioEv = fechaReal.getFullYear();
        diaNumEv = fechaReal.getDate();
      }

      if (mesEv === null) mesEv = this.currentMonth;
      if (anioEv === null) anioEv = this.currentYear;

      let finDelDia = null;
      if (diaNumEv) {
        finDelDia = new Date(anioEv, mesEv, diaNumEv, 23, 59, 59);
      } else if (fechaReal) {
        finDelDia = fechaReal;
      }

      // Si la fecha ya pasó (ayer o antes), descartar de próximos eventos
      if (finDelDia && finDelDia < hoy) return;

      const evtFormat = {
        id:        ev._id || ev.id,
        titulo:    ev.titulo,
        dia:       ev.dia,
        diaNum:    diaNumEv,
        mes:       mesEv,
        anio:      anioEv,
        hora:      ev.hora,
        autor:     ev.autor || '',
        fuente:    ev.fuente || 'local',
        estado:    ev.estado || 'pendiente',
        notasSeguimiento: ev.notasSeguimiento || '',
        fechaEvento: ev.fechaEvento || (finDelDia ? finDelDia.toISOString() : null),
        createdAt: ev.createdAt,
      };
      
      eventosValidos.push(evtFormat);
    });

    // Ordenar de más cercano/próximo al que tarde más
    eventosValidos.sort((a, b) => obtenerTimestampEvento(a) - obtenerTimestampEvento(b));

    this.cachedEvents = eventosValidos;

    eventosValidos.forEach(evtFormat => {
      renderizarEvento(evtFormat, false);
    });

    this.recalcularMarcadoresCalendario();
    actualizarContador();
  },

  /** Eliminar tarjeta del DOM y DB */
  async eliminarEvento(id) {
    if (!confirm('¿Seguro que deseas eliminar este evento?')) return;

    // Eliminar del IndexedDB local
    if (window.OfflineDB) {
      OfflineDB.deleteEvent(id).catch(() => {});
    }

    // Si es un id temporal (offline), solo limpiar la cola si estaba pendiente
    if (id.startsWith('local_')) {
      // Nada que hacer en el server, solo remover del DOM
    } else if (!window.SyncManager || SyncManager.isOnline()) {
      try {
        await fetch(`/api/events/${id}`, { method: 'DELETE' });
      } catch (e) {
        console.error('Error eliminando evento', e);
        // Encolar para cuando haya red
        if (window.OfflineDB) {
          OfflineDB.addToPendingQueue({ type: 'delete_event', payload: { eventId: id } }).catch(() => {});
        }
      }
    } else {
      // Sin red: encolar
      if (window.OfflineDB) {
        OfflineDB.addToPendingQueue({ type: 'delete_event', payload: { eventId: id } }).catch(() => {});
      }
      if (window.SyncManager) SyncManager.updateUI('offline');
    }

    const card = document.getElementById(`ev-${id}`);
    if (!card) return;

    const diaNum = card.dataset.diaNum;

    card.style.transition = 'opacity 0.2s, transform 0.2s';
    card.style.opacity    = '0';
    card.style.transform  = 'translateX(20px)';
    setTimeout(() => {
      card.remove();
      actualizarContador();

      if (diaNum) {
        const otros = document.querySelector(`.event-card[data-dia-num="${diaNum}"]`);
        if (!otros) {
          const cell = document.getElementById(`cal-day-${diaNum}`);
          const ind  = cell?.querySelector('.event-indicator');
          if (ind) ind.remove();
        }
      }
    }, 220);
  },

  /** Filtrar eventos por día al hacer clic en el calendario */
  filtrarPorDia(diaNum) {
    const cell = document.getElementById(`cal-day-${diaNum}`);
    if (!cell) return;
    
    const isSelected = cell.classList.contains('selected-day');
    
    // Quitar selección a todos
    document.querySelectorAll('.cal-cell').forEach(c => c.classList.remove('selected-day'));
    
    const cards = document.querySelectorAll('.event-card');
    const emptyCont = document.getElementById('emptyEventsContainer');
    const emptyText = document.getElementById('emptyEventsText');
    const btnRegistrar = document.getElementById('btnRegistrarAhora');
    
    if (isSelected) {
      cell.classList.remove('selected-day');
      cards.forEach(c => c.style.display = 'block');
      
      if (cards.length === 0) {
        if (emptyCont) {
          emptyCont.style.display = 'block';
          emptyText.textContent = 'Sin eventos registrados';
          if (btnRegistrar) btnRegistrar.style.display = 'none';
          AgendaModule.selectedDate = null;
        }
      } else {
        if (emptyCont) emptyCont.style.display = 'none';
      }
    } else {
      // Seleccionar este y filtrar
      cell.classList.add('selected-day');
      let visibles = 0;
      cards.forEach(c => {
        const d = parseInt(c.dataset.diaNum, 10);
        const m = parseInt(c.dataset.mes, 10);
        const a = parseInt(c.dataset.anio, 10);
        if (d === diaNum && m === this.currentMonth && a === this.currentYear) {
          c.style.display = 'block';
          visibles++;
        } else {
          c.style.display = 'none';
        }
      });
      
      if (visibles === 0) {
        if (emptyCont) {
          emptyCont.style.display = 'block';
          emptyText.textContent = 'No hay eventos registrados en esta fecha';
          if (btnRegistrar) btnRegistrar.style.display = 'inline-block';
          
          const mesStr = (this.currentMonth + 1).toString().padStart(2, '0');
          const dStr = diaNum.toString().padStart(2, '0');
          AgendaModule.selectedDate = `${this.currentYear}-${mesStr}-${dStr}`;
        }
      } else {
        if (emptyCont) emptyCont.style.display = 'none';
      }
    }
  },

  selectedDate: null,
  _editingEventId: null,

  abrirModalRegistro() {
    this._editingEventId = null;
    const modal = document.getElementById('newEventModal');
    if (!modal) return;

    const titleEl = modal.querySelector('.clean-modal-title');
    if (titleEl) titleEl.textContent = 'Registrar Evento';
    const submitBtn = document.getElementById('newEventSubmit');
    if (submitBtn) submitBtn.textContent = 'GUARDAR';

    document.getElementById('newEventTitle').value = '';
    document.getElementById('newEventTime').value = '';
    document.getElementById('newEventDesc').value = '';
    
    const dateInput = document.getElementById('newEventDate');
    const hoyObj = new Date();
    const hoyStr = `${hoyObj.getFullYear()}-${String(hoyObj.getMonth() + 1).padStart(2, '0')}-${String(hoyObj.getDate()).padStart(2, '0')}`;
    dateInput.min = hoyStr;

    if (this.selectedDate && this.selectedDate >= hoyStr) {
      dateInput.value = this.selectedDate;
    } else {
      dateInput.value = hoyStr;
    }
    
    modal.style.display = 'flex';
  },

  abrirModalEdicion(id) {
    const ev = this.cachedEvents.find(e => String(e.id) === String(id));
    if (!ev) return;
    const modal = document.getElementById('newEventModal');
    if (!modal) return;

    this._editingEventId = id;
    const titleEl = modal.querySelector('.clean-modal-title');
    if (titleEl) titleEl.textContent = 'Editar Evento';
    const submitBtn = document.getElementById('newEventSubmit');
    if (submitBtn) submitBtn.textContent = 'ACTUALIZAR';

    let baseTitulo = ev.titulo || '';
    let descVal = ev.desc || '';
    if (!descVal && baseTitulo.includes(' - ')) {
      const idxDash = baseTitulo.indexOf(' - ');
      descVal = baseTitulo.slice(idxDash + 3).trim();
      baseTitulo = baseTitulo.slice(0, idxDash).trim();
    }

    document.getElementById('newEventTitle').value = baseTitulo;
    document.getElementById('newEventDesc').value = descVal;

    const dateInput = document.getElementById('newEventDate');
    const hoyObj = new Date();
    const hoyStr = `${hoyObj.getFullYear()}-${String(hoyObj.getMonth() + 1).padStart(2, '0')}-${String(hoyObj.getDate()).padStart(2, '0')}`;
    dateInput.min = hoyStr;

    if (ev.anio && ev.mes !== undefined && ev.mes !== null && ev.diaNum) {
      dateInput.value = `${ev.anio}-${String(Number(ev.mes) + 1).padStart(2, '0')}-${String(ev.diaNum).padStart(2, '0')}`;
    } else if (ev.fechaEvento) {
      const d = new Date(ev.fechaEvento);
      if (!isNaN(d.getTime())) {
        dateInput.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      }
    }

    let hora24 = '';
    if (ev.hora) {
      const m = String(ev.hora).match(/(\d{1,2}):(\d{2})\s*(a\.?\s*m\.?|p\.?\s*m\.?)?/i);
      if (m) {
        let hh = parseInt(m[1], 10);
        const mm = m[2];
        const mer = (m[3] || '').toLowerCase();
        if (mer.startsWith('p') && hh < 12) hh += 12;
        if (mer.startsWith('a') && hh === 12) hh = 0;
        hora24 = `${String(hh).padStart(2, '0')}:${mm}`;
      }
    }
    document.getElementById('newEventTime').value = hora24;
    modal.style.display = 'flex';
  },

  cerrarModalRegistro() {
    this._editingEventId = null;
    const modal = document.getElementById('newEventModal');
    if (modal) modal.style.display = 'none';
  },

  async guardarEventoManual() {
    const titulo = document.getElementById('newEventTitle').value.trim();
    const fecha  = document.getElementById('newEventDate').value;
    const hora   = document.getElementById('newEventTime').value;
    const desc   = document.getElementById('newEventDesc').value.trim();

    if (!titulo || !fecha || !hora) {
      alert('Por favor completa el título, fecha y horario.');
      return;
    }

    const diaNum = parseInt(fecha.split('-')[2], 10);
    const mesNum = parseInt(fecha.split('-')[1], 10) - 1; // 0-indexed
    const anioNum = parseInt(fecha.split('-')[0], 10);

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const finDiaSel = new Date(anioNum, mesNum, diaNum, 23, 59, 59);
    if (finDiaSel < hoy) {
      alert('La fecha seleccionada ya ha pasado. Por favor selecciona hoy o una fecha futura.');
      return;
    }

    const autor  = document.getElementById('profileNameDisplay')?.textContent || 'Usuario';
    const MESES_NOMBRES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];

    // Parsear hora para calcular la hora exacta del evento
    let horas = 12;
    let minutos = 0;
    if (hora) {
      const matchH = hora.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
      if (matchH) {
        horas = parseInt(matchH[1], 10);
        minutos = matchH[2] ? parseInt(matchH[2], 10) : 0;
        const mer = matchH[3]?.toLowerCase();
        if (mer === 'pm' && horas < 12) horas += 12;
        if (mer === 'am' && horas === 12) horas = 0;
      }
    }
    const fechaExacta = new Date(anioNum, mesNum, diaNum, horas, minutos, 0);

    const finalTitulo = desc ? `${titulo} - ${desc}` : titulo;
    const diaTexto = `${diaNum} de ${MESES_NOMBRES[mesNum]} de ${anioNum}`;

    // Si estamos editando un evento existente, enviar PATCH /api/events/:id
    if (this._editingEventId) {
      const editId = this._editingEventId;
      const patchPayload = {
        titulo: finalTitulo,
        dia: diaTexto,
        diaNum,
        mes: mesNum,
        anio: anioNum,
        hora,
        desc,
        autor,
        fuente: 'manual',
        fechaEvento: fechaExacta.toISOString(),
      };
      try {
        const res = await fetch(`/api/events/${encodeURIComponent(editId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patchPayload),
        });
        const data = await res.json();
        if (data.ok && data.data) {
          this.actualizarEventoSocket(data.data);
          this.recalcularMarcadoresCalendario();
          this.cerrarModalRegistro();
        } else {
          alert('Error: ' + (data.error || 'No se pudo actualizar el evento'));
        }
      } catch (e) {
        alert('Error actualizando evento: ' + e.message);
      }
      return;
    }

    const evt = {
      titulo,
      dia:    diaTexto,
      diaNum,
      mes:    mesNum,
      anio:   anioNum,
      hora,
      autor,
      fuente: 'manual',
      desc,
      estado: 'pendiente',
      notasSeguimiento: '',
      fechaEvento: fechaExacta.toISOString(),
    };

    // Generar id temporal para optimistic update
    const tmpId = `local_${Date.now()}`;
    const evtLocal = {
      ...evt,
      titulo:    finalTitulo,
      _id:       tmpId,
      id:        tmpId,
      mes:       mesNum,
      anio:      anioNum,
      createdAt: new Date().toISOString(),
      pendingSync: true,
    };

    // 1. Guardar en IndexedDB, caché y renderizar de inmediato (offline-first)
    if (window.OfflineDB) {
      await OfflineDB.saveEvents([evtLocal]).catch(() => {});
    }
    this.cachedEvents.push(evtLocal);
    this.cachedEvents.sort((a, b) => obtenerTimestampEvento(a) - obtenerTimestampEvento(b));
    renderizarEvento(evtLocal, true);
    this.cerrarModalRegistro();

    // 2. Enviar al servidor o encolar si no hay red
    if (!window.SyncManager || SyncManager.isOnline()) {
      try {
        const res  = await fetch('/api/events', {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify(evt),
        });
        const data = await res.json();
        if (data.ok && data.data) {
          const realId = data.data._id;
          const oldCard = document.getElementById(`ev-${tmpId}`);
          const realCard = document.getElementById(`ev-${realId}`);

          if (realCard) {
            // El socket ya insertó la tarjeta real; quitar la temporal para no duplicar
            if (oldCard) oldCard.remove();
            this.cachedEvents = this.cachedEvents.filter(e => String(e.id) !== String(tmpId));
          } else {
            // Reemplazar en DOM y caché
            if (oldCard) {
              oldCard.id = `ev-${realId}`;
              const delBtn = oldCard.querySelector('.event-card-delete');
              if (delBtn) delBtn.setAttribute('onclick', `AgendaModule.eliminarEvento('${realId}')`);
            }
            const idx = this.cachedEvents.findIndex(e => String(e.id) === String(tmpId));
            if (idx !== -1) {
              this.cachedEvents[idx] = { ...this.cachedEvents[idx], ...data.data, id: realId, _id: realId, pendingSync: false };
              renderizarEvento(this.cachedEvents[idx], false);
            }
          }
          actualizarContador();
          // Actualizar IndexedDB
          if (window.OfflineDB) {
            await OfflineDB.deleteEvent(tmpId).catch(() => {});
            await OfflineDB.saveEvents([{ ...data.data, _id: realId }]).catch(() => {});
          }
        } else {
          alert('Error: ' + (data.error || 'No se pudo guardar'));
        }
      } catch (e) {
        // Red caîda a mitad — encolar para cuando haya conexión
        if (window.OfflineDB) {
          await OfflineDB.addToPendingQueue({
            type:  'create_event',
            tmpId,
            payload: evt,
          }).catch(() => {});
        }
        if (window.SyncManager) SyncManager.updateUI('offline');
      }
    } else {
      // Sin red: encolar directamente
      if (window.OfflineDB) {
        await OfflineDB.addToPendingQueue({
          type:  'create_event',
          tmpId,
          payload: evt,
        }).catch(() => {});
      }
      if (window.SyncManager) SyncManager.updateUI('offline');
      console.log('[Agenda] Evento encolado offline:', tmpId);
    }
  },

  currentFilter: 'todos',
  _editingFollowupId: null,

  filtrarEventos(filtro = 'todos') {
    this.currentFilter = filtro;
    document.querySelectorAll('.agenda-filter-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.filter === filtro);
    });
    this.cachedEvents.forEach(ev => {
      const card = document.getElementById(`ev-${ev.id}`);
      if (!card) return;
      const estado = ev.estado || 'pendiente';
      const visible =
        filtro === 'todos' ||
        (filtro === 'pendiente' && estado !== 'completado') ||
        (filtro === 'completado' && estado === 'completado');
      card.style.display = visible ? '' : 'none';
    });
  },

  actualizarEventoSocket(ev) {
    if (!ev) return;
    const evId = ev._id || ev.id;
    const idx = this.cachedEvents.findIndex(e => String(e.id) === String(evId));
    if (idx !== -1) {
      const updated = {
        ...this.cachedEvents[idx],
        estado: ev.estado || this.cachedEvents[idx].estado || 'pendiente',
        notasSeguimiento: ev.notasSeguimiento !== undefined ? ev.notasSeguimiento : (this.cachedEvents[idx].notasSeguimiento || ''),
        titulo: ev.titulo || this.cachedEvents[idx].titulo,
        dia: ev.dia || this.cachedEvents[idx].dia,
        diaNum: ev.diaNum !== undefined ? ev.diaNum : this.cachedEvents[idx].diaNum,
        mes: ev.mes !== undefined ? ev.mes : this.cachedEvents[idx].mes,
        anio: ev.anio !== undefined ? ev.anio : this.cachedEvents[idx].anio,
        hora: ev.hora || this.cachedEvents[idx].hora,
        desc: ev.desc !== undefined ? ev.desc : this.cachedEvents[idx].desc,
        autor: ev.autor !== undefined ? ev.autor : this.cachedEvents[idx].autor,
        fuente: ev.fuente !== undefined ? ev.fuente : this.cachedEvents[idx].fuente,
        fechaEvento: ev.fechaEvento || this.cachedEvents[idx].fechaEvento,
        updatedAt: ev.updatedAt || new Date().toISOString(),
      };
      this.cachedEvents[idx] = updated;
      this.cachedEvents.sort((a, b) => obtenerTimestampEvento(a) - obtenerTimestampEvento(b));
      renderizarEvento(updated, false);
      this.recalcularMarcadoresCalendario();
      if (window.OfflineDB) {
        OfflineDB.saveEvents([{ ...updated, _id: evId }]).catch(() => {});
      }
    }
  },

  abrirModalSeguimiento(id) {
    const ev = this.cachedEvents.find(e => String(e.id) === String(id));
    if (!ev) return;
    this._editingFollowupId = id;
    const modal = document.getElementById('eventFollowupModal');
    if (!modal) return;
    document.getElementById('followupEventTitle').textContent = `${ev.titulo} (${ev.dia} · ${ev.hora})`;
    document.getElementById('followupStatus').value = ev.estado || 'pendiente';
    document.getElementById('followupNotes').value = ev.notasSeguimiento || '';
    modal.style.display = 'flex';
  },

  cerrarModalSeguimiento() {
    this._editingFollowupId = null;
    const modal = document.getElementById('eventFollowupModal');
    if (modal) modal.style.display = 'none';
  },

  async guardarSeguimiento() {
    const id = this._editingFollowupId;
    if (!id) return;
    const editor = document.getElementById('profileNameDisplay')?.textContent?.trim() || 'Usuario';
    const payload = {
      estado: document.getElementById('followupStatus').value,
      notasSeguimiento: document.getElementById('followupNotes').value.trim(),
      autor: editor,
      fuente: 'manual',
    };
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.ok && data.data) {
        this.actualizarEventoSocket(data.data);
        this.cerrarModalSeguimiento();
      } else {
        alert(data.error || 'No se pudo actualizar el evento.');
      }
    } catch (err) {
      alert('Error guardando seguimiento: ' + err.message);
    }
  }
};

window.AgendaModule = AgendaModule;
initCalendarDOM();

/* ════════════════════════════════════════════════════════════════
   HELPER
════════════════════════════════════════════════════════════════ */
function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

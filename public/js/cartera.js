'use strict';

(function () {
  const fmtMoney = new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const TIPO_LABELS = {
    DIARIO: 'Diaria',
    SEMANAL: 'Semanal',
    QUINCENAL: 'Quincenal',
    MENSUAL: 'Mensual',
    OTRO: 'Otro',
  };

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function money(n) {
    return fmtMoney.format(Number(n) || 0);
  }

  const state = {
    cartera: 'SO1',
    userChoseCartera: false,
    tipoPago: 'TODOS',
    estadoAtraso: 'TODOS',
    search: '',
    sortBy: 'diasAtraso',
    sortDir: 'desc',
    page: 1,
    limit: 50,
    items: [],
    selectedItem: null,
  };

  let debounceTimer = null;

  document.addEventListener('DOMContentLoaded', () => {
    const modal = document.getElementById('carteraModal');
    if (!modal) return;

    const btnOpenSidebar = document.getElementById('btnOpenCarteraSidebar');
    const btnOpenHeader = document.getElementById('btnOpenCarteraHeader');
    const btnClose = document.getElementById('btnCloseCartera');
    const btnRefresh = document.getElementById('btnRefreshCartera');

    const btnToggleUpload = document.getElementById('btnToggleCarteraUpload');
    const uploadBar = document.getElementById('carteraUploadBar');
    const btnCancelUpload = document.getElementById('btnCancelCarteraUpload');
    const btnSubmitExcel = document.getElementById('btnSubmitCarteraExcel');
    const fileInput = document.getElementById('carteraExcelFile');
    const targetSelect = document.getElementById('carteraUploadTarget');
    const uploadStatus = document.getElementById('carteraUploadStatus');

    const searchInput = document.getElementById('carteraSearchInput');
    const searchClear = document.getElementById('carteraSearchClear');
    const atrasoFilter = document.getElementById('carteraAtrasoFilter');
    const sortSelect = document.getElementById('carteraSortSelect');

    const tableBody = document.getElementById('carteraTableBody');
    const btnPrev = document.getElementById('btnCarteraPrev');
    const btnNext = document.getElementById('btnCarteraNext');
    const pageInfo = document.getElementById('carteraPageInfo');
    const pageNum = document.getElementById('carteraPageNum');

    const detailDrawer = document.getElementById('carteraDetailDrawer');
    const btnCloseDetail = document.getElementById('btnCloseCarteraDetail');
    const btnSaveTipoPago = document.getElementById('btnSaveTipoPago');
    const btnAgendarSocio = document.getElementById('btnAgendarSocio');
    const btnCompartirChat = document.getElementById('btnCompartirSocioChat');

    function abrirModal() {
      modal.style.display = 'flex';
      // Cerrar sidebar móvil si estaba abierto
      document.querySelector('.app-shell')?.classList.remove('sidebar-open');
      cargarCartera();
    }

    function cerrarModal() {
      modal.style.display = 'none';
    }

    btnOpenSidebar?.addEventListener('click', abrirModal);
    btnOpenHeader?.addEventListener('click', abrirModal);
    btnClose?.addEventListener('click', cerrarModal);
    btnRefresh?.addEventListener('click', () => cargarCartera());

    modal.addEventListener('click', (e) => {
      if (e.target === modal) cerrarModal();
    });

    // Barra de subida Excel
    btnToggleUpload?.addEventListener('click', () => {
      const open = uploadBar.style.display !== 'none';
      uploadBar.style.display = open ? 'none' : 'block';
    });
    btnCancelUpload?.addEventListener('click', () => {
      uploadBar.style.display = 'none';
    });

    function seleccionarTabCarteraUI(c) {
      state.cartera = c;
      document.querySelectorAll('#carteraSourceTabs .cartera-seg-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.cartera === c);
      });
      const badge = document.getElementById('carteraActiveBadge');
      if (badge) badge.textContent = c;
    }

    btnSubmitExcel?.addEventListener('click', async () => {
      const file = fileInput?.files?.[0];
      if (!file) {
        alert('Selecciona primero un archivo Excel (.xlsx o .xls).');
        return;
      }
      btnSubmitExcel.disabled = true;
      btnSubmitExcel.textContent = 'Importando...';
      uploadStatus.textContent = `⏳ Procesando "${file.name}"...`;

      try {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('cartera', targetSelect.value);
        const currentUser = document.getElementById('profileNameDisplay')?.textContent?.trim() || 'Usuario';
        fd.append('usuario', currentUser);

        const res = await fetch('/api/cartera/upload', {
          method: 'POST',
          body: fd,
        });
        const data = await res.json();
        if (data.ok && data.data) {
          const r = data.data;
          uploadStatus.innerHTML = `✅ <strong>Cartera ${escapeHtml(r.cartera)} actualizada:</strong> ${r.importados} créditos cargados (${escapeHtml(r.meta?.fechaCorteTexto || 'Corte actualizado')}).`;
          fileInput.value = '';
          if (r.cartera === 'SO1' || r.cartera === 'SO2') {
            state.userChoseCartera = true;
            seleccionarTabCarteraUI(r.cartera);
          }
          state.page = 1;
          await cargarCartera();
        } else {
          uploadStatus.innerHTML = `❌ Error: ${escapeHtml(data.error || 'No se pudo importar el archivo.')}`;
        }
      } catch (err) {
        uploadStatus.innerHTML = `❌ Error de red: ${escapeHtml(err.message)}`;
      } finally {
        btnSubmitExcel.disabled = false;
        btnSubmitExcel.textContent = 'Subir y Sincronizar';
      }
    });

    // Tabs de Cartera (SO1 / SO2)
    document.querySelectorAll('#carteraSourceTabs .cartera-seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.userChoseCartera = true;
        seleccionarTabCarteraUI(btn.dataset.cartera);
        state.page = 1;
        cargarCartera();
      });
    });

    // Chips de Tipo de Pago
    document.querySelectorAll('#carteraTipoPagoTabs .cartera-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('#carteraTipoPagoTabs .cartera-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        state.tipoPago = chip.dataset.tipo;
        state.page = 1;
        cargarCartera();
      });
    });

    // Búsqueda con debounce
    searchInput?.addEventListener('input', () => {
      const val = searchInput.value.trim();
      searchClear.style.display = val ? 'inline-block' : 'none';
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        state.search = val;
        state.page = 1;
        cargarCartera();
      }, 240);
    });

    searchClear?.addEventListener('click', () => {
      searchInput.value = '';
      searchClear.style.display = 'none';
      state.search = '';
      state.page = 1;
      cargarCartera();
    });

    atrasoFilter?.addEventListener('change', () => {
      state.estadoAtraso = atrasoFilter.value;
      state.page = 1;
      cargarCartera();
    });

    sortSelect?.addEventListener('change', () => {
      const [by, dir] = sortSelect.value.split(':');
      state.sortBy = by;
      state.sortDir = dir;
      state.page = 1;
      cargarCartera();
    });

    btnPrev?.addEventListener('click', () => {
      if (state.page > 1) {
        state.page--;
        cargarCartera();
      }
    });

    btnNext?.addEventListener('click', () => {
      state.page++;
      cargarCartera();
    });

    btnCloseDetail?.addEventListener('click', () => {
      state.selectedItem = null;
      detailDrawer.style.display = 'none';
      tableBody.querySelectorAll('tr.selected-row').forEach(tr => tr.classList.remove('selected-row'));
    });

    // Guardar cambio manual de Tipo de Pago
    btnSaveTipoPago?.addEventListener('click', async () => {
      if (!state.selectedItem) return;
      const nuevoTipo = document.getElementById('detTipoPagoSelect').value;
      btnSaveTipoPago.disabled = true;
      try {
        const res = await fetch(`/api/cartera/${encodeURIComponent(state.selectedItem._id)}/tipo-pago`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tipoPago: nuevoTipo }),
        });
        const data = await res.json();
        if (data.ok && data.data) {
          state.selectedItem = data.data;
          await cargarCartera();
        } else {
          alert(data.error || 'No se pudo actualizar el tipo de pago.');
        }
      } catch (err) {
        alert('Error actualizando: ' + err.message);
      } finally {
        btnSaveTipoPago.disabled = false;
      }
    });

    // Agendar seguimiento en Calendario desde la ficha del socio
    btnAgendarSocio?.addEventListener('click', () => {
      const it = state.selectedItem;
      if (!it) return;
      cerrarModal();
      const newEventModal = document.getElementById('newEventModal');
      if (newEventModal) {
        const hoyISO = new Date().toISOString().slice(0, 10);
        document.getElementById('newEventTitle').value = `Cobranza ${it.cartera}: ${it.nombre}`;
        document.getElementById('newEventDate').value = hoyISO;
        document.getElementById('newEventTime').value = '10:00';
        document.getElementById('newEventDesc').value =
          `Socio ${it.socio} | Préstamo ${it.prestamo} | Atraso: ${it.diasAtraso}d | Exigible: ${money(it.totalPago)} | Tel: ${it.telefono || 'S/N'}`;
        newEventModal.style.display = 'flex';
      }
    });

    // Compartir ficha en el canal de chat activo
    btnCompartirChat?.addEventListener('click', () => {
      const it = state.selectedItem;
      if (!it) return;
      const msgInput = document.getElementById('messageInput');
      if (msgInput) {
        msgInput.value =
          `📊 *[${it.cartera}] ${it.nombre}* (Socio: ${it.socio} | Préstamo: ${it.prestamo}) — ` +
          `Pago: ${TIPO_LABELS[it.tipoPago] || it.tipoPago} | Saldo: ${money(it.saldo)} | ` +
          `Atraso: ${it.diasAtraso} días | Total a pagar: *${money(it.totalPago)}* | Tel: ${it.telefono || 'S/N'}`;
        cerrarModal();
        msgInput.focus();
      }
    });

    async function cargarCartera() {
      tableBody.innerHTML = '<tr><td colspan="14" class="cartera-empty-cell">Consultando base de cartera...</td></tr>';
      try {
        const params = new URLSearchParams({
          cartera: state.cartera,
          tipoPago: state.tipoPago,
          estadoAtraso: state.estadoAtraso,
          search: state.search,
          sortBy: state.sortBy,
          sortDir: state.sortDir,
          page: String(state.page),
          limit: String(state.limit),
        });

        const res = await fetch(`/api/cartera?${params.toString()}`, { credentials: 'same-origin' });
        const data = await res.json();
        if (!data.ok) {
          tableBody.innerHTML = `<tr><td colspan="14" class="cartera-empty-cell">Error: ${escapeHtml(data.error)}</td></tr>`;
          return;
        }

        // Si en la primera apertura SO1 aún está vacía pero SO2 ya tiene créditos, saltar automáticamente a SO2
        if (!state.userChoseCartera && (data.items || []).length === 0 && Array.isArray(data.metas)) {
          const tieneActual = data.metas.some(m => m.cartera === state.cartera && m.totalCreditos > 0);
          const otra = state.cartera === 'SO1' ? 'SO2' : 'SO1';
          const tieneOtra = data.metas.some(m => m.cartera === otra && m.totalCreditos > 0);
          if (!tieneActual && tieneOtra) {
            state.userChoseCartera = true;
            seleccionarTabCarteraUI(otra);
            return cargarCartera();
          }
        }

        state.items = data.items || [];
        renderKPIs(data.stats, data.metas);
        renderTabla(state.items);
        renderPaginacion(data.pagination);
      } catch (err) {
        tableBody.innerHTML = `<tr><td colspan="14" class="cartera-empty-cell">Error de conexión: ${escapeHtml(err.message)}</td></tr>`;
      }
    }

    function renderKPIs(stats = {}, metas = []) {
      const ct = stats.conteoTipos || {};
      ['TODOS', 'DIARIO', 'SEMANAL', 'QUINCENAL', 'MENSUAL'].forEach(k => {
        const el = document.getElementById(`cntTipo${k}`);
        if (el) el.textContent = (ct[k] || 0).toLocaleString('es-MX');
      });

      const corteEl = document.getElementById('carteraCorteInfo');
      if (corteEl) {
        if (!metas || metas.length === 0) {
          corteEl.textContent = 'Sin archivos cargados aún — haz clic en "Importar Excel" para cargar SO1 o SO2.';
        } else {
          const textos = metas.map(m => {
            const fechaUpd = m.updatedAt ? new Date(m.updatedAt).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : '';
            return `${m.cartera}: ${m.fechaCorteTexto || `${m.totalCreditos} créditos`} (act. ${fechaUpd})`;
          });
          corteEl.textContent = textos.join('  ·  ');
        }
      }
    }

    function renderTabla(items) {
      if (!items || items.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="14" class="cartera-empty-cell">No se encontraron créditos con los filtros seleccionados.</td></tr>';
        return;
      }

      tableBody.innerHTML = items.map(it => {
        const soClass = it.cartera === 'SO1' ? 'so1' : 'so2';
        const atrasoClass = it.diasAtraso <= 0 ? 'atraso-ok' : (it.diasAtraso <= 30 ? 'atraso-warn' : 'atraso-crit');
        const isSelected = state.selectedItem && String(state.selectedItem._id) === String(it._id);

        return `
          <tr data-id="${it._id}" class="${isSelected ? 'selected-row' : ''}">
            <td><span class="cartera-badge-so ${soClass}">${escapeHtml(it.cartera)}</span></td>
            <td>${escapeHtml(it.socio)}</td>
            <td><code>${escapeHtml(it.prestamo)}</code></td>
            <td class="cartera-cell-nombre" title="${escapeHtml(it.nombre)}">${escapeHtml(it.nombre)}</td>
            <td class="num"><strong>${money(it.saldo)}</strong></td>
            <td class="num"><span class="atraso-pill ${atrasoClass}">${it.diasAtraso}</span></td>
            <td class="num">${money(it.capitalVencido)}</td>
            <td class="num">${money(it.interes)}</td>
            <td class="num">${money(it.moratorio)}</td>
            <td class="num">${money(it.iva)}</td>
            <td class="num"><strong>${money(it.totalPago)}</strong></td>
            <td>${escapeHtml(it.ultimoAbono)}</td>
            <td class="cartera-cell-dir" title="${escapeHtml(it.direccion)}">${escapeHtml(it.direccion || '—')}</td>
            <td>${escapeHtml(it.telefono || '—')}</td>
          </tr>
        `;
      }).join('');

      tableBody.querySelectorAll('tr[data-id]').forEach(tr => {
        tr.addEventListener('click', () => {
          const found = state.items.find(x => String(x._id) === String(tr.dataset.id));
          if (!found) return;
          tableBody.querySelectorAll('tr.selected-row').forEach(r => r.classList.remove('selected-row'));
          tr.classList.add('selected-row');
          mostrarDetalle(found);
        });
      });
    }

    function mostrarDetalle(it) {
      state.selectedItem = it;
      const badge = document.getElementById('detCarteraBadge');
      badge.textContent = it.cartera;
      badge.className = `cartera-badge-so ${it.cartera === 'SO1' ? 'so1' : 'so2'}`;

      document.getElementById('detNombre').textContent = it.nombre || '(Sin nombre)';
      document.getElementById('detSocioPrestamo').textContent = `Socio: ${it.socio}  ·  Préstamo: ${it.prestamo}`;
      document.getElementById('detSaldo').textContent = money(it.saldo);
      document.getElementById('detTotalPago').textContent = money(it.totalPago);
      document.getElementById('detAtraso').textContent = `${it.diasAtraso} días`;
      document.getElementById('detUltimoAbono').textContent = it.ultimoAbono || '—';
      document.getElementById('detTipoPagoSelect').value = it.tipoPago || 'MENSUAL';

      const rows = [
        ['Fecha otorgamiento', it.fechaOtorgamiento || '—'],
        ['Fecha vencimiento', it.fechaVencimiento || '—'],
        ['Monto original', money(it.monto)],
        ['Amortizaciones (Imp amort)', String(it.numAmortizaciones || 0)],
        ['Vencido', money(it.montoVencido)],
        ['Capital vencido', money(it.capitalVencido)],
        ['Interés normal', money(it.interes)],
        ['Interés moratorio', money(it.moratorio)],
        ['I.V.A.', money(it.iva)],
        ['Teléfono', it.telefono || '—'],
        ['Dirección', it.direccion || '—'],
      ];

      document.getElementById('detBreakdownList').innerHTML = rows
        .map(([k, v]) => `<div class="det-list-item"><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></div>`)
        .join('');

      detailDrawer.style.display = 'flex';
    }

    function renderPaginacion(p = {}) {
      const total = p.total || 0;
      const page = p.page || 1;
      const totalPages = p.totalPages || 1;
      const start = total === 0 ? 0 : (page - 1) * (p.limit || 50) + 1;
      const end = Math.min(total, page * (p.limit || 50));

      pageInfo.textContent = `Mostrando ${start}–${end} de ${total.toLocaleString('es-MX')} créditos`;
      pageNum.textContent = `Página ${page} / ${totalPages}`;
      btnPrev.disabled = page <= 1;
      btnNext.disabled = page >= totalPages;
    }

    // Escuchar actualizaciones en tiempo real si un servidor SO1/SO2 sincroniza un nuevo Excel
    window.CarteraModule = {
      abrir: abrirModal,
      recargarSiAbierto: () => {
        if (modal.style.display !== 'none') {
          cargarCartera();
        }
      },
    };
  });
})();


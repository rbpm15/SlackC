'use strict';

(function () {
  const fmtMoney = new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const CONVENIO_LABELS = {
    DIARIO: 'Diario',
    SEMANAL: 'Semanal',
    QUINCENAL: 'Quincenal',
    MENSUAL: 'Mensual / 30d',
  };

  const DIA_LABELS = {
    LUNES: 'Lunes',
    MARTES: 'Martes',
    MIERCOLES: 'Miércoles',
    JUEVES: 'Jueves',
    VIERNES: 'Viernes',
    SABADO: 'Sábado',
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

  function esPagoDeHoy(it) {
    const atraso = Number(it.diasAtraso) || 0;
    const capVenc = Number(it.capitalVencido) || 0;
    const interes = Number(it.interes) || 0;
    const mora = Number(it.moratorio) || 0;
    return atraso > 1 && atraso < 150 && capVenc > 0 && interes > 0 && mora === 0;
  }

  const state = {
    cartera: 'SO1',
    userChoseCartera: false,
    convenio: 'TODOS',
    diaSemana: 'TODOS',
    estadoAtraso: 'TODOS',
    search: '',
    sortBy: 'diasAtraso',
    sortDir: 'desc',
    items: [],
    selectedItem: null,
    editingDiaSemana: 'LUNES',
    editingColorFila: '',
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

    const weekdaysBar = document.getElementById('carteraWeekdaysBar');
    const searchInput = document.getElementById('carteraSearchInput');
    const searchClear = document.getElementById('carteraSearchClear');
    const atrasoSelect = document.getElementById('carteraAtrasoSelect');
    const sortSelect = document.getElementById('carteraSortSelect');

    const tableBody = document.getElementById('carteraTableBody');
    const pageInfo = document.getElementById('carteraPageInfo');

    const detailDrawer = document.getElementById('carteraDetailDrawer');
    const btnCloseDetail = document.getElementById('btnCloseCarteraDetail');
    const detConvenioSelect = document.getElementById('detConvenioSelect');
    const detConvenioDiasWrap = document.getElementById('detConvenioDiasWrap');
    const detPromocionCheck = document.getElementById('detPromocionCheck');
    const detSeguimientoCheck = document.getElementById('detSeguimientoCheck');
    const detSeguimientoBox = document.getElementById('detSeguimientoBox');
    const detConvenioCard = document.getElementById('detConvenioCard');
    const detNotasSeguimiento = document.getElementById('detNotasSeguimiento');
    const detNotasHistorial = document.getElementById('detNotasHistorial');
    const btnSaveNotasSeguimiento = document.getElementById('btnSaveNotasSeguimiento');
    const btnSalirSeguimiento = document.getElementById('btnSalirSeguimiento');
    const detSeguimientoFeedback = document.getElementById('detSeguimientoFeedback');
    const detEstadoCuentaFile = document.getElementById('detEstadoCuentaFile');
    const btnUploadEstadoCuenta = document.getElementById('btnUploadEstadoCuenta');
    const detEstadoCuentaPreview = document.getElementById('detEstadoCuentaPreview');
    const btnOpenScanModal = document.getElementById('btnOpenScanModal');
    const scanModal = document.getElementById('carteraScanModal');
    const btnCloseScanModal = document.getElementById('btnCloseScanModal');
    const scanDeviceSelect = document.getElementById('scanDeviceSelect');
    const btnRefreshScanners = document.getElementById('btnRefreshScanners');
    const scanDpiSelect = document.getElementById('scanDpiSelect');
    const scanModeSelect = document.getElementById('scanModeSelect');
    const scanFileName = document.getElementById('scanFileName');
    const scanBridgeHelp = document.getElementById('scanBridgeHelp');
    const btnStartPrinterScan = document.getElementById('btnStartPrinterScan');
    const scanCamFileName = document.getElementById('scanCamFileName');
    const scanCameraVideo = document.getElementById('scanCameraVideo');
    const btnCaptureCamera = document.getElementById('btnCaptureCamera');
    const scanPreviewWrap = document.getElementById('scanPreviewWrap');
    const scanPreviewImg = document.getElementById('scanPreviewImg');
    const btnDiscardScan = document.getElementById('btnDiscardScan');
    const btnSaveScannedDoc = document.getElementById('btnSaveScannedDoc');
    const scanStatusMsg = document.getElementById('scanStatusMsg');
    const btnSaveConvenio = document.getElementById('btnSaveConvenio');
    const detConvenioFeedback = document.getElementById('detConvenioFeedback');
    const btnAgendarSocio = document.getElementById('btnAgendarSocio');
    const btnCompartirChat = document.getElementById('btnCompartirSocioChat');

    function abrirModal() {
      modal.style.display = 'flex';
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

    function actualizarIndicadoresSortUI() {
      // Sincronizar flechas en los títulos <th> de la tabla
      document.querySelectorAll('#carteraMainTable thead th.sortable').forEach(th => {
        const col = th.dataset.sort;
        const arrow = th.querySelector('.sort-arrow');
        if (col === state.sortBy) {
          th.classList.add('active-sort');
          if (arrow) arrow.textContent = state.sortDir === 'asc' ? '▲' : '▼';
        } else {
          th.classList.remove('active-sort');
          if (arrow) arrow.textContent = '';
        }
      });

      // Sincronizar el select rápido si existe esa combinación
      if (sortSelect) {
        const val = `${state.sortBy}:${state.sortDir}`;
        const hasOption = Array.from(sortSelect.options).some(o => o.value === val);
        if (hasOption) sortSelect.value = val;
      }
    }

    // Ordenar haciendo clic en cualquier título de columna de la tabla
    document.querySelectorAll('#carteraMainTable thead th.sortable').forEach(th => {
      th.addEventListener('click', () => {
        const col = th.dataset.sort;
        const defaultDir = th.dataset.defaultDir || 'asc';
        if (state.sortBy === col) {
          state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        } else {
          state.sortBy = col;
          state.sortDir = defaultDir;
        }
        actualizarIndicadoresSortUI();
        cargarCartera();
      });
    });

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
        cargarCartera();
      });
    });

    // Chips de Listas por Convenio
    document.querySelectorAll('#carteraConvenioTabs .cartera-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('#carteraConvenioTabs .cartera-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        state.convenio = chip.dataset.conv;
        if (state.convenio === 'SEMANAL') {
          weekdaysBar.style.display = 'flex';
        } else {
          weekdaysBar.style.display = 'none';
          state.diaSemana = 'TODOS';
          document.querySelectorAll('#carteraWeekdaysBar .cartera-day-chip').forEach(d => {
            d.classList.toggle('active', d.dataset.dia === 'TODOS');
          });
        }
        if (detSeguimientoBox) {
          detSeguimientoBox.style.display = state.convenio === 'SEGUIMIENTO' && state.selectedItem ? 'flex' : 'none';
        }
        if (detConvenioCard) {
          detConvenioCard.style.display = state.convenio === 'SEGUIMIENTO' ? 'none' : 'flex';
        }
        const badgeEl = document.getElementById('detCarteraBadge');
        if (badgeEl) {
          badgeEl.style.display = state.convenio === 'SEGUIMIENTO' ? 'none' : 'inline-block';
        }
        cargarCartera();
      });
    });

    // Sub-chips de Día Semanal (Lunes a Sábado)
    document.querySelectorAll('#carteraWeekdaysBar .cartera-day-chip').forEach(dChip => {
      dChip.addEventListener('click', () => {
        document.querySelectorAll('#carteraWeekdaysBar .cartera-day-chip').forEach(d => d.classList.remove('active'));
        dChip.classList.add('active');
        state.diaSemana = dChip.dataset.dia;
        cargarCartera();
      });
    });

    // Lista desplegable de Días de Atraso (Todos, <= 7, >= 15, >= 30)
    atrasoSelect?.addEventListener('change', () => {
      state.estadoAtraso = atrasoSelect.value;
      cargarCartera();
    });

    // Búsqueda con debounce
    searchInput?.addEventListener('input', () => {
      const val = searchInput.value.trim();
      searchClear.style.display = val ? 'inline-block' : 'none';
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        state.search = val;
        cargarCartera();
      }, 220);
    });

    searchClear?.addEventListener('click', () => {
      searchInput.value = '';
      searchClear.style.display = 'none';
      state.search = '';
      cargarCartera();
    });

    sortSelect?.addEventListener('change', () => {
      const [by, dir] = sortSelect.value.split(':');
      state.sortBy = by;
      state.sortDir = dir;
      actualizarIndicadoresSortUI();
      cargarCartera();
    });

    btnCloseDetail?.addEventListener('click', () => {
      state.selectedItem = null;
      detailDrawer.style.display = 'none';
      tableBody.querySelectorAll('tr.selected-row').forEach(tr => tr.classList.remove('selected-row'));
    });

    // Controles del panel lateral: Lista por Convenio + Día de la semana
    detConvenioSelect?.addEventListener('change', () => {
      const val = detConvenioSelect.value;
      detConvenioDiasWrap.style.display = val === 'SEMANAL' ? 'block' : 'none';
      if (detConvenioFeedback) detConvenioFeedback.textContent = '';
    });

    document.querySelectorAll('#detConvenioDiasGrid .det-dia-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#detConvenioDiasGrid .det-dia-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.editingDiaSemana = btn.dataset.dia;
        if (detConvenioFeedback) detConvenioFeedback.textContent = '';
      });
    });

    // Guardar al instante también al marcar/desmarcar Crédito Promoción
    detPromocionCheck?.addEventListener('change', () => {
      if (detConvenioFeedback) detConvenioFeedback.textContent = '';
    });

    detSeguimientoCheck?.addEventListener('change', () => {
      if (detConvenioFeedback) detConvenioFeedback.textContent = '';
    });

    btnSaveNotasSeguimiento?.addEventListener('click', async () => {
      if (!state.selectedItem) return;
      const texto = detNotasSeguimiento ? detNotasSeguimiento.value.trim() : '';
      if (!texto) {
        if (detSeguimientoFeedback) detSeguimientoFeedback.textContent = 'Escribe una nota primero.';
        return;
      }
      const usuario = document.getElementById('profileNameDisplay')?.textContent?.trim() || '';
      btnSaveNotasSeguimiento.disabled = true;
      try {
        const res = await fetch(`/api/cartera/${encodeURIComponent(state.selectedItem._id)}/notas`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texto, usuario }),
        });
        const data = await res.json();
        if (data.ok && data.data) {
          state.selectedItem = data.data;
          if (detNotasSeguimiento) detNotasSeguimiento.value = '';
          renderNotasHistorial(data.data);
          if (detSeguimientoFeedback) detSeguimientoFeedback.textContent = '✓ Nota agregada al historial';
          await cargarCartera();
        } else {
          alert(data.error || 'No se pudo guardar la nota.');
        }
      } catch (err) {
        alert('Error guardando nota: ' + err.message);
      } finally {
        btnSaveNotasSeguimiento.disabled = false;
      }
    });

    btnSalirSeguimiento?.addEventListener('click', async () => {
      if (!state.selectedItem) return;
      btnSalirSeguimiento.disabled = true;
      try {
        const res = await fetch(`/api/cartera/${encodeURIComponent(state.selectedItem._id)}/convenio`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ seguimientoCobranza: false }),
        });
        const data = await res.json();
        if (data.ok) {
          state.selectedItem = null;
          if (detailDrawer) detailDrawer.style.display = 'none';
          await cargarCartera();
        } else {
          alert(data.error || 'No se pudo quitar de Seguimiento Cobranza.');
        }
      } catch (err) {
        alert('Error al salir de Seguimiento Cobranza: ' + err.message);
      } finally {
        btnSalirSeguimiento.disabled = false;
      }
    });

    btnUploadEstadoCuenta?.addEventListener('click', () => {
      if (!state.selectedItem) return;
      detEstadoCuentaFile?.click();
    });

    detEstadoCuentaFile?.addEventListener('change', async () => {
      const file = detEstadoCuentaFile.files?.[0];
      if (!file || !state.selectedItem) return;
      const fd = new FormData();
      fd.append('archivo', file);
      if (btnUploadEstadoCuenta) {
        btnUploadEstadoCuenta.disabled = true;
        btnUploadEstadoCuenta.textContent = 'Subiendo...';
      }
      try {
        const res = await fetch(`/api/cartera/${encodeURIComponent(state.selectedItem._id)}/estado-cuenta`, {
          method: 'POST',
          body: fd,
        });
        const data = await res.json();
        if (data.ok && data.data) {
          state.selectedItem = data.data;
          if (detSeguimientoCheck) detSeguimientoCheck.checked = true;
          if (detSeguimientoBox) detSeguimientoBox.style.display = state.convenio === 'SEGUIMIENTO' ? 'flex' : 'none';
          renderEstadoCuentaPreview(data.data);
          if (detSeguimientoFeedback) detSeguimientoFeedback.textContent = '✓ Estado de cuenta adjuntado';
          await cargarCartera();
        } else {
          alert(data.error || 'No se pudo adjuntar el estado de cuenta.');
        }
      } catch (err) {
        alert('Error adjuntando estado de cuenta: ' + err.message);
      } finally {
        detEstadoCuentaFile.value = '';
        if (btnUploadEstadoCuenta) {
          btnUploadEstadoCuenta.disabled = false;
          btnUploadEstadoCuenta.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path></svg> Adjuntar`;
        }
      }
    });

    // ── Escáner de Impresora y Cámara para Seguimiento Cobranza ────
    let scanStream = null;
    let scannedBlob = null;
    let scannedFilename = 'Documento_Escaneado.png';
    let scannedPreviewUrl = '';

    function stopScanCamera() {
      if (scanStream) {
        scanStream.getTracks().forEach(t => t.stop());
        scanStream = null;
      }
      if (scanCameraVideo) scanCameraVideo.srcObject = null;
    }

    function resetScanPreview() {
      scannedBlob = null;
      if (scannedPreviewUrl) {
        URL.revokeObjectURL(scannedPreviewUrl);
        scannedPreviewUrl = '';
      }
      if (scanPreviewWrap) scanPreviewWrap.style.display = 'none';
      if (scanPreviewImg) scanPreviewImg.src = '';
    }

    async function cargarEscaneresDisponibles(forceRefresh = false) {
      if (!scanDeviceSelect) return;
      scanDeviceSelect.innerHTML = '<option value="">Buscando escáneres en red (192.168.0.120-254)...</option>';
      if (scanStatusMsg) scanStatusMsg.textContent = '';
      const devices = [];
      const seenIds = new Set();

      // 1) Intentar puente local Windows (http://127.0.0.1:17420)
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 1200);
        const rLocal = await fetch('http://127.0.0.1:17420/scanners', { signal: ctrl.signal });
        clearTimeout(t);
        const dLocal = await rLocal.json();
        if (dLocal.ok && Array.isArray(dLocal.devices)) {
          dLocal.devices.forEach(dev => {
            if (!seenIds.has(dev.id)) {
              seenIds.add(dev.id);
              devices.push({ id: dev.id, name: `${dev.name} (PC Local Windows)`, source: 'windows-wia' });
            }
          });
        }
      } catch {
        // Puente local no activo en esta PC
      }

      // 2) Escáneres conectados al servidor + autodetección eSCL 192.168.0.120-254
      try {
        const rSrv = await fetch(`/api/cartera/scanner/devices${forceRefresh ? '?refresh=1' : ''}`);
        const dSrv = await rSrv.json();
        if (dSrv.ok && Array.isArray(dSrv.devices)) {
          dSrv.devices.forEach(dev => {
            if (!seenIds.has(dev.id)) {
              seenIds.add(dev.id);
              devices.push({
                id: dev.id,
                name: dev.source === 'escl-ip' ? dev.name : `${dev.name} (Servidor)`,
                source: dev.source || 'server',
              });
            }
          });
        }
      } catch {
        // Ignorar
      }

      if (devices.length === 0) {
        scanDeviceSelect.innerHTML = '<option value="">— No se detectaron escáneres —</option>';
        if (scanBridgeHelp) scanBridgeHelp.style.display = 'flex';
      } else {
        if (scanBridgeHelp) scanBridgeHelp.style.display = (devices.some(d => d.source === 'windows-wia' || d.source === 'escl-ip')) ? 'none' : 'flex';
        scanDeviceSelect.innerHTML = devices
          .map(d => `<option value="${escapeHtml(d.id)}" data-source="${escapeHtml(d.source)}">${escapeHtml(d.name)}</option>`)
          .join('');
      }
    }

    async function startScanCamera() {
      stopScanCamera();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (scanStatusMsg) scanStatusMsg.textContent = 'Tu navegador no permite acceso a la cámara.';
        return;
      }
      try {
        scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (scanCameraVideo) scanCameraVideo.srcObject = scanStream;
        if (scanStatusMsg) scanStatusMsg.textContent = '';
      } catch (err) {
        if (scanStatusMsg) scanStatusMsg.textContent = 'No se pudo abrir la cámara: ' + err.message;
      }
    }

    function openScanModal() {
      if (!state.selectedItem || !scanModal) return;
      resetScanPreview();
      const baseName = `Estado_Cuenta_${String(state.selectedItem.socio || 'socio').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      if (scanFileName) scanFileName.value = baseName;
      if (scanCamFileName) scanCamFileName.value = baseName;
      if (scanStatusMsg) scanStatusMsg.textContent = '';
      scanModal.style.display = 'flex';
      document.querySelectorAll('.cartera-scan-tab').forEach(t => t.classList.toggle('active', t.dataset.scanTab === 'printer'));
      document.getElementById('scanTabPrinter').style.display = 'flex';
      document.getElementById('scanTabCamera').style.display = 'none';
      cargarEscaneresDisponibles();
    }

    function closeScanModal() {
      stopScanCamera();
      resetScanPreview();
      if (scanModal) scanModal.style.display = 'none';
    }

    btnOpenScanModal?.addEventListener('click', openScanModal);
    btnCloseScanModal?.addEventListener('click', closeScanModal);
    btnRefreshScanners?.addEventListener('click', () => cargarEscaneresDisponibles(true));

    document.querySelectorAll('.cartera-scan-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.scanTab;
        document.querySelectorAll('.cartera-scan-tab').forEach(t => t.classList.toggle('active', t === tab));
        resetScanPreview();
        if (target === 'camera') {
          document.getElementById('scanTabPrinter').style.display = 'none';
          document.getElementById('scanTabCamera').style.display = 'flex';
          startScanCamera();
        } else {
          stopScanCamera();
          document.getElementById('scanTabPrinter').style.display = 'flex';
          document.getElementById('scanTabCamera').style.display = 'none';
        }
      });
    });

    btnStartPrinterScan?.addEventListener('click', async () => {
      if (!state.selectedItem) return;
      const selOpt = scanDeviceSelect?.selectedOptions?.[0];
      const deviceId = scanDeviceSelect?.value || '';
      const source = selOpt?.dataset?.source || '';
      if (!deviceId) {
        if (scanStatusMsg) scanStatusMsg.textContent = 'No hay escáner seleccionado. Conecta tu impresora o usa la pestaña Cámara.';
        return;
      }

      const dpi = Number(scanDpiSelect?.value || 200);
      const mode = scanModeSelect?.value || 'Color';
      const nombreBase = (scanFileName?.value || 'Escaneo').trim().replace(/[^a-zA-Z0-9._-]/g, '_');

      btnStartPrinterScan.disabled = true;
      btnStartPrinterScan.textContent = 'Escaneando...';
      if (scanStatusMsg) scanStatusMsg.textContent = 'Capturando documento desde el escáner...';

      try {
        if (source === 'windows-wia') {
          const r = await fetch('http://127.0.0.1:17420/scan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ deviceId, dpi, mode }),
          });
          if (!r.ok) {
            const errJson = await r.json().catch(() => ({}));
            throw new Error(errJson.error || 'Error en el conector de escáner Windows.');
          }
          const blob = await r.blob();
          resetScanPreview();
          scannedBlob = blob;
          scannedFilename = `${nombreBase}.png`;
          scannedPreviewUrl = URL.createObjectURL(blob);
          if (scanPreviewImg) scanPreviewImg.src = scannedPreviewUrl;
          if (scanPreviewWrap) scanPreviewWrap.style.display = 'flex';
          if (scanStatusMsg) scanStatusMsg.textContent = '✓ Documento escaneado. Revisa la vista previa y presiona Guardar.';
        } else {
          const printerIp = source === 'escl-ip' ? deviceId.replace(/^escl::/, '') : '';
          const r = await fetch(`/api/cartera/${encodeURIComponent(state.selectedItem._id)}/escanear`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ deviceId, printerIp, dpi, mode, nombreArchivo: nombreBase }),
          });
          const data = await r.json();
          if (!data.ok || !data.data) throw new Error(data.error || 'No se pudo escanear.');
          state.selectedItem = data.data;
          renderEstadoCuentaPreview(data.data);
          if (detSeguimientoFeedback) detSeguimientoFeedback.textContent = '✓ Documento escaneado y guardado';
          closeScanModal();
          await cargarCartera();
        }
      } catch (err) {
        if (scanStatusMsg) scanStatusMsg.textContent = 'Error: ' + err.message;
      } finally {
        btnStartPrinterScan.disabled = false;
        btnStartPrinterScan.textContent = 'Capturar desde Escáner';
      }
    });

    btnCaptureCamera?.addEventListener('click', () => {
      if (!scanCameraVideo || !scanCameraVideo.videoWidth) {
        if (scanStatusMsg) scanStatusMsg.textContent = 'Espera a que la cámara muestre imagen.';
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = scanCameraVideo.videoWidth;
      canvas.height = scanCameraVideo.videoHeight;
      canvas.getContext('2d').drawImage(scanCameraVideo, 0, 0);
      canvas.toBlob((blob) => {
        if (!blob) return;
        resetScanPreview();
        const nombreBase = (scanCamFileName?.value || 'Documento_Camara').trim().replace(/[^a-zA-Z0-9._-]/g, '_');
        scannedBlob = blob;
        scannedFilename = `${nombreBase}.png`;
        scannedPreviewUrl = URL.createObjectURL(blob);
        if (scanPreviewImg) scanPreviewImg.src = scannedPreviewUrl;
        if (scanPreviewWrap) scanPreviewWrap.style.display = 'flex';
        if (scanStatusMsg) scanStatusMsg.textContent = '✓ Foto capturada. Presiona Guardar en Seguimiento.';
      }, 'image/png');
    });

    btnDiscardScan?.addEventListener('click', () => {
      resetScanPreview();
      if (scanStatusMsg) scanStatusMsg.textContent = '';
    });

    btnSaveScannedDoc?.addEventListener('click', async () => {
      if (!state.selectedItem || !scannedBlob) return;
      btnSaveScannedDoc.disabled = true;
      btnSaveScannedDoc.textContent = 'Guardando...';
      try {
        const fd = new FormData();
        fd.append('archivo', scannedBlob, scannedFilename);
        const res = await fetch(`/api/cartera/${encodeURIComponent(state.selectedItem._id)}/estado-cuenta`, {
          method: 'POST',
          body: fd,
        });
        const data = await res.json();
        if (data.ok && data.data) {
          state.selectedItem = data.data;
          renderEstadoCuentaPreview(data.data);
          if (detSeguimientoFeedback) detSeguimientoFeedback.textContent = '✓ Documento escaneado guardado';
          closeScanModal();
          await cargarCartera();
        } else {
          if (scanStatusMsg) scanStatusMsg.textContent = data.error || 'No se pudo guardar el documento.';
        }
      } catch (err) {
        if (scanStatusMsg) scanStatusMsg.textContent = 'Error guardando: ' + err.message;
      } finally {
        btnSaveScannedDoc.disabled = false;
        btnSaveScannedDoc.textContent = 'Guardar en Seguimiento';
      }
    });

    // Subrayar fila con color (aplica al instante al elegir un color)
    document.querySelectorAll('#detColorPalette .det-color-swatch').forEach(sw => {
      sw.addEventListener('click', async () => {
        document.querySelectorAll('#detColorPalette .det-color-swatch').forEach(s => s.classList.remove('active'));
        sw.classList.add('active');
        state.editingColorFila = sw.dataset.color || '';
        if (!state.selectedItem) return;
        try {
          const res = await fetch(`/api/cartera/${encodeURIComponent(state.selectedItem._id)}/convenio`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ colorFila: state.editingColorFila }),
          });
          const data = await res.json();
          if (data.ok && data.data) {
            state.selectedItem = data.data;
            const idx = state.items.findIndex(x => String(x._id) === String(data.data._id));
            if (idx !== -1) state.items[idx] = data.data;
            renderTabla(state.items);
            if (detConvenioFeedback) {
              detConvenioFeedback.textContent = state.editingColorFila
                ? `✓ Fila subrayada en ${state.editingColorFila}`
                : '✓ Subrayado manual quitado';
            }
          }
        } catch (err) {
          console.error('Error guardando color de fila:', err);
        }
      });
    });

    btnSaveConvenio?.addEventListener('click', async () => {
      if (!state.selectedItem) return;
      const convenioTipo = detConvenioSelect.value;
      const convenioDia = convenioTipo === 'SEMANAL' ? state.editingDiaSemana : '';
      const creditoPromocion = Boolean(detPromocionCheck?.checked);
      const colorFila = state.editingColorFila || '';
      const seguimientoCobranza = Boolean(detSeguimientoCheck?.checked);
      btnSaveConvenio.disabled = true;
      try {
        const res = await fetch(`/api/cartera/${encodeURIComponent(state.selectedItem._id)}/convenio`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            convenioTipo,
            convenioDia,
            creditoPromocion,
            colorFila,
            seguimientoCobranza,
          }),
        });
        const data = await res.json();
        if (data.ok && data.data) {
          state.selectedItem = data.data;
          if (detConvenioFeedback) {
            const partes = [];
            if (convenioTipo) {
              partes.push(`Convenio: ${CONVENIO_LABELS[convenioTipo]}${convenioDia ? ' · ' + DIA_LABELS[convenioDia] : ''}`);
            }
            if (creditoPromocion) {
              partes.push('Crédito Promoción');
            }
            if (seguimientoCobranza) {
              partes.push('Seguimiento Cobranza');
            }
            detConvenioFeedback.textContent = partes.length > 0
              ? `✓ Guardado (${partes.join(' + ')})`
              : '✓ Asignaciones removidas';
          }
          await cargarCartera();
        } else {
          alert(data.error || 'No se pudo guardar la asignación.');
        }
      } catch (err) {
        alert('Error guardando asignación: ' + err.message);
      } finally {
        btnSaveConvenio.disabled = false;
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
        const convTxt = it.convenioTipo
          ? ` | Convenio: ${CONVENIO_LABELS[it.convenioTipo]}${it.convenioDia ? ' (' + DIA_LABELS[it.convenioDia] + ')' : ''}`
          : '';
        msgInput.value =
          `📊 *[${it.cartera}] ${it.nombre}* (Socio: ${it.socio} | Préstamo: ${it.prestamo})${convTxt} — ` +
          `Saldo: ${money(it.saldo)} | Atraso: ${it.diasAtraso} días | Total a pagar: *${money(it.totalPago)}* | Tel: ${it.telefono || 'S/N'}`;
        cerrarModal();
        msgInput.focus();
      }
    });

    async function cargarCartera() {
      tableBody.innerHTML = '<tr><td colspan="14" class="cartera-empty-cell">Consultando base de cartera...</td></tr>';
      try {
        const params = new URLSearchParams({
          cartera: state.cartera,
          convenio: state.convenio,
          diaSemana: state.diaSemana,
          estadoAtraso: state.estadoAtraso,
          search: state.search,
          sortBy: state.sortBy,
          sortDir: state.sortDir,
        });

        const res = await fetch(`/api/cartera?${params.toString()}`, { credentials: 'same-origin' });
        const data = await res.json();
        if (!data.ok) {
          tableBody.innerHTML = `<tr><td colspan="14" class="cartera-empty-cell">Error: ${escapeHtml(data.error)}</td></tr>`;
          return;
        }

        // Si en la primera apertura SO1 está vacía pero SO2 ya tiene datos, saltar a SO2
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
        renderContadores(data.stats, data.metas);
        renderTabla(state.items);
        pageInfo.textContent = `Mostrando ${state.items.length.toLocaleString('es-MX')} créditos`;
      } catch (err) {
        tableBody.innerHTML = `<tr><td colspan="14" class="cartera-empty-cell">Error de conexión: ${escapeHtml(err.message)}</td></tr>`;
      }
    }

    function renderContadores(stats = {}, metas = []) {
      const cc = stats.conteoConvenios || {};
      ['TODOS', 'DIARIO', 'SEMANAL', 'QUINCENAL', 'MENSUAL', 'PROMOCION', 'PAGOS_HOY', 'SEGUIMIENTO'].forEach(k => {
        const el = document.getElementById(`cntConv${k}`);
        if (el) el.textContent = (cc[k] || 0).toLocaleString('es-MX');
      });

      const cd = stats.conteoDiasSemanal || {};
      ['TODOS', 'LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'].forEach(d => {
        const el = document.getElementById(`cntDia${d}`);
        if (el) el.textContent = (cd[d] || 0).toLocaleString('es-MX');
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
        const atrasoClass = it.diasAtraso <= 0 ? 'atraso-ok' : (it.diasAtraso <= 29 ? 'atraso-warn' : 'atraso-crit');
        const isSelected = state.selectedItem && String(state.selectedItem._id) === String(it._id);
        const convTag = it.convenioTipo
          ? `<span class="conv-inline-tag">${escapeHtml(CONVENIO_LABELS[it.convenioTipo] || it.convenioTipo)}${it.convenioDia ? ' · ' + escapeHtml(DIA_LABELS[it.convenioDia] || it.convenioDia) : ''}</span>`
          : '';
        const promoTag = it.creditoPromocion
          ? `<span class="conv-inline-tag">Créd. Promoción</span>`
          : '';
        const tieneEstado =
          (Array.isArray(it.historialEstadosCuenta) && it.historialEstadosCuenta.length > 0) ||
          Boolean(it.estadoCuenta && it.estadoCuenta.url);
        const tieneNotas =
          (Array.isArray(it.historialNotas) && it.historialNotas.length > 0) ||
          Boolean(it.notasSeguimiento);
        const segTag = it.seguimientoCobranza
          ? `<span class="conv-inline-tag">Seg. Cobranza${tieneNotas ? ' 📝' : ''}${tieneEstado ? ' 📎' : ''}</span>`
          : '';
        const autoPagoHoy = esPagoDeHoy(it);
        const rowHighlightClass = it.colorFila
          ? `row-hl-${escapeHtml(it.colorFila)}`
          : (autoPagoHoy ? 'row-hl-pagos-hoy' : '');

        return `
          <tr data-id="${it._id}" class="${[rowHighlightClass, isSelected ? 'selected-row' : ''].filter(Boolean).join(' ')}">
            <td><span class="cartera-badge-so ${soClass}">${escapeHtml(it.cartera)}</span></td>
            <td>${escapeHtml(it.socio)}</td>
            <td><code>${escapeHtml(it.prestamo)}</code></td>
            <td class="cartera-cell-nombre" title="${escapeHtml(it.nombre)}">${escapeHtml(it.nombre)}${convTag}${promoTag}${segTag}</td>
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

    function formatFechaHora(val) {
      if (!val) return '';
      const d = new Date(val);
      if (isNaN(d.getTime())) return '';
      return d.toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
    }

    function renderNotasHistorial(it) {
      if (!detNotasHistorial) return;
      let notas = Array.isArray(it && it.historialNotas) ? [...it.historialNotas] : [];
      if (notas.length === 0 && it && it.notasSeguimiento) {
        notas = [{ texto: it.notasSeguimiento, fecha: it.updatedAt || null, usuario: '' }];
      }
      if (notas.length === 0) {
        detNotasHistorial.innerHTML = '<div class="det-history-empty">Sin notas registradas aún.</div>';
        return;
      }
      detNotasHistorial.innerHTML = notas.map(n => {
        const fechaTxt = formatFechaHora(n.fecha);
        const metaParts = [fechaTxt, n.usuario].filter(Boolean).join(' · ');
        const editadoTxt = n.fechaEdicion
          ? `Editado: ${formatFechaHora(n.fechaEdicion)}${n.editadoPor ? ' · ' + n.editadoPor : ''}`
          : '';
        const notaKey = n._id ? String(n._id) : 'legacy';
        const svgEdit = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>';
        const svgDel = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
        return `
          <div class="det-note-card" data-nota-id="${escapeHtml(notaKey)}">
            <div class="det-note-meta">
              <span>${escapeHtml(metaParts || 'Sin fecha')}</span>
              <span class="det-note-actions">
                <button type="button" class="det-note-edit-btn" data-edit-nota="${escapeHtml(notaKey)}" title="Editar nota">${svgEdit}</button>
                ${n._id ? `<button type="button" class="det-file-del-btn" data-del-nota="${escapeHtml(n._id)}" title="Eliminar nota">${svgDel}</button>` : ''}
              </span>
            </div>
            <div class="det-note-text">${escapeHtml(n.texto || '')}</div>
            ${editadoTxt ? `<div class="det-note-edited">${escapeHtml(editadoTxt)}</div>` : ''}
          </div>
        `;
      }).join('');

      detNotasHistorial.querySelectorAll('[data-edit-nota]').forEach(btn => {
        btn.addEventListener('click', () => {
          const notaId = btn.dataset.editNota;
          const card = btn.closest('.det-note-card');
          if (!card || card.querySelector('.det-note-edit-box')) return;
          const notaObj = notaId === 'legacy'
            ? notas[0]
            : notas.find(x => String(x._id) === String(notaId));
          const textoActual = notaObj ? notaObj.texto : '';
          const textDiv = card.querySelector('.det-note-text');
          if (textDiv) textDiv.style.display = 'none';

          const editBox = document.createElement('div');
          editBox.className = 'det-note-edit-box';
          editBox.innerHTML = `
            <textarea class="det-notas-input" rows="2">${escapeHtml(textoActual)}</textarea>
            <div class="det-note-edit-btns">
              <button type="button" class="cartera-btn-secondary" data-cancel-edit>Cancelar</button>
              <button type="button" class="cartera-btn-primary" data-save-edit>Guardar</button>
            </div>
          `;
          card.appendChild(editBox);

          const ta = editBox.querySelector('textarea');
          ta?.focus();
          editBox.querySelector('[data-cancel-edit]')?.addEventListener('click', () => {
            editBox.remove();
            if (textDiv) textDiv.style.display = '';
          });

          const btnSave = editBox.querySelector('[data-save-edit]');
          btnSave?.addEventListener('click', async () => {
            const nuevoTexto = ta ? ta.value.trim() : '';
            if (!nuevoTexto) {
              alert('La nota no puede quedar vacía.');
              return;
            }
            const usuario = document.getElementById('profileNameDisplay')?.textContent?.trim() || 'Usuario';
            btnSave.disabled = true;
            try {
              const url = notaId === 'legacy'
                ? `/api/cartera/${encodeURIComponent(state.selectedItem._id)}/notas`
                : `/api/cartera/${encodeURIComponent(state.selectedItem._id)}/notas/${encodeURIComponent(notaId)}`;
              const method = notaId === 'legacy' ? 'POST' : 'PATCH';
              const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ texto: nuevoTexto, usuario }),
              });
              const data = await res.json();
              if (data.ok && data.data) {
                state.selectedItem = data.data;
                renderNotasHistorial(data.data);
                if (detSeguimientoFeedback) detSeguimientoFeedback.textContent = '✓ Nota actualizada';
                await cargarCartera();
              } else {
                alert(data.error || 'No se pudo actualizar la nota.');
              }
            } catch (err) {
              alert('Error actualizando nota: ' + err.message);
            } finally {
              btnSave.disabled = false;
            }
          });
        });
      });

      detNotasHistorial.querySelectorAll('[data-del-nota]').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (!state.selectedItem) return;
          btn.disabled = true;
          try {
            const res = await fetch(`/api/cartera/${encodeURIComponent(state.selectedItem._id)}/notas/${encodeURIComponent(btn.dataset.delNota)}`, {
              method: 'DELETE',
            });
            const data = await res.json();
            if (data.ok && data.data) {
              state.selectedItem = data.data;
              renderNotasHistorial(data.data);
              if (detSeguimientoFeedback) detSeguimientoFeedback.textContent = '✓ Nota eliminada';
              await cargarCartera();
            } else {
              alert(data.error || 'No se pudo eliminar la nota.');
            }
          } catch (err) {
            alert('Error eliminando nota: ' + err.message);
          }
        });
      });
    }

    let docZoomPct = 100;

    function aplicarZoomDocViewer() {
      const bodyEl = document.getElementById('docViewerBody');
      const img = bodyEl?.querySelector('img');
      const label = document.getElementById('docViewerZoomLabel');
      if (label) label.textContent = `${docZoomPct}%`;
      if (!img) return;
      if (docZoomPct === 100) {
        img.classList.remove('zoomed');
        img.style.width = '';
      } else {
        img.classList.add('zoomed');
        const natW = img.naturalWidth || 900;
        img.style.width = `${Math.round(natW * (docZoomPct / 100))}px`;
      }
    }

    function abrirVisorDocumentoCompleto(url, nombre, mimetype = '') {
      const modalVisor = document.getElementById('carteraDocViewerModal');
      const titleEl = document.getElementById('docViewerTitle');
      const bodyEl = document.getElementById('docViewerBody');
      const dlEl = document.getElementById('docViewerDownload');
      const tabEl = document.getElementById('docViewerOpenTab');
      const zoomCtrl = document.getElementById('docViewerZoomControls');
      if (!modalVisor || !bodyEl) {
        window.open(url, '_blank', 'noopener');
        return;
      }
      if (titleEl) titleEl.textContent = nombre || 'Documento';
      if (dlEl) {
        dlEl.href = url;
        dlEl.setAttribute('download', nombre || 'documento');
      }
      if (tabEl) tabEl.href = url;

      docZoomPct = 100;
      const zoomLabel = document.getElementById('docViewerZoomLabel');
      if (zoomLabel) zoomLabel.textContent = '100%';

      const isImage = /^image\//i.test(mimetype) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(url);
      const isPdf = /pdf$/i.test(mimetype) || /\.pdf$/i.test(url);

      if (zoomCtrl) zoomCtrl.style.display = isImage ? 'inline-flex' : 'none';

      if (isImage) {
        bodyEl.innerHTML = `<img src="${escapeHtml(url)}" alt="${escapeHtml(nombre || 'Documento')}" />`;
        const img = bodyEl.querySelector('img');
        img?.addEventListener('click', () => {
          docZoomPct = docZoomPct === 100 ? 175 : 100;
          aplicarZoomDocViewer();
        });
      } else if (isPdf) {
        bodyEl.innerHTML = `<iframe src="${escapeHtml(url)}" title="${escapeHtml(nombre || 'Documento')}"></iframe>`;
      } else {
        bodyEl.innerHTML = `
          <div style="margin:auto;text-align:center;color:#F8FAFC;display:flex;flex-direction:column;gap:12px;align-items:center;">
            <p style="font-size:15px;">Vista previa no disponible para este formato (${escapeHtml(nombre || 'Archivo')}).</p>
            <a href="${escapeHtml(url)}" class="cartera-btn-primary" download="${escapeHtml(nombre || 'archivo')}" style="text-decoration:none;">Descargar archivo</a>
          </div>
        `;
      }
      modalVisor.style.display = 'flex';
    }

    document.getElementById('btnDocZoomIn')?.addEventListener('click', () => {
      docZoomPct = Math.min(350, docZoomPct + 25);
      aplicarZoomDocViewer();
    });
    document.getElementById('btnDocZoomOut')?.addEventListener('click', () => {
      docZoomPct = Math.max(50, docZoomPct - 25);
      aplicarZoomDocViewer();
    });
    document.getElementById('btnDocZoomReset')?.addEventListener('click', () => {
      docZoomPct = 100;
      aplicarZoomDocViewer();
    });
    document.getElementById('docViewerBody')?.addEventListener('wheel', (e) => {
      if (!e.ctrlKey) return;
      const img = e.currentTarget.querySelector('img');
      if (!img) return;
      e.preventDefault();
      docZoomPct = e.deltaY < 0 ? Math.min(350, docZoomPct + 25) : Math.max(50, docZoomPct - 25);
      aplicarZoomDocViewer();
    }, { passive: false });

    document.getElementById('btnCloseDocViewer')?.addEventListener('click', () => {
      const modalVisor = document.getElementById('carteraDocViewerModal');
      const bodyEl = document.getElementById('docViewerBody');
      if (modalVisor) modalVisor.style.display = 'none';
      if (bodyEl) bodyEl.innerHTML = '';
    });

    function renderEstadoCuentaPreview(it) {
      if (!detEstadoCuentaPreview) return;
      let archivos = Array.isArray(it && it.historialEstadosCuenta) ? [...it.historialEstadosCuenta] : [];
      if (archivos.length === 0 && it && it.estadoCuenta && it.estadoCuenta.url) {
        archivos = [it.estadoCuenta];
      }
      if (archivos.length === 0) {
        detEstadoCuentaPreview.innerHTML = '<div class="det-history-empty">Sin archivos adjuntos.</div>';
        return;
      }
      detEstadoCuentaPreview.innerHTML = archivos.map((ec, idx) => {
        const fechaTxt = formatFechaHora(ec.fechaSubida);
        const svgDoc = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;vertical-align:-2px;margin-right:4px;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>';
        const svgDel = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
        return `
          <div class="det-file-preview">
            <div class="det-file-info">
              <a href="${escapeHtml(ec.url)}" class="det-file-open-link" data-idx="${idx}" title="${escapeHtml(ec.nombre || 'Estado de cuenta')}">
                ${svgDoc}${escapeHtml(ec.nombre || 'Estado de cuenta')}
              </a>
              ${fechaTxt ? `<span class="det-file-date">${escapeHtml(fechaTxt)}</span>` : ''}
            </div>
            ${ec._id
              ? `<button type="button" class="det-file-del-btn" data-del-archivo="${escapeHtml(ec._id)}" title="Eliminar archivo">${svgDel}</button>`
              : `<button type="button" class="det-file-del-btn" id="btnDeleteEstadoCuenta" title="Eliminar archivo">${svgDel}</button>`}
          </div>
        `;
      }).join('');

      detEstadoCuentaPreview.querySelectorAll('.det-file-open-link').forEach(link => {
        link.addEventListener('click', (e) => {
          e.preventDefault();
          const ec = archivos[Number(link.dataset.idx)];
          if (ec && ec.url) {
            abrirVisorDocumentoCompleto(ec.url, ec.nombre, ec.mimetype);
          }
        });
      });

      detEstadoCuentaPreview.querySelectorAll('[data-del-archivo]').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (!state.selectedItem) return;
          btn.disabled = true;
          try {
            const res = await fetch(`/api/cartera/${encodeURIComponent(state.selectedItem._id)}/estado-cuenta/${encodeURIComponent(btn.dataset.delArchivo)}`, {
              method: 'DELETE',
            });
            const data = await res.json();
            if (data.ok && data.data) {
              state.selectedItem = data.data;
              renderEstadoCuentaPreview(data.data);
              if (detSeguimientoFeedback) detSeguimientoFeedback.textContent = '✓ Archivo eliminado';
              await cargarCartera();
            } else {
              alert(data.error || 'No se pudo eliminar el archivo.');
            }
          } catch (err) {
            alert('Error eliminando archivo: ' + err.message);
          }
        });
      });

      const btnDelLegacy = document.getElementById('btnDeleteEstadoCuenta');
      btnDelLegacy?.addEventListener('click', async () => {
        if (!state.selectedItem) return;
        btnDelLegacy.disabled = true;
        try {
          const res = await fetch(`/api/cartera/${encodeURIComponent(state.selectedItem._id)}/estado-cuenta`, {
            method: 'DELETE',
          });
          const data = await res.json();
          if (data.ok && data.data) {
            state.selectedItem = data.data;
            renderEstadoCuentaPreview(data.data);
            if (detSeguimientoFeedback) detSeguimientoFeedback.textContent = '✓ Archivo eliminado';
            await cargarCartera();
          } else {
            alert(data.error || 'No se pudo eliminar el archivo.');
          }
        } catch (err) {
          alert('Error eliminando archivo: ' + err.message);
        }
      });
    }

    function mostrarDetalle(it) {
      state.selectedItem = it;
      if (detConvenioFeedback) detConvenioFeedback.textContent = '';

      const badge = document.getElementById('detCarteraBadge');
      badge.textContent = it.cartera;
      badge.className = `cartera-badge-so ${it.cartera === 'SO1' ? 'so1' : 'so2'}`;
      badge.style.display = state.convenio === 'SEGUIMIENTO' ? 'none' : 'inline-block';

      document.getElementById('detNombre').textContent = it.nombre || '(Sin nombre)';
      document.getElementById('detSocioPrestamo').textContent = `Socio: ${it.socio}  ·  Préstamo: ${it.prestamo}`;
      document.getElementById('detSaldo').textContent = money(it.saldo);
      document.getElementById('detTotalPago').textContent = money(it.totalPago);
      document.getElementById('detAtraso').textContent = `${it.diasAtraso} días`;
      document.getElementById('detUltimoAbono').textContent = it.ultimoAbono || '—';

      const cTipo = it.convenioTipo || '';
      const cDia = it.convenioDia || 'LUNES';
      const cColor = it.colorFila || '';
      state.editingDiaSemana = cDia;
      state.editingColorFila = cColor;
      if (detConvenioSelect) detConvenioSelect.value = cTipo;
      if (detPromocionCheck) detPromocionCheck.checked = Boolean(it.creditoPromocion);
      if (detSeguimientoCheck) detSeguimientoCheck.checked = Boolean(it.seguimientoCobranza);
      if (detNotasSeguimiento) detNotasSeguimiento.value = '';
      if (detSeguimientoFeedback) detSeguimientoFeedback.textContent = '';
      if (detSeguimientoBox) detSeguimientoBox.style.display = state.convenio === 'SEGUIMIENTO' ? 'flex' : 'none';
      if (detConvenioCard) detConvenioCard.style.display = state.convenio === 'SEGUIMIENTO' ? 'none' : 'flex';
      renderNotasHistorial(it);
      renderEstadoCuentaPreview(it);
      if (detConvenioDiasWrap) detConvenioDiasWrap.style.display = cTipo === 'SEMANAL' ? 'block' : 'none';
      document.querySelectorAll('#detConvenioDiasGrid .det-dia-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.dia === cDia);
      });
      document.querySelectorAll('#detColorPalette .det-color-swatch').forEach(s => {
        s.classList.toggle('active', (s.dataset.color || '') === cColor);
      });

      const rows = [
        ['Capital vencido', money(it.capitalVencido)],
        ['Interés normal', money(it.interes)],
        ['Interés moratorio', money(it.moratorio)],
        ['I.V.A.', money(it.iva)],
        ['Monto original', money(it.monto)],
        ['Fecha otorgamiento', it.fechaOtorgamiento || '—'],
        ['Fecha vencimiento', it.fechaVencimiento || '—'],
        ['Amortizaciones', String(it.numAmortizaciones || 0)],
        ['Teléfono', it.telefono || '—'],
        ['Dirección', it.direccion || '—'],
      ];

      document.getElementById('detBreakdownList').innerHTML = rows
        .map(([k, v]) => `<div class="det-list-item"><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></div>`)
        .join('');

      detailDrawer.style.display = 'flex';
    }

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

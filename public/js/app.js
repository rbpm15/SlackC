/**
 * app.js — Orquestador principal
 * Conecta Socket.io, gestiona identidad, DMs y notificaciones.
 */
'use strict';

/* ════════════════════════════════════════════════════════════════
   TEMA VISUAL (Dark/Light)
════════════════════════════════════════════════════════════════ */
let currentTheme = localStorage.getItem('slacia_theme') || 'light';

function applyTheme(theme) {
  document.body.classList.remove('theme-light', 'theme-dark');
  document.body.classList.add(`theme-${theme}`);
  localStorage.setItem('slacia_theme', theme);
  const themeDarkSwitch = document.getElementById('themeDarkSwitch');
  if (themeDarkSwitch) {
    themeDarkSwitch.checked = (theme === 'dark');
  }
}

applyTheme(currentTheme);

/* ════════════════════════════════════════════════════════════════
   IDENTIDAD y PERFIL
════════════════════════════════════════════════════════════════ */
let myName     = localStorage.getItem('slacia_name') || '';
let mySocketId = null;

function resolverNombre() {
  if (myName) {
    updateProfileUI();
    return true;
  }
  showNameModal();
  return false;
}

function updateProfileUI() {
  const initial = myName ? myName.charAt(0).toUpperCase() : 'U';
  const pi = document.getElementById('profileInitials');
  const da = document.getElementById('dropdownAvatar');
  const dn = document.getElementById('dropdownName');
  const pnd = document.getElementById('profileNameDisplay');
  if (pi) pi.textContent = initial;
  if (da) da.textContent = initial;
  if (dn) dn.textContent = myName || 'Usuario';
  if (pnd) pnd.textContent = myName || 'Usuario';
}

function showNameModal() {
  document.getElementById('nameModal').style.display = 'flex';
  setTimeout(() => document.getElementById('nameInput')?.focus(), 100);
}
function ocultarNameModal() {
  document.getElementById('nameModal').style.display = 'none';
}

if (!myName) {
  showNameModal();
} else {
  updateProfileUI();
}

// Dropdown Toggle
const btnProfile = document.getElementById('btnProfile');
const profileDropdown = document.getElementById('profileDropdown');

if (btnProfile && profileDropdown) {
  btnProfile.addEventListener('click', (e) => {
    e.stopPropagation();
    const isVisible = profileDropdown.style.display === 'flex';
    profileDropdown.style.display = isVisible ? 'none' : 'flex';
  });

  document.addEventListener('click', (e) => {
    if (!profileDropdown.contains(e.target) && e.target !== btnProfile) {
      profileDropdown.style.display = 'none';
    }
  });
}

// Dark switch inside dropdown
const themeDarkSwitch = document.getElementById('themeDarkSwitch');
if (themeDarkSwitch) {
  themeDarkSwitch.checked = (currentTheme === 'dark');
  themeDarkSwitch.addEventListener('change', (e) => {
    currentTheme = e.target.checked ? 'dark' : 'light';
    applyTheme(currentTheme);
  });
}

// Edit name inside dropdown
const btnChangeUser = document.getElementById('btnChangeUser');
if (btnChangeUser) {
  btnChangeUser.addEventListener('click', () => {
    if (profileDropdown) profileDropdown.style.display = 'none';
    showNameModal();
  });
}

document.getElementById('nameSubmitBtn').addEventListener('click', async () => {
  const val = document.getElementById('nameInput').value.trim();
  if (!val) return;
  const oldName = myName;
  
  try {
    const res = await fetch('/api/users/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: val.slice(0, 30), oldUsername: oldName })
    });
    const d = await res.json();
    
    if (!d.ok) {
      alert('No se pudo registrar: ' + d.error);
      return; // Do not hide modal or save to localStorage
    }
    
    myName = val.slice(0, 30);
    localStorage.setItem('slacia_name', myName);
    ocultarNameModal();
    updateProfileUI();
    cargarDMs();
    
    // Re-unirse al socket si cambió de nombre
    const chId = window.ChatModule?.getCurrentChannelId();
    if (chId && socket) socket.emit('unirse_canal', { channelId: chId, autor: myName });
    
  } catch (e) {
    console.error('Error al registrar usuario:', e);
    alert('Ocurrió un error al intentar conectarse al servidor.');
  }
});

document.getElementById('nameInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('nameSubmitBtn').click();
});

/* ════════════════════════════════════════════════════════════════
   NOTIFICACIONES DE ESCRITORIO Y ALERTAS SONORAS
════════════════════════════════════════════════════════════════ */
function initNotifications() {
  if ("Notification" in window) {
    if (Notification.permission !== "granted" && Notification.permission !== "denied") {
      const pedir = () => {
        Notification.requestPermission();
        document.removeEventListener('click', pedir);
      };
      document.addEventListener('click', pedir, { once: true });
    }
  }
}

function reproducirSonidoChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.setValueAtTime(880.00, ctx.currentTime + 0.12); // A5

    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.55);
  } catch (e) {
    // Autoplay policy silente
  }
}

function enviarNotificacionDesktop(titulo, cuerpo, conSonido = true) {
  if (conSonido) {
    reproducirSonidoChime();
  }

  // Si estamos en la app de escritorio (Electron .exe), usar notificación nativa de Windows con audio
  if (window.slackcDesktop && typeof window.slackcDesktop.notify === 'function') {
    window.slackcDesktop.notify(titulo, cuerpo);
    return;
  }

  if (!("Notification" in window)) return;
  if (Notification.permission === "granted") {
    new Notification(titulo, { body: cuerpo, silent: false });
  } else if (Notification.permission !== "denied") {
    Notification.requestPermission().then(permission => {
      if (permission === "granted") {
        new Notification(titulo, { body: cuerpo, silent: false });
      }
    });
  }
}

/**
 * Dispara una alerta integral cuando llega la fecha y hora de un evento:
 * Sonido + Notificación de Escritorio + Toast flotante en pantalla + Mensaje en feed.
 */
function mostrarAlertaEvento(ev) {
  if (!ev) return;

  // 1. Sonido chime
  reproducirSonidoChime();

  // 2. Notificación Desktop (conSonido=false para no duplicar el chime)
  const tituloNotif = '🔔 ¡Es hora de tu evento!';
  const cuerpoNotif = `${ev.titulo || 'Evento agendado'}\n${ev.dia || ''} a las ${ev.hora || ''}`;
  enviarNotificacionDesktop(tituloNotif, cuerpoNotif, false);

  // 3. Notificación flotante en la aplicación (In-App Toast)
  mostrarToastEvento(ev);

  // 4. Mensaje del sistema en el feed de chat
  if (window.ChatModule && typeof window.ChatModule.renderizarMensajeSistema === 'function') {
    window.ChatModule.renderizarMensajeSistema(
      `🔔 ¡RECORDATORIO DE EVENTO! Es hora de: "${ev.titulo}" (${ev.dia} a las ${ev.hora})`
    );
  }

  // 5. Destacar tarjeta en la agenda si existe
  const card = document.getElementById(`ev-${ev.id || ev._id}`);
  if (card) {
    card.classList.add('flash-new');
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function mostrarToastEvento(ev) {
  const toastId = `toast-ev-${ev.id || ev._id || Date.now()}`;
  const existente = document.getElementById(toastId);
  if (existente) return; // Evitar duplicar

  const toast = document.createElement('div');
  toast.id = toastId;
  toast.className = 'event-reminder-toast';
  toast.innerHTML = `
    <div class="toast-top">
      <span class="toast-badge">🔔 ¡Es hora de tu evento!</span>
      <button class="toast-close-btn" onclick="this.closest('.event-reminder-toast').remove()" title="Cerrar">×</button>
    </div>
    <div class="toast-title">${escapeHtml(ev.titulo || 'Evento agendado')}</div>
    <div class="toast-details">
      <span>📅 ${escapeHtml(ev.dia || '')}</span>
      <span>🕐 ${escapeHtml(ev.hora || '')}</span>
    </div>
  `;

  document.body.appendChild(toast);

  // Auto-cerrar a los 14 segundos
  setTimeout(() => {
    if (toast && toast.parentNode) {
      toast.style.transition = 'opacity 0.35s ease, transform 0.35s ease';
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(60px)';
      setTimeout(() => toast.remove(), 350);
    }
  }, 14000);
}

/* ════════════════════════════════════════════════════════════════
   SOCKET.IO
════════════════════════════════════════════════════════════════ */
const socket = io({ transports: ['websocket', 'polling'] });

// Inicializar módulos offline
if (window.OfflineDB) OfflineDB.init().catch(e => console.warn('[App] OfflineDB error:', e));
if (window.SyncManager) SyncManager.init(socket);

socket.on('connect', () => {
  mySocketId = socket.id;
  actualizarEstadoConexion(true);

  // Re-unirse al canal actual si era una reconexión
  const chId = ChatModule.getCurrentChannelId();
  if (chId && myName) {
    socket.emit('unirse_canal', { channelId: chId, autor: myName });
  }
});

socket.on('disconnect', () => actualizarEstadoConexion(false));

function actualizarEstadoConexion(online) {
  const el = document.getElementById('connectionStatus');
  if (!el) return;
  el.innerHTML = online
    ? `<span class="conn-dot online"></span>En línea`
    : `<span class="conn-dot offline"></span>Desconectado`;
}

/* ════════════════════════════════════════════════════════════════
   INPUT Y ARCHIVOS ADJUNTOS
════════════════════════════════════════════════════════════════ */
const chatInputEl         = document.getElementById('chatInput');
const sendBtnEl           = document.getElementById('sendBtn');
const fileInputEl         = document.getElementById('fileInput');
const btnAttachEl         = document.getElementById('btnAttach');
const attachmentPreviewEl = document.getElementById('attachmentPreview');

const _pendingIds = new Set();
let _mentionActive = false; // declared early for keydown handler

let _currentAttachment = null;
let _isUploadingAttachment = false;

function actualizarEstadoBotonEnviar() {
  const tieneTexto = chatInputEl.value.trim().length > 0;
  const tieneArchivo = Boolean(_currentAttachment);
  sendBtnEl.disabled = (!tieneTexto && !tieneArchivo) || _isUploadingAttachment;
}

function formatBytes(bytes) {
  if (!bytes || isNaN(bytes)) return '';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

btnAttachEl?.addEventListener('click', () => {
  if (fileInputEl) fileInputEl.click();
});

fileInputEl?.addEventListener('change', () => {
  if (fileInputEl.files && fileInputEl.files[0]) {
    procesarArchivoAdjunto(fileInputEl.files[0]);
  }
});

// Soporte para pegar imágenes desde el portapapeles (Ctrl+V)
window.addEventListener('paste', (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (let i = 0; i < items.length; i++) {
    if (items[i].kind === 'file') {
      const file = items[i].getAsFile();
      if (file) {
        procesarArchivoAdjunto(file);
        break;
      }
    }
  }
});

// Soporte Drag and Drop en toda el área del chat del canal (#chatArea)
const chatAreaDropEl = document.getElementById('chatArea') || document.querySelector('.input-area');
if (chatAreaDropEl) {
  let dragDepth = 0;

  const isFileDrag = (e) => {
    const types = e.dataTransfer?.types;
    if (!types) return false;
    return Array.from(types).includes('Files');
  };

  chatAreaDropEl.addEventListener('dragenter', (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepth++;
    chatAreaDropEl.classList.add('drag-over-chat');
  }, false);

  chatAreaDropEl.addEventListener('dragover', (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    chatAreaDropEl.classList.add('drag-over-chat');
  }, false);

  chatAreaDropEl.addEventListener('dragleave', (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) {
      chatAreaDropEl.classList.remove('drag-over-chat');
    }
  }, false);

  chatAreaDropEl.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepth = 0;
    chatAreaDropEl.classList.remove('drag-over-chat');
    const files = e.dataTransfer?.files;
    if (files && files[0]) {
      procesarArchivoAdjunto(files[0]);
      const inputEl = document.getElementById('messageInput');
      if (inputEl) inputEl.focus();
    }
  }, false);
}

function cancelarArchivoAdjunto() {
  _currentAttachment = null;
  _isUploadingAttachment = false;
  if (fileInputEl) fileInputEl.value = '';
  if (attachmentPreviewEl) {
    attachmentPreviewEl.innerHTML = '';
    attachmentPreviewEl.style.display = 'none';
  }
  actualizarEstadoBotonEnviar();
}

async function procesarArchivoAdjunto(file) {
  if (!file) return;

  // Límite de 30MB
  if (file.size > 30 * 1024 * 1024) {
    alert('El archivo supera el límite máximo permitido de 30 MB.');
    return;
  }

  _isUploadingAttachment = true;
  actualizarEstadoBotonEnviar();

  const isImage = file.type.startsWith('image/');
  let thumbHtml = '';
  if (isImage) {
    const tempUrl = URL.createObjectURL(file);
    thumbHtml = `<img src="${tempUrl}" class="attachment-preview-thumb" alt="Preview" />`;
  } else {
    let fileIcon = '📄';
    if (file.type.includes('pdf')) fileIcon = '📕';
    else if (file.type.includes('zip') || file.type.includes('tar') || file.type.includes('rar')) fileIcon = '📦';
    else if (file.type.includes('word') || file.type.includes('officedocument.word')) fileIcon = '📝';
    else if (file.type.includes('sheet') || file.type.includes('excel')) fileIcon = '📊';
    thumbHtml = `<div class="attachment-preview-icon">${fileIcon}</div>`;
  }

  const tamanoStr = formatBytes(file.size);

  if (attachmentPreviewEl) {
    attachmentPreviewEl.style.display = 'flex';
    attachmentPreviewEl.innerHTML = `
      <div class="attachment-preview-card">
        ${thumbHtml}
        <div class="attachment-preview-info">
          <span class="attachment-preview-name" title="${escapeHtml(file.name)}">${escapeHtml(file.name)}</span>
          <span class="attachment-preview-meta">
            <span>${tamanoStr}</span>
            <span class="attachment-preview-status uploading" id="uploadStatusText">⏳ Subiendo...</span>
          </span>
        </div>
        <button type="button" class="attachment-preview-remove" id="btnCancelAttach" title="Quitar archivo">✕</button>
      </div>
    `;

    document.getElementById('btnCancelAttach')?.addEventListener('click', cancelarArchivoAdjunto);
  }

  try {
    const formData = new FormData();
    formData.append('archivo', file);

    const res = await fetch('/api/upload', {
      method: 'POST',
      body: formData,
    });
    const data = await res.json();

    if (data.ok && data.file) {
      _currentAttachment = data.file;
      _isUploadingAttachment = false;
      const statusEl = document.getElementById('uploadStatusText');
      if (statusEl) {
        statusEl.className = 'attachment-preview-status ready';
        statusEl.textContent = '✓ Listo para enviar';
      }
      actualizarEstadoBotonEnviar();
    } else {
      throw new Error(data.error || 'Error subiendo archivo');
    }
  } catch (err) {
    console.error('[Upload] Error:', err);
    _isUploadingAttachment = false;
    const statusEl = document.getElementById('uploadStatusText');
    if (statusEl) {
      statusEl.className = 'attachment-preview-status error';
      statusEl.textContent = '⚠️ Error';
    }
    alert('No se pudo subir el archivo: ' + err.message);
    cancelarArchivoAdjunto();
  }
}

chatInputEl.addEventListener('input', () => {
  actualizarEstadoBotonEnviar();
  chatInputEl.style.height = 'auto';
  chatInputEl.style.height = Math.min(chatInputEl.scrollHeight, 160) + 'px';

  const chId = ChatModule.getCurrentChannelId();
  if (myName && chId) socket.emit('escribiendo', { autor: myName, channelId: chId });
});

chatInputEl.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !_mentionActive) { e.preventDefault(); enviarMensaje(); }
});
sendBtnEl.addEventListener('click', enviarMensaje);

// Toolbar formatting
function applyFormatting(prefix, suffix) {
  const start = chatInputEl.selectionStart;
  const end = chatInputEl.selectionEnd;
  const text = chatInputEl.value;
  const before = text.substring(0, start);
  const selected = text.substring(start, end);
  const after = text.substring(end);
  
  chatInputEl.value = before + prefix + selected + suffix + after;
  chatInputEl.selectionStart = start + prefix.length;
  chatInputEl.selectionEnd = end + prefix.length;
  chatInputEl.focus();
  actualizarEstadoBotonEnviar();
}

document.getElementById('btnFormatBold')?.addEventListener('click', () => applyFormatting('*', '*'));
document.getElementById('btnFormatItalic')?.addEventListener('click', () => applyFormatting('_', '_'));
document.getElementById('btnFormatCode')?.addEventListener('click', () => applyFormatting('\`\`\`\n', '\n\`\`\`'));
// Toggle Emoji Picker
const btnEmoji = document.getElementById('btnEmoji');
const emojiPicker = document.getElementById('emojiPicker');

btnEmoji?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (emojiPicker) {
    const isHidden = emojiPicker.style.display === 'none' || !emojiPicker.style.display;
    emojiPicker.style.display = isHidden ? 'grid' : 'none';
  }
});

// Click emoji button
emojiPicker?.addEventListener('click', (e) => {
  const btn = e.target.closest('.emoji-picker-btn');
  if (btn) {
    const emoji = btn.getAttribute('data-emoji');
    if (emoji) {
      if (window.targetMessageIdForEmoji) {
        socket.emit('reaccionar_mensaje', {
          messageId: window.targetMessageIdForEmoji,
          emoji,
          autor: myName,
          channelId: ChatModule.getCurrentChannelId()
        });
        window.targetMessageIdForEmoji = null;
      } else {
        applyFormatting(emoji, '');
      }
      emojiPicker.style.display = 'none';
    }
  }
});

// Message actions (Reply, React)
document.addEventListener('click', (e) => {
  const btnReply = e.target.closest('.btn-reply');
  if (btnReply) {
    const autor = btnReply.dataset.autor;
    const chatInput = document.getElementById('chatInput');
    if (chatInput) {
      chatInput.value = `> En respuesta a @${autor}:\n` + chatInput.value;
      chatInput.focus();
    }
    return;
  }

  const QUICK_REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '👏', '🔥', '🎉', '✅', '👀', '💯'];
  let msgReactionPopup = null;

  function cerrarReactionPopup() {
    if (msgReactionPopup) {
      msgReactionPopup.style.display = 'none';
    }
    window.targetMessageIdForEmoji = null;
  }

  function abrirReactionPopup(btnReact, msgId) {
    if (!msgReactionPopup) {
      msgReactionPopup = document.createElement('div');
      msgReactionPopup.id = 'msgReactionPopup';
      msgReactionPopup.className = 'msg-reaction-popup';
      msgReactionPopup.style.display = 'none';
      document.body.appendChild(msgReactionPopup);

      msgReactionPopup.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const rBtn = ev.target.closest('.msg-reaction-popup-btn');
        if (!rBtn || !window.targetMessageIdForEmoji) return;
        const emoji = rBtn.dataset.emoji;
        socket.emit('reaccionar_mensaje', {
          messageId: window.targetMessageIdForEmoji,
          emoji,
          autor: myName,
          channelId: ChatModule.getCurrentChannelId(),
          replace: true,
        });
        cerrarReactionPopup();
      });

      document.addEventListener('click', (ev) => {
        if (msgReactionPopup && msgReactionPopup.style.display !== 'none') {
          if (!ev.target.closest('#msgReactionPopup') && !ev.target.closest('.btn-react')) {
            cerrarReactionPopup();
          }
        }
      });
    }

    if (window.targetMessageIdForEmoji === msgId && msgReactionPopup.style.display !== 'none') {
      cerrarReactionPopup();
      return;
    }

    window.targetMessageIdForEmoji = msgId;

    const msgEl = document.getElementById(`msg-${msgId}`);
    const activeEmojis = new Set();
    if (msgEl) {
      msgEl.querySelectorAll('.msg-reaction-btn.reacted').forEach(b => {
        if (b.dataset.emoji) activeEmojis.add(b.dataset.emoji);
      });
    }

    msgReactionPopup.innerHTML = QUICK_REACTION_EMOJIS.map(em => `
      <button type="button" class="msg-reaction-popup-btn ${activeEmojis.has(em) ? 'active' : ''}" data-emoji="${em}" title="Reaccionar con ${em}">${em}</button>
    `).join('');

    msgReactionPopup.style.display = 'flex';
    const rect = btnReact.getBoundingClientRect();
    const popRect = msgReactionPopup.getBoundingClientRect();
    const top = Math.max(8, rect.top - popRect.height - 8);
    const left = Math.min(window.innerWidth - popRect.width - 10, Math.max(10, rect.left - popRect.width + rect.width));
    msgReactionPopup.style.top = `${top}px`;
    msgReactionPopup.style.left = `${left}px`;
  }

  const btnReact = e.target.closest('.btn-react');
  if (btnReact) {
    e.stopPropagation();
    abrirReactionPopup(btnReact, btnReact.dataset.id);
    return;
  }

  const btnExistingReaction = e.target.closest('.msg-reaction-btn');
  if (btnExistingReaction) {
    const msgEl = btnExistingReaction.closest('.slack-message');
    if (msgEl) {
      const msgId = msgEl.id.replace('msg-', '');
      const emoji = btnExistingReaction.dataset.emoji;
      socket.emit('reaccionar_mensaje', { messageId: msgId, emoji, autor: myName, channelId: ChatModule.getCurrentChannelId() });
    }
    return;
  }
});

// Close when clicking outside
document.addEventListener('click', (e) => {
  if (emojiPicker && !emojiPicker.contains(e.target) && e.target !== btnEmoji) {
    emojiPicker.style.display = 'none';
  }
  // Also close mention dropdown
  const mentionDropdown = document.getElementById('mentionDropdown');
  if (mentionDropdown && !mentionDropdown.contains(e.target) && e.target !== chatInputEl) {
    mentionDropdown.style.display = 'none';
  }
});

/* ════════════════════════════════════════════════════════════════
   @ MENTION SYSTEM
════════════════════════════════════════════════════════════════ */
let _mentionStart = -1;  // posición del @ en el texto
// _mentionActive already declared above
let _mentionIdx = 0;     // índice activo en el dropdown
let _allUsers = [];      // cache de usuarios

async function fetchUsersForMention() {
  try {
    const r = await fetch('/api/users');
    const d = await r.json();
    if (d.ok) _allUsers = d.data;
  } catch { /* silencioso */ }
}
// Cargar usuarios al iniciar y periódicamente
fetchUsersForMention();
setInterval(fetchUsersForMention, 30000);

function getMentionQuery() {
  const text = chatInputEl.value;
  const cursor = chatInputEl.selectionStart;
  if (_mentionStart < 0 || cursor <= _mentionStart) return null;
  return text.substring(_mentionStart + 1, cursor).toLowerCase();
}

function renderMentionDropdown(query) {
  const dropdown = document.getElementById('mentionDropdown');
  if (!dropdown) return;

  const filtered = _allUsers.filter(u => 
    u.toLowerCase().includes(query)
  ).slice(0, 8);

  if (filtered.length === 0) {
    dropdown.style.display = 'none';
    _mentionActive = false;
    return;
  }

  _mentionIdx = 0;
  dropdown.innerHTML = filtered.map((u, i) => {
    const color = typeof colorDeAutor === 'function' ? colorDeAutor(u) : '#3B82F6';
    const initials = u.split(' ').slice(0, 2).map(p => p[0] || '').join('').toUpperCase();
    return `<div class="mention-item${i === 0 ? ' active' : ''}" data-user="${u}">
      <span class="mention-item-avatar" style="background:${color}">${initials}</span>
      <span class="mention-item-name">${u}</span>
      <span class="mention-item-label">Miembro</span>
    </div>`;
  }).join('');

  dropdown.style.display = 'block';
  _mentionActive = true;

  // Click en item
  dropdown.querySelectorAll('.mention-item').forEach(item => {
    item.addEventListener('mousedown', (e) => {
      e.preventDefault();
      insertMention(item.dataset.user);
    });
  });
}

function insertMention(username) {
  const text = chatInputEl.value;
  const cursor = chatInputEl.selectionStart;
  const before = text.substring(0, _mentionStart);
  const after = text.substring(cursor);
  const newText = `${before}@${username} ${after}`;

  chatInputEl.value = newText;
  const newPos = _mentionStart + username.length + 2; // @name + space
  chatInputEl.selectionStart = newPos;
  chatInputEl.selectionEnd = newPos;
  chatInputEl.focus();

  actualizarEstadoBotonEnviar();

  // Cerrar dropdown
  const dropdown = document.getElementById('mentionDropdown');
  if (dropdown) dropdown.style.display = 'none';
  _mentionActive = false;
  _mentionStart = -1;
}

// Escuchar input para detectar @
chatInputEl.addEventListener('input', () => {
  const text = chatInputEl.value;
  const cursor = chatInputEl.selectionStart;

  // Buscar el último @ antes del cursor
  const beforeCursor = text.substring(0, cursor);
  const lastAt = beforeCursor.lastIndexOf('@');

  if (lastAt >= 0) {
    // Verificar que @ es inicio de palabra (espacio o inicio)
    const charBefore = lastAt > 0 ? text[lastAt - 1] : ' ';
    if (charBefore === ' ' || charBefore === '\n' || lastAt === 0) {
      const queryPart = beforeCursor.substring(lastAt + 1);
      // Solo activar si no hay espacios en la query (aún escribiendo el nombre)
      if (!queryPart.includes(' ')) {
        _mentionStart = lastAt;
        renderMentionDropdown(queryPart.toLowerCase());
        return;
      }
    }
  }

  // No hay @ activo, cerrar dropdown
  const dropdown = document.getElementById('mentionDropdown');
  if (dropdown) dropdown.style.display = 'none';
  _mentionActive = false;
  _mentionStart = -1;
});

// Navegación con teclado en el dropdown
chatInputEl.addEventListener('keydown', (e) => {
  if (!_mentionActive) return;

  const dropdown = document.getElementById('mentionDropdown');
  if (!dropdown) return;
  const items = dropdown.querySelectorAll('.mention-item');
  if (items.length === 0) return;

  if (e.key === 'ArrowDown') {
    e.preventDefault();
    items[_mentionIdx]?.classList.remove('active');
    _mentionIdx = (_mentionIdx + 1) % items.length;
    items[_mentionIdx]?.classList.add('active');
    items[_mentionIdx]?.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    items[_mentionIdx]?.classList.remove('active');
    _mentionIdx = (_mentionIdx - 1 + items.length) % items.length;
    items[_mentionIdx]?.classList.add('active');
    items[_mentionIdx]?.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter' || e.key === 'Tab') {
    if (_mentionActive && items[_mentionIdx]) {
      e.preventDefault();
      e.stopPropagation();
      insertMention(items[_mentionIdx].dataset.user);
      return;
    }
  } else if (e.key === 'Escape') {
    dropdown.style.display = 'none';
    _mentionActive = false;
    _mentionStart = -1;
  }
});

/* ════════════════════════════════════════════════════════════════
   ENVIAR MENSAJE — Offline-first
════════════════════════════════════════════════════════════════ */
async function enviarMensaje() {
  if (!resolverNombre()) return;

  const texto       = chatInputEl.value.trim();
  const channelId   = ChatModule.getCurrentChannelId();
  const channelType = ChatModule.getCurrentChannelType();
  const archivo     = _currentAttachment ? { ..._currentAttachment } : null;

  if ((!texto && !archivo) || !channelId) return;

  if (_isUploadingAttachment) {
    alert('Por favor espera a que el archivo termine de subirse antes de enviar.');
    return;
  }

  const tmpId = `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
  _pendingIds.add(tmpId);

  // Optimistic update: renderizar el mensaje localmente de inmediato
  ChatModule.renderizarMensaje({
    id:        tmpId,
    autor:     myName,
    texto,
    archivo,
    createdAt: new Date().toISOString(),
    isOwn:     true,
  }, true);

  chatInputEl.value        = '';
  chatInputEl.style.height = 'auto';
  cancelarArchivoAdjunto();
  actualizarEstadoBotonEnviar();

  if (window.SyncManager && !SyncManager.isOnline()) {
    // Sin red: encolar para sincronizar al reconectar
    if (window.OfflineDB) {
      await OfflineDB.addToPendingQueue({
        type: 'send_message',
        tmpId,
        payload: { channelId, autor: myName, texto, archivo, tmpId, channelType },
      });
    }
    SyncManager.updateUI('offline');
    console.log('[App] Mensaje encolado offline:', tmpId);
  } else {
    // Con red: emitir por socket normalmente
    socket.emit('nuevo_mensaje', { texto, archivo, autor: myName, tmpId, channelId });
  }
}

/* ════════════════════════════════════════════════════════════════
   SOCKET EVENTS
════════════════════════════════════════════════════════════════ */

// Mensaje de chat
socket.on('mensaje_recibido', (msg) => {
  const isOwn = msg.socketId === mySocketId;
  const tmpId = msg.tmpId;

  // Si el mensaje es propio y ya se renderizó como optimistic update,
  // reemplazar el tmpId por el id real de MongoDB (cambiar el DOM id)
  if (isOwn && tmpId && _pendingIds.has(tmpId)) {
    _pendingIds.delete(tmpId);
    const tmpEl = document.getElementById(`msg-${tmpId}`);
    if (tmpEl && msg._id) {
      tmpEl.id = `msg-${msg._id}`;
      // Actualizar botón de eliminar
      const delBtn = tmpEl.querySelector('.btn-delete');
      if (delBtn) delBtn.dataset.id = msg._id;
    }
    // Persistir en IndexedDB con el id real
    if (window.ChatModule && window.ChatModule.persistirMensaje) {
      window.ChatModule.persistirMensaje(msg, msg.channelId);
    }
    return; // ya está en el DOM
  }

  // Notificación de escritorio para mensajes ajenos
  if (!isOwn && document.hidden) {
    if (msg.isDirectMessage || window.ChatModule.getCurrentChannelType() === 'dm') {
      enviarNotificacionDesktop(`Mensaje directo de ${msg.autor}`, msg.texto);
    } else {
      enviarNotificacionDesktop(`Mensaje de ${msg.autor}`, msg.texto);
    }
  }

  // Solo renderizar si el canal coincide con el canal visible
  if (msg.channelId !== ChatModule.getCurrentChannelId()) {
    ChatModule.incrementarNoLeido(msg.channelId, msg.autor, msg.isDirectMessage);
    return;
  }

  ChatModule.ocultarTyping();
  ChatModule.renderizarMensaje({
    id:        msg._id,
    tmpId:     msg.tmpId,
    autor:     msg.autor || 'Anónimo',
    texto:     msg.texto,
    createdAt: msg.createdAt || new Date().toISOString(),
    isOwn,
  }, true);

  // Persistir en IndexedDB para acceso offline futuro
  if (window.ChatModule && window.ChatModule.persistirMensaje) {
    window.ChatModule.persistirMensaje(msg, msg.channelId);
  }
});

// Notificación de no-leído (emitida por broadcast para otros canales u otros usuarios)
socket.on('mensaje_no_leido', (data) => {
  if (data.channelId !== ChatModule.getCurrentChannelId()) {
    ChatModule.incrementarNoLeido(data.channelId, data.autor, data.isDirectMessage);
    
    // Si es mensaje directo, lanzamos notificación de escritorio sí o sí
    if (data.isDirectMessage) {
      enviarNotificacionDesktop(`Mensaje directo de ${data.autor}`, data.texto || 'Tienes un nuevo mensaje');
    }
    // Si es canal público: siempre notificar si es que no estamos en ese canal
    else {
      if (data.texto && data.texto.includes(`@${myName}`)) {
        enviarNotificacionDesktop(`Mención de ${data.autor}`, data.texto);
      } else {
        enviarNotificacionDesktop(`Mensaje nuevo en canal`, `De ${data.autor || 'alguien'}: ${data.texto || ''}`);
      }
    }
  }
});

// Actualización de mensaje (reacciones, eliminado)
socket.on('mensaje_actualizado', (msg) => {
  if (window.ChatModule && typeof window.ChatModule.actualizarMensaje === 'function') {
    window.ChatModule.actualizarMensaje(msg);
  }
});

// Evento de agenda detectado
socket.on('evento_detectado', (ev) => {
  AgendaModule.recibirEventoSocket(ev);
  ChatModule.renderizarMensajeSistema(
    `📅 Agenda: ${ev.dia} a las ${ev.hora} — "${(ev.titulo || '').slice(0, 60)}"`
  );
  if (document.hidden) {
    enviarNotificacionDesktop('Nuevo evento en agenda', `${ev.titulo} (${ev.dia})`);
  }
});

// Recordatorio cuando llega la fecha y hora programada del evento
socket.on('recordatorio_evento', (ev) => {
  mostrarAlertaEvento(ev);
});

// Actualización de estado, notas, prioridad o categoría de un evento
socket.on('evento_actualizado', (ev) => {
  if (window.AgendaModule && typeof AgendaModule.actualizarEventoSocket === 'function') {
    AgendaModule.actualizarEventoSocket(ev);
  }
});

// Cartera SO1/SO2 sincronizada en tiempo real
socket.on('cartera_actualizada', () => {
  if (window.CarteraModule && typeof CarteraModule.recargarSiAbierto === 'function') {
    CarteraModule.recargarSiAbierto();
  }
});

// Mensaje eliminado por admin
socket.on('mensaje_eliminado', (data) => {
  const el = document.getElementById(`msg-${data._id}`);
  if (el) {
    el.style.transition = 'opacity 0.2s, transform 0.2s';
    el.style.opacity = '0';
    el.style.transform = 'scale(0.9)';
    setTimeout(() => el.remove(), 200);
  }
});

// Canales actualizados o eliminados por admin
socket.on('canales_actualizados', async (data) => {
  try {
    const res = await fetch(`/api/channels?user=${encodeURIComponent(myName || '')}`);
    const json = await res.json();
    if (json.ok && Array.isArray(json.data)) {
      ChatModule.renderizarCanales(json.data);
      if (window.OfflineDB) OfflineDB.saveChannels(json.data).catch(() => {});

      const currentId = ChatModule.getCurrentChannelId();
      const stillExists = json.data.some(c => String(c._id) === String(currentId));
      if (!stillExists && json.data.length > 0) {
        const general = json.data.find(c => c.name === 'general') || json.data[0];
        ChatModule.seleccionarCanal(general);
      } else if (data && data.channel && String(data.channel._id) === String(currentId)) {
        const titleEl = document.getElementById('chatChannelName');
        const topicEl = document.getElementById('chatTopic');
        if (titleEl) titleEl.textContent = data.channel.name;
        if (topicEl && data.channel.description) topicEl.textContent = data.channel.description;
      }
    }
  } catch (err) {
    console.error('Error refrescando canales:', err);
  }
});

// Usuario eliminado por admin
socket.on('usuario_eliminado', (data) => {
  if (data && data.username === myName) {
    alert('Tu usuario ha sido eliminado por el administrador.');
    localStorage.removeItem('slackc_user');
    location.reload();
  } else if (typeof cargarDirectorioUsuarios === 'function') {
    cargarDirectorioUsuarios();
  }
});

// Typing indicator
socket.on('escribiendo', (data) => {
  if (data.socketId === mySocketId) return;
  if (data.channelId !== ChatModule.getCurrentChannelId()) return;
  ChatModule.mostrarTyping(data.autor);
});

// Miembros en canal
socket.on('canal_miembros', (data) => {
  const countEl = document.getElementById('memberCount');
  if (countEl && data.channelId === ChatModule.getCurrentChannelId()) {
    countEl.textContent = `${data.count} en línea`;
  }
});

// Errores
socket.on('error_servidor', (data) => console.error('[Socket]', data.error));


// Usuarios en línea
socket.on('usuarios_online', (nombres) => {
  ChatModule.setOnlineUsers(nombres);
  cargarDMs();
});

/* ════════════════════════════════════════════════════════════════
   CAMBIO DE CANAL → notificar al servidor (Socket.io rooms)
════════════════════════════════════════════════════════════════ */
document.addEventListener('canal_cambiado', (e) => {
  if (myName) {
    socket.emit('unirse_canal', { channelId: e.detail.channelId, autor: myName });
    socket.emit('marcar_leido',  { channelId: e.detail.channelId });
  }
});

/* ════════════════════════════════════════════════════════════════
   MENSAJES DIRECTOS
════════════════════════════════════════════════════════════════ */
async function cargarDMs() {
  if (!myName) return;
  try {
    const r2 = await fetch('/api/users');
    const d2 = await r2.json();
    if (d2.ok) ChatModule.renderizarUsuarios(d2.data, myName);
  } catch { /* silencioso */ }
}

async function mostrarDMs() {
  if (!myName) return;
  try {
    const r = await fetch(`/api/dm/list?user=${encodeURIComponent(myName)}`);
    const d = await r.json();
    if (d.ok) {
      ChatModule.renderizarConversacionesDM(d.data, myName);
    }
  } catch (e) {
    console.error('Error cargando DMs:', e);
  }
}

document.getElementById('btnDirectMessages')?.addEventListener('click', (e) => {
  e.preventDefault();
  mostrarDMs();
});

async function iniciarDM(otroUsuario) {
  if (!myName) { showNameModal(); return; }
  try {
    const r = await fetch(`/api/dm?userA=${encodeURIComponent(myName)}&userB=${encodeURIComponent(otroUsuario)}`);
    const d = await r.json();
    if (!d.ok) { alert(d.error); return; }
    const dm = d.data;
    await cargarDMs();
    ChatModule.seleccionarCanal(dm._id, otroUsuario, `Mensaje directo con ${otroUsuario}`, 'dm');
  } catch (e) {
    alert('Error iniciando DM: ' + e.message);
  }
}

/* ════════════════════════════════════════════════════════════════
   CARGA INICIAL
════════════════════════════════════════════════════════════════ */
async function cargarInicial() {
  // ── 1. Datos offline (instantáneo) ──────────────────────────
  if (window.OfflineDB) {
    try {
      const [cachedChannels, cachedEvents] = await Promise.all([
        OfflineDB.getChannels(),
        OfflineDB.getEvents(),
      ]);

      if (cachedChannels.length > 0) {
        console.log(`[App] Cargando ${cachedChannels.length} canales desde cache local`);
        ChatModule.renderizarCanales(cachedChannels);
      }
      if (cachedEvents.length > 0) {
        console.log(`[App] Cargando ${cachedEvents.length} eventos desde cache local`);
        AgendaModule.cargarDesdeServidor(cachedEvents);
      }
    } catch (e) {
      console.warn('[App] Error leyendo cache offline:', e);
    }
  }

  // ── 2. Si hay red, sincronizar desde servidor ────────────────
  if (!window.SyncManager || SyncManager.isOnline()) {
    try {
      if (myName) {
        fetch('/api/users/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: myName })
        }).catch(e => console.error(e));
      }

      const [rChannels, rEvs] = await Promise.allSettled([
        fetch(`/api/channels?user=${encodeURIComponent(myName)}`).then(r => r.json()),
        fetch('/api/events').then(r => r.json()),
      ]);

      if (rChannels.status === 'fulfilled' && rChannels.value.ok) {
        const channels = rChannels.value.data;
        ChatModule.renderizarCanales(channels);
        // Persistir en local para offline
        if (window.OfflineDB) OfflineDB.saveChannels(channels).catch(() => {});
      }

      if (rEvs.status === 'fulfilled' && rEvs.value.ok) {
        const events = rEvs.value.data;
        AgendaModule.cargarDesdeServidor(events);
        // Persistir en local para offline limpiando eventos obsoletos
        if (window.OfflineDB) {
          if (OfflineDB.syncEvents) OfflineDB.syncEvents(events).catch(() => {});
          else OfflineDB.saveEvents(events).catch(() => {});
        }
      }

      // DMs solo si ya tenemos nombre
      if (myName) cargarDMs();

      // Pedir permisos de notificaciones
      initNotifications();

    } catch (e) {
      console.error('[App] Error carga inicial desde servidor:', e.message);
    }
  } else {
    // Sin red: usar solo el cache
    console.warn('[App] Sin conexión. Usando datos offline.');
    if (myName) {
      // Intentar renderizar DMs desde cache si existieran
      cargarDMs().catch(() => {});
    }
  }
}

document.addEventListener('DOMContentLoaded', cargarInicial);

/* ════════════════════════════════════════════════════════════════
   SIDEBAR — collapsar secciones
════════════════════════════════════════════════════════════════ */
document.getElementById('toggleChannels').addEventListener('click', () => {
  const list  = document.getElementById('channelList');
  const arrow = document.querySelector('#toggleChannels .section-arrow');
  const open  = list.style.display !== 'none';
  list.style.display = open ? 'none' : '';
  arrow.classList.toggle('closed', open);
});

document.getElementById('toggleUsers')?.addEventListener('click', () => {
  const list  = document.getElementById('usersList');
  const arrow = document.querySelector('#toggleUsers .section-arrow');
  const open  = list.style.display !== 'none';
  list.style.display = open ? 'none' : '';
  arrow.classList.toggle('closed', open);
});

/* ════════════════════════════════════════════════════════════════
   MOBILE INTERACTION & TOGGLES (LIQUID LAYOUT)
   ════════════════════════════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', () => {
  const appShell = document.querySelector('.app-shell');
  const btnToggleSidebar = document.getElementById('btnToggleSidebar');
  const btnToggleRightPanel = document.getElementById('btnToggleRightPanel');
  const btnToggleChatbot = document.getElementById('btnToggleChatbot');
  const btnCloseAgenda = document.getElementById('btnCloseAgenda');
  const btnCloseChatbot = document.getElementById('btnCloseChatbot');
  const sidebarBackdrop = document.getElementById('sidebarBackdrop');

  function closeAllDrawers() {
    if (appShell) {
      appShell.classList.remove('sidebar-open', 'right-panel-open');
    }
  }

  if (btnToggleSidebar) {
    btnToggleSidebar.addEventListener('click', (e) => {
      e.stopPropagation();
      appShell.classList.remove('right-panel-open');
      appShell.classList.toggle('sidebar-open');
    });
  }

  if (btnToggleRightPanel) {
    btnToggleRightPanel.addEventListener('click', (e) => {
      e.stopPropagation();
      appShell.classList.remove('sidebar-open');
      if (window.innerWidth <= 580) {
        appShell.classList.toggle('right-panel-open');
      }
    });
  }

  if (btnToggleChatbot) {
    btnToggleChatbot.addEventListener('click', () => {
      if (window.innerWidth <= 580) {
        appShell.classList.remove('sidebar-open');
        appShell.classList.add('right-panel-open');
      }
    });
  }

  if (sidebarBackdrop) {
    sidebarBackdrop.addEventListener('click', closeAllDrawers);
  }

  if (btnCloseAgenda) {
    btnCloseAgenda.addEventListener('click', closeAllDrawers);
  }

  if (btnCloseChatbot) {
    btnCloseChatbot.addEventListener('click', closeAllDrawers);
  }

  // Auto-close sidebar on mobile when switching channels
  document.addEventListener('canal_cambiado', () => {
    if (appShell) {
      appShell.classList.remove('sidebar-open');
    }
  });
});
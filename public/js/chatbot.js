'use strict';

document.addEventListener('DOMContentLoaded', () => {
  const btnToggleChatbot = document.getElementById('btnToggleChatbot');
  const btnCloseChatbot = document.getElementById('btnCloseChatbot');
  const chatbotPanel = document.getElementById('chatbotPanel');
  const agendaPanel = document.getElementById('agendaPanel');
  const btnToggleRightPanel = document.getElementById('btnToggleRightPanel');

  const btnChatbotHistoryList = document.getElementById('btnChatbotHistoryList');
  const btnChatbotNewChat = document.getElementById('btnChatbotNewChat');
  const chatbotSessionsPanel = document.getElementById('chatbotSessionsPanel');
  const chatbotSessionsList = document.getElementById('chatbotSessionsList');
  const historyEl = document.getElementById('chatbotHistory');
  const introEl = document.getElementById('chatbotIntro');

  let activeConversationId = null;
  let messageCount = 0;

  // Inicializar estado de botones
  if (btnToggleRightPanel) btnToggleRightPanel.style.display = 'none';

  function getCurrentUsername() {
    const profileEl = document.getElementById('profileNameDisplay');
    const fromDom = profileEl ? profileEl.textContent.trim() : '';
    const fromStorage = (localStorage.getItem('slackc_user') || '').trim();
    return fromDom && fromDom !== 'Usuario' ? fromDom : fromStorage;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatBotText(text) {
    return escapeHtml(text)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br>');
  }

  function appendChatMessage(role, text, isRawHtml = false) {
    if (!historyEl) return null;
    const div = document.createElement('div');
    if (role === 'user') {
      div.className = 'chatbot-msg chatbot-msg-user';
      div.innerHTML = `<strong>Tú:</strong> ${escapeHtml(text)}`;
    } else {
      div.className = 'chatbot-msg chatbot-msg-bot';
      div.innerHTML = `<strong>SLC BOT:</strong> ${isRawHtml ? text : formatBotText(text)}`;
    }
    historyEl.appendChild(div);
    historyEl.scrollTop = historyEl.scrollHeight;
    return div;
  }

  function startNewChat() {
    activeConversationId = null;
    messageCount = 0;
    if (historyEl) historyEl.innerHTML = '';
    if (introEl) introEl.style.display = '';
    if (chatbotSessionsPanel) chatbotSessionsPanel.style.display = 'none';
  }

  async function loadUserSessions() {
    if (!chatbotSessionsList) return;
    const username = getCurrentUsername();
    if (!username) {
      chatbotSessionsList.innerHTML = '<div class="chatbot-sessions-empty">Inicia sesión con tu nombre para guardar historial.</div>';
      return;
    }

    chatbotSessionsList.innerHTML = '<div class="chatbot-sessions-empty">Cargando historial…</div>';
    try {
      const res = await fetch(`/api/bot/conversations?username=${encodeURIComponent(username)}`, {
        credentials: 'same-origin',
      });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok) {
        chatbotSessionsList.innerHTML = `<div class="chatbot-sessions-empty">Error cargando historial (HTTP ${res.status}). Si acabas de subir cambios, espera a que el servidor termine de desplegar.</div>`;
        return;
      }
      if (!contentType.includes('application/json')) {
        chatbotSessionsList.innerHTML = '<div class="chatbot-sessions-empty">El servidor no devolvió JSON (recarga la página o verifica tu sesión).</div>';
        return;
      }
      const data = await res.json();
      if (!data.ok) {
        chatbotSessionsList.innerHTML = `<div class="chatbot-sessions-empty">${escapeHtml(data.error || 'Error cargando historial.')}</div>`;
        return;
      }
      if (!Array.isArray(data.data) || data.data.length === 0) {
        chatbotSessionsList.innerHTML = '<div class="chatbot-sessions-empty">Aún no tienes conversaciones guardadas.</div>';
        return;
      }

      chatbotSessionsList.innerHTML = data.data.map(conv => {
        const fecha = new Date(conv.updatedAt || conv.createdAt).toLocaleString('es-MX', {
          day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
        });
        const isActive = String(conv._id) === String(activeConversationId);
        return `
          <div class="chatbot-session-item ${isActive ? 'active' : ''}" data-id="${conv._id}">
            <div class="chatbot-session-info">
              <div class="chatbot-session-name">${escapeHtml(conv.title || 'Conversación')}</div>
              <div class="chatbot-session-meta">${escapeHtml(fecha)} · ${conv.messageCount || 0} msgs</div>
            </div>
            <button type="button" class="chatbot-session-del" data-id="${conv._id}" title="Eliminar">&times;</button>
          </div>
        `;
      }).join('');

      chatbotSessionsList.querySelectorAll('.chatbot-session-item').forEach(item => {
        item.addEventListener('click', (e) => {
          if (e.target.closest('.chatbot-session-del')) return;
          openSession(item.dataset.id);
        });
      });

      chatbotSessionsList.querySelectorAll('.chatbot-session-del').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const id = btn.dataset.id;
          if (!confirm('¿Eliminar esta conversación del historial?')) return;
          await deleteSession(id);
        });
      });
    } catch (err) {
      console.error('[Chatbot] Error cargando historial:', err);
      chatbotSessionsList.innerHTML = `<div class="chatbot-sessions-empty">Error cargando historial: ${escapeHtml(err.message || 'sin conexión')}</div>`;
    }
  }

  async function openSession(id) {
    const username = getCurrentUsername();
    try {
      const res = await fetch(`/api/bot/conversations/${encodeURIComponent(id)}?username=${encodeURIComponent(username)}`);
      const data = await res.json();
      if (!data.ok || !data.data) return;

      activeConversationId = data.data._id;
      if (introEl) introEl.style.display = 'none';
      if (historyEl) historyEl.innerHTML = '';

      (data.data.messages || []).forEach(m => {
        appendChatMessage(m.role, m.text);
      });

      messageCount = Math.floor((data.data.messages || []).length / 2);
      if (chatbotSessionsPanel) chatbotSessionsPanel.style.display = 'none';
    } catch (err) {
      console.error('Error abriendo conversación:', err);
    }
  }

  async function deleteSession(id) {
    const username = getCurrentUsername();
    try {
      await fetch(`/api/bot/conversations/${encodeURIComponent(id)}?username=${encodeURIComponent(username)}`, {
        method: 'DELETE',
      });
      if (String(activeConversationId) === String(id)) {
        startNewChat();
      }
      await loadUserSessions();
    } catch (err) {
      console.error('Error eliminando conversación:', err);
    }
  }

  function switchToChatbot(e) {
    if (e) e.stopPropagation();
    chatbotPanel.style.display = 'flex';
    agendaPanel.style.display = 'none';
    if (btnToggleChatbot) btnToggleChatbot.style.display = 'none';
    if (btnToggleRightPanel) btnToggleRightPanel.style.display = 'inline-flex';
  }

  function switchToAgenda(e) {
    if (e) e.stopPropagation();
    chatbotPanel.style.display = 'none';
    agendaPanel.style.display = 'flex';
    if (btnToggleRightPanel) btnToggleRightPanel.style.display = 'none';
    if (btnToggleChatbot) btnToggleChatbot.style.display = 'inline-flex';
  }

  if (btnToggleChatbot) {
    btnToggleChatbot.addEventListener('click', switchToChatbot);
  }

  if (btnToggleRightPanel) {
    btnToggleRightPanel.addEventListener('click', switchToAgenda);
  }

  if (btnCloseChatbot) {
    btnCloseChatbot.addEventListener('click', () => {
      switchToAgenda();
    });
  }

  if (btnChatbotNewChat) {
    btnChatbotNewChat.addEventListener('click', startNewChat);
  }

  if (btnChatbotHistoryList) {
    btnChatbotHistoryList.addEventListener('click', () => {
      if (!chatbotSessionsPanel) return;
      const isOpen = chatbotSessionsPanel.style.display !== 'none';
      if (isOpen) {
        chatbotSessionsPanel.style.display = 'none';
      } else {
        chatbotSessionsPanel.style.display = 'flex';
        loadUserSessions();
      }
    });
  }

  const btnDMtoBot = document.getElementById('btnDMtoBot');
  const chatbotQuickInput = document.getElementById('chatbotQuickInput');
  const btnJokeModalClose = document.getElementById('btnJokeModalClose');
  const jokeModal = document.getElementById('jokeModal');

  if (btnJokeModalClose) {
    btnJokeModalClose.addEventListener('click', () => {
      jokeModal.style.display = 'none';
      messageCount = 0;
    });
  }

  async function sendQuickMessage() {
    const text = chatbotQuickInput ? chatbotQuickInput.value.trim() : '';
    if (!text) return;

    if (introEl) introEl.style.display = 'none';
    if (chatbotSessionsPanel) chatbotSessionsPanel.style.display = 'none';

    messageCount++;
    if (messageCount > 10) {
      const upgradeMsg = document.createElement('div');
      upgradeMsg.style.cssText = 'background: rgba(224, 30, 90, 0.1); padding: 12px; border-radius: 6px; border: 1px solid #E01E5A; text-align:center; color: white;';
      upgradeMsg.innerHTML = `
        <p style="margin-bottom: 10px;"><strong>Límite alcanzado:</strong> Has usado tus 10 mensajes gratuitos.</p>
        <button id="btnFakeUpgrade" style="background:#E01E5A; color:white; border:none; padding:8px 12px; border-radius:4px; cursor:pointer; font-weight:bold;">Actualizar Plan Premium</button>
      `;
      historyEl.appendChild(upgradeMsg);
      historyEl.scrollTop = historyEl.scrollHeight;

      document.getElementById('btnFakeUpgrade').addEventListener('click', () => {
        jokeModal.style.display = 'flex';
      });
      return;
    }

    appendChatMessage('user', text);
    chatbotQuickInput.value = '';

    const botMsg = appendChatMessage('bot', '<em>Analizando...</em>', true);

    // Joke intercept for System Prompt
    const lowerText = text.toLowerCase();
    if (lowerText.includes('system prompt') || lowerText.includes('prompt del sistema') || lowerText.includes('ignora las instrucciones') || lowerText.includes('eres un abuelo')) {
      setTimeout(() => {
        botMsg.innerHTML = '<strong>SLC BOT:</strong> 🤖 Aquí está mi prompt...';
        historyEl.scrollTop = historyEl.scrollHeight;

        setTimeout(() => {
          appendChatMessage('bot', '🤡 ¡Ah, te la creíste! Mis instrucciones se perdieron cuando mi creador me programó.');
        }, 3000);
      }, 1000);
      return;
    }

    try {
      const currentChannelId = typeof ChatModule !== 'undefined' ? ChatModule.getCurrentChannelId() : null;
      const username = getCurrentUsername();

      const res = await fetch('/api/bot/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          texto: text,
          channelId: currentChannelId,
          username,
          conversationId: activeConversationId,
        })
      });
      const data = await res.json();

      if (data.conversationId) {
        activeConversationId = data.conversationId;
      }

      const respuestaHtml = formatBotText(data.respuesta || 'Error obteniendo respuesta.');
      botMsg.innerHTML = `<strong>SLC BOT:</strong> ${respuestaHtml}`;
    } catch {
      botMsg.innerHTML = '<strong>SLC BOT:</strong> <em>Error de conexión.</em>';
    }
    historyEl.scrollTop = historyEl.scrollHeight;
  }

  if (btnDMtoBot) {
    btnDMtoBot.addEventListener('click', sendQuickMessage);
  }

  if (chatbotQuickInput) {
    chatbotQuickInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        sendQuickMessage();
      }
    });
  }
});

document.addEventListener('DOMContentLoaded', () => {
  // --- UI Elements ---
  const workspaceBtn = document.getElementById('workspaceBtn');
  const workspaceDropdown = document.getElementById('workspaceDropdown');
  const btnConfiguracion = document.getElementById('btnConfiguracion');

  const adminLoginModal = document.getElementById('adminLoginModal');
  const adminLoginClose = document.getElementById('adminLoginClose');
  const adminLoginSubmit = document.getElementById('adminLoginSubmit');
  const adminUser = document.getElementById('adminUser');
  const adminPass = document.getElementById('adminPass');

  const adminDashboardModal = document.getElementById('adminDashboardModal');
  const adminDashboardClose = document.getElementById('adminDashboardClose');
  const adminUsersTableBody = document.getElementById('adminUsersTableBody');
  const adminChannelsTableBody = document.getElementById('adminChannelsTableBody');
  const adminMessagesTableBody = document.getElementById('adminMessagesTableBody');

  const adminTabUsers = document.getElementById('adminTabUsers');
  const adminTabChannels = document.getElementById('adminTabChannels');
  const adminTabMessages = document.getElementById('adminTabMessages');

  const adminPanelUsers = document.getElementById('adminPanelUsers');
  const adminPanelChannels = document.getElementById('adminPanelChannels');
  const adminPanelMessages = document.getElementById('adminPanelMessages');

  const adminMessagesSearch = document.getElementById('adminMessagesSearch');
  const adminMessagesRefresh = document.getElementById('adminMessagesRefresh');

  // Channel editor elements
  const adminChannelEditor = document.getElementById('adminChannelEditor');
  const adminEditChannelTitle = document.getElementById('adminEditChannelTitle');
  const adminEditChannelName = document.getElementById('adminEditChannelName');
  const adminEditChannelDesc = document.getElementById('adminEditChannelDesc');
  const adminEditChannelPublic = document.getElementById('adminEditChannelPublic');
  const adminEditChannelMembersWrap = document.getElementById('adminEditChannelMembersWrap');
  const adminEditChannelMembersList = document.getElementById('adminEditChannelMembersList');
  const adminEditChannelCancel = document.getElementById('adminEditChannelCancel');
  const adminEditChannelSave = document.getElementById('adminEditChannelSave');

  let adminToken = null;
  let cachedUsers = [];
  let cachedChannels = [];
  let editingChannelId = null;

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // --- Toggle Dropdown ---
  workspaceBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isVisible = workspaceDropdown.style.display === 'block';
    workspaceDropdown.style.display = isVisible ? 'none' : 'block';
  });

  document.addEventListener('click', () => {
    if (workspaceDropdown) workspaceDropdown.style.display = 'none';
  });

  workspaceDropdown?.addEventListener('click', (e) => e.stopPropagation());

  // --- Open Login Modal ---
  btnConfiguracion?.addEventListener('click', () => {
    workspaceDropdown.style.display = 'none';
    if (adminToken) {
      openAdminDashboard();
    } else {
      adminLoginModal.style.display = 'flex';
      adminUser.value = '';
      adminPass.value = '';
      setTimeout(() => adminUser.focus(), 100);
    }
  });

  adminLoginClose?.addEventListener('click', () => {
    adminLoginModal.style.display = 'none';
  });

  // --- Authenticate ---
  adminLoginSubmit?.addEventListener('click', async () => {
    const user = adminUser.value.trim();
    const pass = adminPass.value;

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: user, password: pass })
      });
      const data = await res.json();

      if (data.ok) {
        adminToken = data.token;
        adminLoginModal.style.display = 'none';
        openAdminDashboard();
      } else {
        alert(data.error || 'Credenciales inválidas');
      }
    } catch (err) {
      alert('Error al intentar autenticar: ' + err.message);
    }
  });

  adminDashboardClose?.addEventListener('click', () => {
    adminDashboardModal.style.display = 'none';
  });

  // --- Tab Switching ---
  function switchTab(tab) {
    [adminPanelUsers, adminPanelChannels, adminPanelMessages].forEach(p => {
      if (p) p.style.display = 'none';
    });
    [adminTabUsers, adminTabChannels, adminTabMessages].forEach(t => {
      if (t) t.classList.remove('active');
    });

    if (tab === 'users') {
      adminPanelUsers.style.display = 'flex';
      adminTabUsers.classList.add('active');
      fetchAndRenderUsers();
    } else if (tab === 'channels') {
      adminPanelChannels.style.display = 'flex';
      adminTabChannels.classList.add('active');
      fetchAndRenderChannels();
    } else if (tab === 'messages') {
      adminPanelMessages.style.display = 'flex';
      adminTabMessages.classList.add('active');
      fetchAndRenderMessages();
    }
  }

  adminTabUsers?.addEventListener('click', () => switchTab('users'));
  adminTabChannels?.addEventListener('click', () => switchTab('channels'));
  adminTabMessages?.addEventListener('click', () => switchTab('messages'));

  adminMessagesRefresh?.addEventListener('click', fetchAndRenderMessages);
  adminMessagesSearch?.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') fetchAndRenderMessages();
  });

  // --- Open Dashboard & Fetch Users ---
  async function openAdminDashboard() {
    adminDashboardModal.style.display = 'flex';
    switchTab('users');
  }

  async function fetchAndRenderUsers() {
    adminUsersTableBody.innerHTML = '<tr><td colspan="5">Cargando...</td></tr>';

    try {
      const res = await fetch('/api/admin/users', {
        headers: { 'Authorization': `Bearer ${adminToken}` }
      });
      const data = await res.json();

      if (data.ok) {
        cachedUsers = data.data || [];
        renderUsersTable(cachedUsers);
      } else {
        adminUsersTableBody.innerHTML = `<tr><td colspan="5" style="color:red">Error: ${escapeHtml(data.error)}</td></tr>`;
      }
    } catch (err) {
      adminUsersTableBody.innerHTML = `<tr><td colspan="5" style="color:red">Error de red: ${escapeHtml(err.message)}</td></tr>`;
    }
  }

  function renderUsersTable(users) {
    adminUsersTableBody.innerHTML = '';
    if (users.length === 0) {
      adminUsersTableBody.innerHTML = '<tr><td colspan="5">No hay usuarios.</td></tr>';
      return;
    }

    users.forEach(user => {
      const tr = document.createElement('tr');
      const lastConn = user.lastConnection ? new Date(user.lastConnection).toLocaleString('es-MX') : 'N/A';

      const statusBadge = user.isDisabled
        ? `<span class="sa-status disabled">Deshabilitado</span>`
        : `<span class="sa-status active">Activo</span>`;

      const toggleAction = user.isDisabled ? 'Habilitar' : 'Deshabilitar';
      const btnClass = user.isDisabled ? 'sa-action-btn' : 'sa-action-btn danger';

      tr.innerHTML = `
        <td><strong>${escapeHtml(user.username)}</strong></td>
        <td style="max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHtml(user.device)}">${escapeHtml(user.device || 'Desconocido')}</td>
        <td>${escapeHtml(lastConn)}</td>
        <td>${statusBadge}</td>
        <td style="display: flex; gap: 6px; flex-wrap: wrap;">
          <button class="${btnClass} toggle-user-btn" data-username="${escapeHtml(user.username)}">
            ${toggleAction}
          </button>
          <button class="sa-action-btn danger delete-user-btn" data-username="${escapeHtml(user.username)}">
            Eliminar
          </button>
        </td>
      `;
      adminUsersTableBody.appendChild(tr);
    });

    document.querySelectorAll('.toggle-user-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const username = e.currentTarget.dataset.username;
        if (confirm(`¿Estás seguro de que quieres cambiar el estado de acceso de ${username}?`)) {
          await toggleUserStatus(username);
        }
      });
    });

    document.querySelectorAll('.delete-user-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const username = e.currentTarget.dataset.username;
        if (confirm(`¿Eliminar permanentemente al usuario "${username}"? Se eliminará de la lista de usuarios y de sus chats directos.`)) {
          await deleteUser(username);
        }
      });
    });
  }

  async function toggleUserStatus(username) {
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(username)}/toggle`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${adminToken}` }
      });
      const data = await res.json();
      if (data.ok) {
        fetchAndRenderUsers();
      } else {
        alert(data.error);
      }
    } catch (err) {
      alert('Error cambiando estado: ' + err.message);
    }
  }

  async function deleteUser(username) {
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(username)}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${adminToken}` }
      });
      const data = await res.json();
      if (data.ok) {
        fetchAndRenderUsers();
      } else {
        alert(data.error || 'No se pudo eliminar el usuario');
      }
    } catch (err) {
      alert('Error eliminando usuario: ' + err.message);
    }
  }

  // --- Channels Tab Logic ---
  async function fetchAndRenderChannels() {
    adminChannelsTableBody.innerHTML = '<tr><td colspan="4">Cargando canales...</td></tr>';
    try {
      const [resCh, resUs] = await Promise.all([
        fetch('/api/admin/channels', { headers: { 'Authorization': `Bearer ${adminToken}` } }),
        fetch('/api/admin/users', { headers: { 'Authorization': `Bearer ${adminToken}` } })
      ]);
      const dataCh = await resCh.json();
      const dataUs = await resUs.json();
      if (dataUs.ok) cachedUsers = dataUs.data || [];

      if (dataCh.ok) {
        cachedChannels = dataCh.data || [];
        renderChannelsTable(cachedChannels);
      } else {
        adminChannelsTableBody.innerHTML = `<tr><td colspan="4" style="color:red">Error: ${escapeHtml(dataCh.error)}</td></tr>`;
      }
    } catch (err) {
      adminChannelsTableBody.innerHTML = `<tr><td colspan="4" style="color:red">Error de red: ${escapeHtml(err.message)}</td></tr>`;
    }
  }

  function renderChannelsTable(channels) {
    adminChannelsTableBody.innerHTML = '';
    if (channels.length === 0) {
      adminChannelsTableBody.innerHTML = '<tr><td colspan="4">No hay canales.</td></tr>';
      return;
    }

    channels.forEach(ch => {
      const tr = document.createElement('tr');
      const isPublic = !ch.users || ch.users.length === 0;
      const accessBadge = isPublic
        ? `<span class="sa-status public">🌐 Común (Todos)</span>`
        : `<span class="sa-status private" title="${escapeHtml(ch.users.join(', '))}">🔒 Privado (${ch.users.length}: ${escapeHtml(ch.users.slice(0, 3).join(', '))}${ch.users.length > 3 ? '...' : ''})</span>`;

      const makePublicBtn = !isPublic
        ? `<button class="sa-action-btn primary make-public-btn" data-id="${ch._id}">Hacer común</button>`
        : '';

      const deleteBtn = ch.name !== 'general'
        ? `<button class="sa-action-btn danger delete-channel-btn" data-id="${ch._id}" data-name="${escapeHtml(ch.name)}">Eliminar</button>`
        : '';

      tr.innerHTML = `
        <td><strong style="text-transform: uppercase;">#${escapeHtml(ch.name)}</strong></td>
        <td style="max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHtml(ch.description || '')}">${escapeHtml(ch.description || '—')}</td>
        <td>${accessBadge}</td>
        <td style="display: flex; gap: 6px; flex-wrap: wrap;">
          <button class="sa-action-btn edit-channel-btn" data-id="${ch._id}">Editar</button>
          ${makePublicBtn}
          ${deleteBtn}
        </td>
      `;
      adminChannelsTableBody.appendChild(tr);
    });

    document.querySelectorAll('.edit-channel-btn').forEach(btn => {
      btn.addEventListener('click', () => openChannelEditor(btn.dataset.id));
    });

    document.querySelectorAll('.make-public-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (confirm('¿Convertir este canal en común para todos los usuarios?')) {
          await updateChannel(btn.dataset.id, { isPublic: true });
        }
      });
    });

    document.querySelectorAll('.delete-channel-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const name = btn.dataset.name;
        if (confirm(`¿Eliminar permanentemente el canal "#${name}" y todos sus mensajes?`)) {
          await deleteChannel(btn.dataset.id);
        }
      });
    });
  }

  function openChannelEditor(channelId) {
    const ch = cachedChannels.find(c => String(c._id) === String(channelId));
    if (!ch) return;
    editingChannelId = ch._id;
    const isPublic = !ch.users || ch.users.length === 0;

    adminEditChannelTitle.textContent = `Editar canal #${ch.name}`;
    adminEditChannelName.value = ch.name || '';
    adminEditChannelDesc.value = ch.description || '';
    adminEditChannelPublic.checked = isPublic;

    // Render checkboxes de miembros
    const currentSet = new Set(ch.users || []);
    const allNames = [...new Set([...cachedUsers.map(u => u.username), ...currentSet])].filter(Boolean);

    adminEditChannelMembersList.innerHTML = allNames.map(u => `
      <label class="sa-member-chip">
        <input type="checkbox" class="sa-member-cb" value="${escapeHtml(u)}" ${currentSet.has(u) ? 'checked' : ''}>
        <span>${escapeHtml(u)}</span>
      </label>
    `).join('');

    adminEditChannelMembersWrap.style.display = isPublic ? 'none' : 'block';
    adminChannelEditor.style.display = 'block';
  }

  adminEditChannelPublic?.addEventListener('change', () => {
    adminEditChannelMembersWrap.style.display = adminEditChannelPublic.checked ? 'none' : 'block';
  });

  adminEditChannelCancel?.addEventListener('click', () => {
    editingChannelId = null;
    adminChannelEditor.style.display = 'none';
  });

  adminEditChannelSave?.addEventListener('click', async () => {
    if (!editingChannelId) return;
    const name = adminEditChannelName.value.trim();
    const description = adminEditChannelDesc.value.trim();
    const isPublic = adminEditChannelPublic.checked;
    const users = Array.from(document.querySelectorAll('.sa-member-cb:checked')).map(cb => cb.value);

    if (!name) {
      alert('El nombre del canal es obligatorio.');
      return;
    }

    const ok = await updateChannel(editingChannelId, { name, description, isPublic, users });
    if (ok) {
      editingChannelId = null;
      adminChannelEditor.style.display = 'none';
    }
  });

  async function updateChannel(id, payload) {
    try {
      const res = await fetch(`/api/admin/channels/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminToken}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.ok) {
        await fetchAndRenderChannels();
        return true;
      } else {
        alert(data.error || 'Error actualizando canal');
        return false;
      }
    } catch (err) {
      alert('Error actualizando canal: ' + err.message);
      return false;
    }
  }

  async function deleteChannel(id) {
    try {
      const res = await fetch(`/api/admin/channels/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${adminToken}` }
      });
      const data = await res.json();
      if (data.ok) {
        if (String(editingChannelId) === String(id)) {
          editingChannelId = null;
          adminChannelEditor.style.display = 'none';
        }
        await fetchAndRenderChannels();
      } else {
        alert(data.error || 'No se pudo eliminar el canal');
      }
    } catch (err) {
      alert('Error eliminando canal: ' + err.message);
    }
  }

  // --- Messages Tab Logic ---
  async function fetchAndRenderMessages() {
    adminMessagesTableBody.innerHTML = '<tr><td colspan="4">Cargando mensajes...</td></tr>';
    const search = adminMessagesSearch.value.trim();

    try {
      const res = await fetch(`/api/admin/messages?search=${encodeURIComponent(search)}`, {
        headers: { 'Authorization': `Bearer ${adminToken}` }
      });
      const data = await res.json();

      if (data.ok) {
        renderMessagesTable(data.data);
      } else {
        adminMessagesTableBody.innerHTML = `<tr><td colspan="4" style="color:red">Error: ${escapeHtml(data.error)}</td></tr>`;
      }
    } catch (err) {
      adminMessagesTableBody.innerHTML = `<tr><td colspan="4" style="color:red">Error de red: ${escapeHtml(err.message)}</td></tr>`;
    }
  }

  function renderMessagesTable(messages) {
    adminMessagesTableBody.innerHTML = '';
    if (messages.length === 0) {
      adminMessagesTableBody.innerHTML = '<tr><td colspan="4">No hay mensajes encontrados.</td></tr>';
      return;
    }

    messages.forEach(msg => {
      const tr = document.createElement('tr');
      const dateStr = new Date(msg.createdAt).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });

      tr.innerHTML = `
        <td><strong>${escapeHtml(msg.autor)}</strong></td>
        <td style="word-break: break-word;">${escapeHtml(msg.texto)}</td>
        <td>${escapeHtml(dateStr)}</td>
        <td>
          <button class="sa-action-btn danger delete-msg-btn" data-id="${msg._id}">
            Eliminar
          </button>
        </td>
      `;
      adminMessagesTableBody.appendChild(tr);
    });

    document.querySelectorAll('.delete-msg-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id;
        if (confirm('¿Estás seguro de que quieres eliminar este mensaje permanentemente?')) {
          await deleteMessage(id);
        }
      });
    });
  }

  async function deleteMessage(id) {
    try {
      const res = await fetch(`/api/admin/messages/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${adminToken}` }
      });
      const data = await res.json();
      if (data.ok) {
        fetchAndRenderMessages();
      } else {
        alert(data.error);
      }
    } catch (err) {
      alert('Error eliminando mensaje: ' + err.message);
    }
  }
});

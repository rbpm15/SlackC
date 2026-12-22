'use strict';

const { Router }    = require('express');
const path          = require('path');
const fs            = require('fs');
const multer        = require('multer');
const Channel       = require('../models/Channel');
const Message       = require('../models/Message');
const Event         = require('../models/Event');
const { calcularFechaEvento, parsearFechaEspanol } = require('../services/dateUtils');

const router = Router();

// ══════════════════════════════════════════════════════════════
//  CANALES
// ══════════════════════════════════════════════════════════════

// GET /api/channels — lista todos los canales (no DMs)
router.get('/channels', async (req, res) => {
  try {
    const { user } = req.query;
    let query = { isDirectMessage: false };
    if (user && user !== 'admin') {
      // Retornar si es miembro o si es canal abierto a todos (users vacío)
      query.$or = [
        { users: user },
        { users: { $exists: true, $size: 0 } },
        { users: { $exists: false } }
      ];
    }
    
    let canales = await Channel.find(query)
      .sort({ createdAt: 1 }).lean();

    // Seed: crear canales por defecto si la BD está vacía
    if (canales.length === 0) {
      const defaults = [
        { name: 'general',    description: 'Canal de comunicación general del equipo' },
        { name: 'desarrollo', description: 'Código, PRs y automatizaciones' },
        { name: 'operaciones',description: 'Gestión de recursos y logística' },
      ];
      await Channel.insertMany(defaults);
      canales = await Channel.find({ isDirectMessage: false })
        .sort({ createdAt: 1 }).lean();
    }

    res.json({ ok: true, data: canales });
  } catch (err) {
    console.error('[API] GET /channels:', err.message);
    res.status(500).json({ ok: false, error: 'Error obteniendo canales.' });
  }
});

// POST /api/channels — crear nuevo canal
router.post('/channels', async (req, res) => {
  try {
    const { name, description, owner } = req.body;
    if (!name) return res.status(400).json({ ok: false, error: 'El nombre es obligatorio.' });

    const validOwner = (owner && owner.trim() !== '' && owner !== 'Anónimo') ? owner.trim() : (owner || null);
    const canal = await Channel.create({
      name: name.toLowerCase().replace(/\s+/g, '-').slice(0, 30),
      description: description || '',
      owner: validOwner,
      users: validOwner ? [validOwner] : [],
    });

    res.json({ ok: true, data: canal });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ ok: false, error: 'Ya existe un canal con ese nombre.' });
    }
    console.error('[API] POST /channels:', err.message);
    res.status(500).json({ ok: false, error: 'Error creando canal.' });
  }
});

// GET /api/channels/:id/members — lista los miembros de un canal
router.get('/channels/:id/members', async (req, res) => {
  try {
    const channel = await Channel.findById(req.params.id).lean();
    if (!channel) return res.status(404).json({ ok: false, error: 'Canal no encontrado' });
    
    let users = channel.users || [];
    if (channel.owner && channel.owner !== 'Anónimo' && !users.includes(channel.owner)) {
      users = [channel.owner, ...users];
    }
    res.json({ ok: true, owner: channel.owner || null, users });
  } catch (err) {
    console.error('[API] GET /channels/members:', err.message);
    res.status(500).json({ ok: false, error: 'Error al obtener miembros.' });
  }
});

// POST /api/channels/:id/members — agregar miembro
router.post('/channels/:id/members', async (req, res) => {
  try {
    const username = req.body.username?.trim();
    if (!username) return res.status(400).json({ ok: false, error: 'Nombre de usuario requerido' });
    
    const channel = await Channel.findById(req.params.id);
    if (!channel) return res.status(404).json({ ok: false, error: 'Canal no encontrado' });
    
    if (!channel.users) channel.users = [];
    if (!channel.owner || channel.owner === 'Anónimo') {
      channel.owner = username;
    }

    if (!channel.users.includes(username)) {
      channel.users.push(username);
      await channel.save();
    }
    res.json({ ok: true, data: channel, users: channel.users, owner: channel.owner });
  } catch (err) {
    console.error('[API] POST /channels/members:', err.message);
    res.status(500).json({ ok: false, error: 'Error al agregar miembro.' });
  }
});

// DELETE /api/channels/:id/members/:username — remover miembro
router.delete('/channels/:id/members/:username', async (req, res) => {
  try {
    const username = decodeURIComponent(req.params.username).trim();
    const channel = await Channel.findById(req.params.id);
    if (!channel) return res.status(404).json({ ok: false, error: 'Canal no encontrado' });
    
    if (channel.owner && channel.owner === username) {
      return res.status(400).json({ ok: false, error: 'No se puede expulsar al creador del canal.' });
    }

    if (channel.users && channel.users.includes(username)) {
      channel.users = channel.users.filter(u => u !== username);
      await channel.save();
    }
    res.json({ ok: true, data: channel, users: channel.users, owner: channel.owner });
  } catch (err) {
    console.error('[API] DELETE /channels/members:', err.message);
    res.status(500).json({ ok: false, error: 'Error al eliminar miembro.' });
  }
});

// ══════════════════════════════════════════════════════════════
//  MENSAJES DIRECTOS
// ══════════════════════════════════════════════════════════════

// GET /api/dm — obtener o crear un canal DM entre dos usuarios
router.get('/dm', async (req, res) => {
  try {
    const { userA, userB } = req.query;
    if (!userA || !userB) {
      return res.status(400).json({ ok: false, error: 'Se requieren userA y userB.' });
    }

    // Buscar DM existente (el array users contiene exactamente ambos nombres)
    const sorted = [userA, userB].sort();
    let dm = await Channel.findOne({
      isDirectMessage: true,
      users: { $all: sorted, $size: 2 },
    });

    if (!dm) {
      dm = await Channel.create({
        name:            `dm_${sorted.join('_')}`.toLowerCase().replace(/\s+/g, ''),
        description:     `Mensajes directos entre ${userA} y ${userB}`,
        isDirectMessage: true,
        users:           sorted,
      });
    }

    res.json({ ok: true, data: dm });
  } catch (err) {
    console.error('[API] GET /dm:', err.message);
    res.status(500).json({ ok: false, error: 'Error obteniendo DM.' });
  }
});

// GET /api/dm/list?user=... — listar todos los DMs de un usuario
router.get('/dm/list', async (req, res) => {
  try {
    const { user } = req.query;
    if (!user) return res.status(400).json({ ok: false, error: 'Se requiere user.' });

    const dms = await Channel.find({
      isDirectMessage: true,
      users: user,
    }).lean();

    res.json({ ok: true, data: dms });
  } catch (err) {
    console.error('[API] GET /dm/list:', err.message);
    res.status(500).json({ ok: false, error: 'Error listando DMs.' });
  }
});

const User          = require('../models/User');

// POST /api/users/register — registrar u actualizar alias de usuario
router.post('/users/register', async (req, res) => {
  try {
    const { username, oldUsername } = req.body;
    if (!username) return res.status(400).json({ ok: false, error: 'username es requerido' });
    
    const newName = username.trim().slice(0, 30);
    const oldName = oldUsername ? oldUsername.trim().slice(0, 30) : null;

    if (newName && newName !== 'SLC BOT' && newName !== 'Usuario') {
      // Verificar si el usuario está deshabilitado
      const existingUser = await User.findOne({ username: newName });
      if (existingUser && existingUser.isDisabled) {
        return res.status(403).json({ ok: false, error: 'Cuenta deshabilitada por el administrador.' });
      }

      // Registrar el nuevo nombre y actualizar metadatos
      await User.findOneAndUpdate(
        { username: newName },
        { 
          username: newName,
          lastConnection: new Date(),
          device: req.headers['user-agent'] || 'Unknown'
        },
        { upsert: true, new: true }
      );

      // Si cambió de nombre, hacer actualización en cascada
      if (oldName && oldName !== newName && oldName !== 'Usuario' && oldName !== 'SLC BOT') {
        // Borrar el alias viejo de la colección de usuarios
        await User.deleteOne({ username: oldName });

        // Actualizar todos sus mensajes anteriores
        await Message.updateMany({ autor: oldName }, { autor: newName });

        // Actualizar todos sus eventos anteriores en la agenda
        await Event.updateMany({ autor: oldName }, { autor: newName });

        // Actualizar su nombre en los canales de Mensajes Directos (DMs)
        await Channel.updateMany(
          { users: oldName },
          { $set: { "users.$[elem]": newName } },
          { arrayFilters: [{ elem: oldName }] }
        );
      }
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[API] POST /users/register:', err.message);
    res.status(500).json({ ok: false, error: 'Error registrando o actualizando usuario.' });
  }
});

// GET /api/users — listar todos los usuarios conocidos (autores de mensajes o miembros de canales)
router.get('/users', async (req, res) => {
  try {
    const dbUsers = await User.find().distinct('username');
    const mUsers = await Message.find().distinct('autor');
    const cUsers = await Channel.find().distinct('users');
    // Combinar y quitar duplicados
    const allUsers = [...new Set([...dbUsers, ...mUsers, ...cUsers])];
    // Filtrar falsy values o bots
    const filter = allUsers.filter(u => u && u !== 'SLC BOT' && u !== 'Usuario');
    res.json({ ok: true, data: filter });
  } catch (err) {
    console.error('[API] GET /users:', err.message);
    res.status(500).json({ ok: false, error: 'Error listando usuarios.' });
  }
});

// ══════════════════════════════════════════════════════════════
//  MENSAJES
// ══════════════════════════════════════════════════════════════

// GET /api/messages?channelId=...
router.get('/messages', async (req, res) => {
  try {
    const { channelId } = req.query;
    if (!channelId) return res.json({ ok: true, data: [] });

    const mensajes = await Message.find({ channelId })
      .sort({ createdAt: 1 })
      .limit(100)
      .lean();

    res.json({ ok: true, data: mensajes });
  } catch (err) {
    console.error('[API] GET /messages:', err.message);
    res.status(500).json({ ok: false, error: 'Error obteniendo mensajes.' });
  }
});

// POST /api/messages — enviar mensaje vía REST (fallback / offline sync)
router.post('/messages', async (req, res) => {
  try {
    const { channelId, autor, texto, archivo, tmpId } = req.body;
    if ((!texto && !archivo) || !channelId) {
      return res.status(400).json({ ok: false, error: 'Texto o archivo y channelId son requeridos.' });
    }

    const msg = await Message.create({
      channelId,
      autor: autor || 'Anónimo',
      texto: texto || '',
      archivo: archivo || null,
      tmpId: tmpId || '',
      tipo: 'usuario',
    });

    const io = req.app.get('io');
    if (io) {
      io.to(channelId).emit('mensaje_recibido', {
        _id: msg._id.toString(),
        tmpId: msg.tmpId,
        autor: msg.autor,
        texto: msg.texto,
        archivo: msg.archivo,
        channelId: msg.channelId.toString(),
        tieneEvento: false,
        createdAt: msg.createdAt,
      });
    }

    res.json({ ok: true, data: msg });
  } catch (err) {
    console.error('[API] POST /messages:', err.message);
    res.status(500).json({ ok: false, error: 'Error guardando mensaje.' });
  }
});

// ══════════════════════════════════════════════════════════════
//  SUBIDA DE ARCHIVOS / ADJUNTOS
// ══════════════════════════════════════════════════════════════
const uploadsDir = path.join(__dirname, '..', 'public', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadsDir);
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname);
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const baseName = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 50);
    cb(null, `${uniqueSuffix}_${baseName}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 30 * 1024 * 1024 } // 30MB
});

// POST /api/upload — subir archivo adjunto
router.post('/upload', upload.single('archivo'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ ok: false, error: 'No se subió ningún archivo.' });
    }

    const fileData = {
      url: `/uploads/${req.file.filename}`,
      nombre: req.file.originalname,
      mimetype: req.file.mimetype,
      tamano: req.file.size
    };

    res.json({ ok: true, file: fileData });
  } catch (err) {
    console.error('[API] Error en subida de archivo:', err.message);
    res.status(500).json({ ok: false, error: 'Error procesando archivo adjunto.' });
  }
});

// ══════════════════════════════════════════════════════════════
//  BÚSQUEDA
// ══════════════════════════════════════════════════════════════

// GET /api/search?q=...
router.get('/search', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    if (q.length < 2) return res.json({ ok: true, data: { mensajes: [], canales: [] } });

    const regex = new RegExp(q, 'i');

    const [mensajes, canales] = await Promise.all([
      Message.find({ texto: regex })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      Channel.find({ name: regex })
        .sort({ name: 1 })
        .limit(10)
        .lean(),
    ]);

    res.json({ ok: true, data: { mensajes, canales } });
  } catch (err) {
    console.error('[API] GET /search:', err.message);
    res.status(500).json({ ok: false, error: 'Error en la búsqueda.' });
  }
});

// ══════════════════════════════════════════════════════════════
//  EVENTOS / AGENDA
// ══════════════════════════════════════════════════════════════

// GET /api/events (filtra eventos cuya fecha ya pasó)
router.get('/events', async (req, res) => {
  try {
    // ----------------------------------------------------
    // Soporte para consultas n8n (flujo de notificaciones)
    // ----------------------------------------------------
    if (req.query.date === 'today' || req.query.date_exact || req.query.notification_status) {
      let filter = {};
      
      if (req.query.notification_status) filter.notification_status = req.query.notification_status;
      if (req.query.event_type) filter.event_type = req.query.event_type;
      
      if (req.query.date === 'today') {
        const start = new Date(); start.setHours(0,0,0,0);
        const end = new Date(); end.setHours(23,59,59,999);
        filter.fechaEvento = { $gte: start, $lte: end };
      } else if (req.query.date_exact) {
        // Formato esperado: YYYY-MM-DD
        const start = new Date(req.query.date_exact); start.setHours(0,0,0,0);
        const end = new Date(req.query.date_exact); end.setHours(23,59,59,999);
        filter.fechaEvento = { $gte: start, $lte: end };
      }
      
      const evs = await Event.find(filter).lean();
      return res.json({ ok: true, data: evs });
    }
    // ----------------------------------------------------

    const ahora = new Date();
    const inicioHoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), 0, 0, 0);

    // 1. Eliminar eventos pasados (días anteriores a hoy)
    await Event.deleteMany({
      $or: [
        { fechaEvento: { $lt: inicioHoy } },
        { fechaExpiracion: { $lt: ahora } },
      ]
    });

    // 2. Limpiar o migrar eventos antiguos/legacy que no tienen fecha calculada
    const legacyEvents = await Event.find({ fechaEvento: null, fechaExpiracion: null });
    for (const leg of legacyEvents) {
      const resFecha = calcularFechaEvento(leg.dia, leg.hora, leg.createdAt ? new Date(leg.createdAt) : ahora, false);
      if (resFecha.fechaEvento) {
        if (resFecha.fechaEvento < inicioHoy) {
          await Event.deleteOne({ _id: leg._id });
        } else {
          await Event.updateOne({ _id: leg._id }, { 
            fechaEvento: resFecha.fechaEvento,
            diaNum: leg.diaNum || resFecha.diaNum,
            mes: resFecha.mes,
            anio: resFecha.anio
          });
        }
      } else if (resFecha.fechaExpiracion) {
        if (resFecha.fechaExpiracion < ahora) {
          await Event.deleteOne({ _id: leg._id });
        } else {
          await Event.updateOne({ _id: leg._id }, { fechaExpiracion: resFecha.fechaExpiracion });
        }
      } else {
        // Evento sin fecha detectable: si se creó hace más de 7 días, considerarlo expirado
        const createdMs = leg.createdAt ? new Date(leg.createdAt).getTime() : 0;
        if (ahora.getTime() - createdMs > 7 * 24 * 60 * 60 * 1000) {
          await Event.deleteOne({ _id: leg._id });
        }
      }
    }

    // 3. Obtener solo eventos vigentes (próximos)
    let eventos = await Event.find({
      $or: [
        // Eventos con fecha exacta que son hoy o posteriores
        { fechaEvento: { $gte: inicioHoy } },
        // Eventos vagos con fecha de expiración que aún no ha pasado
        { fechaEvento: null, fechaExpiracion: { $gte: ahora } },
        // Eventos sin fecha definida aún vigentes
        { fechaEvento: null, fechaExpiracion: null },
      ]
    })
      .sort({ fechaEvento: 1 })
      .limit(50)
      .lean();

    // Sincronizar lectura desde Google Calendar
    try {
      const { fetchGoogleCalendarEvents } = require('../services/googleCalendar');
      const gcalEvents = await fetchGoogleCalendarEvents();
      
      const knownGcalIds = new Set(eventos.map(e => e.gcalEventId).filter(Boolean));
      const knownKeys = new Set(eventos.map(e => `${(e.titulo || '').toLowerCase().trim()}_${e.diaNum || ''}`));

      const filteredGcalEvents = gcalEvents.filter(ge => {
        const realId = ge.id.replace('gcal-', '');
        if (knownGcalIds.has(realId)) return false;
        
        const key = `${(ge.titulo || '').toLowerCase().trim()}_${ge.diaNum || ''}`;
        if (knownKeys.has(key)) return false;

        return true;
      });

      // Combinar eventos evitando duplicados
      eventos = [...eventos, ...filteredGcalEvents];
      
      // Re-ordenar combinados
      eventos.sort((a, b) => {
        const da = a.fechaEvento ? new Date(a.fechaEvento).getTime() : 0;
        const db = b.fechaEvento ? new Date(b.fechaEvento).getTime() : 0;
        return da - db;
      });
      
    } catch (gcalErr) {
      console.error('[Google Calendar] Error integrando eventos en GET:', gcalErr.message);
    }
      
    res.json({ ok: true, data: eventos });
  } catch (err) {
    console.error('[API] GET /events:', err.message);
    res.status(500).json({ ok: false, error: 'Error obteniendo eventos.' });
  }
});

// POST /api/events
router.post('/events', async (req, res) => {
  try {
    const { 
      titulo, dia, diaNum, mes, anio, hora, autor, fuente, desc,
      fechaEvento: clientFechaEvento,
      estado, notasSeguimiento,
      event_type, contact_method, notification_status, client_email, client_phone, client_name, personalized_message
    } = req.body;
    const finalTitulo = desc ? `${titulo} - ${desc}` : titulo;
    
    let evento = await Event.findOne({ titulo: finalTitulo, dia: dia });

    if (evento) {
      // Deduplicación de autor
      const autores = evento.autor.split(',').map(a => a.trim()).filter(Boolean);
      const authAdd = autor || 'Usuario';
      if (!autores.includes(authAdd)) {
        autores.push(authAdd);
        evento.autor = autores.join(', ');
      }
      await evento.save();
    } else {
      let fechaEvento = null;
      let fechaExpiracion = null;
      let finalDiaNum = (diaNum !== undefined && diaNum !== null) ? Number(diaNum) : null;
      let finalMes = (mes !== undefined && mes !== null) ? Number(mes) : null;
      let finalAnio = (anio !== undefined && anio !== null) ? Number(anio) : null;
      const hoy = new Date();

      if (clientFechaEvento) {
        fechaEvento = new Date(clientFechaEvento);
      } else if (dia) {
        const resFecha = calcularFechaEvento(dia, hora, hoy, true);
        fechaEvento = resFecha.fechaEvento;
        fechaExpiracion = resFecha.fechaExpiracion;
        if (resFecha.diaNum && !finalDiaNum) finalDiaNum = resFecha.diaNum;
        if (resFecha.mes !== null && resFecha.mes !== undefined && finalMes === null) finalMes = resFecha.mes;
        if (resFecha.anio && !finalAnio) finalAnio = resFecha.anio;
      }

      if (!fechaEvento && !fechaExpiracion && finalDiaNum) {
        const { parsearHoraInicio, crearFechaMexico } = require('../services/dateUtils');
        const { horas, minutos } = parsearHoraInicio(hora || '');
        let m = finalMes !== null ? finalMes : hoy.getMonth();
        let a = finalAnio || hoy.getFullYear();
        fechaEvento = crearFechaMexico(a, m, finalDiaNum, horas, minutos, 0);
        if (fechaEvento < hoy) {
          fechaEvento = crearFechaMexico(a, m + 1, finalDiaNum, horas, minutos, 0);
        }
      }

      // No permitir registrar eventos con fecha que ya ha pasado
      const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate(), 0, 0, 0);
      if (fechaEvento && fechaEvento < inicioHoy) {
        return res.status(400).json({ ok: false, error: 'No se pueden registrar eventos en fechas que ya han pasado.' });
      }

      evento = await Event.create({
        titulo: finalTitulo,
        dia: dia,
        diaNum: finalDiaNum,
        mes: finalMes,
        anio: finalAnio,
        hora: hora,
        autor: autor || 'Usuario',
        fuente: fuente || 'manual',
        fechaEvento,
        fechaExpiracion,
        event_type: event_type || 'internal',
        contact_method: contact_method || 'none',
        notification_status: notification_status || 'none',
        client_email: client_email || '',
        client_phone: client_phone || '',
        client_name: client_name || '',
        personalized_message: personalized_message || '',
        estado: estado || 'pendiente',
        notasSeguimiento: notasSeguimiento || '',
      });
      
      // Sincronizar con Google Calendar de fondo y guardar el ID para no duplicarlo al leer
      const { addEventToGoogleCalendar } = require('../services/googleCalendar');
      addEventToGoogleCalendar(evento).then(async (gRes) => {
        if (gRes && gRes.id) {
          await Event.findByIdAndUpdate(evento._id, { gcalEventId: gRes.id });
        }
      }).catch(e => console.error(e));
    }
    
    const io = req.app.get('io');
    if (io) {
      io.emit('evento_detectado', evento);
    }
    res.json({ ok: true, data: evento });
  } catch (err) {
    console.error('[API] POST /events:', err.message);
    res.status(500).json({ ok: false, error: 'Error creando evento.' });
  }
});

// PATCH /api/events/:id
router.patch('/events/:id', async (req, res) => {
  try {
    const upds = req.body;
    const ev = await Event.findByIdAndUpdate(req.params.id, { $set: upds }, { new: true });
    if (!ev) return res.status(404).json({ ok: false, error: 'Evento no encontrado' });

    const io = req.app.get('io');
    if (io) {
      io.emit('evento_actualizado', ev);
    }

    res.json({ ok: true, data: ev });
  } catch (err) {
    console.error('[API] PATCH /events/:id:', err.message);
    res.status(500).json({ ok: false, error: 'Error actualizando evento.' });
  }
});

// DELETE /api/events/:id
router.delete('/events/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const { deleteGoogleCalendarEvent } = require('../services/googleCalendar');

    if (id.startsWith('gcal-')) {
      await deleteGoogleCalendarEvent(id);
      return res.json({ ok: true });
    }

    const ev = await Event.findById(id);
    if (ev) {
      if (ev.gcalEventId) {
        await deleteGoogleCalendarEvent(ev.gcalEventId);
      }
      await ev.deleteOne();
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('[API] DELETE /events/:id:', err.message);
    res.status(500).json({ ok: false, error: 'Error eliminando evento.' });
  }
});

// POST /api/bot/chat (Chatbot Panel direct interaction + historial por usuario)
router.post('/bot/chat', async (req, res) => {
  try {
    const { texto, channelId, username, conversationId } = req.body;
    if (!texto) return res.status(400).json({ ok: false, error: 'Texto requerido.' });

    const BotConversation = require('../models/BotConversation');
    const { chatConBot, resumirConversacion } = require('../services/agendaAI');

    // Detectar si pide resumen
    const esResumen = /\b(resumen|resum[eé]|resumir|qu[eé]\s+se\s+habl[oó]|qu[eé]\s+pas[oó]|lo\s+importante|puntos\s+clave)\b/i.test(texto.toLowerCase());

    let respuesta;
    if (esResumen) {
      const inicioHoy = new Date();
      inicioHoy.setHours(0, 0, 0, 0);
      const msgs = await Message.find({
        createdAt: { $gte: inicioHoy },
        tipo: 'usuario',
      }).sort({ createdAt: 1 }).limit(200).lean();
      respuesta = await resumirConversacion(msgs);
    } else {
      // Obtener contexto de mensajes recientes
      let mensajesRecientes = [];
      if (channelId) {
        mensajesRecientes = await Message.find({ channelId })
          .sort({ createdAt: -1 }).limit(15).lean();
        mensajesRecientes = mensajesRecientes.reverse().filter(m => m.autor !== 'SLC BOT');
      }
      respuesta = await chatConBot(texto, { mensajesRecientes });
    }

    // Guardar en historial del usuario si se indicó username
    let savedConversation = null;
    const cleanUser = (username || '').trim();
    if (cleanUser) {
      if (conversationId) {
        savedConversation = await BotConversation.findOne({ _id: conversationId, username: cleanUser }).catch(() => null);
      }
      if (!savedConversation) {
        savedConversation = new BotConversation({
          username: cleanUser,
          title: texto.trim().slice(0, 48) + (texto.trim().length > 48 ? '…' : ''),
          messages: [],
        });
      }
      savedConversation.messages.push({ role: 'user', text: texto, createdAt: new Date() });
      savedConversation.messages.push({ role: 'bot', text: respuesta, createdAt: new Date() });
      await savedConversation.save();
    }

    res.json({
      ok: true,
      respuesta,
      conversationId: savedConversation ? savedConversation._id.toString() : null,
      title: savedConversation ? savedConversation.title : null,
    });
  } catch (err) {
    console.error('[API] POST /bot/chat:', err.message);
    res.status(500).json({ ok: false, error: 'Error interno del bot.' });
  }
});

// GET /api/bot/conversations?username=... (lista historial de chats del usuario)
router.get('/bot/conversations', async (req, res) => {
  try {
    const BotConversation = require('../models/BotConversation');
    const username = (req.query.username || '').trim();
    if (!username) return res.json({ ok: true, data: [] });

    const convs = await BotConversation.find({ username })
      .sort({ updatedAt: -1 })
      .limit(50)
      .lean();

    const data = convs.map(c => ({
      _id: c._id,
      title: c.title,
      messageCount: (c.messages || []).length,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }));

    res.json({ ok: true, data });
  } catch (err) {
    console.error('[API] GET /bot/conversations:', err.message);
    res.status(500).json({ ok: false, error: 'Error obteniendo historial.' });
  }
});

// GET /api/bot/conversations/:id?username=... (detalle de una conversación pasada)
router.get('/bot/conversations/:id', async (req, res) => {
  try {
    const BotConversation = require('../models/BotConversation');
    const username = (req.query.username || '').trim();
    const query = { _id: req.params.id };
    if (username) query.username = username;

    const conv = await BotConversation.findOne(query).lean();
    if (!conv) return res.status(404).json({ ok: false, error: 'Conversación no encontrada.' });

    res.json({ ok: true, data: conv });
  } catch (err) {
    console.error('[API] GET /bot/conversations/:id:', err.message);
    res.status(500).json({ ok: false, error: 'Error cargando conversación.' });
  }
});

// DELETE /api/bot/conversations/:id?username=... (eliminar una conversación del historial)
router.delete('/bot/conversations/:id', async (req, res) => {
  try {
    const BotConversation = require('../models/BotConversation');
    const username = (req.query.username || '').trim();
    const query = { _id: req.params.id };
    if (username) query.username = username;

    await BotConversation.findOneAndDelete(query);
    res.json({ ok: true });
  } catch (err) {
    console.error('[API] DELETE /bot/conversations/:id:', err.message);
    res.status(500).json({ ok: false, error: 'Error eliminando conversación.' });
  }
});

// ══════════════════════════════════════════════════════════════
//  ADMINISTRACIÓN
// ══════════════════════════════════════════════════════════════

// Helper de autorización Superadmin
function isSuperadmin(req) {
  return req.headers['authorization'] === 'Bearer superadmin_token_123';
}

// Admin Login
router.post('/admin/login', (req, res) => {
  const { username, password } = req.body;
  if (username === 'admin' && password === 'Sl@ckC_2026_Secure$Admin!99') {
    res.json({ ok: true, token: 'superadmin_token_123' });
  } else {
    res.status(401).json({ ok: false, error: 'Credenciales inválidas' });
  }
});

// Admin Get Users
router.get('/admin/users', async (req, res) => {
  if (!isSuperadmin(req)) {
    return res.status(403).json({ ok: false, error: 'No autorizado' });
  }
  try {
    const users = await User.find().sort({ lastConnection: -1 }).lean();
    res.json({ ok: true, data: users });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Admin Toggle Disable User
router.post('/admin/users/:username/toggle', async (req, res) => {
  if (!isSuperadmin(req)) {
    return res.status(403).json({ ok: false, error: 'No autorizado' });
  }
  try {
    const user = await User.findOne({ username: req.params.username });
    if (!user) return res.status(404).json({ ok: false, error: 'Usuario no encontrado' });
    
    user.isDisabled = !user.isDisabled;
    await user.save();
    res.json({ ok: true, isDisabled: user.isDisabled });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Admin Delete User
router.delete('/admin/users/:username', async (req, res) => {
  if (!isSuperadmin(req)) {
    return res.status(403).json({ ok: false, error: 'No autorizado' });
  }
  try {
    const username = decodeURIComponent(req.params.username).trim();
    const deleted = await User.findOneAndDelete({ username });
    if (!deleted) {
      return res.status(404).json({ ok: false, error: 'Usuario no encontrado' });
    }

    // Limpiar referencias en canales grupales y eliminar sus DMs
    await Channel.updateMany({ isDirectMessage: false }, { $pull: { users: username } });
    await Channel.deleteMany({ isDirectMessage: true, users: username });

    const io = req.app.get('io');
    if (io) {
      io.emit('usuario_eliminado', { username });
      io.emit('canales_actualizados', {});
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Admin Get Channels
router.get('/admin/channels', async (req, res) => {
  if (!isSuperadmin(req)) {
    return res.status(403).json({ ok: false, error: 'No autorizado' });
  }
  try {
    const channels = await Channel.find({ isDirectMessage: false })
      .sort({ createdAt: 1 })
      .lean();
    res.json({ ok: true, data: channels });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Admin Update Channel (nombre, descripción, común de todos o privado con miembros)
router.put('/admin/channels/:id', async (req, res) => {
  if (!isSuperadmin(req)) {
    return res.status(403).json({ ok: false, error: 'No autorizado' });
  }
  try {
    const channel = await Channel.findById(req.params.id);
    if (!channel) return res.status(404).json({ ok: false, error: 'Canal no encontrado' });

    const { name, description, isPublic, users, owner } = req.body;

    if (typeof name === 'string' && name.trim()) {
      const cleanName = name.toLowerCase().trim().replace(/\s+/g, '-').slice(0, 30);
      channel.name = cleanName;
    }
    if (typeof description === 'string') {
      channel.description = description.trim();
    }

    if (isPublic === true) {
      // Canal común para todos
      channel.users = [];
      channel.owner = null;
    } else if (isPublic === false) {
      const cleanUsers = Array.isArray(users)
        ? [...new Set(users.map(u => String(u).trim()).filter(Boolean))]
        : (channel.users || []);
      channel.users = cleanUsers;
      if (owner !== undefined) {
        channel.owner = owner ? String(owner).trim() : null;
      } else if (!channel.owner && cleanUsers.length > 0) {
        channel.owner = cleanUsers[0];
      }
    }

    await channel.save();

    const io = req.app.get('io');
    if (io) {
      io.emit('canales_actualizados', { channelId: channel._id.toString(), channel });
    }

    res.json({ ok: true, data: channel });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ ok: false, error: 'Ya existe otro canal con ese nombre.' });
    }
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Admin Delete Channel
router.delete('/admin/channels/:id', async (req, res) => {
  if (!isSuperadmin(req)) {
    return res.status(403).json({ ok: false, error: 'No autorizado' });
  }
  try {
    const channel = await Channel.findById(req.params.id);
    if (!channel) return res.status(404).json({ ok: false, error: 'Canal no encontrado' });

    if (channel.name === 'general') {
      return res.status(400).json({ ok: false, error: 'No se puede eliminar el canal #general.' });
    }

    await Message.deleteMany({ channelId: channel._id });
    await Channel.findByIdAndDelete(channel._id);

    const io = req.app.get('io');
    if (io) {
      io.emit('canales_actualizados', { deletedChannelId: channel._id.toString() });
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Admin Get Messages
router.get('/admin/messages', async (req, res) => {
  if (req.headers['authorization'] !== 'Bearer superadmin_token_123') {
    return res.status(403).json({ ok: false, error: 'No autorizado' });
  }
  try {
    const search = req.query.search || '';
    let query = {};
    if (search) {
      query.texto = new RegExp(search, 'i');
    }
    
    const messages = await Message.find(query)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
      
    res.json({ ok: true, data: messages });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Admin Delete Message
router.delete('/admin/messages/:id', async (req, res) => {
  if (req.headers['authorization'] !== 'Bearer superadmin_token_123') {
    return res.status(403).json({ ok: false, error: 'No autorizado' });
  }
  try {
    const msg = await Message.findByIdAndDelete(req.params.id);
    if (msg) {
      // Opcional: Emitir por socket para borrar en tiempo real del DOM a los clientes conectados si se necesita
      const io = req.app.get('io');
      if (io) {
        io.emit('mensaje_eliminado', { _id: req.params.id, channelId: msg.channelId });
      }
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

module.exports = router;

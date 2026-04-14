const express = require('express');
const router = express.Router();
const pool = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { ROLE_HIERARCHY } = require('../middleware/permissions');

// ─── GET /api/chat/channels ──────────────────────────────────
router.get('/channels', authenticate, async (req, res) => {
  try {
    const userLevel = ROLE_HIERARCHY[req.user.role] ?? 0;

    const [channels] = await pool.execute(
      `SELECT id, name, slug, description, type, icon, is_readonly, sort_order
       FROM chat_channels
       ORDER BY sort_order ASC, name ASC`
    );

    // Filtrar canais por nível de acesso
    const accessible = channels.filter(ch => {
      const required = ROLE_HIERARCHY[ch.min_role] ?? 0;
      return userLevel >= required;
    });

    res.json(accessible);
  } catch (err) {
    console.error('[Chat] Erro ao listar canais:', err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── GET /api/chat/channels/:slug/messages ───────────────────
router.get('/channels/:slug/messages', authenticate, async (req, res) => {
  try {
    const [channels] = await pool.execute(
      'SELECT * FROM chat_channels WHERE slug = ?', [req.params.slug]
    );
    if (channels.length === 0) return res.status(404).json({ error: 'Canal não encontrado.' });

    const channel = channels[0];
    const userLevel = ROLE_HIERARCHY[req.user.role] ?? 0;
    const requiredLevel = ROLE_HIERARCHY[channel.min_role] ?? 0;

    if (userLevel < requiredLevel) {
      return res.status(403).json({ error: 'Sem acesso a este canal.' });
    }

    const before = req.query.before ? parseInt(req.query.before) : null;
    const limit = 50;

    let query, params;
    if (before) {
      query = `SELECT cm.id, cm.message, cm.created_at, cm.edited_at,
               u.id AS user_id, u.username, u.role, u.avatar_url
               FROM chat_messages cm
               JOIN users u ON cm.user_id = u.id
               WHERE cm.channel_id = ? AND cm.deleted = FALSE AND cm.id < ?
               ORDER BY cm.id DESC LIMIT ?`;
      params = [channel.id, before, limit];
    } else {
      query = `SELECT cm.id, cm.message, cm.created_at, cm.edited_at,
               u.id AS user_id, u.username, u.role, u.avatar_url
               FROM chat_messages cm
               JOIN users u ON cm.user_id = u.id
               WHERE cm.channel_id = ? AND cm.deleted = FALSE
               ORDER BY cm.id DESC LIMIT ?`;
      params = [channel.id, limit];
    }

    const [messages] = await pool.execute(query, params);

    res.json({ channel, messages: messages.reverse() });
  } catch (err) {
    console.error('[Chat] Erro ao buscar mensagens:', err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── DELETE /api/chat/messages/:id (staff) ───────────────────
router.delete('/messages/:id', authenticate, async (req, res) => {
  try {
    const isStaffUser = ['helper', 'moderator', 'admin', 'owner'].includes(req.user.role);
    const [msgs] = await pool.execute('SELECT * FROM chat_messages WHERE id = ?', [req.params.id]);

    if (msgs.length === 0) return res.status(404).json({ error: 'Mensagem não encontrada.' });

    const msg = msgs[0];

    // Só a staff ou o próprio autor podem deletar
    if (!isStaffUser && msg.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Sem permissão.' });
    }

    await pool.execute('UPDATE chat_messages SET deleted = TRUE WHERE id = ?', [msg.id]);

    res.json({ message: 'Mensagem removida.' });
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

module.exports = router;

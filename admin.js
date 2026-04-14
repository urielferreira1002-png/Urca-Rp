const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const xss = require('xss');
const pool = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { isStaff, isAdmin } = require('../middleware/permissions');
const { addLog, addNotification } = require('../utils/helpers');

// ─── GET /api/admin/stats ────────────────────────────────────
router.get('/stats', authenticate, isStaff, async (req, res) => {
  try {
    const [[users]] = await pool.execute('SELECT COUNT(*) AS total FROM users');
    const [[active_users]] = await pool.execute('SELECT COUNT(*) AS total FROM users WHERE status = "active"');
    const [[pending_whitelist]] = await pool.execute('SELECT COUNT(*) AS total FROM whitelist_applications WHERE status = "pending"');
    const [[open_tickets]] = await pool.execute('SELECT COUNT(*) AS total FROM tickets WHERE status NOT IN ("closed")');
    const [[pending_reports]] = await pool.execute('SELECT COUNT(*) AS total FROM reports WHERE status = "pending"');
    const [[total_announcements]] = await pool.execute('SELECT COUNT(*) AS total FROM announcements WHERE published = TRUE');

    // Novos usuários nos últimos 7 dias
    const [[new_users_week]] = await pool.execute(
      'SELECT COUNT(*) AS total FROM users WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)'
    );

    res.json({
      users: users.total,
      active_users: active_users.total,
      pending_whitelist: pending_whitelist.total,
      open_tickets: open_tickets.total,
      pending_reports: pending_reports.total,
      total_announcements: total_announcements.total,
      new_users_week: new_users_week.total
    });
  } catch (err) {
    console.error('[Admin] Erro em stats:', err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── GET /api/admin/users ────────────────────────────────────
router.get('/users', authenticate, isStaff, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = 20;
    const offset = (page - 1) * limit;
    const search = req.query.search ? `%${req.query.search}%` : null;
    const role = req.query.role || null;

    let where = 'WHERE 1=1';
    const params = [];

    if (search) {
      where += ' AND (u.username LIKE ? OR u.email LIKE ?)';
      params.push(search, search);
    }
    if (role) {
      where += ' AND u.role = ?';
      params.push(role);
    }

    const [rows] = await pool.execute(
      `SELECT u.id, u.username, u.email, u.role, u.status, u.player_id, u.created_at, u.last_login
       FROM users u ${where}
       ORDER BY u.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const [[{ total }]] = await pool.execute(
      `SELECT COUNT(*) AS total FROM users u ${where}`,
      params
    );

    res.json({ users: rows, total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    console.error('[Admin] Erro ao listar usuários:', err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── PUT /api/admin/users/:id/role ──────────────────────────
router.put('/users/:id/role', authenticate, isAdmin, [
  body('role').isIn(['player', 'vip', 'helper', 'moderator', 'admin']).withMessage('Cargo inválido.')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    // Não pode mudar o próprio cargo
    if (parseInt(req.params.id) === req.user.id) {
      return res.status(400).json({ error: 'Você não pode alterar o seu próprio cargo.' });
    }

    // Owner não pode ter cargo alterado
    const [target] = await pool.execute('SELECT id, username, role FROM users WHERE id = ?', [req.params.id]);
    if (target.length === 0) return res.status(404).json({ error: 'Usuário não encontrado.' });
    if (target[0].role === 'owner') return res.status(403).json({ error: 'Não é possível alterar o cargo do Owner.' });

    await pool.execute('UPDATE users SET role = ? WHERE id = ?', [req.body.role, req.params.id]);

    await addNotification(
      parseInt(req.params.id),
      'Seu cargo foi alterado',
      `Seu cargo foi atualizado para: ${req.body.role}.`,
      'info'
    );

    await addLog(req.user.id, 'USER_ROLE_CHANGE', 'user', parseInt(req.params.id), {
      old_role: target[0].role,
      new_role: req.body.role,
      target_user: target[0].username
    }, req);

    res.json({ message: 'Cargo atualizado com sucesso!' });
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── PUT /api/admin/users/:id/ban ───────────────────────────
router.put('/users/:id/ban', authenticate, isAdmin, [
  body('reason').trim().isLength({ min: 5 }).withMessage('Informe o motivo do banimento.')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    if (parseInt(req.params.id) === req.user.id) {
      return res.status(400).json({ error: 'Você não pode banir a si mesmo.' });
    }

    const [target] = await pool.execute('SELECT id, username, role FROM users WHERE id = ?', [req.params.id]);
    if (target.length === 0) return res.status(404).json({ error: 'Usuário não encontrado.' });
    if (target[0].role === 'owner') return res.status(403).json({ error: 'Não é possível banir o Owner.' });

    await pool.execute(
      'UPDATE users SET status = "banned", ban_reason = ? WHERE id = ?',
      [xss(req.body.reason), req.params.id]
    );

    await addLog(req.user.id, 'USER_BAN', 'user', parseInt(req.params.id), {
      reason: req.body.reason,
      target_user: target[0].username
    }, req);

    res.json({ message: 'Usuário banido.' });
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── PUT /api/admin/users/:id/unban ─────────────────────────
router.put('/users/:id/unban', authenticate, isAdmin, async (req, res) => {
  try {
    await pool.execute(
      'UPDATE users SET status = "active", ban_reason = NULL WHERE id = ?',
      [req.params.id]
    );

    await addNotification(parseInt(req.params.id), 'Conta reativada', 'Sua conta foi reativada. Bem-vindo de volta!', 'success');
    await addLog(req.user.id, 'USER_UNBAN', 'user', parseInt(req.params.id), null, req);

    res.json({ message: 'Usuário desbanido.' });
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── GET /api/admin/announcements ───────────────────────────
router.get('/announcements', authenticate, isStaff, async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT a.*, u.username AS author_username
       FROM announcements a JOIN users u ON a.author_id = u.id
       ORDER BY a.created_at DESC LIMIT 50`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── POST /api/admin/announcements ──────────────────────────
router.post('/announcements', authenticate, isStaff, [
  body('title').trim().isLength({ min: 5, max: 200 }).withMessage('Título deve ter entre 5 e 200 caracteres.'),
  body('content').isLength({ min: 10 }).withMessage('Conteúdo deve ter ao menos 10 caracteres.'),
  body('type').isIn(['news', 'update', 'warning', 'event', 'maintenance']).withMessage('Tipo inválido.')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { title, content, type, pinned } = req.body;

  try {
    const [result] = await pool.execute(
      'INSERT INTO announcements (author_id, title, content, type, pinned) VALUES (?, ?, ?, ?, ?)',
      [req.user.id, xss(title), xss(content), type, pinned ? 1 : 0]
    );

    await addLog(req.user.id, 'ANNOUNCEMENT_CREATE', 'announcement', result.insertId, { title }, req);

    res.status(201).json({ message: 'Anúncio publicado!', id: result.insertId });
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── DELETE /api/admin/announcements/:id ────────────────────
router.delete('/announcements/:id', authenticate, isStaff, async (req, res) => {
  try {
    await pool.execute('DELETE FROM announcements WHERE id = ?', [req.params.id]);
    res.json({ message: 'Anúncio removido.' });
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── GET /api/admin/logs ─────────────────────────────────────
router.get('/logs', authenticate, isAdmin, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = 50;
    const offset = (page - 1) * limit;

    const [rows] = await pool.execute(
      `SELECT sl.id, sl.action, sl.entity_type, sl.entity_id, sl.ip_address, sl.created_at, sl.details,
              u.username
       FROM system_logs sl
       LEFT JOIN users u ON sl.user_id = u.id
       ORDER BY sl.created_at DESC LIMIT ? OFFSET ?`,
      [limit, offset]
    );

    const [[{ total }]] = await pool.execute('SELECT COUNT(*) AS total FROM system_logs');

    res.json({ logs: rows, total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

module.exports = router;

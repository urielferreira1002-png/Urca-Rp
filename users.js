const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const xss = require('xss');
const pool = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { addLog } = require('../utils/helpers');

// ─── GET /api/users/profile ──────────────────────────────────
router.get('/profile', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id, username, email, role, status, player_id, avatar_url, bio, created_at, last_login
       FROM users WHERE id = ?`,
      [req.user.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Usuário não encontrado.' });

    // Estatísticas do usuário
    const [[tickets]] = await pool.execute(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN status != "closed" THEN 1 ELSE 0 END) AS open_total
       FROM tickets WHERE user_id = ?`,
      [req.user.id]
    );
    const [[whitelist]] = await pool.execute(
      'SELECT status FROM whitelist_applications WHERE user_id = ? ORDER BY created_at DESC LIMIT 1', [req.user.id]
    );

    res.json({
      user: rows[0],
      stats: {
        total_tickets: tickets.total,
        open_tickets: Number(tickets.open_total || 0),
        whitelist_status: whitelist ? whitelist.status : null
      }
    });
  } catch (err) {
    console.error('[Users] Erro em /profile:', err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── PUT /api/users/profile ──────────────────────────────────
router.put('/profile', authenticate, [
  body('bio').optional().isLength({ max: 300 }).withMessage('Bio não pode ter mais de 300 caracteres.'),
  body('avatar_url').optional().isURL().withMessage('URL de avatar inválida.')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { bio, avatar_url } = req.body;

  try {
    const safeBio = bio ? xss(bio) : null;

    await pool.execute(
      'UPDATE users SET bio = COALESCE(?, bio), avatar_url = COALESCE(?, avatar_url) WHERE id = ?',
      [safeBio, avatar_url || null, req.user.id]
    );

    await addLog(req.user.id, 'UPDATE_PROFILE', 'user', req.user.id, null, req);

    res.json({ message: 'Perfil atualizado com sucesso!' });
  } catch (err) {
    console.error('[Users] Erro ao atualizar perfil:', err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── GET /api/users/notifications ───────────────────────────
router.get('/notifications', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    console.error('[Users] Erro em /notifications:', err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── PUT /api/users/notifications/read ──────────────────────
router.put('/notifications/read', authenticate, async (req, res) => {
  try {
    await pool.execute(
      'UPDATE notifications SET read_at = NOW() WHERE user_id = ? AND read_at IS NULL',
      [req.user.id]
    );
    res.json({ message: 'Notificações marcadas como lidas.' });
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── GET /api/users/:id/public ──────────────────────────────
router.get('/:id/public', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT id, username, role, avatar_url, bio, created_at FROM users WHERE id = ? AND status = "active"',
      [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Usuário não encontrado.' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

module.exports = router;

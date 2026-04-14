const express = require('express');
const router = express.Router();
const pool = require('../config/database');
const { authenticate } = require('../middleware/auth');

// GET /api/announcements (público)
router.get('/', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const [rows] = await pool.execute(
      `SELECT a.id, a.title, a.content, a.type, a.pinned, a.created_at,
              u.username AS author_username, u.role AS author_role
       FROM announcements a
       JOIN users u ON a.author_id = u.id
       WHERE a.published = TRUE
       ORDER BY a.pinned DESC, a.created_at DESC
       LIMIT ?`,
      [Math.min(limit, 50)]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// GET /api/announcements/:id
router.get('/:id', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT a.*, u.username AS author_username, u.role AS author_role
       FROM announcements a JOIN users u ON a.author_id = u.id
       WHERE a.id = ? AND a.published = TRUE`,
      [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Anúncio não encontrado.' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

module.exports = router;

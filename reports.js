const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const xss = require('xss');
const pool = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { isStaff } = require('../middleware/permissions');
const { addLog, addNotification } = require('../utils/helpers');

// ─── POST /api/reports ───────────────────────────────────────
router.post('/', authenticate, [
  body('reported_player').trim().isLength({ min: 2, max: 100 }).withMessage('Nome do jogador inválido.'),
  body('category').isIn(['cheating', 'harassment', 'metagaming', 'powergaming', 'rdm', 'vdm', 'exploits', 'other'])
    .withMessage('Categoria inválida.'),
  body('description').isLength({ min: 50 }).withMessage('Descrição deve ter ao menos 50 caracteres.')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { reported_player, category, description, evidence_url } = req.body;

  try {
    const [result] = await pool.execute(
      `INSERT INTO reports (reporter_id, reported_player, category, description, evidence_url)
       VALUES (?, ?, ?, ?, ?)`,
      [
        req.user.id,
        xss(reported_player),
        category,
        xss(description),
        evidence_url ? xss(evidence_url) : null
      ]
    );

    await addLog(req.user.id, 'REPORT_CREATE', 'report', result.insertId, { reported_player, category }, req);

    res.status(201).json({
      message: 'Denúncia registrada com sucesso! A staff irá analisar em breve.',
      id: result.insertId
    });
  } catch (err) {
    console.error('[Reports] Erro ao criar:', err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── GET /api/reports/my ─────────────────────────────────────
router.get('/my', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT r.id, r.reported_player, r.category, r.status, r.created_at, r.reviewer_notes, r.reviewed_at,
              u.username AS reviewer_username
       FROM reports r
       LEFT JOIN users u ON r.reviewer_id = u.id
       WHERE r.reporter_id = ?
       ORDER BY r.created_at DESC`,
      [req.user.id]
    );
    res.json({ reports: rows });
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── GET /api/reports (staff) ────────────────────────────────
router.get('/', authenticate, isStaff, async (req, res) => {
  try {
    const status = req.query.status || 'pending';
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = 20;
    const offset = (page - 1) * limit;

    const [rows] = await pool.execute(
      `SELECT r.*, u.username AS reporter_username, rv.username AS reviewer_username
       FROM reports r
       JOIN users u ON r.reporter_id = u.id
       LEFT JOIN users rv ON r.reviewer_id = rv.id
       WHERE r.status = ?
       ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
      [status, limit, offset]
    );

    const [[{ total }]] = await pool.execute(
      'SELECT COUNT(*) AS total FROM reports WHERE status = ?', [status]
    );

    res.json({ reports: rows, total, page });
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── PUT /api/reports/:id/review (staff) ─────────────────────
router.put('/:id/review', authenticate, isStaff, [
  body('status').isIn(['investigating', 'resolved', 'dismissed']).withMessage('Status inválido.'),
  body('reviewer_notes').optional().isLength({ max: 1000 })
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { status, reviewer_notes } = req.body;

  try {
    const [rows] = await pool.execute('SELECT * FROM reports WHERE id = ?', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Denúncia não encontrada.' });

    const report = rows[0];

    await pool.execute(
      `UPDATE reports SET status = ?, reviewer_id = ?, reviewer_notes = ?, reviewed_at = NOW()
       WHERE id = ?`,
      [status, req.user.id, reviewer_notes ? xss(reviewer_notes) : null, report.id]
    );

    await addNotification(
      report.reporter_id,
      'Atualização na sua Denúncia',
      `Sua denúncia foi ${status === 'resolved' ? 'resolvida' : status === 'dismissed' ? 'encerrada' : 'marcada como em investigação'}.`,
      status === 'resolved' ? 'success' : 'info',
      '/reports.html'
    );

    await addLog(req.user.id, 'REPORT_REVIEW', 'report', report.id, { status }, req);

    res.json({ message: 'Denúncia atualizada.' });
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

module.exports = router;

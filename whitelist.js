const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const xss = require('xss');
const pool = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { isStaff } = require('../middleware/permissions');
const { addLog, addNotification } = require('../utils/helpers');

// ─── POST /api/whitelist ─────────────────────────────────────
router.post('/', authenticate, [
  body('character_name').trim().isLength({ min: 3, max: 100 }).withMessage('Nome do personagem deve ter entre 3 e 100 caracteres.'),
  body('character_age').isInt({ min: 18, max: 80 }).withMessage('Idade do personagem deve ser entre 18 e 80.'),
  body('character_backstory').isLength({ min: 100 }).withMessage('Backstory deve ter ao menos 100 caracteres.'),
  body('rp_experience').isLength({ min: 50 }).withMessage('Experiência com RP deve ter ao menos 50 caracteres.'),
  body('server_knowledge').isLength({ min: 50 }).withMessage('Conhecimento sobre o servidor deve ter ao menos 50 caracteres.'),
  body('rules_accepted').equals('true').withMessage('Você deve aceitar as regras do servidor.')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    // Verificar se já tem aplicação pendente ou aprovada
    const [existing] = await pool.execute(
      'SELECT id, status FROM whitelist_applications WHERE user_id = ? ORDER BY created_at DESC LIMIT 1',
      [req.user.id]
    );

    if (existing.length > 0) {
      const last = existing[0];
      if (last.status === 'pending') {
        return res.status(409).json({ error: 'Você já possui uma aplicação pendente de análise.' });
      }
      if (last.status === 'approved') {
        return res.status(409).json({ error: 'Sua whitelist já foi aprovada.' });
      }
    }

    const { character_name, character_age, character_backstory, rp_experience, server_knowledge } = req.body;

    const [result] = await pool.execute(
      `INSERT INTO whitelist_applications
       (user_id, character_name, character_age, character_backstory, rp_experience, server_knowledge, rules_accepted)
       VALUES (?, ?, ?, ?, ?, ?, TRUE)`,
      [
        req.user.id,
        xss(character_name),
        parseInt(character_age),
        xss(character_backstory),
        xss(rp_experience),
        xss(server_knowledge)
      ]
    );

    await addLog(req.user.id, 'WHITELIST_SUBMIT', 'whitelist', result.insertId, { character_name }, req);

    res.status(201).json({
      message: 'Aplicação de whitelist enviada com sucesso! Aguarde a análise da staff.',
      id: result.insertId
    });
  } catch (err) {
    console.error('[Whitelist] Erro ao enviar:', err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── GET /api/whitelist/my ───────────────────────────────────
router.get('/my', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT wa.*, u.username AS reviewer_username
       FROM whitelist_applications wa
       LEFT JOIN users u ON wa.reviewer_id = u.id
       WHERE wa.user_id = ?
       ORDER BY wa.created_at DESC LIMIT 5`,
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── GET /api/whitelist (staff) ──────────────────────────────
router.get('/', authenticate, isStaff, async (req, res) => {
  try {
    const status = req.query.status || 'pending';
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = 20;
    const offset = (page - 1) * limit;

    const [rows] = await pool.execute(
      `SELECT wa.id, wa.character_name, wa.character_age, wa.status, wa.created_at, wa.reviewed_at,
              u.username, u.id AS user_id,
              r.username AS reviewer_username
       FROM whitelist_applications wa
       JOIN users u ON wa.user_id = u.id
       LEFT JOIN users r ON wa.reviewer_id = r.id
       WHERE wa.status = ?
       ORDER BY wa.created_at ASC
       LIMIT ? OFFSET ?`,
      [status, limit, offset]
    );

    const [[{ total }]] = await pool.execute(
      'SELECT COUNT(*) AS total FROM whitelist_applications WHERE status = ?',
      [status]
    );

    res.json({ applications: rows, total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── GET /api/whitelist/:id (staff) ─────────────────────────
router.get('/:id', authenticate, isStaff, async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT wa.*, u.username, u.email, u.created_at AS user_created_at,
              r.username AS reviewer_username
       FROM whitelist_applications wa
       JOIN users u ON wa.user_id = u.id
       LEFT JOIN users r ON wa.reviewer_id = r.id
       WHERE wa.id = ?`,
      [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Aplicação não encontrada.' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── PUT /api/whitelist/:id/review (staff) ───────────────────
router.put('/:id/review', authenticate, isStaff, [
  body('status').isIn(['approved', 'rejected', 'revision']).withMessage('Status inválido.'),
  body('reviewer_notes').optional().isLength({ max: 1000 }).withMessage('Nota não pode ter mais de 1000 caracteres.')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { status, reviewer_notes } = req.body;

  try {
    const [rows] = await pool.execute(
      'SELECT wa.*, u.username FROM whitelist_applications wa JOIN users u ON wa.user_id = u.id WHERE wa.id = ?',
      [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Aplicação não encontrada.' });

    const app = rows[0];

    await pool.execute(
      `UPDATE whitelist_applications
       SET status = ?, reviewer_id = ?, reviewer_notes = ?, reviewed_at = NOW()
       WHERE id = ?`,
      [status, req.user.id, reviewer_notes ? xss(reviewer_notes) : null, req.params.id]
    );

    // Notificar o usuário
    const statusMessages = {
      approved: 'Parabéns! Sua whitelist foi APROVADA! Bem-vindo à Urca RP! 🎉',
      rejected: 'Sua aplicação de whitelist foi recusada. Veja as notas da staff.',
      revision: 'Sua aplicação de whitelist precisa de revisão. Verifique as observações.'
    };

    await addNotification(
      app.user_id,
      'Resultado da Whitelist',
      statusMessages[status],
      status === 'approved' ? 'success' : status === 'rejected' ? 'error' : 'warning',
      '/whitelist.html'
    );

    // Se aprovado, atualizar o papel do usuário
    if (status === 'approved') {
      await pool.execute(
        'UPDATE users SET role = "player" WHERE id = ? AND role = "player"',
        [app.user_id]
      );
    }

    await addLog(req.user.id, 'WHITELIST_REVIEW', 'whitelist', parseInt(req.params.id), { status, applicant: app.username }, req);

    res.json({ message: `Aplicação ${status === 'approved' ? 'aprovada' : status === 'rejected' ? 'recusada' : 'marcada para revisão'} com sucesso!` });
  } catch (err) {
    console.error('[Whitelist] Erro ao revisar:', err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

module.exports = router;

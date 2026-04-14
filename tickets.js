const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const xss = require('xss');
const pool = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { isStaff } = require('../middleware/permissions');
const { addLog, addNotification } = require('../utils/helpers');

function generateTicketNumber() {
  const prefix = 'TKT';
  const date = new Date();
  const dateStr = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  const random = Math.floor(Math.random() * 9000) + 1000;
  return `${prefix}-${dateStr}-${random}`;
}

// ─── POST /api/tickets ───────────────────────────────────────
router.post('/', authenticate, [
  body('category').isIn(['support', 'report', 'question', 'appeal', 'bug', 'other']).withMessage('Categoria inválida.'),
  body('subject').trim().isLength({ min: 5, max: 200 }).withMessage('Assunto deve ter entre 5 e 200 caracteres.'),
  body('message').trim().isLength({ min: 20 }).withMessage('Mensagem deve ter ao menos 20 caracteres.')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { category, subject, message, priority } = req.body;

  try {
    // Limitar tickets abertos por usuário
    const [[{ open_count }]] = await pool.execute(
      'SELECT COUNT(*) AS open_count FROM tickets WHERE user_id = ? AND status != "closed"',
      [req.user.id]
    );

    if (open_count >= 3) {
      return res.status(429).json({ error: 'Você já tem 3 tickets abertos. Feche um antes de abrir outro.' });
    }

    const ticketNumber = generateTicketNumber();
    const safeSubject = xss(subject);
    const safeMessage = xss(message);
    const safePriority = ['low', 'medium', 'high', 'urgent'].includes(priority) ? priority : 'medium';

    const [ticketResult] = await pool.execute(
      `INSERT INTO tickets (ticket_number, user_id, category, subject, priority)
       VALUES (?, ?, ?, ?, ?)`,
      [ticketNumber, req.user.id, category, safeSubject, safePriority]
    );

    await pool.execute(
      `INSERT INTO ticket_messages (ticket_id, user_id, message, is_staff_response)
       VALUES (?, ?, ?, FALSE)`,
      [ticketResult.insertId, req.user.id, safeMessage]
    );

    await addLog(req.user.id, 'TICKET_CREATE', 'ticket', ticketResult.insertId, { ticket_number: ticketNumber, subject: safeSubject }, req);

    res.status(201).json({
      message: 'Ticket criado com sucesso!',
      ticket_id: ticketResult.insertId,
      ticket_number: ticketNumber
    });
  } catch (err) {
    console.error('[Tickets] Erro ao criar:', err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── GET /api/tickets ────────────────────────────────────────
router.get('/', authenticate, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = 15;
    const offset = (page - 1) * limit;

    // Staff vê todos, usuário comum vê só os seus
    const isStaffUser = ['helper', 'moderator', 'admin', 'owner'].includes(req.user.role);

    let query, params;

    if (isStaffUser && req.query.all === 'true') {
      query = `SELECT t.*, u.username, a.username AS assigned_username,
               (SELECT COUNT(*) FROM ticket_messages WHERE ticket_id = t.id) AS reply_count
               FROM tickets t
               JOIN users u ON t.user_id = u.id
               LEFT JOIN users a ON t.assigned_to = a.id
               ${req.query.status ? 'WHERE t.status = ?' : ''}
               ORDER BY t.updated_at DESC LIMIT ? OFFSET ?`;
      params = req.query.status ? [req.query.status, limit, offset] : [limit, offset];
    } else {
      query = `SELECT t.*, a.username AS assigned_username,
               (SELECT COUNT(*) FROM ticket_messages WHERE ticket_id = t.id) AS reply_count
               FROM tickets t
               LEFT JOIN users a ON t.assigned_to = a.id
               WHERE t.user_id = ?
               ORDER BY t.updated_at DESC LIMIT ? OFFSET ?`;
      params = [req.user.id, limit, offset];
    }

    const [rows] = await pool.execute(query, params);

    res.json({ tickets: rows, page });
  } catch (err) {
    console.error('[Tickets] Erro ao listar:', err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── GET /api/tickets/:id ────────────────────────────────────
router.get('/:id', authenticate, async (req, res) => {
  try {
    const isStaffUser = ['helper', 'moderator', 'admin', 'owner'].includes(req.user.role);

    const [tickets] = await pool.execute(
      `SELECT t.*, u.username, a.username AS assigned_username
       FROM tickets t
       JOIN users u ON t.user_id = u.id
       LEFT JOIN users a ON t.assigned_to = a.id
       WHERE t.id = ?`,
      [req.params.id]
    );

    if (tickets.length === 0) return res.status(404).json({ error: 'Ticket não encontrado.' });

    const ticket = tickets[0];

    // Verificar permissão
    if (!isStaffUser && ticket.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Sem permissão para ver este ticket.' });
    }

    const [messages] = await pool.execute(
      `SELECT tm.*, u.username, u.role, u.avatar_url
       FROM ticket_messages tm
       JOIN users u ON tm.user_id = u.id
       WHERE tm.ticket_id = ?
       ORDER BY tm.created_at ASC`,
      [req.params.id]
    );

    res.json({ ticket, messages });
  } catch (err) {
    console.error('[Tickets] Erro ao buscar ticket:', err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── POST /api/tickets/:id/reply ─────────────────────────────
router.post('/:id/reply', authenticate, [
  body('message').trim().isLength({ min: 1, max: 2000 }).withMessage('Mensagem inválida.')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const isStaffUser = ['helper', 'moderator', 'admin', 'owner'].includes(req.user.role);

    const [tickets] = await pool.execute('SELECT * FROM tickets WHERE id = ?', [req.params.id]);
    if (tickets.length === 0) return res.status(404).json({ error: 'Ticket não encontrado.' });

    const ticket = tickets[0];

    if (!isStaffUser && ticket.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Sem permissão.' });
    }

    if (ticket.status === 'closed') {
      return res.status(400).json({ error: 'Este ticket está fechado.' });
    }

    const safeMessage = xss(req.body.message);

    const [msgResult] = await pool.execute(
      `INSERT INTO ticket_messages (ticket_id, user_id, message, is_staff_response)
       VALUES (?, ?, ?, ?)`,
      [ticket.id, req.user.id, safeMessage, isStaffUser]
    );

    // Atualizar status
    const newStatus = isStaffUser ? 'waiting_user' : 'in_progress';
    await pool.execute(
      'UPDATE tickets SET status = ?, updated_at = NOW() WHERE id = ?',
      [newStatus, ticket.id]
    );

    // Notificar o dono do ticket (se a resposta for da staff)
    if (isStaffUser && ticket.user_id !== req.user.id) {
      await addNotification(
        ticket.user_id,
        'Resposta no seu Ticket',
        `Seu ticket #${ticket.ticket_number} recebeu uma resposta da staff.`,
        'info',
        `/ticket-detail.html?id=${ticket.id}`
      );
    }

    const [[newMsg]] = await pool.execute(
      `SELECT tm.*, u.username, u.role, u.avatar_url
       FROM ticket_messages tm JOIN users u ON tm.user_id = u.id
       WHERE tm.id = ?`,
      [msgResult.insertId]
    );

    await addLog(req.user.id, 'TICKET_REPLY', 'ticket', ticket.id, null, req);

    res.status(201).json({ message: 'Resposta enviada!', data: newMsg });
  } catch (err) {
    console.error('[Tickets] Erro ao responder:', err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── PUT /api/tickets/:id/close ──────────────────────────────
router.put('/:id/close', authenticate, async (req, res) => {
  try {
    const isStaffUser = ['helper', 'moderator', 'admin', 'owner'].includes(req.user.role);

    const [tickets] = await pool.execute('SELECT * FROM tickets WHERE id = ?', [req.params.id]);
    if (tickets.length === 0) return res.status(404).json({ error: 'Ticket não encontrado.' });

    const ticket = tickets[0];

    if (!isStaffUser && ticket.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Sem permissão.' });
    }

    await pool.execute(
      'UPDATE tickets SET status = "closed", closed_at = NOW() WHERE id = ?',
      [ticket.id]
    );

    await addLog(req.user.id, 'TICKET_CLOSE', 'ticket', ticket.id, null, req);

    res.json({ message: 'Ticket fechado.' });
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

// ─── PUT /api/tickets/:id/assign (staff) ─────────────────────
router.put('/:id/assign', authenticate, isStaff, async (req, res) => {
  try {
    await pool.execute(
      'UPDATE tickets SET assigned_to = ?, status = "in_progress" WHERE id = ?',
      [req.user.id, req.params.id]
    );
    res.json({ message: 'Ticket atribuído a você.' });
  } catch (err) {
    res.status(500).json({ error: 'Erro interno do servidor.' });
  }
});

module.exports = router;

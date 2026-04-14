const pool = require('../config/database');

async function addLog(userId, action, entityType = null, entityId = null, details = null, req = null) {
  try {
    const ip = req ? (req.headers['x-forwarded-for'] || req.socket.remoteAddress || null) : null;
    const userAgent = req ? (req.headers['user-agent'] || null) : null;
    await pool.execute(
      `INSERT INTO system_logs (user_id, action, entity_type, entity_id, details, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [userId || null, action, entityType, entityId, details ? JSON.stringify(details) : null, ip, userAgent]
    );
  } catch (err) {
    console.error('[Logger] Erro ao registrar log:', err.message);
  }
}

async function addNotification(userId, title, message, type = 'info', link = null) {
  try {
    await pool.execute(
      `INSERT INTO notifications (user_id, title, message, type, link) VALUES (?, ?, ?, ?, ?)`,
      [userId, title, message, type, link]
    );
  } catch (err) {
    console.error('[Notif] Erro ao criar notificação:', err.message);
  }
}

module.exports = { addLog, addNotification };

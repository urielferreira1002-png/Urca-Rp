const mysql = require('mysql2/promise');
require('dotenv').config();

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'urca_rp',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
  timezone: '-03:00'
});

pool.getConnection()
  .then(conn => {
    console.log('[DB] Conexão com MySQL estabelecida com sucesso.');
    conn.release();
  })
  .catch(err => {
    console.error('[DB] Erro ao conectar ao MySQL:', err.message);
  });

module.exports = pool;

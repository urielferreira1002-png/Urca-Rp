const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
require('dotenv').config();

async function run() {
  const config = {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    charset: 'utf8mb4',
    multipleStatements: true
  };

  const dbName = process.env.DB_NAME || 'urca_rp';
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf8');

  let serverConnection;
  let dbConnection;

  try {
    serverConnection = await mysql.createConnection(config);
    await serverConnection.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await serverConnection.end();

    dbConnection = await mysql.createConnection({
      ...config,
      database: dbName
    });

    await dbConnection.query(schema);
    await ensureInitialAdmin(dbConnection);

    console.log(`[setup-db] Banco \`${dbName}\` configurado com sucesso.`);
  } catch (error) {
    console.error('[setup-db] Falha ao configurar o banco:', error.message);
    process.exitCode = 1;
  } finally {
    if (serverConnection) {
      try { await serverConnection.end(); } catch {}
    }
    if (dbConnection) {
      try { await dbConnection.end(); } catch {}
    }
  }
}

async function ensureInitialAdmin(connection) {
  const username = process.env.ADMIN_USERNAME || 'owner';
  const email = process.env.ADMIN_EMAIL || 'owner@urca-rp.local';
  const plainPassword = process.env.ADMIN_PASSWORD || 'Owner123';
  const passwordHash = await bcrypt.hash(plainPassword, 12);

  const [existing] = await connection.execute(
    'SELECT id, role FROM users WHERE username = ? OR email = ? LIMIT 1',
    [username, email]
  );

  if (existing.length === 0) {
    await connection.execute(
      `INSERT INTO users (username, email, password, role, status)
       VALUES (?, ?, ?, 'owner', 'active')`,
      [username, email, passwordHash]
    );
    console.log(`[setup-db] Conta inicial criada: ${username} / ${email}`);
    return;
  }

  await connection.execute(
    `UPDATE users
     SET username = ?, email = ?, role = 'owner', status = 'active'
     WHERE id = ?`,
    [username, email, existing[0].id]
  );

  console.log(`[setup-db] Conta inicial já existia e foi promovida para owner: ${username}`);
}

run();

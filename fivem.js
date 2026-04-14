const express = require('express');
const router = express.Router();
const https = require('https');
const http = require('http');

// GET /api/fivem/status
router.get('/status', async (req, res) => {
  const ip = process.env.FIVEM_SERVER_IP;
  const port = process.env.FIVEM_SERVER_PORT || '30120';

  if (!ip) {
    return res.json({ online: false, players: 0, maxPlayers: 0, name: 'Urca RP', ip: null });
  }

  try {
    const data = await fetchFiveM(ip, port);
    res.json(data);
  } catch {
    res.json({ online: false, players: 0, maxPlayers: 32, name: 'Urca RP', ip: `${ip}:${port}` });
  }
});

function fetchFiveM(ip, port) {
  return new Promise((resolve, reject) => {
    const url = `http://${ip}:${port}/info.json`;
    const timeout = setTimeout(() => reject(new Error('Timeout')), 5000);

    http.get(url, (response) => {
      let body = '';
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => {
        clearTimeout(timeout);
        try {
          const info = JSON.parse(body);
          // Buscar jogadores
          http.get(`http://${ip}:${port}/players.json`, (pr) => {
            let pb = '';
            pr.on('data', c => { pb += c; });
            pr.on('end', () => {
              try {
                const players = JSON.parse(pb);
                resolve({
                  online: true,
                  players: players.length,
                  maxPlayers: info.vars?.sv_maxClients || 64,
                  name: info.vars?.sv_projectName || 'Urca RP',
                  ip: `${ip}:${port}`,
                  playerList: players.slice(0, 20).map(p => ({ name: p.name, id: p.id }))
                });
              } catch {
                resolve({ online: true, players: 0, maxPlayers: 64, name: 'Urca RP', ip: `${ip}:${port}` });
              }
            });
          }).on('error', () => {
            resolve({ online: true, players: 0, maxPlayers: 64, name: 'Urca RP', ip: `${ip}:${port}` });
          });
        } catch {
          reject(new Error('Parse error'));
        }
      });
    }).on('error', reject).setTimeout(5000, () => reject(new Error('Timeout')));
  });
}

module.exports = router;

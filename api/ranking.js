// Ranking global de El Pato WTF (elpato.wtf).
// Guarda los jugadores en un JSON (ranking.json) dentro del almacenamiento
// privado Vercel Blob conectado al proyecto. Cada jugador se identifica con
// un playerId aleatorio generado en su navegador; solo se guardan su apodo
// y su mejor puntaje. Sin cuentas ni datos personales.
//
// GET  /api/ranking -> { ranking: [{ name, score }, ...] }  (top 20)
// POST /api/ranking  { name, score, playerId }
//      -> guarda o actualiza el mejor puntaje del jugador
//      -> { ranking: [{ name, score }, ...] }  (top 20)

const { get, put } = require('@vercel/blob');

const PATHNAME = 'ranking.json';
const MAX_NAME = 14;

async function readPlayers() {
  try {
    const result = await get(PATHNAME, { access: 'private' });
    if (!result || result.statusCode !== 200 || !result.stream) return [];
    const text = await new Response(result.stream).text();
    const data = JSON.parse(text);
    if (!Array.isArray(data)) return [];
    return data.filter(function (p) {
      return p && typeof p.id === 'string' && typeof p.name === 'string' &&
        typeof p.score === 'number' && isFinite(p.score);
    });
  } catch (e) {
    return [];
  }
}

function top20(players) {
  return players
    .slice()
    .sort(function (a, b) { return b.score - a.score; })
    .slice(0, 20)
    .map(function (p) { return { name: p.name, score: p.score }; });
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    const players = await readPlayers();
    return res.status(200).json({ ranking: top20(players) });
  }

  if (req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch (e) { body = null; }
    }
    if (!body || typeof body !== 'object') {
      return res.status(400).json({ error: 'Se esperaba un JSON válido.' });
    }
    const name = String(body.name || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
    const score = Math.floor(Number(body.score));
    const playerId = String(body.playerId || '').trim().slice(0, 64);
    if (!name || !playerId || !isFinite(score) || score < 0) {
      return res.status(400).json({ error: 'Datos inválidos: se requiere name, score y playerId.' });
    }

    const players = await readPlayers();
    let found = null;
    for (let i = 0; i < players.length; i++) {
      if (players[i].id === playerId) { found = players[i]; break; }
    }
    if (found) {
      found.name = name;
      if (score > found.score) found.score = score;
    } else {
      players.push({ id: playerId, name: name, score: score });
    }

    await put(PATHNAME, JSON.stringify(players), {
      access: 'private',
      allowOverwrite: true,
      contentType: 'application/json'
    });

    return res.status(200).json({ ranking: top20(players) });
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Método no permitido.' });
};

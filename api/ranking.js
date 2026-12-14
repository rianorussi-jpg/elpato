// Ranking global de El Pato WTF (elpato.wtf).
// Los jugadores se guardan en Supabase (proyecto Guti), en la tabla
// public.elpatowtf_players. Cada jugador se identifica con un playerId
// aleatorio generado en su navegador; solo se guardan su apodo y su mejor
// puntaje. Sin cuentas ni datos personales.
//
// GET  /api/ranking -> { ranking: [{ name, score }, ...] }  (top 20)
// POST /api/ranking  { name, score, playerId }
//      -> guarda o actualiza el mejor puntaje del jugador (RPC
//         elpatowtf_submit_score)
//      -> { ranking: [{ name, score }, ...] }  (top 20)
//
// Variables de entorno en Vercel: SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY
// (clave publicable sb_publishable_; se manda solo como header apikey).

const MAX_NAME = 14;

function supabaseConfig() {
  const url = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = String(process.env.SUPABASE_PUBLISHABLE_KEY || '');
  return url && key ? { url: url, key: key } : null;
}

async function fetchTop20(cfg) {
  const url = cfg.url + '/rest/v1/elpatowtf_players' +
    '?select=nickname,best_score&order=best_score.desc,updated_at.asc&limit=20';
  const resp = await fetch(url, {
    headers: { apikey: cfg.key, Accept: 'application/json' }
  });
  if (!resp.ok) throw new Error('Supabase GET ' + resp.status);
  const rows = await resp.json();
  if (!Array.isArray(rows)) return [];
  return rows
    .filter(function (r) {
      return r && typeof r.nickname === 'string' &&
        typeof r.best_score === 'number' && isFinite(r.best_score);
    })
    .map(function (r) { return { name: r.nickname, score: r.best_score }; });
}

module.exports = async function handler(req, res) {
  // CORS: la app instalada (Capacitor, origen capacitor://localhost) pide
  // el ranking a https://www.elpato.wtf/api/ranking desde otro origen;
  // sin estos headers el navegador/WebView bloquea la respuesta y solo se
  // veía el récord local. No hay credenciales: solo apodo y puntaje.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const cfg = supabaseConfig();
  if (!cfg) {
    return res.status(500).json({ error: 'Falta la configuración de Supabase.' });
  }

  if (req.method === 'GET') {
    try {
      const ranking = await fetchTop20(cfg);
      return res.status(200).json({ ranking: ranking });
    } catch (e) {
      return res.status(502).json({ error: 'No se pudo leer el ranking.' });
    }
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

    try {
      const resp = await fetch(cfg.url + '/rest/v1/rpc/elpatowtf_submit_score', {
        method: 'POST',
        headers: {
          apikey: cfg.key,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          p_player_id: playerId,
          p_nickname: name,
          p_score: score
        })
      });
      if (!resp.ok) throw new Error('Supabase RPC ' + resp.status);

      const ranking = await fetchTop20(cfg);
      return res.status(200).json({ ranking: ranking });
    } catch (e) {
      return res.status(502).json({ error: 'No se pudo guardar el puntaje.' });
    }
  }

  res.setHeader('Allow', 'GET, POST, OPTIONS');
  return res.status(405).json({ error: 'Método no permitido.' });
};

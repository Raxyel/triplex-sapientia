'use strict';
/* Ranking online con Supabase (API REST, sin SDK).
 *
 * Proyecto de Oskar en Supabase con supabase/ranking.sql ejecutado.
 * La clave publishable es segura en el cliente: la seguridad la ponen
 * las políticas RLS del SQL. NUNCA pegar aquí la clave service_role.
 * Sin conexión, el juego funciona como siempre: ranking local. */
const ONLINE_CONFIG = {
  supabaseUrl: 'https://zstdiihmcldwkjypdziw.supabase.co',
  supabaseKey: 'sb_publishable_bcHfvuQGTrJxAENmKtB6RA__vwo9C6T', // clave publishable (pública, protegida por RLS)
};
const ONLINE_TOP = 50;
const ONLINE_MAX_SUBMITS_PER_SESSION = 30;
let onlineSubmits = 0;
let onlineLastSubmitAt = 0;

function onlineConfigured() {
  return /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(ONLINE_CONFIG.supabaseUrl)
    && ONLINE_CONFIG.supabaseKey.length > 20;
}
function onlineHeaders(extra) {
  return Object.assign({
    apikey: ONLINE_CONFIG.supabaseKey,
    Authorization: 'Bearer ' + ONLINE_CONFIG.supabaseKey,
  }, extra || {});
}
function onlineBase() { return ONLINE_CONFIG.supabaseUrl.replace(/\/$/, ''); }

/* Puntuación máxima teórica del chart: nota perfecta 300 × multiplicador
   máximo 4 × eclipse 2 = 2400; sostenida completa 150 × 8 = 1200.
   Debe coincidir con song_limits en supabase/ranking.sql. */
function maxTheoreticalScore(song, diff) {
  const notes = song.charts[diff] || [];
  const holds = new Map((song.holds || []).map(([t, l, tail]) => [t + ':' + l, tail]));
  let holdCount = 0;
  for (const [t, lane] of notes) {
    const tail = Math.min(holds.get(t + ':' + lane) || 0, song.duration - .04);
    if (tail - t >= .36) holdCount++;
  }
  return { notes: notes.length, holds: holdCount,
           maxScore: notes.length * 2400 + holdCount * 1200 };
}
function cleanNickname(name) {
  return String(name || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 16);
}
/* Coherencia básica antes de enviar; el servidor repite estas reglas
   en la política RLS, así que saltárselas aquí no sirve de nada. */
function plausibleRun(run, limits) {
  const judged = run.perfect + run.great + run.good + run.miss;
  if (run.score <= 0 || run.score > limits.maxScore) return false;
  if (judged !== limits.notes) return false;
  if (run.max_combo > limits.notes || run.holds_done > limits.holds) return false;
  if (run.accuracy < 0 || run.accuracy > 100) return false;
  if (run.full_combo && run.miss > 0) return false;
  const expected = 100 * (run.perfect + run.great * .75 + run.good * .45
    + run.holds_done * .5) / (limits.notes + limits.holds * .5);
  return Math.abs(run.accuracy - expected) <= 1;
}

async function onlineFetch(path, options, timeoutMs = 8000) {
  options = options || {};
  // En Android la página vive en file:// y fetch() es frágil: la red la
  // hace el puente nativo (solo *.supabase.co). En navegador, fetch normal.
  if (window.AndroidBridge && AndroidBridge.httpRequest) {
    const raw = AndroidBridge.httpRequest(
      options.method || 'GET', onlineBase() + path,
      JSON.stringify(options.headers || {}), options.body || '');
    if (!raw) throw new Error('sin red');
    const parsed = JSON.parse(raw);
    return { ok: parsed.status >= 200 && parsed.status < 300,
             status: parsed.status,
             json: async () => JSON.parse(parsed.body || 'null') };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(onlineBase() + path,
      Object.assign({}, options, { signal: ctrl.signal }));
  } finally { clearTimeout(timer); }
}
/* Top ONLINE_TOP de un tema/dificultad. Devuelve array o lanza error
   con mensaje listo para mostrar. */
async function fetchOnlineTop(songId, diff) {
  if (!onlineConfigured()) throw new Error('Ranking online aún no configurado.');
  if (!navigator.onLine) throw new Error('Sin conexión: mostrando solo tu ranking local.');
  const q = '/rest/v1/leaderboard?select=position,nickname,score,accuracy,'
    + 'max_combo,grade,full_combo,created_at'
    + '&song_id=eq.' + encodeURIComponent(songId)
    + '&difficulty=eq.' + encodeURIComponent(diff)
    + '&order=position.asc&limit=' + ONLINE_TOP;
  let res;
  try {
    res = await onlineFetch(q, { headers: onlineHeaders() });
  } catch {
    throw new Error('No se pudo contactar con el ranking online. '
      + 'Puede ser la conexión o que la página bloquee llamadas externas.');
  }
  if (!res.ok) throw new Error('El ranking online respondió con un error (' + res.status + ').');
  return res.json();
}
/* Envía una puntuación. Devuelve la posición si entra en el top, o 0. */
async function submitOnlineScore(run) {
  if (!onlineConfigured()) throw new Error('Ranking online aún no configurado.');
  if (!navigator.onLine) throw new Error('Sin conexión: tu récord queda guardado en local.');
  if (onlineSubmits >= ONLINE_MAX_SUBMITS_PER_SESSION)
    throw new Error('Has enviado muchas puntuaciones seguidas; '
      + 'cierra y vuelve a abrir el juego para seguir subiendo récords.');
  if (Date.now() - onlineLastSubmitAt < 3000)
    throw new Error('Espera unos segundos entre envíos.');
  let res;
  try {
    res = await onlineFetch('/rest/v1/scores', {
      method: 'POST',
      headers: onlineHeaders({ 'Content-Type': 'application/json',
                               Prefer: 'return=minimal' }),
      body: JSON.stringify(run),
    });
  } catch {
    throw new Error('No se pudo enviar la puntuación. '
      + 'Puede ser la conexión o que la página bloquee llamadas externas.');
  }
  if (!res.ok) throw new Error('El servidor rechazó la puntuación (' + res.status + ').');
  onlineSubmits++;
  onlineLastSubmitAt = Date.now();
  try {
    const top = await fetchOnlineTop(run.song_id, run.difficulty);
    const mine = top.filter(r => r.nickname === run.nickname && r.score === run.score);
    return mine.length ? mine[0].position : 0;
  } catch { return 0; }
}

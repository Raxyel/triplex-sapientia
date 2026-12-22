'use strict';
/* Vibración dentro del WebView de Android */
if (window.AndroidBridge) {
  navigator.vibrate = function (p) {
    try { window.AndroidBridge.vibrate(Array.isArray(p) ? p.join(',') : String(p)); } catch (e) {}
    return true;
  };
}

const $ = id => document.getElementById(id);
const DIFFS = [
  ['facil',   'Fácil'],
  ['normal',  'Normal'],
  ['dificil', 'Difícil'],
  ['experto', 'Experto'],
];
const LANE_COLORS = ['#52f9d1','#ff6577','#ffcf59','#94a6ff'];
const WINDOWS = [ ['Perfecto', 0.050, 300, '#e6c87a'],
                  ['Genial',   0.100, 200, '#9fd18b'],
                  ['Bien',     0.180, 100, '#7fb3d5'] ];

const settings = {
  offset: parseInt(localStorage.getItem('ts_offset') || '0', 10),
  voffset: parseInt(localStorage.getItem('ts_voffset') || '0', 10),
  speed: parseFloat(localStorage.getItem('ts_speed') || '1'),
  vib: localStorage.getItem('ts_vib') !== '0',
  vibLevel: Math.min(100,Math.max(0,parseInt(localStorage.getItem('ts_vib_level') ?? '70',10) || 0)),
  noteSize: [1,1.12,1.22].includes(parseFloat(localStorage.getItem('ts_note_size'))) ? parseFloat(localStorage.getItem('ts_note_size')) : 1,
  menuMusic: localStorage.getItem('ts_menu_music') !== '0',
  menuVol: Math.min(100,Math.max(0,parseInt(localStorage.getItem('ts_menu_vol') ?? '50',10) || 0)),
  uiSfx: localStorage.getItem('ts_ui_sfx') !== '0',
};
function saveSettings() {
  localStorage.setItem('ts_offset', settings.offset);
  localStorage.setItem('ts_voffset', settings.voffset);
  localStorage.setItem('ts_speed', settings.speed);
  localStorage.setItem('ts_vib', settings.vib ? '1' : '0');
  localStorage.setItem('ts_vib_level', settings.vibLevel);
  localStorage.setItem('ts_note_size', settings.noteSize);
  localStorage.setItem('ts_menu_music', settings.menuMusic ? '1' : '0');
  localStorage.setItem('ts_menu_vol', settings.menuVol);
  localStorage.setItem('ts_ui_sfx', settings.uiSfx ? '1' : '0');
}
/* Música de menú en bucle: suena en menús y lector del tratado; se pausa
   con fundido al entrar en el selector de dificultad (para dar paso a la
   preescucha breve de la canción) y en partida, y se reanuda al volver. */
const MENU_SCREENS = ['screen-home','help','screen-songs','screen-settings','screen-trophies','screen-tratado','screen-ranking'];
function menuMusicFor(screen) {
  AE.menuSet(settings.menuMusic && MENU_SCREENS.includes(screen), settings.menuVol/100*.5);
}
function uiSfx(kind) { if (settings.uiSfx) AE.sfx(kind); }
/* Autoplay: el audio arranca tras la primera interacción. */
for (const ev of ['pointerdown','keydown']) {
  addEventListener(ev, () => {
    if (AE.menu.interacted) return;
    AE.menu.interacted = true;
    AE.ensureCtx();
    menuMusicFor(currentScreen);
  }, {capture:true});
}
/* Efectos al pulsar opciones: delegación discreta, sin sonidos en partida. */
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || b.disabled || currentScreen==='screen-game') return;
  if (b.classList.contains('back') || b.id==='ranking-back') uiSfx('back');
  else if (b.dataset.album || b.id.startsWith('ranking-mode') || b.classList.contains('tratado-toc-item')) uiSfx('tab');
  else if (b.id==='btn-trophies' || b.classList.contains('tratado-entry') || b.id==='iris-secret') uiSfx('open');
  else uiSfx('tap');
});
let lastTick = 0;
document.addEventListener('input', e => {
  if (e.target.type!=='range' || currentScreen==='screen-game') return;
  const now = performance.now();
  if (now-lastTick>90) { lastTick = now; uiSfx('tick'); }
});
/* Intensidad ajustable: el nivel escala la duración del pulso.
   Por defecto 70 %, más perceptible que el pulso fijo anterior. */
function vibrate(ms) {
  if (!settings.vib || !settings.vibLevel || !navigator.vibrate) return;
  const scale = .4 + settings.vibLevel/50;
  navigator.vibrate(Array.isArray(ms) ? ms.map(v=>Math.round(v*scale)) : Math.round(ms*scale));
}

let currentSong = null, currentDiff = 'normal';
/* Regla de dos dedos sobre todo el catálogo (ver twofingers.js). */
DATA.songs.forEach(sanitizeSong);

let currentScreen = 'screen-home', exitArmUntil = 0, toastTimer = 0;
function show(id) {
  if (id !== currentScreen) {
    currentScreen = id;
    try { history.pushState({screen:id}, ''); } catch {}
  }
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  if (id !== 'screen-diff') stopPreview();
  if (id !== 'screen-settings') cancelCalib();
  if (id === 'screen-songs') buildSongList();
  menuMusicFor(id);
}
document.querySelectorAll('[data-go]').forEach(b =>
  b.addEventListener('click', () => show(b.dataset.go)));
$('btn-play').addEventListener('click', () => show('screen-songs'));
$('btn-settings').addEventListener('click', () => show('screen-settings'));

function fmtTime(s) { return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); }
$('player').value=localStorage.getItem('ts_player')||'';
$('player').oninput=()=>localStorage.setItem('ts_player',$('player').value);
$('btn-board').onclick=()=>showBoard(currentSong,'normal','screen-diff');
$('res-board').onclick=()=>showBoard(G.song,G.diff,'screen-game');
let album = ['unus','eye','threefold','monetize','extras','local'].includes(localStorage.getItem('ts_album')) ? localStorage.getItem('ts_album') : 'unus';
const preview = $('preview'), audio = $('audio');
const canvas = $('game-canvas'), ctx2d = canvas.getContext('2d');
let G = null;
let previewSource = null, previewToken = 0;
function stopPreview() {
  previewToken++;
  if (previewSource) { try { previewSource.stop(); } catch {} previewSource = null; }
  preview.pause();
  preview.removeAttribute('src');
  preview.load();
}
/* Preescucha de temas importados por WebAudio: un <audio> con URL blob:
   lo bloquea la CSP del espacio web (media-src). De paso deja el buffer
   decodificado en caché para que la partida arranque al instante. */
async function previewLocal(song) {
  const token = ++previewToken;
  try {
    const buffer = await AE.loadBuffer(song);
    if (token !== previewToken || currentSong !== song) return;
    const ctx = AE.ensureCtx();
    if (ctx.state === 'suspended') await ctx.resume().catch(()=>{});
    if (token !== previewToken || currentSong !== song) return;
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buffer;
    gain.gain.value = .45;
    src.connect(gain).connect(ctx.destination);
    src.start(0, Math.min(42, song.duration*.3));
    previewSource = src;
  } catch { /* Sin preescucha si el audio no se puede decodificar. */ }
}
document.querySelectorAll('[data-album]').forEach(b=>b.onclick=()=>{
  album = b.dataset.album;
  localStorage.setItem('ts_album',album);
  buildSongList();
});
function buildSongList() {
  document.querySelectorAll('[data-album]').forEach(b=>
    b.setAttribute('aria-pressed', b.dataset.album===album));
  const list = $('song-list');
  list.replaceChildren();
  // Extras: Sip While It Burns siempre visible; Mozcan se añade al
  // desbloquearla (tres toques en el ojo del inicio), como un disco más.
  const songs = album==='local' ? localTracks
    : album==='extras' ? DATA.songs.filter(s=>s.album==='extras' ||
        (s.album==='secret' && localStorage.getItem('ts_secret')))
    : DATA.songs.filter(s=>s.album===album);
  $('import-panel').hidden = album!=='local';
  $('library-info').textContent = songs.filter(s=>!s.locked).length+' de '+songs.length+' temas disponibles';
  for (const s of songs) {
    const b = document.createElement('button');
    b.className = 'song'+(s.locked?' locked':'');
    b.disabled = s.locked;
    const best = DIFFS.map(([d])=>getBest(s.id,d)).filter(Boolean).sort((a,b)=>b.score-a.score)[0];
    const sub = fmtTime(s.duration)+' · '+Math.round(s.bpm)+' BPM';
    b.innerHTML = '<img alt="" src="'+assetUrl(s.cover)+'"><span class="meta"><span class="num">'+s.numeral+
      '</span><span class="name"></span><span class="sub">'+sub+'</span></span>'+
      (!s.locked && best ? '<span class="best">'+best.grade+'</span>':'');
    b.querySelector('.name').textContent=s.title;
    b.onclick = ()=>openDiff(s);
    list.append(b);
  }
  if (album==='extras') {
    const t = document.createElement('button');
    t.className = 'song tratado-entry';
    t.innerHTML = '<span class="tratado-entry-icon" aria-hidden="true"></span><span class="meta"><span class="num">✦ Lectura</span><span class="name">Tratado de alquimia mental</span><span class="sub">El tratado completo, para leer dentro del juego</span></span>';
    t.onclick = openTratado;
    list.append(t);
  }
}
/* Lector del tratado (Extras): el texto va incrustado en tratado.js y se
   carga solo al abrirlo, para no pesar en el arranque. Funciona sin red
   en Android (file://) y en la web. */
let tratadoReady = false;
function openTratado() {
  show('screen-tratado');
  if (tratadoReady) return;
  const body = $('tratado-body'), toc = $('tratado-toc');
  body.innerHTML = '<p class="hint">Abriendo el tratado…</p>';
  const fill = () => {
    body.innerHTML = window.TRATADO.html;
    toc.replaceChildren();
    const h = document.createElement('p');
    h.className = 'tratado-toc-title'; h.textContent = 'Índice';
    toc.append(h);
    window.TRATADO.chapters.forEach((c, i) => {
      const b = document.createElement('button');
      b.className = 'tratado-toc-item';
      b.textContent = (i+1) + '. ' + c.title;
      b.onclick = () => {
        const el = document.getElementById(c.id);
        if (el) el.scrollIntoView({behavior:'smooth', block:'start'});
      };
      toc.append(b);
    });
    tratadoReady = true;
  };
  if (window.TRATADO) { fill(); return; }
  const sc = document.createElement('script');
  sc.src = 'tratado.js';
  sc.onload = fill;
  sc.onerror = () => { body.innerHTML = '<p class="hint">No se pudo abrir el tratado.</p>'; };
  document.body.append(sc);
}
$('tratado-top').onclick = () => $('screen-tratado').scrollTo({top:0, behavior:'smooth'});
$('practice').onchange = ()=>{ $('cue').hidden = !$('practice').checked; };
$('cue-range').oninput = ()=>{ $('cue-time').textContent = fmtTime(+$('cue-range').value); };
function openDiff(song) {
  currentSong = song;
  $('diff-notice').textContent=song.album==='secret'?'Has descubierto el tema oculto':song.album==='extras'?'Tema extra':song.album==='local'?'Mapa automático · Guardado en este dispositivo':'';
  $('remove-song').dataset.confirm='';
  $('remove-song').textContent='Eliminar de Mi música';
  $('remove-song').hidden = song.album!=='local';
  $('diff-cover').src = assetUrl(song.cover);
  $('diff-title').textContent = song.title;
  $('diff-sub').textContent = song.numeral+' · '+fmtTime(song.duration)+' · '+Math.round(song.bpm)+' BPM';
  $('practice').checked = false;
  $('cue').hidden = true;
  $('cue-range').max = Math.max(0,Math.floor(song.duration-20));
  $('cue-range').value = 0;
  $('cue-range').oninput();
  $('diff-list').replaceChildren();
  for (const [diff,label] of DIFFS) {
    const best = getBest(song.id,diff);
    const b = document.createElement('button');
    b.className = 'btn diff-btn';
    b.innerHTML = label+'<span class="notes">'+song.charts[diff].length+' notas</span>'+
      (best?'<span class="record">'+best.grade+' · '+best.score.toLocaleString('es-ES')+'</span>':'');
    b.onclick = ()=>startGame(song,diff);
    $('diff-list').append(b);
  }
  show('screen-diff');
  $('screen-diff').scrollTop = 0;
  if (song.blob) {
    previewLocal(song);
  } else {
    preview.src = assetUrl(song.audio);
    preview.volume = .45;
    preview.currentTime = Math.min(42,song.duration*.3);
    preview.play().catch(()=>{});
  }
}
/* ---------- ajustes ---------- */
const offRange = $('offset-range'), voffRange = $('voffset-range'),
      spdRange = $('speed-range'), vibRange = $('vib-range'), menuVolRange = $('menu-vol-range');
offRange.value = settings.offset; voffRange.value = settings.voffset;
spdRange.value = settings.speed;
vibRange.value = settings.vibLevel;
menuVolRange.value = settings.menuVol;
function refreshSettings() {
  $('offset-val').textContent = (settings.offset > 0 ? '+' : '') + settings.offset + ' ms';
  $('voffset-val').textContent = (settings.voffset > 0 ? '+' : '') + settings.voffset + ' ms';
  $('speed-val').textContent = '×' + settings.speed.toFixed(1);
  $('vib-toggle').classList.toggle('on', settings.vib);
  $('vib-toggle').setAttribute('aria-pressed', settings.vib);
  $('vib-val').textContent = settings.vibLevel + ' %';
  $('note-size-val').textContent = settings.noteSize===1?'Normal':settings.noteSize===1.12?'Grande':'Muy grande';
  document.querySelectorAll('#note-size button').forEach(b=>{
    const on=parseFloat(b.dataset.noteSize)===settings.noteSize;
    b.classList.toggle('on',on); b.setAttribute('aria-pressed',on);
  });
  document.querySelector('.note-preview').style.setProperty('--note-scale',settings.noteSize);
  $('menu-music-toggle').classList.toggle('on', settings.menuMusic);
  $('menu-music-toggle').setAttribute('aria-pressed', settings.menuMusic);
  $('ui-sfx-toggle').classList.toggle('on', settings.uiSfx);
  $('ui-sfx-toggle').setAttribute('aria-pressed', settings.uiSfx);
  $('menu-vol-val').textContent = settings.menuVol + ' %';
}
offRange.addEventListener('input', () => {
  settings.offset = parseInt(offRange.value, 10); saveSettings(); refreshSettings();
});
voffRange.addEventListener('input', () => {
  settings.voffset = parseInt(voffRange.value, 10); saveSettings(); refreshSettings();
});
spdRange.addEventListener('input', () => {
  settings.speed = parseFloat(spdRange.value); saveSettings(); refreshSettings();
});
vibRange.addEventListener('input', () => {
  settings.vibLevel = parseInt(vibRange.value, 10); saveSettings(); refreshSettings();
});
vibRange.addEventListener('change', () => vibrate(20));
$('vib-toggle').addEventListener('click', () => {
  settings.vib = !settings.vib; saveSettings(); refreshSettings(); vibrate(30);
});
document.querySelectorAll('#note-size button').forEach(b=>b.addEventListener('click',()=>{
  settings.noteSize=parseFloat(b.dataset.noteSize); saveSettings(); refreshSettings();
}));
$('menu-music-toggle').addEventListener('click', () => {
  settings.menuMusic = !settings.menuMusic; saveSettings(); refreshSettings();
  menuMusicFor(currentScreen);
});
$('ui-sfx-toggle').addEventListener('click', () => {
  settings.uiSfx = !settings.uiSfx; saveSettings(); refreshSettings();
  if (settings.uiSfx) uiSfx('open');
});
menuVolRange.addEventListener('input', () => {
  settings.menuVol = parseInt(menuVolRange.value, 10); saveSettings(); refreshSettings();
  AE.menuVolume(settings.menuVol/100*.5);
});
refreshSettings();

let calib = null;
function median(values) {
  const v = [...values].sort((a,b)=>a-b);
  return (v[Math.floor(v.length/2)]+v[Math.floor((v.length-1)/2)])/2;
}
function estimate(errors) {
  if (errors.length<7) return null;
  const mid = median(errors);
  const mad = median(errors.map(x=>Math.abs(x-mid)));
  const clean = errors.filter(x=>Math.abs(x-mid)<=Math.max(20,mad*3));
  if (clean.length<7 || mad>35) return null;
  return {delay:median(clean), mad:Math.round(mad), used:clean.length};
}
function cancelCalib() {
  if (!calib) return;
  cancelAnimationFrame(calib.raf);
  AE.stopSource();
  calib = null;
  $('calib-circle').classList.remove('pulse');
  $('calib-msg').textContent = 'Prueba cancelada. Vuelve a elegir audio o vídeo.';
}
function startCalib(mode) {
  cancelCalib();
  const ctx = AE.ensureCtx();
  const first = ctx.currentTime+.85;
  const c = calib = {mode, first, taps:new Map()};
  $('calib-box').scrollIntoView({block:'center'});
  $('calib-msg').textContent = 'Espera dos pulsos y toca el ojo '+(mode==='audio'?'al oír el clic.':'cuando se ilumine.');
  if (mode==='audio') for (let i=0;i<14;i++) AE.click(first+i*.65);
  function frame() {
    if (calib!==c) return;
    const elapsed = AE.heard()-first;
    $('calib-circle').classList.toggle('pulse',mode==='video' && elapsed>=0 && elapsed% .65<.105 && elapsed<14*.65);
    if (elapsed>13*.65+.32) finishCalib();
    else c.raf = requestAnimationFrame(frame);
  }
  frame();
}
function tapCalib(at) {
  if (!calib) return;
  const elapsed = AE.heard(at)-calib.first;
  const i = Math.round(elapsed/.65);
  const err = 1000*(elapsed-i*.65);
  if (i<2 || i>=14 || Math.abs(err)>275 || calib.taps.has(i)) return;
  calib.taps.set(i,err);
  $('calib-msg').textContent = 'Sigue el pulso · '+calib.taps.size+' / 10';
  if (calib.taps.size>=10) finishCalib();
}
function finishCalib() {
  const {mode,taps} = calib;
  const result = estimate([...taps.values()]);
  cancelCalib();
  const msg = $('calib-msg');
  // La medida visual incluye el tiempo de respuesta del jugador. Descontar
  // su referencia auditiva evita sumarla dos veces al dibujo.
  const value = result && Math.round(mode==='audio' ? -result.delay : result.delay+settings.offset);
  if (!result || Math.abs(value)>200) {
    msg.textContent = 'Medición inestable o fuera de rango. Conservamos el ajuste anterior. Repite la prueba.';
    return;
  }
  if (mode==='audio') offRange.value = settings.offset = value;
  else voffRange.value = settings.voffset = value;
  saveSettings();
  refreshSettings();
  msg.textContent = (mode==='audio'?'Audio':'Vídeo')+' ajustado a '+value+' ms · '+result.used+
    ' toques válidos · desviación mediana de '+result.mad+' ms.';
}
$('btn-calib-audio').onclick = ()=>startCalib('audio');
$('btn-calib-video').onclick = ()=>startCalib('video');
$('calib-circle').onpointerdown = e=>tapCalib(eventTime(e));
function songPos(at=performance.now()) {
  if (!G) return 0;
  if (!G.playing) return G.pausedPos;
  if (G.mode==='element') return audio.currentTime+(at-performance.now())/1000;
  return G.startPos+AE.heard(at)-G.startCtx;
}
function songNow(at) { return songPos(at)+settings.offset/1000; }
function drawNow() { return songPos()+settings.voffset/1000; }
async function startGame(song,diff) {
  AE.menuSet(false);
  stopPreview();
  audio.pause();
  AE.stopSource();
  currentSong = song;
  currentDiff = diff;
  const practice = $('practice').checked;
  const from = practice ? +$('cue-range').value : 0;
  const end = practice ? Math.min(song.duration,from+20) : song.duration;
  const holds = new Map(song.holds.map(([t,l,tail])=>[t+':'+l,tail]));
  const notes = song.charts[diff].filter(([t])=>t>=from && t<end)
    .map(([t,lane])=>{
      const tail=Math.min(holds.get(t+':'+lane)||0,end-.04);
      return {t,lane,tail:tail-t>=.36?tail:0,hit:false,missed:false};
    });
  const g = G = {song,diff,notes,practice,from,end,pausedPos:from,startPos:from,
    active:new Map(),held:0,dropped:0,empty:0,totalHolds:notes.filter(n=>n.tail).length,
    perfectAt:[-999,-999,-999,-999],art:new Image(),
    score:0,combo:0,maxCombo:0,counts:[0,0,0,0],judged:0,playing:false,over:false,
    flashes:[-999,-999,-999,-999],flashBad:[-999,-999,-999,-999],particles:[],
    errors:[],charge:0,eclipseUntil:-1,mode:'webaudio',cursor:0,beat:0};
  g.art.src=assetUrl(song.cover);
  $('judgement').textContent = $('judgement-sub').textContent = '';
  $('overlay-pause').classList.remove('active');
  $('overlay-results').classList.remove('active');
  $('res-achievements').hidden = true;
  $('btn-pause').disabled = true;
  $('countdown').style.display = 'flex';
  $('countdown').textContent = '…';
  $('playing-title').textContent = (practice?'Ensayo · ':'')+song.title+' · '+DIFFS.find(d=>d[0]===diff)[1];
  $('progress-bar').style.width = '0%';
  updateHud();
  show('screen-game');
  try {
    g.buffer = await AE.loadBuffer(song);
  } catch {
    if (G!==g) return;
    if (practice || song.album==='local') return playbackError('No se pudo decodificar el audio');
    g.mode = 'element';
    audio.src = assetUrl(song.audio);
    audio.load();
  }
  if (G!==g) return;
  if (document.hidden) return showPause();
  scheduleStart(from);
}
function playbackError(message) {
  showPause();
  $('btn-resume').hidden = true;
  $('btn-resume').style.display = 'none';
  $('pause-title').textContent = message;
}
function scheduleStart(pos, lead = 1.8) {
  const g = G;
  g.resumeDeadline=pos+.22;
  for (const n of g.active.values()) { n.owner=null; n.graceUntil=0; }
  g.startPos = g.pausedPos = pos;
  $('countdown').style.display = 'flex';
  $('btn-pause').disabled = false;
  if (g.mode==='webaudio') {
    g.startCtx = AE.ensureCtx().currentTime+lead;
    AE.startAt(g.buffer,g.startCtx,pos,g.end,g.practice?g.notes:null);
    g.playing = true;
  } else {
    audio.currentTime = pos;
    g.startWall = performance.now()+lead*1000;
    g.timer = setTimeout(async ()=>{
      try {
        await audio.play();
        if (G===g && !$('overlay-pause').classList.contains('active')) g.playing = true;
      } catch {
        if (G===g) playbackError('Audio no disponible');
      }
    },lead*1000);
  }
}
function multiplier() { return Math.min(4,1+Math.floor(G.combo/10))*(G.eclipseUntil>0?2:1); }
let lastMult = 1;
function updateHud() {
  $('hud-score').textContent = G.score.toLocaleString('es-ES');
  const m = multiplier(), mel = $('hud-mult');
  mel.textContent = '×'+m;
  mel.className = 'mult-'+Math.min(4,m)+(G.eclipseUntil>0?' eclipse':'');
  $('hud-combo').className = 'combo-'+Math.min(4,1+Math.floor(G.combo/10));
  if (m!==lastMult) {
    lastMult = m;
    mel.getAnimations?.().forEach(a=>a.cancel());
    mel.animate([{transform:'scale(1.55)'},{transform:'scale(1)'}],{duration:280,easing:'ease-out'});
  }
  $('hud-combo').innerHTML = G.combo>1 ? G.combo+'<small>COMBO</small>' : '';
  $('power-fill').value = G.charge;
  $('power-label').textContent = G.eclipseUntil>0?'Eclipse ×2':'Eclipse';
}
function showJudgement(text, color, errMs) {
  const el = $('judgement'), sub = $('judgement-sub');
  el.textContent = text; el.style.color = color;
  sub.textContent = (errMs == null || Math.abs(errMs) < 18) ? ''
    : (errMs < 0 ? 'temprano ' : 'tarde ') + Math.abs(Math.round(errMs)) + ' ms';
  for (const e of [el,sub]) {
    e.getAnimations?.().forEach(anim=>anim.cancel());
    e.animate([{opacity:1,transform:'scale(1.22)'},{opacity:1,transform:'scale(1)',offset:.56},
      {opacity:0,transform:'scale(1)'}],{duration:600});
  }
}

function breakCombo() {
  G.combo = 0;
  G.charge = 0;
  G.eclipseUntil = -1;
  updateHud();
}
function settleHold(n,ok) {
  G.active.delete(n.lane);
  if (ok) {
    G.held++;
    G.score+=150*n.mult;
    G.flashes[n.lane]=performance.now();
    showJudgement('Sostenida','#85ffe7');
    spawnParticles(n.lane);
    vibrate(20);
    updateHud();
  } else {
    G.dropped++;
    G.flashBad[n.lane]=performance.now();
    showJudgement('Soltaste','#e3b3ff');
    breakCombo();
  }
}
const HOLD_GRACE_MS = 180;
function release(owner,at=performance.now()) {
  if (!G?.playing || G.over) return;
  for (const n of G.active.values()) {
    if (n.owner!==owner) continue;
    if (songNow(at)>=n.tail-.085) settleHold(n,true);
    else { n.owner=null; n.graceUntil=performance.now()+HOLD_GRACE_MS; }
  }
}
function hitLane(lane,at=performance.now(),owner='auto'+lane) {
  if (!G?.playing || G.over) return;
  const active=G.active.get(lane);
  if (active && active.owner===null) { active.owner=owner; active.graceUntil=0; return; }
  if (active && songNow(at)>=active.tail) settleHold(active,true);
  if (songPos(at)<G.startPos-.15) return;
  const now = songNow(at);
  let best = null, dt = Infinity;
  for (let i=G.cursor;i<G.notes.length;i++) {
    const n = G.notes[i];
    if (n.t>now+.181) break;
    if (n.hit || n.missed || n.lane!==lane) continue;
    if (Math.abs(n.t-now)<dt) { best=n; dt=Math.abs(n.t-now); }
  }
  const wi = WINDOWS.findIndex(w=>dt<=w[1]+1e-8);
  if (!best || wi<0) {
    if (now>=G.from && now<G.end) {
      G.flashBad[lane] = performance.now();
      G.empty++;
      showJudgement('En vacío','#e3b3ff');
      breakCombo();
    }
    return;
  }
  G.flashes[lane] = performance.now();
  const err = 1000*(now-best.t);
  best.hit = true;
  if (wi===0) G.perfectAt[lane]=performance.now();
  G.counts[wi]++;
  G.judged++;
  G.errors.push(err);
  G.combo++;
  G.maxCombo = Math.max(G.combo,G.maxCombo);
  if (G.eclipseUntil>0 && now>=G.eclipseUntil) {
    G.eclipseUntil = -1;
    G.charge = 0;
  }
  if (G.eclipseUntil<0 && wi===0 && ++G.charge===16) {
    const beats = G.song.beats;
    const i = beats.findIndex(t=>t>=best.t);
    G.eclipseUntil = i>=0 && beats[i+8] ? best.t+beats[i+8]-beats[i] : best.t+480/G.song.bpm;
  }
  G.score += WINDOWS[wi][2]*multiplier();
  if (best.tail) {
    best.owner=owner;
    best.mult=multiplier();
    G.active.set(lane,best);
  }
  showJudgement(WINDOWS[wi][0],WINDOWS[wi][3],err);
  spawnParticles(lane);
  vibrate(wi===0?16:9);
  updateHud();
}
function advance(pos) {
  const now = pos+settings.offset/1000;
  for (const n of [...G.active.values()]) {
    if (now>=n.tail) settleHold(n,true);
    else if (n.owner===null && !(n.graceUntil>performance.now()) && pos>=G.resumeDeadline) settleHold(n,false);
  }
  if (G.eclipseUntil>0 && now>=G.eclipseUntil) {
    G.eclipseUntil = -1;
    G.charge = 0;
    updateHud();
  }
  while (G.cursor<G.notes.length) {
    const n = G.notes[G.cursor];
    if (!n.hit && !n.missed) {
      // Dar margen a eventos ya capturados que esperan en la cola del DOM.
      if (now-n.t<=WINDOWS[2][1]+.035) break;
      n.missed = true;
      G.counts[3]++;
      G.judged++;
      G.flashBad[n.lane]=performance.now();
      showJudgement('Fallo','#e3b3ff');
      breakCombo();
    }
    G.cursor++;
  }
  $('progress-bar').style.width = Math.max(0,Math.min(100,(pos-G.from)/(G.end-G.from)*100))+'%';
  // Un golpe al final del ensayo conserva su ventana incluso si ya no hay audio.
  if ((pos>=G.end && G.judged===G.notes.length && !G.active.size) || (G.mode==='element' && audio.ended)) finishGame();
}
function finishGame() {
  if (!G || G.over) return;
  G.over = true; G.playing = false;
  AE.stopSource(); audio.pause();
  const total = G.notes.length;
  G.counts[3] += total-G.judged;
  G.judged = total;
  const value=G.counts[0]+G.counts[1]*.75+G.counts[2]*.45+G.held*.5;
  const acc=total?100*value/(total+G.totalHolds*.5+G.empty*.25):0;
  const fc=total>0 && !G.counts[3] && !G.empty && G.held===G.totalHolds;
  const grade=gradeFor(acc,fc && G.counts[0]===total);
  const place=G.counts[0]+G.counts[1]+G.counts[2]>0 ? recordRun(G,grade,acc,fc) : 0;
  if (place || G.score) prepareOnlineSubmit(G,grade,acc,fc);
  window.__achFinish?.(G);
  $('res-board').hidden=G.practice;
  $('res-record').textContent=[fc?'Full combo':'',place?'#'+place+' local':'',place===1?'Nuevo récord':''].filter(Boolean).join(' · ');
  const timing = estimate(G.errors);
  const medianErr = G.errors.length ? median(G.errors) : null;
  $('res-song').textContent = (G.practice?'Ensayo · ':'')+G.song.title + ' · ' +
    DIFFS.find(d => d[0] === G.diff)[1];
  $('res-grade').textContent = grade;
  $('res-record').style.display = (place || fc) ? 'block' : 'none';
  $('res-grid').innerHTML =
    '<div><span>Puntuación</span><span>' + G.score.toLocaleString('es-ES') + '</span></div>' +
    '<div><span>Precisión</span><span>' + acc.toFixed(1) + ' %</span></div>' +
    '<div><span>Combo máximo</span><span>' + G.maxCombo + '</span></div>' +
    '<div><span>Perfecto</span><span>' + G.counts[0] + '</span></div>' +
    '<div><span>Genial</span><span>' + G.counts[1] + '</span></div>' +
    '<div><span>Bien</span><span>' + G.counts[2] + '</span></div>' +
    '<div><span>Fallos · En vacío</span><span>' + G.counts[3] + ' · '+ G.empty + '</span></div>' +
    '<div><span>Sostenidas completas</span><span>' + G.held + ' / '+ G.totalHolds+'</span></div>' +
    (medianErr == null ? '' :
      '<div><span>Error mediano</span><span>' +
      (medianErr > 0 ? '+' : '') + medianErr.toFixed(0) + ' ms ' +
      (Math.abs(medianErr) < 12 ? '(centrado)' : medianErr > 0 ? '(tarde)' : '(temprano)') +
      '</span></div>');
  const suggest = $('res-suggest'), applyBtn = $('btn-apply-offset');
  if (timing && !G.practice && Math.abs(medianErr) >= 15 && G.errors.length >= 25) {
    const delta = -Math.round(medianErr);
    suggest.style.display = 'block';
    suggest.textContent = 'Tus toques tienen un desfase mediano de ' + Math.abs(medianErr).toFixed(0) +
      ' ms ' + (medianErr > 0 ? 'tarde' : 'temprano') +
      '. Un cambio de ' + (delta > 0 ? '+' : '') + delta +
      ' ms debería centrarlos.';
    applyBtn.style.display = 'block';
    applyBtn.onclick = () => {
      settings.offset = Math.max(-200, Math.min(200, settings.offset + delta));
      offRange.value = settings.offset;
      saveSettings(); refreshSettings();
      suggest.textContent = 'Nuevo ajuste de audio · ' +
        (settings.offset > 0 ? '+' : '') + settings.offset + ' ms.';
      applyBtn.style.display = 'none';
    };
  } else {
    suggest.style.display = 'none';
    applyBtn.style.display = 'none';
  }
  menuMusicFor('screen-home');
  $('overlay-results').classList.add('active');
  $('overlay-results').scrollTop=0;

  vibrate([40, 60, 40]);
}

canvas.addEventListener('pointerdown', e=>{
  const {x0,laneW}=geometry();
  const lane = Math.floor((e.clientX-x0)/laneW);
  if (lane>=0 && lane<4) {
    canvas.setPointerCapture(e.pointerId);
    hitLane(lane,eventTime(e),'p'+e.pointerId);
  }
});
canvas.addEventListener('pointermove', e=>{
  if (!G?.playing || G.over || !e.buttons) return;
  const {x0,laneW}=geometry();
  const lane = Math.floor((e.clientX-x0)/laneW);
  const owner='p'+e.pointerId;
  for (const n of G.active.values()) {
    if (n.owner===owner && lane!==n.lane) release(owner,eventTime(e));
    else if (n.owner===null && n.graceUntil>performance.now() && lane===n.lane) { n.owner=owner; n.graceUntil=0; }
  }
});
for (const name of ['pointerup','pointercancel','lostpointercapture']) {
  canvas.addEventListener(name,e=>release('p'+e.pointerId,eventTime(e)));
}
addEventListener('keyup',e=>release('k'+e.key.toLowerCase(),eventTime(e)));
addEventListener('keydown',e=>{
  if (e.target.matches('input[type=text]')) return;
  if (e.repeat) return;
  const key = e.key.toLowerCase();
  if (calib && (key===' ' || key==='enter')) { e.preventDefault(); tapCalib(eventTime(e)); return; }
  const lane = ['d','f','j','k'].indexOf(key) !== -1 ? ['d','f','j','k'].indexOf(key)
    : ['arrowleft','arrowdown','arrowup','arrowright'].indexOf(key);
  if (lane!==-1) { e.preventDefault(); hitLane(lane,eventTime(e),'k'+key); }
  if (key==='escape' || key==='p') pauseGame();
});
function showPause() {
  clearTimeout(G.timer);
  G.playing = false;
  AE.stopSource();
  audio.pause();
  $('countdown').style.display = 'none';
  $('pause-title').textContent = G.active.size?'Pausa · Vuelve a pulsar la nota durante la cuenta atrás':'Pausa';
  $('btn-resume').hidden = false;
  $('btn-resume').style.display = 'block';
  $('overlay-pause').classList.add('active');
}
function pauseGame() {
  if (!G || G.over || $('btn-pause').disabled || $('overlay-pause').classList.contains('active')) return;
  if (G.counting) { clearInterval(G.countTimer); G.counting = false; return showPause(); }
  if (songPos()>=G.end) return finishGame();
  G.pausedPos = Math.max(G.startPos,songPos());
  showPause();
}
$('btn-pause').onclick = pauseGame;
$('btn-resume').onclick = ()=>{
  // Cuenta regresiva 3-2-1 con la canción congelada en el punto de pausa,
  // para recolocar los dedos antes de que audio y notas reanuden.
  const g = G, pos = G.pausedPos;
  $('overlay-pause').classList.remove('active');
  g.counting = true;
  let n = 3;
  const el = $('countdown');
  el.style.display = 'flex'; el.textContent = n;
  clearInterval(g.countTimer);
  g.countTimer = setInterval(()=>{
    if (G !== g) { clearInterval(g.countTimer); return; }
    if (--n > 0) { el.textContent = n; return; }
    clearInterval(g.countTimer);
    g.counting = false;
    scheduleStart(pos, .05);
  }, 700);
};
$('btn-restart').onclick = $('btn-again').onclick = ()=>startGame(currentSong,currentDiff);
function leave(screen) {
  clearTimeout(G.timer); clearInterval(G.countTimer);
  AE.stopSource();
  audio.pause();
  G = null;
  show(screen);
}
$('btn-quit').onclick = $('btn-change').onclick = ()=>leave('screen-songs');
$('btn-menu').onclick = ()=>leave('screen-home');
document.addEventListener('visibilitychange',()=>{
  if (document.hidden) { cancelCalib(); pauseGame(); stopPreview(); AE.menuStop(); }
  else if (!$('overlay-results').classList.contains('active')) menuMusicFor(currentScreen);
});
window.__game = ()=>G;
window.__hitLane = hitLane;
window.__songNow = songNow;
window.__settings = settings;
window.__finishGame = finishGame;
window.__pauseGame = pauseGame;
/* Botón atrás (Android y navegador): vuelve a la pantalla anterior.
   Solo en inicio pide doble pulsación para salir. Devuelve true si la
   pulsación queda consumida; false si la app debe cerrarse. */
function toast(msg) {
  const el = $('toast'); el.textContent = msg; el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>{ el.hidden = true; }, 2200);
}
function handleBack() {
  if ($('overlay-pause').classList.contains('active')) {
    if (!$('btn-resume').hidden) $('btn-resume').click();
    else leave('screen-songs');
    return true;
  }
  switch (currentScreen) {
    case 'screen-game':
      if ($('overlay-results').classList.contains('active')) leave('screen-songs');
      else pauseGame();
      return true;
    case 'screen-diff': show('screen-songs'); return true;
    case 'screen-ranking': $('ranking-back').click(); return true;
    case 'screen-tratado': show('screen-songs'); return true;
    case 'screen-songs': case 'help': case 'screen-settings': case 'screen-trophies':
      show('screen-home'); return true;
    default: // inicio
      if (Date.now() < exitArmUntil) return false;
      exitArmUntil = Date.now() + 2000;
      toast('Pulsa otra vez para salir de la aplicación');
      return true;
  }
}
window.__handleBack = handleBack;
try { history.replaceState({screen:'screen-home'}, ''); } catch {}
window.addEventListener('popstate', ()=>{
  if (handleBack()) {
    try { history.pushState({screen:currentScreen}, ''); } catch {}
  } else {
    history.back();
  }
});
buildSongList();

let eyeTaps=[];
$('iris-secret').onclick=()=>{
  const at=performance.now();
  eyeTaps=eyeTaps.filter(t=>at-t<4000);
  eyeTaps.push(at);
  $('iris-secret').animate([{opacity:1,transform:'scale(.7)'},{opacity:0,transform:'scale(1.35)'}],{duration:420});
  vibrate(15);
  if (eyeTaps.length>=3) {
    localStorage.setItem('ts_secret','1');
    window.__achSecret?.();
    eyeTaps=[];
    openDiff(DATA.songs.find(s=>s.album==='secret'));
  }
};

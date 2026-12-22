'use strict';
// Todos los tiempos que cruzan el límite audio/DOM se refieren a la salida.
// La marca del evento conserva el instante del toque aunque se retrase el JS.
function eventTime(e) {
  const now = performance.now();
  return e.timeStamp > 0 && e.timeStamp <= now + 5 ? e.timeStamp : now;
}

const AE = {
  ctx: null, buffer: null, bufferSong: null, source: null, ticks: [],
  ensureCtx() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC({latencyHint:'interactive'});
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  heard(at = performance.now()) {
    const ctx = this.ctx;
    const stamp = ctx.getOutputTimestamp?.();
    const now = performance.now();
    if (stamp?.contextTime > 0 && stamp.performanceTime > 0 &&
        Math.abs(now-stamp.performanceTime) < 250) {
      return stamp.contextTime + (at-stamp.performanceTime)/1000;
    }
    return ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0) + (at-now)/1000;
  },
  async loadBuffer(song) {
    const ctx = this.ensureCtx();
    if (ctx.state === 'suspended') await ctx.resume().catch(()=>{});
    if (this.bufferSong === song.id) return this.buffer;
    this.buffer = this.bufferSong = null;
    let bytes;
    if (song.blob) {
      /* Tema importado: leer el Blob guardado en IndexedDB directamente.
         No usar fetch(URL.createObjectURL(blob)): la CSP del espacio web
         publicado bloquea conectar con URLs blob: (connect-src) y el
         tema daba «No se pudo decodificar el audio» al jugarlo. */
      bytes = await song.blob.arrayBuffer();
    } else if (song.album!=='local' && window.AndroidBridge?.readAssetBase64) {
      const raw = atob(AndroidBridge.readAssetBase64(song.audio));
      const data = new Uint8Array(raw.length);
      for (let i=0; i<raw.length; i++) data[i] = raw.charCodeAt(i);
      bytes = data.buffer;
    } else {
      const res = await fetch(assetUrl(song.audio));
      if (!res.ok) throw Error('Audio no disponible');
      bytes = await res.arrayBuffer();
    }
    const buf = await ctx.decodeAudioData(bytes);
    this.buffer = buf;
    this.bufferSong = song.id;
    return buf;
  },
  click(when, frequency=1100) {
    const ctx = this.ctx, osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(.26,when);
    gain.gain.exponentialRampToValueAtTime(.0001,when+.055);
    osc.connect(gain).connect(ctx.destination);
    osc.start(when);
    osc.stop(when+.06);
    this.ticks.push(osc);
  },
  stopSource() {
    if (this.source) this.source.stop();
    this.source = null;
    for (const o of this.ticks) o.stop();
    this.ticks = [];
  },
  startAt(buffer,when,pos,end,notes) {
    this.stopSource();
    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    src.buffer = buffer;
    gain.gain.value = notes ? .55 : 1;
    src.connect(gain).connect(this.ctx.destination);
    src.start(when,pos,end-pos);
    this.source = src;
    if (notes) {
      let last = -1;
      for (const n of notes) {
        if (n.t < pos || n.t === last || n.hit || n.missed) continue;
        this.click(when+n.t-pos,1350);
        last = n.t;
      }
    }
  }
};

/* ---------- Música de menú y efectos de interfaz ----------
   El tema de Oskar (audio/menu-tema.mp3) lleva un crossfade de 3 s
   horneado al final, así que con loop=true de WebAudio suena en bucle
   continuo, sin silencio entre repeticiones. En GitHub Pages el archivo
   vive en Supabase Storage (assetUrl lo resuelve); si aún no está subido,
   la carga falla en silencio y el menú simplemente no suena. */
AE.menu = { buffer:null, src:null, gain:null, desired:false, volume:.25,
            loading:false, unavailable:false, interacted:false };
AE.menuLoad = async function () {
  const m = this.menu;
  if (m.buffer || m.loading || m.unavailable) return m.buffer;
  m.loading = true;
  try {
    let bytes;
    if (window.AndroidBridge?.readAssetBase64) {
      const raw = atob(AndroidBridge.readAssetBase64('audio/menu-tema.mp3'));
      const data = new Uint8Array(raw.length);
      for (let i=0;i<raw.length;i++) data[i]=raw.charCodeAt(i);
      bytes = data.buffer;
    } else {
      const res = await fetch(assetUrl('audio/menu-tema.mp3'));
      if (!res.ok) throw Error('sin tema de menú');
      bytes = await res.arrayBuffer();
    }
    m.buffer = await this.ensureCtx().decodeAudioData(bytes);
  } catch { m.unavailable = true; }
  m.loading = false;
  return m.buffer;
};
AE.menuApply = async function () {
  const m = this.menu;
  if (!m.desired || !m.interacted || document.hidden) { this.menuStop(); return; }
  const ctx = this.ensureCtx();
  if (ctx.state==='suspended') await ctx.resume().catch(()=>{});
  const buffer = await this.menuLoad();
  if (!buffer || !m.desired || document.hidden) return;
  if (!m.src) {
    m.src = ctx.createBufferSource();
    m.src.buffer = buffer;
    m.src.loop = true;               /* bucle continuo, sin hueco */
    m.gain = ctx.createGain();
    m.gain.gain.value = 0;
    m.src.connect(m.gain).connect(ctx.destination);
    m.src.start();
  }
  const t = ctx.currentTime;
  m.gain.gain.cancelScheduledValues(t);
  m.gain.gain.setTargetAtTime(m.volume, t, .45);   /* fundido de entrada */
};
AE.menuStop = function () {
  const m = this.menu;
  if (!m.src) return;
  const src = m.src, gain = m.gain, t = this.ctx.currentTime;
  m.src = m.gain = null;
  gain.gain.cancelScheduledValues(t);
  gain.gain.setTargetAtTime(0, t, .18);            /* fundido de salida */
  setTimeout(()=>{ try { src.stop(); } catch {} }, 700);
};
AE.menuSet = function (on, volume) {
  if (volume != null) this.menu.volume = volume;
  this.menu.desired = !!on;
  if (on) this.menuApply(); else this.menuStop();
};
AE.menuVolume = function (volume) {
  this.menu.volume = volume;
  if (this.menu.gain) this.menu.gain.gain.setTargetAtTime(volume, this.ctx.currentTime, .08);
};
/* Efectos UI sintetizados: campana/cuenco suave, madera y metal dorado.
   Muy cortos y discretos, sin archivos. */
AE.sfx = function (kind) {
  if (!this.menu.interacted) return;
  const ctx = this.ensureCtx();
  if (ctx.state==='suspended') ctx.resume().catch(()=>{});
  const t = ctx.currentTime + .001;
  const tone = (freq, at, dur, gain, type='sine') => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at+.008);
    g.gain.exponentialRampToValueAtTime(.0001, at+dur);
    o.connect(g).connect(ctx.destination);
    o.start(at); o.stop(at+dur+.02);
  };
  switch (kind) {
    case 'back':  tone(587,t,.16,.07); tone(440,t+.05,.18,.06); break;
    case 'tab':   tone(740,t,.12,.05); tone(1108,t,.09,.025); break;
    case 'open':  tone(523,t,.22,.07); tone(784,t+.07,.26,.07); tone(1047,t+.14,.3,.05); break;
    case 'error': tone(196,t,.2,.06,'triangle'); break;
    case 'tick':  tone(1250,t,.05,.018); break;
    default:      tone(880,t,.18,.07); tone(1318,t,.12,.03); break; /* tap */
  }
};

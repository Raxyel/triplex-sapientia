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

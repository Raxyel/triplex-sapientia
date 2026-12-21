'use strict';
let localTracks=[];
const library=new Promise((resolve,reject)=>{
  const req=indexedDB.open('triplex-music',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('tracks',{keyPath:'id'});
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
});
async function tracks(action,arg) {
  const db=await library;
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('tracks',action==='getAll'?'readonly':'readwrite');
    const req=tx.objectStore('tracks')[action](arg);
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(tx.error);
  });
}
function playable(item) {
  const {blob,...info}=item;
  /* Temas guardados por versiones anteriores: misma regla de dos dedos.
     El Blob se conserva en memoria y se lee directamente al jugar o
     preescuchar; nada de URLs blob:, que la CSP del espacio web bloquea
     tanto en fetch (connect-src) como en <audio> (media-src). */
  const song={...sanitizeSong(info),blob:blob instanceof Blob?blob:null,audio:null};
  if (!song.blob) song.locked=true;
  return song;
}
function scanAudio(buffer) {
  const factor=Math.max(1,Math.round(buffer.sampleRate/12000));
  const mono=new Float32Array(Math.floor(buffer.length/factor));
  for (let ch=0;ch<buffer.numberOfChannels;ch++) {
    const data=buffer.getChannelData(ch);
    for(let i=0;i<mono.length;i++) {
      let sum=0;
      for(let j=0;j<factor;j++) sum+=data[i*factor+j];
      mono[i]+=sum/(factor*buffer.numberOfChannels);
    }
  }
  const rate=buffer.sampleRate/factor;
  return new Promise((resolve,reject)=>{
    /* Si la CSP del entorno bloquea workers blob:, analizar en el hilo
       principal en vez de dar la importación por imposible. Se guarda una
       copia porque postMessage transfiere (y vacía) el buffer original. */
    const reserva=mono.slice();
    let hecho=false;
    const enHiloPrincipal=()=>{
      if (hecho) return; hecho=true;
      try { resolve(analyzePCM(reserva,rate)); }
      catch (e) { reject(Error('No se pudo analizar la pista en este dispositivo.')); }
    };
    const code=analyzePCM.toString()+'\nonmessage=e=>{try{postMessage(analyzePCM(e.data.mono,e.data.rate))}catch(err){postMessage({error:err.message})}}';
    const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
    let worker;
    function end() { worker?.terminate(); URL.revokeObjectURL(url); }
    try {
      worker=new Worker(url);
      worker.onmessage=e=>{
        end();
        if (hecho) return; hecho=true;
        if (e.data.error) reject(Error(e.data.error));
        else resolve(e.data);
      };
      worker.onerror=()=>{end();enHiloPrincipal();};
      worker.postMessage({mono,rate},[mono.buffer]);
    } catch (e) { end(); enHiloPrincipal(); }
  });
}
const fileChooser=document.getElementById('import-file');
const statusImport=document.getElementById('import-status');
const importButton=document.getElementById('import-button');
const loadedTracks=tracks('getAll').then(items=>{
  localTracks=items.map(playable);
  if (album==='local') buildSongList();
}).catch(()=>{
  statusImport.textContent='El almacenamiento del dispositivo no está disponible.';
  importButton.disabled=true;
});
importButton.onclick=()=>fileChooser.click();
fileChooser.onchange=async()=>{
  const file=fileChooser.files[0];
  if (!file) return;
  fileChooser.value='';
  importButton.disabled=true;
  const title=file.name.replace(/\.[^.]+$/,'').trim().slice(0,100)||'Sin título';
  try {
    await loadedTracks;
    const ctx=AE.ensureCtx();
    statusImport.textContent='Leyendo '+title+'…';
    const bytes=await file.arrayBuffer();
    let id;
    if (crypto?.subtle) {
      const digest=await crypto.subtle.digest('SHA-256',bytes);
      id='local-'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
    } else {
      id='local-'+file.name+'-'+file.size+'-'+file.lastModified;
    }
    if (localTracks.some(s=>s.id===id)) throw Error('Esa grabación ya está en Mi música.');
    AE.buffer=AE.bufferSong=null;
    const cover=await localCover(bytes,id);
    const blob=new Blob([bytes],{type:file.type||'audio/mpeg'});
    let buffer;
    try {
      /* Copia: decodeAudioData vacía el ArrayBuffer que recibe y los
         bytes originales deben quedar intactos para guardar el Blob. */
      buffer=await ctx.decodeAudioData(bytes.slice(0));
    } catch {
      throw Error('Ese archivo no parece audio válido o este navegador no puede decodificarlo. Prueba con un MP3 o WAV.');
    }
    if (buffer.duration<6) throw Error('Elige música de al menos seis segundos.');
    statusImport.textContent='Detectando pulsos y creando cuatro niveles…';
    const result=await scanAudio(buffer);
    const song={...sanitizeSong(result),id,title,album:'local',numeral:'♫',cover,
      duration:buffer.duration,blob};
    await tracks('put',song);
    localTracks.unshift(playable(song));
    statusImport.textContent='Guardado · '+title+' · '+Math.round(result.bpm)+' BPM';
    if (album==='local') buildSongList();
  } catch(e) {
    statusImport.textContent=e.name==='QuotaExceededError'?'Espacio insuficiente para guardar la canción.':
      e.name==='Error'?e.message:'No se pudo importar. Prueba con un MP3 o WAV compatible.';
  } finally { importButton.disabled=false; }
};
document.getElementById('remove-song').onclick=async()=>{
  const s=currentSong, button=$('remove-song');
  if (s.album!=='local') return;
  if (button.dataset.confirm!==s.id) {
    button.dataset.confirm=s.id;
    button.textContent='Toca otra vez para eliminar la copia local';
    return;
  }
  try {
    await tracks('delete',s.id);
    localTracks=localTracks.filter(t=>t.id!==s.id);
    if (s.audio) URL.revokeObjectURL(s.audio);
    if (AE.bufferSong===s.id) AE.buffer=AE.bufferSong=null;
    if (currentSong===s && $('screen-diff').classList.contains('active')) show('screen-songs');
  } catch { button.textContent='No se pudo eliminar'; }
};

// Buscar imágenes JPEG/PNG en marcos APIC de ID3v2.3/2.4. No interpretar
// enlaces ni etiquetas HTML procedentes de un fichero musical.
function attachedPicture(bytes) {
  const b=new Uint8Array(bytes);
  const text=(i,n)=>String.fromCharCode(...b.subarray(i,i+n));
  const size=(i,bits)=>((b[i]*bits+b[i+1])*bits+b[i+2])*bits+b[i+3];
  if (text(0,3)!=='ID3' || ![3,4].includes(b[3])) return;
  const limit=Math.min(b.length,size(6,128)+10);
  for (let i=10;i+10<=limit;) {
    const n=size(i+4,b[3]===4?128:256);
    if (!n || i+10+n>limit) break;
    if (text(i,4)==='APIC') {
      for (let k=i+11;k<i+10+n-3;k++) {
        const mime=(b[k]===255 && b[k+1]===216 && b[k+2]===255)?'image/jpeg':
          b[k]===137 && text(k+1,3)==='PNG'?'image/png':'';
        if (mime) return new Blob([b.subarray(k,i+10+n)],{type:mime});
      }
    }
    i+=10+n;
  }
}
async function localCover(bytes,id) {
  const pic=attachedPicture(bytes);
  const cover=document.createElement('canvas');
  cover.width=cover.height=512;
  const c=cover.getContext('2d');
  if (pic) {
    try {
      const bitmap=await createImageBitmap(pic,{resizeWidth:512,resizeHeight:512});
      c.drawImage(bitmap,0,0);
      bitmap.close();
      return cover.toDataURL('image/jpeg',.9);
    } catch { /* Se dibuja un sello local si la etiqueta está dañada. */ }
  }
  const seed=parseInt(id.slice(-6),16);
  const g=c.createRadialGradient(256,256,2,256,256,330);
  g.addColorStop(0,'#ffdea2'); g.addColorStop(.24,'hsl('+seed%360+',60%,37%)');
  g.addColorStop(1,'#070917'); c.fillStyle=g; c.fillRect(0,0,512,512);
  c.translate(256,256);
  c.strokeStyle='#ffdc92aa'; c.lineWidth=1.6;
  for(let i=0;i<48;i++) {
    c.rotate(Math.PI/24);
    c.beginPath(); c.ellipse(75,0,138,20+seed%75,0,0,Math.PI*2); c.stroke();
  }
  for(const r of [19,26,88,103,192,218,224,246]) {
    c.beginPath(); c.arc(0,0,r,0,Math.PI*2); c.stroke();
  }
  return cover.toDataURL('image/jpeg',.9);
}

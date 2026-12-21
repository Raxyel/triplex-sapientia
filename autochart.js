'use strict';
// Análisis local de audio importado. Solo depende del PCM y de la frecuencia
// real tras el remuestreo. Se ejecuta en un Worker, también dentro de file://.
function analyzePCM(signal,rate) {
  const size=512,hop=64,fps=rate/hop,duration=signal.length/rate;
  const frames=Math.floor((signal.length-size)/hop);
  const x=new Float32Array(size), y=new Float32Array(size);
  const rev=new Uint16Array(size), sin=new Float32Array(size), cos=new Float32Array(size);
  const mag=new Float32Array(size/2);
  const flux=new Float32Array(frames),tone=new Float32Array(frames);
  const energy=new Float32Array(frames);
  const harmonic=new Float32Array(frames*48);
  for (let k=0;k<size;k++) {
    rev[k]=(rev[k>>1]>>1)|((k&1)<<8);
    sin[k]=Math.sin(-2*Math.PI*k/size);
    cos[k]=Math.cos(-2*Math.PI*k/size);
  }
  for (let i=0;i<frames;i++) {
    for (let k=0;k<size;k++) {
      x[rev[k]]=signal[i*hop+k]*(.5-.5*cos[k]);
      y[k]=0;
    }
    for (let h=1;h<size;h*=2) {
      for (let b=0;b<size;b+=2*h) {
        for (let j=0;j<h;j++) {
          const k=j*size/(2*h), l=b+j,r=l+h;
          const re=x[r]*cos[k]-y[r]*sin[k], im=x[r]*sin[k]+y[r]*cos[k];
          x[r]=x[l]-re; x[l]+=re;
          y[r]=y[l]-im; y[l]+=im;
        }
      }
    }
    let sum=0,weighted=0;
    for (let k=1;k<size/2;k++) {
      const v=Math.sqrt(x[k]*x[k]+y[k]*y[k]);
      if (k<48) harmonic[i*48+k]=v;
      const delta=Math.max(0,Math.sqrt(v)-mag[k])*(k<8?3:k<28?1.1:.7);
      mag[k]=Math.sqrt(v);
      sum+=delta;
      weighted+=delta*Math.log(k);
      energy[i]+=v;
    }
    flux[i]=sum; tone[i]=weighted/(sum||1);
  }
  function percentile(a,p) {
    return a.slice().sort((x,y)=>x-y)[Math.floor(p*a.length)];
  }
  const scale=percentile(flux,.99);
  const floor=percentile(energy,.65);
  const peaks=[];
  const smooth=new Float32Array(frames);
  for (let i=2;i<frames-2;i++) smooth[i]=(flux[i-1]+2*flux[i]+flux[i+1])/4;
  let rolling=0, start=0, end=0;
  for (let i=1;i<frames-1;i++) {
    while (end<Math.min(frames,i+90)) rolling+=smooth[end++];
    while (start<i-90) rolling-=smooth[start++];
    const value=smooth[i],base=rolling/(end-start);
    if (value<=smooth[i-1] || value<smooth[i+1] || value<base*1.12+scale*.075 || !value) continue;
    const t=Math.round(1000*((i*hop+size/2)/rate+.006))/1000;
    if (t<1.6 || t>duration-.65) continue;
    const power=(value-base)/(scale||1);
    const prev=peaks[peaks.length-1];
    if (prev && t-prev.t<.085) {
      if (prev.power>=power) continue;
      peaks.pop();
    }
    peaks.push({t,i,power,tone:tone[i]});
  }
  if (peaks.length<5) throw Error('No hay suficientes ataques claros en esta grabación.');
  // Autocorrelación con refuerzo del doble de periodo y del medio pulso.
  const mean=smooth.reduce((a,b)=>a+b,0)/frames;
  const corr=new Float64Array(Math.ceil(fps*1.9));
  for (let lag=1;lag<corr.length;lag++) {
    for (let i=lag;i<frames;i++) corr[lag]+=(smooth[i]-mean)*(smooth[i-lag]-mean);
  }
  let period=0, best=-Infinity;
  for (let p=Math.round(fps*60/185);p<=fps*60/70;p++) {
    const score=(corr[p]+.55*corr[p*2]+.3*corr[Math.round(p/2)])*(1-.18*Math.abs(Math.log2(p/fps*2)));
    if (score>best) { best=score; period=p; }
  }
  const acc=new Float32Array(frames), prev=new Int32Array(frames);
  let pos=0;
  for (let i=0;i<frames;i++) {
    let v=-Infinity, back=-1;
    for(let d=Math.round(period*.9);d<=period*1.10 && d<=i;d++) {
      const score=acc[i-d]-80*(d/period-1)**2;
      if (score>v) {v=score;back=i-d;}
    }
    acc[i]=Math.max(0,v)+Math.max(0,(smooth[i]-mean)/(scale||1));
    prev[i]=back;
    if (acc[i]>acc[pos]) pos=i;
  }
  const beats=[];
  for (;pos>=0;pos=prev[pos]) beats.push(+((pos*hop+size/2)/rate+.006).toFixed(3));
  beats.reverse();
  if (beats.length<2) throw Error('No se pudo seguir el pulso.');
  const bpm=60*(beats.length-1)/(beats.at(-1)-beats[0]);
  const tones=peaks.map(p=>p.tone), cuts=[.25,.5,.75].map(q=>percentile(tones,q));
  let j=0;
  for (const p of peaks) {
    while (j+1<beats.length && beats[j+1]<p.t) j++;
    const phase=(p.t-beats[j])/((beats[j+1]-beats[j])||period/fps);
    p.dist=Math.abs(phase-Math.round(phase));
    p.score=p.power+(p.dist<.1?.38:p.dist>.4?.15:0);
    p.target=cuts.filter(v=>p.tone>v).length;
  }
  const ranked=peaks.slice().sort((a,b)=>b.score-a.score);
  const chosen=[], levels={};
  for (const [level,gap,cap] of [['facil',.4,4],['normal',.25,7],['dificil',.18,10],['experto',.12,14]]) {
    const blocks=new Uint8Array(Math.ceil(duration/4)+1);
    for(const n of chosen) blocks[Math.floor(n.t/4)]++;
    for(const p of ranked) {
      const block=Math.floor(p.t/4);
      if (blocks[block]>=cap || chosen.some(n=>Math.abs(p.t-n.t)<gap)) continue;
      if (level==='facil' && p.dist>.16 && p.power<.42 && chosen.length>=4) continue;
      chosen.push(p);
      blocks[block]++;
    }
    levels[level]=chosen.slice().sort((a,b)=>a.t-b.t);
  }
  const last=[-1,-1,-1,-1], hard=new Set(levels.dificil);
  let chord=-5;
  for (const p of levels.experto) {
    const lanes=[0,1,2,3].filter(l=>p.t-last[l]>=.20);
    lanes.sort((a,b)=>Math.abs(a-p.target)-Math.abs(b-p.target)||last[a]-last[b]);
    p.lane=lanes[0]; last[p.lane]=p.t;
    if (hard.has(p) && p.dist<.1 && p.power>.7 && p.t-chord>1.3) {
      p.other=lanes.find(l=>Math.abs(l-p.lane)>=2);
      if (p.other!=null) { last[p.other]=p.t; chord=p.t; }
    }
  }
  const charts={};
  for(const [d,notes] of Object.entries(levels)) {
    charts[d]=[];
    for (const p of notes) {
      charts[d].push([p.t,p.lane]);
      if (p.other!=null && (d==='dificil'||d==='experto')) charts[d].push([p.t,p.other]);
    }
    charts[d].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  }
  const holds=[];
  let free=0;
  for (const [idx,p] of levels.experto.entries()) {
    if (p.other!=null || p.t<free) continue;
    const next=levels.experto.slice(idx+1,idx+16).find(n=>n.lane===p.lane || n.other!=null);
    const limit=Math.min(duration-.35,p.t+1.5,(next?.t??duration)-.2);
    if (limit-p.t<.46) continue;
    const first=p.i+Math.round(.065*fps);
    let k=4;
    for(let b=5;b<47;b++) if(harmonic[first*48+b]>harmonic[first*48+k]) k=b;
    const target=harmonic[first*48+k];
    if (target<.016*floor || target<=harmonic[(p.i-10)*48+k]*1.3) continue;
    let low=0, f=first;
    while (f<frames && p.t+(f-p.i)/fps<limit) {
      low=harmonic[f*48+k]<target*.24?low+1:0;
      if (low>=fps*.05) break;
      f++;
    }
    const tail=Math.floor(1000*(p.t+(f-low-p.i-1)/fps))/1000;
    if (tail>=p.t+.45) { holds.push([p.t,p.lane,tail]); free=tail+4.5; }
  }
  return {charts,beats,bpm:+bpm.toFixed(1),holds};
}

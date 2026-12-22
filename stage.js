'use strict';
const temple = new Image();
temple.src = assetUrl('img/templo.webp');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const TAU = 2*Math.PI;
function geometry() {
  const w=innerWidth, h=innerHeight;
  // En apaisado/escritorio el tope antiguo (140) dejaba la pista diminuta
  // en pantallas anchas; en vertical se mantiene la escala de la app.
  const laneW=w>h ? Math.min(w*.17, h*.175, 185) : Math.min(w*.24, h*.145, 140);
  return {w,h,laneW,x0:w/2-laneW*2,hitY:h*.825,top:h*.255};
}
function resize() {
  const dpr=Math.min(devicePixelRatio||1,2);
  canvas.width=innerWidth*dpr;
  canvas.height=innerHeight*dpr;
  ctx2d.setTransform(dpr,0,0,dpr,0,0);
}
addEventListener('resize',resize);
resize();
function spawnParticles(lane) {
  if (reduceMotion.matches) return;
  const {x0,laneW,hitY}=geometry();
  const x = x0+laneW*(lane+.5);
  for (let i=0;i<16;i++) G.particles.push({x,y:hitY,ts:performance.now(),
    vx:(Math.random()-.5)*210,vy:-Math.random()*350-90,life:240+Math.random()*330,
    color:i%2?LANE_COLORS[lane]:'#ffe2a3'});
}
function line(c,x,y,u,v,color,width=1) {
  c.beginPath(); c.moveTo(x,y); c.lineTo(u,v);
  c.lineWidth=width; c.strokeStyle=color; c.stroke();
}
function poly(c,points,fill,stroke,width=1) {
  c.beginPath();
  points.forEach(([x,y])=>c.lineTo(x,y));
  c.closePath();
  if (fill) { c.fillStyle=fill; c.fill(); }
  if (stroke) { c.lineWidth=width; c.strokeStyle=stroke; c.stroke(); }
}
function ring(c,x,y,r,color,width=1) {
  c.beginPath(); c.arc(x,y,r,0,TAU);
  c.lineWidth=width; c.strokeStyle=color; c.stroke();
}
function glow(c,x,y,r,color) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color); g.addColorStop(1,'transparent');
  c.fillStyle=g; c.fillRect(x-r,y-r,2*r,2*r);
}
const sprites=['note','seal'].map(kind=>LANE_COLORS.map((_,i)=>{
  const img=new Image();
  img.src=assetUrl('img/ui/'+kind+'-'+i+'.svg');
  return img;
}));
function seal(c,x,y,r,lane,flash,bad) {
  const img=sprites[1][lane], ink=LANE_COLORS[lane];
  if (img.naturalWidth) c.drawImage(img,x-r*1.17,y-r*1.17,r*2.34,r*2.34);
  c.fillStyle='#fff9ea';
  c.textAlign='center'; c.textBaseline='middle';
  c.font=Math.round(r*.92)+'px Barlow,sans-serif';
  c.fillText('DFJK'[lane],x,y);
  const hold=G.active.get(lane);
  if (hold) {
    glow(c,x,y,r*1.7,hold.owner===null?'#ffc354cc':ink+'aa');
    if (hold.owner===null && hold.graceUntil>performance.now()) ring(c,x,y,r*1.28,'#ffd166',3);
    ring(c,x,y,r*1.1,'#fffae5',3);
  }
  if (flash || bad) {
    c.globalAlpha=bad?1:flash;
    if (bad) {
      glow(c,x,y,r*1.9,'#b45cff');
      ring(c,x,y,r*1.05,'#f3e2ff',3);
      line(c,x-r*.5,y-r*.5,x+r*.5,y+r*.5,'#7b2ff7',9);
      line(c,x-r*.5,y+r*.5,x+r*.5,y-r*.5,'#7b2ff7',9);
      line(c,x-r*.5,y-r*.5,x+r*.5,y+r*.5,'#ffffff',4);
      line(c,x-r*.5,y+r*.5,x+r*.5,y-r*.5,'#ffffff',4);
    } else {
      glow(c,x,y,2*r,ink);
      ring(c,x,y,(1.8-.8*flash)*r,ink,3);
    }
    c.globalAlpha=1;
  }
}
function gem(c,x,y,r,lane,missed) {
  const img=sprites[0][lane];
  if (!img.naturalWidth) return;
  if (missed) {
    // Ceniza: gema apagada a gris con X violeta/blanca, inconfundible
    // en cualquier carril, también en el rojo.
    c.save();
    c.globalAlpha=.5;
    if ('filter' in c) c.filter='grayscale(1) brightness(.75)';
    c.drawImage(img,x-r*1.15,y-r*.72,r*2.3,r*1.44);
    c.restore();
    glow(c,x,y,r*1.5,'#b45cff88');
    line(c,x-r*.55,y-r*.55,x+r*.55,y+r*.55,'#7b2ff7',7);
    line(c,x-r*.55,y+r*.55,x+r*.55,y-r*.55,'#7b2ff7',7);
    line(c,x-r*.55,y-r*.55,x+r*.55,y+r*.55,'#ffffff',3);
    line(c,x-r*.55,y+r*.55,x+r*.55,y-r*.55,'#ffffff',3);
    return;
  }
  glow(c,x,y,r*1.35,LANE_COLORS[lane]+'85');
  c.drawImage(img,x-r*1.15,y-r*.72,r*2.3,r*1.44);
}
// Color del metal, altura del motivo y posición horizontal de cada portada.
const stages={
  'unus-mundus':['#baaeff',.51,.51], 'the-purest-poison':['#ff7960',.46,.46],
  'shadow-clock':['#ffbc5e',.50,.46], 'borrowed-skin':['#a6d9cd',.51,.46],
  'dreamlike':['#df9afa',.50,.46], 'on-sync':['#8ac6fc',.52,.46],
  'soul-surgery':['#f4afbb',.50,.46], 'the-weight-of-my-hands':['#8ba8fb',.52,.46],
  'anger-driven':['#ff7239',.50,.46], 'golden-symphony':['#ffcc6a',.51,.46],
  'beautiful-dissonance':['#ff8064',.47,.46],'the-light-that-remembers':['#ffe696',.52,.46],
  'the-emerald-revelation':['#6ef5b3',.52,.46], 'solve-et-coagula':['#ff9852',.53,.46],
  'the-thousand-faced-man':['#f4ca89',.54,.46], 'the-architect-within':['#ffd267',.51,.46],
  'the-blindness-of-knowing':['#fee5a4',.51,.46],'the-eye-we-built':['#ffd280',.50,.46],
  'the-shape-of-the-unknown':['#67dedf',.50,.46], 'the-weight-of-will':['#ffa15e',.50,.46],
  'mozcan':['#66eedd',.46,.50], 'sip-while-it-burns':['#ffb347',.48,.50],
  'the-name-between-worlds':['#ff6a4d',.5,.46],'i-was-wrong':['#e8e0d0',.5,.46],
  'the-witness':['#ffd9a0',.5,.46],'throat-full-of-fire':['#ff7a33',.5,.46],
  'architects-of-fear':['#c9d4e8',.5,.46],'fire-without-master':['#ff9440',.5,.46],
  'life-is-not-for-sale':['#ffe9b8',.5,.46],'the-threefold-flame':['#ff5a3c',.5,.46],
  'monetize':['#e8c98a',.5,.46],'little-machine':['#b8c4cc',.5,.46],
  'starve-the-god':['#d8b878',.5,.46],'stand':['#f0e2c8',.5,.46],
  'the-circus-burns':['#ff8a5c',.5,.46],'land-of-the-free':['#a8c8e8',.5,.46],
  'we-were-there':['#e8d8b0',.5,.46],'paper-empire':['#d8c8a8',.5,.46],
  'stay-human':['#f4e8d0',.5,.46]
};
function backdrop(c,w,h,pulse,eclipse,style) {
  const [ink,fy,fx]=style;
  c.fillStyle='#04080e'; c.fillRect(0,0,w,h);
  const img=G.art.naturalWidth?G.art:temple;
  if (img.naturalWidth) {
    // Recorte de la zona ilustrada. Las bandas tipográficas quedan fuera del camino.
    const size=Math.max(h*.87,Math.min(w*1.42,h*1.45));
    const x=w/2-size*fx, y=h*.214-size*fy;
    c.drawImage(img,x,y,size,size);
    const shade=c.createLinearGradient(0,0,0,h);
    for (const [k,v] of [[0,'#030508fa'],[.085,'#03070bae'],[.19,'#03070b20'],
       [.32,'#04080b60'],[.48,'#04080bd4'],[.58,'#050813'],[1,'#040911']]) shade.addColorStop(k,v);
    c.fillStyle=shade; c.fillRect(0,0,w,h);
  }
  c.globalAlpha=.16+pulse*.15;
  glow(c,0,h*.59,w*.72,ink);
  glow(c,w,h*.59,w*.72,ink);
  c.globalAlpha=1;
  if (eclipse) {
    const r=Math.min(w*.09,h*.058);
    glow(c,w/2,h*.2,r*2.4,'#ffcb44');
    c.fillStyle='#060912'; c.beginPath(); c.arc(w/2,h*.2,r,0,TAU); c.fill();
    ring(c,w/2,h*.2,r,'#ffe489',2);
    ring(c,w/2,h*.2,r*(1.12+.09*pulse),'#ffd38e99');
  }
}
function scene(c,geo,now,wall) {
  const {w,h,laneW:L,hitY:Y,top:T}=geo;
  const {beats}=G.song;
  const eclipse=G.eclipseUntil>0;
  while (G.beat>0 && beats[G.beat]>now) G.beat--;
  while (beats[G.beat+1]<=now) G.beat++;
  const delta=now-beats[G.beat];
  const pulse=reduceMotion.matches || delta<0 ? 0 : Math.exp(-delta*7);
  const style=stages[G.song.id] || ['#e1ba7d',.5,.5];
  const gold=eclipse?'#ffdf84':style[0];
  backdrop(c,w,h,pulse,eclipse,style);
  const X=(i,f)=>w/2+(i-2)*L*(.33+.67*f);
  const at=f=>T+(Y-T)*f;
  const approach=1.85/settings.speed;
  // La pendiente aumenta al acercarse, el centro cruza el sello en dt = 0.
  const depth=dt=>{ const p=1-dt/approach; return p*(.63+.37*p); };
  for (let i=0;i<4;i++) {
    const ink=LANE_COLORS[i];
    const path=[[X(i,0),T],[X(i+1,0),T],[X(i+1,1),Y],[X(i,1),Y]];
    poly(c,path,i%2?'#081220e8':'#050a12e8');
    const bad=Math.max(0,1-(wall-G.flashBad[i])/320);
    const flash=Math.max(0,1-(wall-G.flashes[i])/260);
    const tint=bad?'#b45cff':ink;
    const g=c.createLinearGradient(0,T,0,Y);
    g.addColorStop(0,tint+'00'); g.addColorStop(1,tint);
    c.globalAlpha=Math.min(.94,.13+.66*flash+.75*bad);
    poly(c,path,g);
    c.globalAlpha=1;
  }
  for (let i=0;i<=4;i++) {
    const edge=i===0||i===4;
    line(c,X(i,0),T,X(i,1),Y,edge?gold:'#fff1cd55',edge?2:1);
    if (edge) {
      const dx=i===0?-1:1;
      line(c,X(i,0)+dx*3,T,X(i,1)+dx*8,Y,gold+'9a');
    }
  }
  for (let i=G.beat;i<beats.length && beats[i]<=now+approach;i++) {
    const f=depth(beats[i]-now);
    if (f>1) continue;
    line(c,X(0,f),at(f),X(4,f),at(f),gold+'72',1);
    for (const j of [0,4]) {
      const x=X(j,f), y=at(f), r=2+f*2;
      poly(c,[[x,y-r],[x+r,y],[x,y+r],[x-r,y]],gold);
    }
  }
  line(c,X(0,1),Y,X(4,1),Y,gold,2+pulse*2);
  line(c,X(0,1),Y+5,X(4,1),Y+5,gold+'77');
  for (let i=0;i<4;i++) {
    seal(c,X(i+.5,1),Y,L*.335,i,Math.max(0,1-(wall-G.flashes[i])/185),wall-G.flashBad[i]<245);
  }
  // Dibujar colas incluso cuando el cursor ya ha pasado el ataque.
  for (let i=Math.max(0,G.cursor-30);i<G.notes.length;i++) {
    const n=G.notes[i];
    if (n.t-now>approach) break;
    if (!n.tail || n.tail<now || n.missed || (n.hit && !G.active.has(n.lane))) continue;
    const a=depth(Math.max(0,n.t-now)), b=depth(Math.min(approach,n.tail-now));
    const center=n.lane+.5, spread=f=>L*(.045+.065*f)*settings.noteSize;
    const x=X(center,a), y=at(a), u=X(center,b), v=at(b), color=LANE_COLORS[n.lane];
    poly(c,[[x-spread(a),y],[x+spread(a),y],[u+spread(b),v],[u-spread(b),v]],
      color+(n.hit?'de':'88'),color,2);
    line(c,x,y,u,v,'#fffde6',n.hit?4:1.5);
    const r=spread(b)*1.48;
    if (n.tail-now<=approach) poly(c,[[u-r,v],[u,v-r],[u+r,v],[u,v+r]],'#0c1421',color,3);
  }
  for (let i=Math.max(0,G.cursor-5);i<G.notes.length;i++) {
    const n=G.notes[i], dt=n.t-now;
    if (dt>approach) break;
    if (n.hit || dt<-.32) continue;
    const f=depth(dt), y=at(f);
    const x=X(n.lane+.5,f), next=G.notes[i+1];
    if (next?.t===n.t && !next.hit) line(c,x,y,X(next.lane+.5,f),y,'#ffe294',2);
    gem(c,x,y,L*.355*(.42+.58*f)*settings.noteSize,n.lane,n.missed);
  }
  for (let i=0;i<4;i++) {
    const t=(wall-G.perfectAt[i])/360;
    if (t<0 || t>=1 || reduceMotion.matches) continue;
    const x=X(i+.5,1), r=L*(.34+.42*t);
    c.globalAlpha=1-t;
    glow(c,x,Y,r*1.65,'#fff3b1');
    ring(c,x,Y,r,'#fff6b8',2);
    for (let j=0;j<12;j++) {
      const a=j*TAU/12, dx=Math.cos(a)*r, dy=Math.sin(a)*r;
      line(c,x+dx*.79,Y+dy*.79,x+dx*1.32,Y+dy*1.32,'#fffbd9',2);
    }
    c.globalAlpha=1;
  }
  G.particles=G.particles.filter(p=>wall-p.ts<p.life);
  for (const p of G.particles) {
    const t=(wall-p.ts)/1000, x=p.x+p.vx*t, y=p.y+p.vy*t+285*t*t;
    c.globalAlpha=1-(wall-p.ts)/p.life;
    line(c,x,y,x-p.vx*.028,y-p.vy*.028,p.color,2);
  }
  c.globalAlpha=1;
}
function draw(wall) {
  requestAnimationFrame(draw);
  if (!G || G.over || $('overlay-pause').classList.contains('active')) return;
  const pos=G.counting?G.pausedPos:songPos(wall);
  const wait=G.counting?0:G.mode==='element'&&!G.playing?(G.startWall-wall)/1000:G.startPos-pos;
  if (!G.counting && (G.playing || G.startWall)) {
    $('countdown').style.display=wait>0?'flex':'none';
    if (wait>0) $('countdown').textContent=G.active.size && [...G.active.values()].some(n=>n.owner===null)
      ? [...G.active.keys()].map(l=>'DFJK'[l]).join(' ') : Math.min(3,Math.ceil(wait/.6));
  }
  if (!G.counting && G.playing && pos>=G.startPos) advance(pos);
  scene(ctx2d,geometry(),pos+settings.voffset/1000,wall);
}
requestAnimationFrame(draw);

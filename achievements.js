'use strict';
/* Trofeos alquímicos de Triplex Sapientia.
   Persistencia local (ts_ach_v1). Se siembra desde las marcas locales
   existentes para no perder lo ya hecho; el ranking online no se toca
   (el top 10 se evalúa con la posición que devuelve la subida). */

/* ---------- símbolos SVG dibujados (viewBox 48) ---------- */
const ACH_SYMBOLS = {
  // plomo ♄ (Nigredo)
  plomo:'<path d="M17 8v24M17 8h14M17 32c0 6 5 9 10 9 4 0 7-2 8-5"/><path d="M11 15h12"/>',
  // plata / luna (Albedo)
  luna:'<path d="M33 6a18 18 0 1 0 9 30A20 20 0 0 1 33 6Z"/><path d="M38 12l1.2 3L42 16l-2.8 1L38 20l-1.2-3L34 16l2.8-1Z"/>',
  // oro / sol (Rubedo)
  sol:'<circle cx="24" cy="24" r="8"/><circle cx="24" cy="24" r="2.4" fill="currentColor" stroke="none"/><path d="M24 4v7M24 37v7M4 24h7M37 24h7M10 10l5 5M33 33l5 5M38 10l-5 5M15 33l-5 5"/>',
  // azufre 🜍
  azufre:'<path d="M24 7 39 31H9Z"/><path d="M24 31v11M17 37h14"/>',
  // sal 🜔
  sal:'<circle cx="24" cy="24" r="15"/><path d="M9 24h30"/>',
  // mercurio ☿
  mercurio:'<path d="M15 6a9 9 0 0 0 18 0"/><circle cx="24" cy="24" r="8"/><path d="M24 32v11M17 38h14"/>',
  // fuego 🜂
  fuego:'<path d="M24 5 41 38H7Z"/>',
  // agua 🜄
  agua:'<path d="M7 12h34L24 42Z"/>',
  // aire 🜁
  aire:'<path d="M24 6 41 38H7Z"/><path d="M15 25h18"/>',
  // tierra 🜃
  tierra:'<path d="M7 10h34L24 40Z"/><path d="M15 22h18"/>',
  // cobre ♀
  cobre:'<circle cx="24" cy="17" r="10"/><path d="M24 27v15M17 35h14"/>',
  // hierro / Marte ♂
  hierro:'<circle cx="20" cy="28" r="11"/><path d="M28 20 41 7M32 7h9v9"/>',
  // estaño / Júpiter ♃
  estano:'<path d="M14 8h20M24 8v24c0 6-4 9-9 9-3 0-6-1-7-4"/><path d="M15 20h13"/>',
  // quintaesencia: estrella en círculo
  quinta:'<circle cx="24" cy="24" r="17"/><path d="M24 12l3.5 8.5L36 24l-8.5 3.5L24 36l-3.5-8.5L12 24l8.5-3.5Z"/>',
  // ojo
  ojo:'<path d="M4 24c6-9 12-13 20-13s14 4 20 13c-6 9-12 13-20 13S10 33 4 24Z"/><circle cx="24" cy="24" r="7"/><circle cx="24" cy="24" r="2.6" fill="currentColor" stroke="none"/><path d="M24 4v4M10 8l2 3M38 8l-2 3"/>',
  // llave
  llave:'<circle cx="15" cy="15" r="8"/><path d="M21 21 40 40M33 33l6-2M37 37l5-2"/>',
  // polilla
  polilla:'<path d="M24 14v22"/><ellipse cx="24" cy="12" rx="3.4" ry="4.4"/><path d="M22 18C14 9 5 8 5 16c0 7 9 9 17 5M26 18c8-9 17-10 17-2 0 7-9 9-17 5M22 27c-7 2-12 7-10 11 2 3 8-1 10-6M26 27c7 2 12 7 10 11-2 3-8-1-10-6"/><path d="M21 9c-3-4-7-5-9-4M27 9c3-4 7-5 9-4"/>',
  // triángulo / tríada
  triangulo:'<path d="M24 7 42 39H6Z"/><path d="M24 20 33 35H15Z"/>',
  // círculo sin fisuras
  circulo:'<circle cx="24" cy="24" r="16"/><circle cx="24" cy="24" r="10" stroke-dasharray="3 4"/>',
  // ouróboros
  ouroboros:'<path d="M38 14a16 16 0 1 0 4 12"/><path d="M35 6l7 7-10 2Z"/><circle cx="38" cy="11" r="1.6" fill="currentColor" stroke="none"/>',
  // triquetra
  triquetra:'<path d="M24 8c7 8 7 16 0 24-7-8-7-16 0-24Z"/><path d="M10 33c10-2 17 1 22 8-10 1-18-2-22-8Z"/><path d="M38 33c-10-2-17 1-22 8 10 1 18-2 22-8Z"/><circle cx="24" cy="24" r="19" stroke-dasharray="2 5"/>',
  // piedra filosofal: triángulo en cuadrado en círculo
  piedra:'<circle cx="24" cy="24" r="18"/><rect x="13" y="13" width="22" height="22"/><path d="M24 16 32 31H16Z"/><circle cx="24" cy="25" r="2" fill="currentColor" stroke="none"/>',
  // runa ansuz / nombre
  runa:'<path d="M18 6v36M18 10l14 8M18 20l14 8"/>',
  // runa algiz / sellos
  algiz:'<path d="M24 42V16M24 22 12 8M24 22l12-14"/>',
  // serpiente
  serpiente:'<path d="M12 40c10 0 4-8 12-8s2-8 10-10"/><path d="M34 22c4-1 6-5 5-9-4 0-7 3-7 7"/><path d="M39 13l5-4M42 12l3 1"/>',
  // cáliz / brindis
  caliz:'<path d="M12 8h24c0 10-5 16-12 16S12 18 12 8Z"/><path d="M24 24v12M15 42h18M18 36h12"/><path d="M17 13c2 2 4 3 7 3"/>',
  // máscara
  mascara:'<path d="M8 12c10 4 22 4 32 0-1 14-6 24-16 27C14 36 9 26 8 12Z"/><path d="M15 21c2-2 5-2 7 0M26 21c2-2 5-2 7 0M19 31c3 2 7 2 10 0"/>',
  // reloj de sombra
  reloj:'<circle cx="24" cy="26" r="15"/><path d="M24 26V16M24 26l7 4M18 5h12M24 5v6"/>',
  // llama triple
  llama:'<path d="M24 5c3 7 9 10 9 18a9 9 0 0 1-18 0c0-8 6-11 9-18Z"/><path d="M24 22c1.6 3.4 4.4 4.8 4.4 8a4.4 4.4 0 0 1-8.8 0c0-3.2 2.8-4.6 4.4-8Z"/>',
  // máquina / engranaje
  maquina:'<circle cx="24" cy="24" r="7"/><path d="M24 6v7M24 35v7M6 24h7M35 24h7M11 11l5 5M32 32l5 5M37 11l-5 5M16 32l-5 5"/>',
  // corazón humano
  corazon:'<path d="M24 40S8 29 8 18a8 8 0 0 1 16-3 8 8 0 0 1 16 3c0 11-16 22-16 22Z"/><path d="M13 24h7l3-5 4 9 3-4h5"/>',
  // escarabajo (sincronicidad)
  escarabajo:'<ellipse cx="24" cy="27" rx="9" ry="12"/><path d="M24 15v24M17 19c-5-4-9-4-12-2M31 19c5-4 9-4 12-2M15 28H6M33 28h9M17 37l-7 5M31 37l7 5"/><circle cx="24" cy="11" r="4"/>',
};
function achIcon(symbol, cls) {
  return '<svg class="ach-icon '+(cls||'')+'" viewBox="0 0 48 48" fill="none" '+
    'stroke="currentColor" stroke-width="2.1" stroke-linecap="round" '+
    'stroke-linejoin="round" aria-hidden="true">'+(ACH_SYMBOLS[symbol]||ACH_SYMBOLS.circulo)+'</svg>';
}

/* ---------- catálogo ---------- */
const ACH_ALBUMS = [
  ['unus','Unus Mundus','circulo','Un mundo bajo el mundo','La sombra integrada','Sinfonía dorada'],
  ['eye','The Eye Above Us','ojo','El ojo se abre','La luz que recuerda','El arquitecto interior'],
  ['threefold','The Threefold Flame','llama','La primera llama','Garganta de fuego','La triple llama'],
  ['monetize','Monetize','maquina','La máquina despierta','El circo arde','Sigue siendo humano'],
  ['extras','Extras','caliz','Lo que queda fuera','Brinda mientras arde','El brindis final'],
];
const ACH_CATALOG = [
  {cat:'La obra', items:[
    {id:'plays10', sym:'plomo', name:'Nigredo', desc:'Completa 10 partidas. La materia se ennegrece.', prog:s=>[s.plays,10]},
    {id:'plays50', sym:'luna', name:'Albedo', desc:'Completa 50 partidas. La materia se blanquea.', prog:s=>[s.plays,50]},
    {id:'plays100', sym:'sol', name:'Rubedo', desc:'Completa 100 partidas. La materia enrojece y madura.', prog:s=>[s.plays,100]},
    {id:'repeat5', sym:'azufre', name:'La sal y el azufre', desc:'Juega una misma canción 5 veces.', prog:s=>[s.maxRepeat,5]},
    {id:'repeat10', sym:'ouroboros', name:'Solve et coagula', desc:'Juega una misma canción 10 veces. Disuelve y recompone.', prog:s=>[s.maxRepeat,10]},
  ]},
  ...ACH_ALBUMS.map(([album,title,sym,n1,n2,n3])=>({cat:title, items:[
    {id:'album_'+album, sym, name:n1, desc:'Completa todos los temas de '+title+'.',
      prog:s=>[s.albumDone[album],s.albumTotal[album]]},
    {id:'albumA_'+album, sym:'aire', name:n2, desc:'Rango A o mejor en todos los temas de '+title+'.',
      prog:s=>[s.albumA[album],s.albumTotal[album]]},
    {id:'albumS_'+album, sym:'fuego', name:n3, desc:'Rango S o mejor en todos los temas de '+title+'.',
      prog:s=>[s.albumS[album],s.albumTotal[album]]},
  ]})),
  {cat:'Maestría', items:[
    {id:'firstS', sym:'azufre', name:'Azufre encendido', desc:'Consigue tu primer rango S.'},
    {id:'fc', sym:'circulo', name:'Círculo sin fisuras', desc:'Combo completo: termina un tema sin fallos ni toques en vacío.'},
    {id:'acc95', sym:'quinta', name:'Quintaesencia', desc:'Alcanza un 95 % de precisión en un tema.', prog:s=>[Math.min(95,Math.floor(s.bestAcc)),95], unit:' %'},
    {id:'acc98', sym:'sol', name:'Oro potable', desc:'Alcanza un 98 % de precisión en un tema.', prog:s=>[Math.min(98,Math.floor(s.bestAcc)),98], unit:' %'},
    {id:'experto', sym:'hierro', name:'Hierro al rojo', desc:'Completa un tema en Experto.'},
    {id:'sss', sym:'piedra', name:'La piedra filosofal', desc:'Consigue un rango SSS: la partida perfecta.'},
  ]},
  {cat:'Exploración', items:[
    {id:'all39', sym:'triquetra', name:'El mapa completo', desc:'Juega los 39 temas del catálogo.', prog:s=>[s.playedCount,39]},
    {id:'secret', sym:'llave', name:'La puerta oculta', desc:'Descubre lo que el ojo guarda.'},
    {id:'imported', sym:'mercurio', name:'Materia propia', desc:'Importa una canción tuya y complétala.'},
  ]},
  {cat:'El templo', items:[
    {id:'online', sym:'runa', name:'Nombre en el templo', desc:'Sube tu primera marca al ranking online.'},
    {id:'top10', sym:'algiz', name:'Entre los diez sellos', desc:'Entra en el top 10 online de un tema.'},
    {id:'triplex', sym:'triangulo', name:'Triplex Sapientia', desc:'Rango S o mejor en los cuatro discos y Extras.',
      prog:s=>[s.albumsS,5]},
  ]},
];
const ACH_FLAT = ACH_CATALOG.flatMap(g=>g.items);
const GRADE_RANK = {D:0,C:1,B:2,A:3,S:4,SS:5,SSS:6};

/* ---------- estado persistente ---------- */
const ACH_KEY = 'ts_ach_v1';
function achLoad() {
  try {
    const raw = JSON.parse(localStorage.getItem(ACH_KEY));
    if (raw && raw.unlocked) return raw;
  } catch {}
  // Siembra: lo deducible de las marcas locales ya existentes.
  const st = {unlocked:{}, plays:0, perSong:{}, flags:{}, seeded:true};
  for (const song of DATA.songs) {
    let rows = 0;
    for (const [diff] of DIFFS) rows += board(song.id,diff).length;
    if (rows) { st.perSong[song.id] = rows; st.plays += rows; }
  }
  return st;
}
let achState = achLoad();
function achSave() { localStorage.setItem(ACH_KEY, JSON.stringify(achState)); }

/* ---------- estado derivado de las marcas locales ---------- */
function achDerived() {
  const bestGrade = {}, played = new Set();
  let fc = false, experto = false, bestAcc = 0, firstS = false, sss = false;
  for (const song of DATA.songs) {
    for (const [diff] of DIFFS) {
      const rows = board(song.id,diff);
      if (!rows.length) continue;
      played.add(song.id);
      if (diff==='experto') experto = true;
      for (const r of rows) {
        if ((GRADE_RANK[r.grade]??-1) > (GRADE_RANK[bestGrade[song.id]]??-1))
          bestGrade[song.id] = r.grade;
        if (r.fc) fc = true;
        if (r.acc > bestAcc) bestAcc = r.acc;
        if ((GRADE_RANK[r.grade]??-1) >= GRADE_RANK.S) firstS = true;
        if (r.grade === 'SSS') sss = true;
      }
    }
  }
  const albumOf = s => s.album==='secret' ? 'extras' : s.album;
  const albumTotal={}, albumDone={}, albumA={}, albumS={};
  for (const [album] of ACH_ALBUMS) albumTotal[album]=albumDone[album]=albumA[album]=albumS[album]=0;
  for (const song of DATA.songs) {
    const a = albumOf(song);
    albumTotal[a]++;
    const g = GRADE_RANK[bestGrade[song.id]] ?? -1;
    if (played.has(song.id)) albumDone[a]++;
    if (g >= GRADE_RANK.A) albumA[a]++;
    if (g >= GRADE_RANK.S) albumS[a]++;
  }
  const albumsS = ACH_ALBUMS.filter(([a])=>albumS[a]===albumTotal[a]).length;
  return {
    plays: achState.plays,
    maxRepeat: Math.max(0, ...Object.values(achState.perSong)),
    playedCount: played.size,
    albumTotal, albumDone, albumA, albumS, albumsS,
    fc, experto, bestAcc, firstS, sss,
    secret: !!localStorage.getItem('ts_secret'),
    imported: !!achState.flags.imported,
    online: !!achState.flags.online,
    top10: !!achState.flags.top10,
  };
}
function achMet(id, s) {
  switch (id) {
    case 'plays10': return s.plays>=10;
    case 'plays50': return s.plays>=50;
    case 'plays100': return s.plays>=100;
    case 'repeat5': return s.maxRepeat>=5;
    case 'repeat10': return s.maxRepeat>=10;
    case 'firstS': return s.firstS;
    case 'fc': return s.fc;
    case 'acc95': return s.bestAcc>=95;
    case 'acc98': return s.bestAcc>=98;
    case 'experto': return s.experto;
    case 'sss': return s.sss;
    case 'all39': return s.playedCount>=39;
    case 'secret': return s.secret;
    case 'imported': return s.imported;
    case 'online': return s.online;
    case 'top10': return s.top10;
    case 'triplex': return s.albumsS>=5;
    default: {
      const m = id.match(/^album(A|S)?_(.+)$/);
      if (!m) return false;
      const [,kind,album] = m;
      const cur = kind==='A' ? s.albumA[album] : kind==='S' ? s.albumS[album] : s.albumDone[album];
      return cur >= s.albumTotal[album];
    }
  }
}
/* Evalúa y devuelve los trofeos recién desbloqueados. */
function achEvaluate() {
  const s = achDerived();
  const fresh = [];
  for (const t of ACH_FLAT) {
    if (!achState.unlocked[t.id] && achMet(t.id,s)) {
      achState.unlocked[t.id] = Date.now();
      fresh.push(t);
    }
  }
  if (fresh.length) achSave();
  return fresh;
}

/* ---------- aviso de desbloqueo ---------- */
function achBanner(t) {
  const el = document.createElement('div');
  el.className = 'ach-banner';
  el.innerHTML = '<span class="ach-banner-glow"></span>'+
    '<span class="ach-banner-medal">'+achIcon(t.sym)+'</span>'+
    '<span class="ach-banner-text"><small>Trofeo desbloqueado</small>'+
    '<strong></strong></span>';
  el.querySelector('strong').textContent = t.name;
  return el;
}
function achAnnounce(fresh, container) {
  if (!fresh.length) return;
  if (container) {
    container.replaceChildren(...fresh.map(achBanner));
    container.hidden = false;
  } else {
    toast('✦ Trofeo desbloqueado: '+fresh.map(t=>t.name).join(' · '));
  }
  vibrate([30,50,30]);
}

/* ---------- ganchos del juego ---------- */
window.__achFinish = (g) => {
  if (g.practice || !g.score) return;
  achState.plays++;
  achState.perSong[g.song.id] = (achState.perSong[g.song.id]||0)+1;
  if (g.song.album==='local') achState.flags.imported = true;
  achSave();
  achAnnounce(achEvaluate(), $('res-achievements'));
};
window.__achOnline = (position) => {
  achState.flags.online = true;
  if (position>=1 && position<=10) achState.flags.top10 = true;
  achSave();
  achAnnounce(achEvaluate(), $('res-achievements'));
};
window.__achSecret = () => achAnnounce(achEvaluate(), null);

/* ---------- pantalla de trofeos ---------- */
function achRender() {
  const s = achDerived();
  const total = ACH_FLAT.length;
  const got = ACH_FLAT.filter(t=>achState.unlocked[t.id]).length;
  $('trophies-count').innerHTML =
    '<span class="ach-count-num">'+got+'</span> / '+total+' sellos';
  $('trophies-bar-fill').style.width = (100*got/total)+'%';
  const list = $('trophies-list');
  list.replaceChildren();
  for (const group of ACH_CATALOG) {
    const h = document.createElement('h3');
    h.className = 'ach-cat';
    h.innerHTML = '<span></span>';
    h.querySelector('span').textContent = group.cat;
    list.append(h);
    for (const t of group.items) {
      const at = achState.unlocked[t.id];
      const row = document.createElement('div');
      row.className = 'ach-row'+(at?' unlocked':' locked');
      let progHtml = '';
      if (!at && t.prog) {
        const [cur,target] = t.prog(s);
        const pct = Math.max(0,Math.min(100,100*cur/target));
        progHtml = '<span class="ach-prog"><span class="ach-prog-bar">'+
          '<i style="width:'+pct+'%"></i></span>'+
          '<span class="ach-prog-num">'+cur+(t.unit||'')+' / '+target+(t.unit||'')+'</span></span>';
      }
      row.innerHTML =
        '<span class="ach-medal">'+achIcon(t.sym)+'</span>'+
        '<span class="ach-body"><span class="ach-name"></span>'+
        '<span class="ach-desc"></span>'+progHtml+'</span>'+
        (at ? '<span class="ach-date">'+
          new Date(at).toLocaleDateString('es-ES',{day:'numeric',month:'short',year:'numeric'})+
          '</span>' : '<span class="ach-lock" aria-hidden="true">✦</span>');
      row.querySelector('.ach-name').textContent = t.name;
      row.querySelector('.ach-desc').textContent = t.desc;
      list.append(row);
    }
  }
}
$('btn-trophies').addEventListener('click', ()=>{ achRender(); show('screen-trophies'); });
document.querySelector('.ach-head-eye').innerHTML = achIcon('ojo');
document.querySelector('.ach-head-eye .ach-icon').style.cssText='width:74px;height:74px;margin-top:-15px';

/* Siembra silenciosa al arrancar: lo ya conseguido queda desbloqueado
   sin aviso, para que Oskar lo descubra en la pantalla de trofeos. */
achEvaluate();
achSave();
window.__ach = {state:()=>achState, evaluate:achEvaluate, derived:achDerived, catalog:ACH_FLAT};

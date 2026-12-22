'use strict';
// Récords de la edición 4. Los mapas anteriores permanecen en sus propias claves.
function bestKey(song,diff) { return 'ts_v4_ranking_'+song+'_'+diff; }
function board(song,diff) {
  try {
    const rows = JSON.parse(localStorage.getItem(bestKey(song,diff)));
    return Array.isArray(rows)?rows:[];
  } catch { return []; }
}
function getBest(song,diff) { return board(song,diff)[0]; }
function gradeFor(acc,flawless) {
  if (flawless) return 'SSS';
  return acc>=99?'SS':acc>=95?'S':acc>=90?'A':acc>=80?'B':acc>=70?'C':'D';
}
function recordRun(g,grade,acc,fc) {
  if (g.practice || g.judged!==g.notes.length || !g.score) return 0;
  const rows=board(g.song.id,g.diff);
  const run={name:$('player').value.trim().slice(0,16)||'Local',score:g.score,grade,
    acc:+acc.toFixed(2),combo:g.maxCombo,fc,date:Date.now()};
  rows.push(run);
  rows.sort((a,b)=>b.score-a.score || b.acc-a.acc || b.combo-a.combo);
  const place=rows.indexOf(run)+1;
  localStorage.setItem(bestKey(g.song.id,g.diff),JSON.stringify(rows.slice(0,10)));
  return place<=10 ? place : 0;
}
let rankingMode = 'local';
function rankingRow(list,position,grade,name,date,acc,fc,combo,score) {
  const row=document.createElement('li');
  for (const text of ['#'+position,grade,name+' · '+date,
      (+acc).toFixed(2)+' % · '+(fc?'FC':'×'+combo),
      (+score).toLocaleString('es-ES')]) {
    const col=document.createElement('span');
    col.textContent=text;
    row.append(col);
  }
  list.append(row);
}
async function showBoard(song,diff,back,mode) {
  if (mode) rankingMode=mode;
  $('ranking-title').textContent=song.title;
  $('ranking-back').onclick=()=>back==='screen-game' ? show(back) : openDiff(song);
  $('ranking-mode-local').setAttribute('aria-pressed',rankingMode==='local');
  $('ranking-mode-online').setAttribute('aria-pressed',rankingMode==='online');
  $('ranking-mode-local').onclick=()=>showBoard(song,diff,back,'local');
  $('ranking-mode-online').onclick=()=>showBoard(song,diff,back,'online');
  $('ranking-subtitle').textContent=rankingMode==='online'
    ? 'Top '+ONLINE_TOP+' · Online' : 'Top 10 · Local';
  $('ranking-levels').replaceChildren();
  for (const [id,label] of DIFFS) {
    const button=document.createElement('button');
    button.setAttribute('aria-pressed',id===diff);
    button.textContent=label;
    button.onclick=()=>showBoard(song,id,back);
    $('ranking-levels').append(button);
  }
  const list=$('ranking-list');
  const status=$('ranking-status');
  list.replaceChildren();
  status.textContent='';
  show('screen-ranking');
  if (rankingMode==='local') {
    const scores=board(song.id,diff);
    if (!scores.length) list.textContent='Completa una partida para registrar la primera marca.';
    scores.forEach((s,i)=>rankingRow(list,i+1,s.grade,s.name,
      new Date(s.date).toLocaleDateString('es-ES'),s.acc,s.fc,s.combo,s.score));
    return;
  }
  if (song.album==='local') {
    status.textContent='Las canciones importadas no tienen ranking online.';
    return;
  }
  if (!onlineConfigured()) {
    status.textContent='El ranking online aún no está activado. '
      +'Tu ranking local sigue funcionando como siempre.';
    return;
  }
  status.textContent='Cargando puntuaciones online…';
  try {
    const rows=await fetchOnlineTop(song.id,diff);
    if (rankingMode!=='online') return;
    status.textContent=rows.length?'':'Todavía no hay puntuaciones online en este tema. ¡Sé el primero!';
    rows.forEach(s=>rankingRow(list,s.position,s.grade,s.nickname,
      new Date(s.created_at).toLocaleDateString('es-ES'),
      s.accuracy,s.full_combo,s.max_combo,s.score));
  } catch (err) {
    if (rankingMode!=='online') return;
    status.textContent=err.message;
  }
}

/* Envío online desde la pantalla de resultados. Solo en navegador o
   con red; sin configurar, la caja ni aparece y todo sigue en local. */
let pendingOnlineRun = null;
async function prepareOnlineSubmit(g,grade,acc,fc) {
  const box=$('res-online'), status=$('res-online-status'),
        input=$('res-nickname'), button=$('btn-submit-online');
  box.hidden=true;
  pendingOnlineRun=null;
  if (g.practice || g.song.album==='local' || !g.score || !onlineConfigured()) return;
  const limits=maxTheoreticalScore(g.song,g.diff);
  const run={
    nickname:cleanNickname($('player').value)||'Local',
    song_id:g.song.id, difficulty:g.diff, score:g.score,
    accuracy:+acc.toFixed(2), max_combo:g.maxCombo,
    perfect:g.counts[0], great:g.counts[1], good:g.counts[2], miss:g.counts[3],
    holds_done:g.held, grade, full_combo:!!fc,
  };
  if (!plausibleRun(run,limits)) return;
  box.hidden=false;
  input.value=localStorage.getItem('ts_player')||'';
  button.disabled=true;
  status.textContent='Comprobando el ranking online…';
  try {
    const top=await fetchOnlineTop(g.song.id,g.diff);
    if (top.length>=ONLINE_TOP && run.score<=top[top.length-1].score) {
      status.textContent='Tu puntuación no entra en el top '+ONLINE_TOP
        +' online, pero queda guardada en tu ranking local.';
      input.hidden=true; button.hidden=true;
      return;
    }
    pendingOnlineRun=run;
    input.hidden=false; button.hidden=false; button.disabled=false;
    status.textContent='¡Tu puntuación entra en el ranking online! '
      +'Elige tu apodo y súbela.';
  } catch (err) {
    status.textContent=err.message;
    input.hidden=true; button.hidden=true;
  }
  button.onclick=async ()=>{
    if (!pendingOnlineRun) return;
    const nickname=cleanNickname(input.value);
    if (!nickname) { status.textContent='Escribe un apodo para subir tu récord.'; return; }
    pendingOnlineRun.nickname=nickname;
    localStorage.setItem('ts_player',nickname);
    $('player').value=nickname;
    button.disabled=true;
    status.textContent='Subiendo tu récord…';
    try {
      const position=await submitOnlineScore(pendingOnlineRun);
      status.textContent=position
        ? '¡Récord subido! Estás en el puesto #'+position+' online.'
        : 'Récord subido al ranking online.';
      input.hidden=true; button.hidden=true;
      pendingOnlineRun=null;
      window.__achOnline?.(position);
    } catch (err) {
      status.textContent=err.message;
      button.disabled=false;
    }
  };
}

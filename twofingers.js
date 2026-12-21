'use strict';
/* Regla de dos dedos (v4.1).
   Se juega con dos pulgares: carriles 0-1 con el izquierdo y 2-3 con el
   derecho. Mientras una nota sostenida está activa solo puede aparecer UNA
   nota más a la vez, y tiene que caer en la mitad contraria de la pantalla
   (bajo el pulgar libre); las notas extra durante la sostenida además se
   espacian al menos 200 ms para que el pulgar libre pueda moverse entre
   los dos carriles de su mitad. Con dos sostenidas activas no aparece
   ninguna nota más. Sin sostenida, los acordes quedan como están con un
   máximo de dos notas, una por mitad.
   Es un post-proceso determinista: se aplica al cargar el catálogo, al
   importar un MP3 y al recuperar temas guardados de versiones anteriores,
   y el mismo algoritmo vive en analysis/twofingers.py para el pipeline
   que genera los mapas del álbum. */
const TWO_FINGERS_EXTRA_GAP = 0.20;   // separación mínima entre notas extra
const TWO_FINGERS_LOOKAHEAD = 0.15;   // ventana de acierto antes de una sostenida

function sanitizeTwoFingers(notes, holds) {
  const holdTail = new Map();
  for (const [t, lane, tail] of holds || []) {
    if (tail - t >= 0.36) holdTail.set(Math.round(t * 1000) + ':' + lane, tail);
  }
  const sorted = (notes || []).slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  // Instantes en los que empieza una sostenida presente en este mapa.
  const headTimes = [];
  for (const [t, lane] of sorted) {
    if (holdTail.has(Math.round(t * 1000) + ':' + lane)) headTimes.push([t, lane]);
  }
  const kept = [], keptHolds = [];
  let active = [];        // sostenidas en curso: {lane, tail}
  let lastExtra = -Infinity;
  let removed = 0;
  const half = lane => lane >> 1;
  const innerFirst = (a, b) => Math.abs(a[1] - 1.5) - Math.abs(b[1] - 1.5) || a[1] - b[1];

  for (let i = 0; i < sorted.length;) {
    const t = sorted[i][0];
    const group = [];
    while (i < sorted.length && Math.abs(sorted[i][0] - t) < 0.001) group.push(sorted[i++]);
    active = active.filter(h => h.tail > t + 0.001);
    const heads = group.filter(([nt, lane]) => holdTail.has(Math.round(nt * 1000) + ':' + lane));
    let others = group.filter(n => !heads.includes(n));
    // Una cabeza en el mismo carril que una sostenida activa no se puede
    // pulsar: se poda la nota entera. Si ya hay dos sostenidas, una tercera
    // cabeza se degrada a toque normal (y luego compite por el hueco).
    const realHeads = [];
    for (const head of heads) {
      if (active.some(h => h.lane === head[1])) { removed++; continue; }
      if (active.length + realHeads.length >= 2) { others.push(head); continue; }
      realHeads.push(head);
    }
    const busy = active.concat(realHeads.map(([, lane]) => ({ lane })));
    let capacity = 2 - busy.length;
    if (capacity <= 0) {
      removed += others.length;
      others = [];
    } else if (busy.length >= 1) {
      // Con una sostenida activa (o empezando ahora) solo cabe una nota más,
      // en la mitad del pulgar libre y espaciada de la extra anterior.
      const freeHalf = 1 - half(busy[0].lane);
      const spaced = active.length === 0 || t - lastExtra >= TWO_FINGERS_EXTRA_GAP - 0.001;
      const eligible = spaced ? others.filter(([, lane]) => half(lane) === freeHalf) : [];
      eligible.sort(innerFirst);
      const keep = eligible.slice(0, capacity);
      removed += others.length - keep.length;
      others = keep;
      if (others.length) lastExtra = t;
    } else {
      // Sin sostenida: máximo dos notas, una por mitad. Un acorde justo
      // antes de una sostenida dejaría tres dedos dentro de la ventana de
      // acierto, así que se conserva solo la nota del pulgar que quedará
      // libre cuando empiece la sostenida.
      const upcoming = headTimes.find(([ht]) => ht > t && ht - t < TWO_FINGERS_LOOKAHEAD);
      if (upcoming && others.length > 1) {
        const freeHalf = 1 - half(upcoming[1]);
        const eligible = others.filter(([, lane]) => half(lane) === freeHalf).sort(innerFirst);
        const keep = eligible.slice(0, 1);
        removed += others.length - keep.length;
        others = keep;
      } else if (others.length > 1) {
        const byHalf = [0, 1].map(h =>
          others.filter(([, lane]) => half(lane) === h).sort(innerFirst)[0]).filter(Boolean);
        removed += others.length - byHalf.length;
        others = byHalf;
      }
    }
    for (const [nt, lane] of realHeads) {
      const tail = holdTail.get(Math.round(nt * 1000) + ':' + lane);
      kept.push([nt, lane]);
      keptHolds.push([nt, lane, tail]);
      active.push({ lane, tail });
    }
    for (const note of others) kept.push(note);
  }
  kept.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { notes: kept, holds: keptHolds, removed };
}

function sanitizeSong(song) {
  if (!song || !song.charts) return song;
  const original = song.holds || [];
  const keptByDiff = {};
  for (const diff of Object.keys(song.charts)) {
    const result = sanitizeTwoFingers(song.charts[diff], original);
    song.charts[diff] = result.notes;
    keptByDiff[diff] = result.holds;
  }
  // Las sostenidas son del tema, no de cada dificultad: manda la lista
  // depurada del mapa más denso disponible.
  song.holds = keptByDiff.experto || keptByDiff.dificil ||
    keptByDiff.normal || keptByDiff.facil || original;
  return song;
}

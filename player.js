'use strict';
/* Lecteur de morceaux.
   Les notes tombent vers le clavier (style « touches qui défilent »).
   Mode manuel (casque) : lecture/pause, début de phrase, recul d'une mesure, boucle, vitesse, mains, son par main,
   glisser pour avancer/reculer.
   Mode écoute (micro) : la musique s'arrête à chaque note de la main choisie et attend que tu la joues ;
   en cas d'erreur, retour à la note, à la mesure ou à la phrase (réglage du Profil). */

const NAMES_FR = ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
const isBlack = (m) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
const midiFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);
const noteName = (m) => NAMES_FR[((m % 12) + 12) % 12];
const HAND_COL = { right: ['#58cc02', '#46a302'], left: ['#1cb0f6', '#1488c4'] };
const LEAD = 2; // temps d'avance avant le début d'une phrase
const VISIBLE_BEATS = 6; // nombre de temps visibles au-dessus du clavier

const ICONS = {
  play: '<path d="M7 4l13 8-13 8z"/>',
  pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>',
  prev: '<path d="M5 4h3v16H5zM20 4L9 12l11 8z"/>',
  next: '<path d="M16 4h3v16h-3zM4 4l11 8-11 8z"/>',
  back: '<path d="M12 5V1L7 6l5 5V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/>',
  loop: '<path d="M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z"/>'
};
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

/* ---------- Données d'un morceau ---------- */
function parseHand(txt, hand) {
  const out = []; let t = 0;
  txt.trim().split(/\s+/).forEach((tok) => {
    if (tok === '|') return;
    const m = /^([A-G]|r)([#b]?)(-?\d?)(?::([\d.]+))?$/.exec(tok);
    if (!m) throw new Error('Note illisible : ' + tok);
    const dur = m[4] ? parseFloat(m[4]) : 1;
    if (m[1] !== 'r') {
      const midi = 12 * (parseInt(m[3], 10) + 1) + SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
      out.push({ midi, start: t, dur, hand });
    }
    t += dur;
  });
  return out;
}
function prepareSong(def) {
  const notes = (def.notes
    ? def.notes.map(([midi, start, dur, h]) => ({ midi, start, dur, hand: h ? 'left' : 'right' }))
    : parseHand(def.right, 'right').concat(def.left ? parseHand(def.left, 'left') : [])
  ).sort((a, b) => a.start - b.start || a.midi - b.midi);
  let b = 0;
  const phrases = def.phrases.map((p, i) => {
    const start = b; b += p.measures * def.beatsPerMeasure;
    return { name: p.name || `Phrase ${i + 1}`, start, end: b };
  });
  return { ...def, notes, phrases, total: b };
}
const findSong = (id) => SONGS_DATA.find((s) => s.id === id) || (save.imported || []).find((s) => s.id === id);

/* ---------- État du lecteur ---------- */
let P = null;
const playerEl = $('#player');

function songPrefs(id) {
  save.songs = save.songs || {};
  const pr = { speed: 0.75, hands: 'both', soundLeft: true, soundRight: true, names: true, phrase: 0, ...save.songs[id] };
  if (pr.guide === false) { pr.soundLeft = pr.soundRight = false; } // ancien réglage « muet »
  delete pr.guide;
  save.songs[id] = pr;
  return pr;
}
const visibleNotes = () => P.visible;
const phraseAt = (t) => { const ps = P.song.phrases; let i = 0; while (i < ps.length - 1 && ps[i + 1].start <= Math.max(t, 0)) i++; return i; };
const clampT = (t) => Math.max(-LEAD, Math.min(P.song.total + 0.5, t));

function openPlayer(id) {
  const def = findSong(id);
  if (!def) return;
  if (P) closePlayer(true);
  const song = prepareSong(def);
  const pr = songPrefs(id);
  pr.lastPlayed = Date.now();
  const idx = Math.min(pr.phrase || 0, song.phrases.length - 1);
  P = { song, pr, t: song.phrases[idx].start - LEAD, playing: false, loop: false, phraseIdx: idx,
        last: 0, raf: 0, drag: null, pressed: null, wake: null, done: false, started: false,
        listen: false, targets: [], ti: 0, waiting: false, mistakes: 0, flash: null,
        gs: null };
  playerEl.innerHTML = playerHTML();
  playerEl.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  try { history.pushState({ player: true }, ''); } catch (e) { /* cadre limité */ }
  P.canvas = $('#p-canvas'); P.ctx = P.canvas.getContext('2d');
  applyHands();
  bindPlayer();
  P.ro = new ResizeObserver(resizeCanvas); P.ro.observe($('#p-stage'));
  resizeCanvas();
  updatePhraseUI(); updateControls(); updateOptions();
  // Dans le navigateur, en paysage : plein écran pour gagner la barre d'adresse.
  if (!isInstalled() && innerWidth > innerHeight && document.documentElement.requestFullscreen && !document.fullscreenElement) {
    const me2 = P;
    document.documentElement.requestFullscreen().then(() => { if (P === me2) P.fs = true; else if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }).catch(() => {});
  }
  // Astuce paysage (une fois par visite), si le téléphone est tenu droit.
  if (!openPlayer.tipShown && matchMedia('(orientation: portrait) and (max-width: 600px)').matches && save.settings.orientation !== 'portrait') {
    openPlayer.tipShown = true;
    setTimeout(() => toast('Astuce : appuie sur ↻ pour passer en paysage et avoir un plus grand clavier.'), 400);
  }
  const me = P; // une seule boucle d'animation par ouverture du lecteur
  const loop = (ts) => { if (P !== me) return; frame(ts); P.raf = requestAnimationFrame(loop); };
  P.raf = requestAnimationFrame(loop);
}

function closePlayer(fromBack) {
  if (!P) return;
  cancelAnimationFrame(P.raf);
  if (P.ro) P.ro.disconnect();
  stopInput();
  setWake(false);
  if (P.fs && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  P = null;
  playerEl.classList.add('hidden'); playerEl.innerHTML = '';
  document.body.style.overflow = '';
  persist();
  try { if (!fromBack && history.state && history.state.player) history.back(); } catch (e) { /* cadre limité */ }
  render();
}

function playerHTML() {
  const s = P.song;
  const segs = s.phrases.map((p, i) =>
    `<button class="ph-seg" data-ph="${i}" style="flex-grow:${p.end - p.start}">${s.phrases.length > 12 ? '' : i + 1}</button>`).join('');
  return `<div class="p-top">
      <button class="l-close" id="p-close" aria-label="Fermer">✕</button>
      <div class="p-title"><b>${esc(s.title)}</b><span id="p-phrase"></span></div>
      <button class="mic-btn" id="p-mic">🎤 Écoute</button>
      <button class="top-btn" id="p-rot" aria-label="Tourner l'écran">↻</button>
      <button class="top-btn" id="p-gear" aria-label="Réglages">⚙️</button>
    </div>
    <div class="p-stage" id="p-stage"><canvas id="p-canvas"></canvas><div class="p-hint" id="p-hint"></div><div class="p-flash hidden" id="p-flash"></div><div class="p-heard" id="p-heard"></div></div>
    <div class="p-timeline" id="p-timeline">${segs}<div class="p-cursor" id="p-cursor"></div></div>
    <div class="p-controls">
      <button class="pc" id="p-prev" aria-label="Début de la phrase">${svg('prev')}</button>
      <button class="pc" id="p-back" aria-label="Reculer d'une mesure">${svg('back')}</button>
      <button class="pc play" id="p-play" aria-label="Lecture">${svg('play')}</button>
      <button class="pc" id="p-loop" aria-label="Boucle sur la phrase">${svg('loop')}</button>
      <button class="pc" id="p-next" aria-label="Phrase suivante">${svg('next')}</button>
      <button class="pc speed" id="p-speed" aria-label="Vitesse"></button>
    </div>
    <div class="p-panel hidden" id="p-panel">
      <div class="p-row"><span>Vitesse</span><div class="seg sm" data-opt="speed">
        <button data-v="0.5">50 %</button><button data-v="0.75">75 %</button><button data-v="1">100 %</button></div>
        <span class="badge" id="p-tempo"></span></div>
      <div class="p-row"><span>Mains</span><div class="seg sm" data-opt="hands">
        <button data-v="left">Gauche</button><button data-v="both">Les 2</button><button data-v="right">Droite</button></div></div>
      <div class="p-row"><span>Son</span><div class="seg sm" id="p-sound">
        <button data-h="soundLeft"></button><button data-h="soundRight"></button></div></div>
      <div class="p-row"><span>Noms</span><div class="seg sm" data-opt="names">
        <button data-v="true">Affichés</button><button data-v="false">Cachés</button></div></div>
      <div class="p-row"><span>Accords</span><div class="seg sm" id="p-multi">
        <button data-v="true">Ensemble</button><button data-v="false">À la suite</button></div></div>
      <div class="p-row"><span>Écoute</span><div class="seg sm" id="p-sens">
        <button data-v="1">Basse</button><button data-v="2">Normale</button><button data-v="3">Haute</button></div></div>
      <div class="p-row"><span>Erreur</span><div class="seg sm" id="p-err">
        <button data-v="note">Note</button><button data-v="mesure">Mesure</button><button data-v="phrase">Phrase</button></div></div>
    </div>`;
}

/* ---------- Contrôles ---------- */
function bindPlayer() {
  $('#p-close').addEventListener('click', () => closePlayer(false));
  $('#p-play').addEventListener('click', togglePlay);
  $('#p-prev').addEventListener('click', () => {
    const ph = P.song.phrases[P.phraseIdx];
    // Déjà au début de la phrase : on passe à la précédente.
    goPhrase(P.t - ph.start > 0.5 || P.loop ? P.phraseIdx : Math.max(0, P.phraseIdx - 1));
  });
  $('#p-next').addEventListener('click', () => goPhrase(Math.min(P.song.phrases.length - 1, P.phraseIdx + 1)));
  $('#p-back').addEventListener('click', () => seek(P.t - P.song.beatsPerMeasure));
  $('#p-loop').addEventListener('click', () => {
    P.loop = !P.loop;
    toast(P.loop ? `Boucle sur la phrase ${P.phraseIdx + 1}` : 'Boucle désactivée');
    updateControls(); updatePhraseUI();
  });
  $('#p-mic').addEventListener('click', toggleListen);
  $('#p-rot').addEventListener('click', rotateScreen);
  $('#p-gear').addEventListener('click', () => { $('#p-panel').classList.toggle('hidden'); updateControls(); });
  $('#p-speed').addEventListener('click', () => {
    const v = [0.5, 0.75, 1]; P.pr.speed = v[(Math.max(0, v.indexOf(P.pr.speed)) + 1) % v.length]; persist(); updateOptions();
  });
  $('#p-multi').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    save.settings.multi = b.dataset.v === 'true'; persist(); updateOptions();
    if (P.listen) { buildTargets(); syncTarget(P.t < P.song.phrases[P.phraseIdx].start ? P.song.phrases[P.phraseIdx].start : undefined); }
  });
  $('#p-sens').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    save.settings.sens = Number(b.dataset.v); persist(); updateOptions();
  });
  $('#p-err').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    save.settings.errorMode = b.dataset.v; persist(); updateOptions();
  });
  $('#p-timeline').addEventListener('click', (e) => {
    const seg = e.target.closest('.ph-seg'); if (!seg) return;
    goPhrase(Number(seg.dataset.ph));
  });
  playerEl.querySelectorAll('.seg[data-opt]').forEach((s) => s.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const opt = s.dataset.opt; let v = b.dataset.v;
    if (opt === 'speed') v = Number(v);
    if (opt === 'names') v = v === 'true';
    P.pr[opt] = v; persist();
    if (opt === 'hands') applyHands();
    updateOptions();
  }));
  $('#p-sound').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    P.pr[b.dataset.h] = !P.pr[b.dataset.h]; persist();
    if (P.pr[b.dataset.h] && !save.settings.sound) toast('Le son est coupé dans Profil.');
    updateOptions();
  });

  const c = P.canvas;
  c.addEventListener('pointerdown', (e) => {
    const r = c.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top;
    const lay = P.lay; if (!lay) return;
    unlockAudio();
    $('#p-panel').classList.add('hidden');
    if (y >= lay.hitY) { // touche du clavier : on l'entend
      const m = keyAt(x, y - lay.hitY);
      if (m != null) { P.pressed = m; tone(midiFreq(m)); }
      return;
    }
    // Glisser les notes : avance ou recule dans le morceau (met en pause).
    P.drag = { y: e.clientY, t: P.t };
    if (P.playing) { P.playing = false; setWake(false); updateControls(); }
    c.setPointerCapture(e.pointerId);
  });
  c.addEventListener('pointermove', (e) => {
    if (!P || !P.drag) return;
    seek(P.drag.t + (e.clientY - P.drag.y) / P.lay.ppb);
  });
  const up = () => { if (!P) return; P.pressed = null; P.drag = null; };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
}

function togglePlay() {
  unlockAudio();
  if (!P.playing && P.t >= P.song.total) goPhrase(0);
  P.playing = !P.playing; P.done = false; P.started = true;
  setWake(P.playing);
  updateControls();
}
function goPhrase(i) {
  P.phraseIdx = i; P.pr.phrase = i; persist();
  P.t = P.song.phrases[i].start - LEAD; P.done = false;
  syncTarget(P.song.phrases[i].start); updatePhraseUI(); updateControls();
}
function seek(t) {
  t = clampT(t);
  if (P.loop) { const ph = P.song.phrases[P.phraseIdx]; t = Math.max(ph.start - LEAD, Math.min(ph.end, t)); }
  P.t = t; P.done = false;
  if (!P.loop) setPhrase(phraseAt(t));
  syncTarget(); updateControls();
}
function setPhrase(i) {
  if (i === P.phraseIdx) return;
  P.phraseIdx = i; P.pr.phrase = i;
  updatePhraseUI();
}
function applyHands() {
  P.visible = P.song.notes.filter((n) => P.pr.hands === 'both' || n.hand === P.pr.hands);
  if (!P.visible.length) P.visible = P.song.notes; // une main vide : on montre tout
  computeRange(); buildTargets();
}
async function setWake(on) { // garde l'écran allumé pendant la lecture
  try {
    if (on && 'wakeLock' in navigator && P && !P.wake) P.wake = await navigator.wakeLock.request('screen');
    else if (!on && P && P.wake) { const w = P.wake; P.wake = null; await w.release(); }
  } catch (e) { /* non disponible */ }
}

/* ---------- Mode écoute (micro) ---------- */
// Une cible par moment où une note commence : toutes les notes qui commencent en même temps (accord, deux mains)
// forment UNE cible, à jouer dans n'importe quel ordre. On écoute les mains affichées (« Les 2 » = les deux mains).
function buildTargets() {
  const hd = P.pr.hands;
  let ns = P.song.notes.filter((n) => hd === 'both' || n.hand === hd);
  if (!ns.length) ns = P.song.notes;
  const groups = [];
  ns.slice().sort((a, b) => a.start - b.start).forEach((n) => {
    const g = groups[groups.length - 1];
    if (g && n.start - g.start <= 0.07) g.notes.push(n); else groups.push({ start: n.start, notes: [n] });
  });
  groups.forEach((g) => { g.notes.sort((a, b) => a.midi - b.midi); });
  // Multinote coupé : les notes d'un accord (ou des deux mains) deviennent des cibles à la suite, de la plus grave à la plus aiguë.
  const seq = multiOn() ? groups : groups.flatMap((g) => g.notes.map((n) => ({ start: g.start, notes: [n] })));
  seq.forEach((g) => { g.pcs = [...new Set(g.notes.map((n) => n.midi % 12))]; });
  P.targets = seq;
  P.listenHand = hd === 'both' ? 'both' : hd;
  syncTarget();
}
// from : premier temps à écouter (début de phrase quand on démarre avec un temps d'avance).
function syncTarget(from) {
  if (!P) return;
  const t0 = from != null ? from : P.t - 0.01;
  let i = 0; while (i < P.targets.length && P.targets[i].start < t0) i++;
  P.ti = i; P.waiting = false; P.gs = null;
}
async function toggleListen() {
  unlockAudio();
  if (P.listen) {
    P.listen = false; stopInput(); P.waiting = false;
    toast('Écoute coupée : retour au mode manuel.');
  } else {
    try {
      const kind = await startInput();
      if (!P) { stopInput(); return; }
      P.inputKind = kind; P.mhist = [];
      P.listen = true; P.mistakes = 0;
      const ph = P.song.phrases[P.phraseIdx];
      syncTarget(P.t < ph.start ? ph.start : undefined);
      toast((kind === 'midi' ? `Piano branché en USB (${LiveMidi.name}) : écoute exacte. ` : '') + `J’écoute ${P.listenHand === 'both' ? 'les deux mains' : 'la main ' + (P.listenHand === 'left' ? 'gauche' : 'droite')} : accords et notes simultanées dans n’importe quel ordre. Le son de l’appli est coupé.`);
    } catch (e) {
      toast(location.hostname.endsWith('claude.ai') || window.top !== window
        ? 'Le micro n’est pas disponible dans ce lien. Il marche dans l’appli installée.'
        : 'Micro refusé ou indisponible. Autorise le micro pour cette appli.');
    }
  }
  updateControls(); updatePhraseUI();
}
function flash(ok, text) {
  const f = $('#p-flash'); if (!f) return;
  f.textContent = text; f.className = `p-flash ${ok ? 'ok' : 'ko'} pop`;
  clearTimeout(flash.timer); flash.timer = setTimeout(() => { if ($('#p-flash')) $('#p-flash').classList.add('hidden'); }, ok ? 500 : 1600);
}
function chordNames(tg) { return tg.notes.map((n) => noteName(n.midi)).join(' '); }
// Une analyse du micro environ 25 fois par seconde. Pour la cible en attente :
//  - chaque note à jouer (par nom de note, dans n'importe quelle octave) doit apparaître franchement, et monter d'au moins
//    quelques dB par rapport à son plus bas niveau depuis le début de l'attente (une note déjà qui sonne ne compte pas,
//    une note rejouée oui) ; l'ordre entre les notes n'a aucune importance ;
//  - une autre note qui apparaît nettement et reste plus de 0,25 s est une erreur.
function validateTarget(tg) { P.prevPcs = new Set(tg.pcs); P.ti++; P.waiting = false; P.gs = null; P.lastDone = performance.now(); flash(true, chordNames(tg)); }
function registerMistake(tg, gs, midi) {
  P.mistakes++;
  const missing = tg.notes.filter((n) => !gs.need.get(n.midi % 12).ok);
  flash(false, `${noteName(midi)} au lieu de ${chordNames({ notes: missing.length ? missing : tg.notes })}`);
  const mode = save.settings.errorMode;
  if (mode === 'phrase') goPhrase(phraseAt(tg.start));
  else if (mode === 'mesure') {
    const bm = P.song.beatsPerMeasure, ms = Math.floor(tg.start / bm) * bm;
    seek(ms - 1); syncTarget(ms);
  } else syncTarget(tg.start);
  updatePhraseUI();
}
// Piano branché en USB : chaque touche enfoncée est un événement exact (aucun seuil, aucune confusion possible).
function listenStepMidi() {
  const ev = LiveMidi.events.splice(0), tnow = performance.now();
  const heard = $('#p-heard');
  if (heard) { const t = midiHeld().slice(0, 5).map(noteName).join(' '); heard.textContent = t; heard.classList.toggle('on', !!t); }
  P.mhist = (P.mhist || []).concat(ev).filter((e) => tnow - e.t < 600);
  if (!P.waiting) return;
  const tg = P.targets[P.ti]; if (!tg) return;
  let gs = P.gs;
  if (!gs || gs.ti !== P.ti) {
    gs = P.gs = { ti: P.ti, need: new Map(), t0: tnow - 20 };
    // une note jouée juste avant que l'appli attende compte (mais pas celles de la cible précédente)
    tg.pcs.forEach((pc) => gs.need.set(pc, { ok: P.mhist.some((h) => h.midi % 12 === pc && h.t >= (P.lastDone || 0)) }));
  }
  for (const e of ev) {
    const pc = e.midi % 12, st = gs.need.get(pc);
    if (st) { st.ok = true; continue; }
    if (e.t >= gs.t0) { registerMistake(tg, gs, e.midi); return; }
  }
  if ([...gs.need.values()].every((s) => s.ok)) validateTarget(tg);
}
function listenStep() {
  if (LiveMidi.on) return listenStepMidi();
  const r = readMic();
  const heard = $('#p-heard');
  if (heard && r.fresh) { const t = r.notes.slice(0, 4).map((n) => noteName(n.midi)).join(' '); heard.textContent = t; heard.classList.toggle('on', !!t); }
  if (!r.fresh) return;
  // Historique des 0,6 dernières secondes : une note jouée juste AVANT que l'appli attende compte quand même.
  const hs = P.hist || (P.hist = []), tnow = performance.now();
  hs.push({ t: tnow, pcs: r.pcs }); while (hs.length && tnow - hs[0].t > 600) hs.shift();
  if (!P.waiting) return;
  const tg = P.targets[P.ti]; if (!tg) return;
  const T = micThresholds();
  let gs = P.gs;
  if (!gs || gs.ti !== P.ti) {
    gs = P.gs = { ti: P.ti, need: new Map(), other: new Map() };
    tg.pcs.forEach((pc) => gs.need.set(pc, { min: Math.min(...(P.hist || []).map((h) => h.pcs.get(pc) || 0), r.pcs.get(pc) || 0), cnt: 0, ok: false }));
    r.pcs.forEach((l, pc) => { if (!gs.need.has(pc)) gs.other.set(pc, { min: l, ms: 0 }); });
  }
  for (const [pc, st] of gs.need) {
    const l = r.pcs.get(pc) || 0;
    if (l < st.min) st.min = l;
    if (!st.ok) { if (l >= T.on && l >= st.min + T.rise) { if (++st.cnt >= 2) st.ok = true; } else st.cnt = 0; }
  }
  if ([...gs.need.values()].every((s) => s.ok)) {
    validateTarget(tg);
    return;
  }
  // Fausse note : un nom de note qui n'est pas dans la cible, nettement présent et qui vient d'être joué.
  r.pcs.forEach((l, pc) => { if (!gs.need.has(pc) && !gs.other.has(pc)) gs.other.set(pc, { min: 0, ms: 0 }); });
  for (const [pc, o] of gs.other) {
    const l = r.pcs.get(pc) || 0;
    if (l < o.min) o.min = l;
    const wrongNote = r.notes.find((n) => n.midi % 12 === pc && n.midi <= 96);
    // Pas une vraie fausse note : écho (harmonique) d'une note plus grave bien plus nette, ou reste de la cible qu'on vient de réussir.
    const ghost = wrongNote && r.notes.some((n2) => n2.midi < wrongNote.midi && SUBHARM.includes(wrongNote.midi - n2.midi) && n2.snr >= l - 3);
    const ringing = P.prevPcs && P.prevPcs.has(pc) && performance.now() - P.lastDone < 1200;
    if (ghost || ringing) { o.ms = 0; continue; }
    if (wrongNote && l >= T.err && l >= o.min + T.rise) o.ms += r.dt; else o.ms = Math.max(0, o.ms - r.dt);
    if (o.ms >= 250) {
      registerMistake(tg, gs, wrongNote.midi);
      return;
    }
  }
}

/* ---------- Mise à jour de l'interface ---------- */
function updateControls() {
  if (!P) return;
  const play = $('#p-play');
  play.innerHTML = svg(P.playing ? 'pause' : 'play');
  play.setAttribute('aria-label', P.playing ? 'Pause' : 'Lecture');
  $('#p-loop').classList.toggle('on', P.loop);
  $('#p-gear').classList.toggle('on', !$('#p-panel').classList.contains('hidden'));
  const mic = $('#p-mic');
  mic.classList.toggle('on', P.listen);
  mic.textContent = P.listen ? '🎤 Stop' : '🎤 Écoute';
  const hv = $('#p-heard'); if (hv && !P.listen) { hv.textContent = ''; hv.classList.remove('on'); }
  const hint = $('#p-hint');
  hint.classList.toggle('hidden', P.playing);
  hint.textContent = P.done ? `Bravo, morceau terminé !${P.listen ? ` Erreurs : ${P.mistakes}.` : ''} Choisis une phrase ou relance.`
    : !P.started ? (P.listen ? 'Appuie sur lecture : la musique t’attend à chaque note ou accord.' : 'Appuie sur lecture. Mets en pause et reviens en arrière quand tu veux.')
    : 'Pause. Glisse les notes pour avancer ou reculer.';
}
function updatePhraseUI() {
  if (!P) return;
  const n = P.song.phrases.length;
  $('#p-phrase').textContent = `Phrase ${P.phraseIdx + 1} sur ${n}${P.loop ? ' · en boucle' : ''}${P.listen ? ` · erreurs : ${P.mistakes}` : ''}`;
  playerEl.querySelectorAll('.ph-seg').forEach((s, i) => {
    s.classList.toggle('on', i === P.phraseIdx);
    s.classList.toggle('lock', P.loop && i === P.phraseIdx);
  });
}
function updateOptions() {
  playerEl.querySelectorAll('.seg[data-opt]').forEach((s) => {
    const v = String(P.pr[s.dataset.opt]);
    s.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  });
  playerEl.querySelectorAll('#p-sound button').forEach((b) => {
    const on = P.pr[b.dataset.h];
    b.classList.toggle('on', on);
    b.textContent = `${on ? '🔊' : '🔇'} ${b.dataset.h === 'soundLeft' ? 'Gauche' : 'Droite'}`;
  });
  playerEl.querySelectorAll('#p-multi button').forEach((b) => b.classList.toggle('on', (b.dataset.v === 'true') === multiOn()));
  playerEl.querySelectorAll('#p-sens button').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === (save.settings.sens || 2)));
  playerEl.querySelectorAll('#p-err button').forEach((b) => b.classList.toggle('on', b.dataset.v === save.settings.errorMode));
  $('#p-speed').textContent = `${Math.round(P.pr.speed * 100)}%`;
  $('#p-tempo').textContent = `${Math.round(P.song.bpm * P.pr.speed)} bpm`;
}

/* ---------- Dessin (notes qui tombent + clavier) ---------- */
function computeRange() {
  const ns = P.visible;
  let lo = Math.min(...ns.map((n) => n.midi)) - 2, hi = Math.max(...ns.map((n) => n.midi)) + 2;
  while (isBlack(lo)) lo--; while (isBlack(hi)) hi++;
  const whites = () => { let c = 0; for (let m = lo; m <= hi; m++) if (!isBlack(m)) c++; return c; };
  let side = 0;
  while (whites() < 10) { if (side++ % 2) { hi++; while (isBlack(hi)) hi++; } else { lo--; while (isBlack(lo)) lo--; } }
  P.lo = lo; P.hi = hi;
}
function resizeCanvas() {
  if (!P) return;
  const c = P.canvas, dpr = window.devicePixelRatio || 1;
  c.width = Math.round(c.clientWidth * dpr); c.height = Math.round(c.clientHeight * dpr);
  P.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
function layout() {
  const W = P.canvas.clientWidth, H = P.canvas.clientHeight;
  const kbH = Math.max(90, Math.min(190, H * 0.32)), hitY = H - kbH;
  const whites = []; for (let m = P.lo; m <= P.hi; m++) if (!isBlack(m)) whites.push(m);
  const ww = W / whites.length, bw = ww * 0.62, keyX = {};
  whites.forEach((m, i) => { keyX[m] = { x: i * ww, w: ww }; });
  for (let m = P.lo; m <= P.hi; m++) if (isBlack(m)) keyX[m] = { x: keyX[m - 1].x + ww - bw / 2, w: bw, black: true };
  return { W, H, kbH, hitY, ww, bw, keyX, whites, ppb: hitY / VISIBLE_BEATS };
}
function keyAt(x, yk) {
  const { keyX, kbH } = P.lay;
  if (yk < kbH * 0.62) for (const m in keyX) { const k = keyX[m]; if (k.black && x >= k.x && x <= k.x + k.w) return Number(m); }
  for (const m in keyX) { const k = keyX[m]; if (!k.black && x >= k.x && x < k.x + k.w) return Number(m); }
  return null;
}
function rr(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

function draw() {
  const g = P.ctx, lay = (P.lay = layout());
  const { W, H, hitY, keyX, ppb, kbH } = lay;
  if (!W || !H) return;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#f7f7f7'; g.fillRect(0, 0, W, hitY);
  for (let m = P.lo; m <= P.hi; m++) if (isBlack(m)) { g.fillStyle = '#efefef'; g.fillRect(keyX[m].x, 0, keyX[m].w, hitY); }

  // Barres de mesure (plus marquées au début d'une phrase)
  const bpm = P.song.beatsPerMeasure;
  g.font = '800 11px system-ui, sans-serif'; g.textAlign = 'left';
  for (let b = Math.ceil(P.t / bpm) * bpm; b <= P.t + VISIBLE_BEATS + bpm; b += bpm) {
    if (b < 0 || b > P.song.total) continue;
    const y = hitY - (b - P.t) * ppb; if (y < 0) break;
    const ph = P.song.phrases.findIndex((p) => p.start === b);
    g.fillStyle = ph >= 0 ? '#cfcfcf' : '#e5e5e5';
    g.fillRect(0, y - (ph >= 0 ? 2 : 1), W, ph >= 0 ? 2 : 1);
    if (ph >= 0) { g.fillStyle = '#afafaf'; g.fillText(`Phrase ${ph + 1}`, 6, y - 6); }
  }

  // Notes (seulement celles visibles à l'écran)
  const active = {};
  const tMin = P.t - 16, tMax = P.t + VISIBLE_BEATS + 1;
  g.textAlign = 'center';
  for (const n of P.visible) {
    if (n.start > tMax) break;
    if (n.start + n.dur < tMin) continue;
    const k = keyX[n.midi]; if (!k) continue;
    const yb = hitY - (n.start - P.t) * ppb, h = n.dur * ppb, yt = yb - h;
    if (n.start <= P.t && P.t < n.start + n.dur) active[n.midi] = n.hand;
    if (yt > hitY || yb < 0) continue;
    const col = HAND_COL[n.hand];
    g.fillStyle = k.black ? col[1] : col[0];
    rr(g, k.x + 1.5, yt + 1, k.w - 3, Math.max(4, h - 2), 7); g.fill();
    if (P.pr.names !== false && k.w >= 15 && h >= 20) {
      g.fillStyle = '#fff'; g.font = `800 ${k.w >= 22 ? 11 : 9}px system-ui, sans-serif`;
      g.fillText(noteName(n.midi).replace('♯', '#'), k.x + k.w / 2, Math.min(yb, hitY) - 7);
    }
  }

  // Ligne de jeu
  g.fillStyle = '#ffc800'; g.fillRect(0, hitY - 3, W, 3);

  // Clavier
  const want = new Set(); // touches à jouer (clignotent) : celles de la cible pas encore validées
  if (P.listen && P.waiting && P.targets[P.ti]) {
    const gs = P.gs && P.gs.ti === P.ti ? P.gs : null;
    P.targets[P.ti].notes.forEach((n) => { const st = gs && gs.need.get(n.midi % 12); if (!(st && st.ok)) want.add(n.midi); });
  }
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 150);
  g.fillStyle = '#e5e5e5'; g.fillRect(0, hitY, W, kbH);
  const showNames = lay.ww >= 18;
  for (const m of lay.whites) {
    const k = keyX[m], on = active[m], pressed = P.pressed === m;
    g.fillStyle = want.has(m) ? `rgba(255,200,0,${0.45 + 0.55 * pulse})` : on ? HAND_COL[on][0] : pressed ? '#ddf4ff' : '#fff';
    rr(g, k.x + 1, hitY, k.w - 2, kbH - 4, 6); g.fill();
    if (showNames || m % 12 === 0) {
      g.fillStyle = on && !want.has(m) ? '#fff' : m % 12 === 0 ? '#777' : '#afafaf';
      g.font = `800 ${lay.ww >= 24 ? 11 : 9}px system-ui, sans-serif`;
      g.fillText(noteName(m), k.x + k.w / 2, hitY + kbH - 14);
    }
  }
  for (let m = P.lo; m <= P.hi; m++) {
    if (!isBlack(m)) continue;
    const k = keyX[m], on = active[m], pressed = P.pressed === m;
    g.fillStyle = want.has(m) ? '#ffc800' : on ? HAND_COL[on][1] : pressed ? '#1cb0f6' : '#3c3c3c';
    rr(g, k.x, hitY, k.w, kbH * 0.62, 5); g.fill();
  }
}

/* ---------- Boucle d'animation ---------- */
function playBetween(a, b) {
  if (P.listen) return; // en mode écoute, l'appli se tait pour ne pas s'entendre elle-même
  const secPerBeat = 60 / (P.song.bpm * P.pr.speed);
  for (const n of P.visible) {
    if (n.start > b) break;
    if (n.start <= a) continue;
    if (n.hand === 'left' ? !P.pr.soundLeft : !P.pr.soundRight) continue;
    tone(midiFreq(n.midi), 0, Math.max(0.3, Math.min(2.5, n.dur * secPerBeat * 1.1)), n.hand === 'left' ? 0.13 : 0.22);
  }
}
function frame(ts) {
  if (!P) return;
  const dt = Math.min(0.1, (ts - (P.last || ts)) / 1000); P.last = ts;
  if (P.listen) listenStep();
  if (P.playing && !(P.listen && P.waiting)) {
    const prev = P.t;
    let next = P.t + dt * (P.song.bpm / 60) * P.pr.speed;
    const tg = P.listen ? P.targets[P.ti] : null;
    if (tg && next >= tg.start) { next = tg.start; P.waiting = true; } // on attend la bonne note
    P.t = next;
    const ph = P.song.phrases[P.phraseIdx];
    if (P.loop && P.t >= ph.end) {
      P.t = ph.start - LEAD; syncTarget(ph.start);
    } else {
      playBetween(prev, P.t);
      // En lecture, on ne fait qu'avancer de phrase (pas de retour pendant les temps d'avance).
      if (!P.loop) { const pa = phraseAt(P.t); if (pa > P.phraseIdx) setPhrase(pa); }
      if (P.t >= P.song.total + 0.5 || (P.listen && !tg && P.t >= P.song.total)) {
        P.playing = false; P.done = true; setWake(false); updateControls();
      }
    }
  }
  draw();
  $('#p-cursor').style.left = `calc(${(100 * Math.max(0, Math.min(P.t, P.song.total))) / P.song.total}% - 2px)`;
}

// Téléphone verrouillé ou appli quittée : on met en pause.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && P && P.playing) { P.playing = false; setWake(false); updateControls(); }
});

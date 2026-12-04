'use strict';
/* Piano-App, étape 1 : squelette mobile (navigation, style Duolingo, sauvegarde locale).
   Tout tient dans ce fichier : contenu des leçons, sauvegarde, écrans. */

/* ---------- Contenu ---------- */
const NOTES = [
  { fr: 'Do', en: 'C' }, { fr: 'Ré', en: 'D' }, { fr: 'Mi', en: 'E' }, { fr: 'Fa', en: 'F' },
  { fr: 'Sol', en: 'G' }, { fr: 'La', en: 'A' }, { fr: 'Si', en: 'B' }
];
const KEY_HINTS = {
  C: 'Astuce : juste à gauche du groupe de 2 touches noires.',
  D: 'Astuce : entre les 2 touches noires.',
  E: 'Astuce : juste à droite du groupe de 2 touches noires.',
  F: 'Astuce : juste à gauche du groupe de 3 touches noires.',
  G: 'Astuce : entre la 1re et la 2e touche noire du groupe de 3.',
  A: 'Astuce : entre la 2e et la 3e touche noire du groupe de 3.',
  B: 'Astuce : juste à droite du groupe de 3 touches noires.'
};

const UNITS = [
  {
    id: 'u1', title: 'Le clavier', desc: 'Les touches et le nom des notes', color: 'c-green',
    lessons: [
      { id: 'u1l1', title: 'Blanches et noires', icon: '🎹', build: buildKeyboardBasics },
      { id: 'u1l2', title: 'Le nom des notes', icon: '🔤', build: buildNoteNames },
      { id: 'u1l3', title: 'Trouver les notes', icon: '👆', build: buildFindKeys }
    ]
  },
  { id: 'u2', title: 'Le rythme', desc: 'Noires, blanches, croches', color: 'c-blue', soon: true },
  { id: 'u3', title: 'La portée', desc: 'Lire les notes sur la partition', color: 'c-purple', soon: true },
  { id: 'u4', title: 'Les gammes', desc: 'Do majeur et ses cousines', color: 'c-gold', soon: true },
  { id: 'u5', title: 'Les accords', desc: 'Jouer plusieurs notes ensemble', color: 'c-red', soon: true }
];

/* Palette des cartes (morceaux et tutos) et icônes proposées à l'import. */
const COLORS = [
  { id: 'green', c: '#58cc02', l: '#d7ffb8' }, { id: 'blue', c: '#1cb0f6', l: '#ddf4ff' },
  { id: 'purple', c: '#ce82ff', l: '#f1deff' }, { id: 'pink', c: '#ff6fae', l: '#ffe0ee' },
  { id: 'red', c: '#ff4b4b', l: '#ffdfe0' }, { id: 'orange', c: '#ff9600', l: '#ffe8c7' },
  { id: 'gold', c: '#ffc800', l: '#fff2b8' }, { id: 'teal', c: '#14b8a6', l: '#cdf5ef' }
];
const colorOf = (id) => COLORS.find((x) => x.id === id) || COLORS[1];
const colorStyle = (id) => { const k = colorOf(id); return `--c:${k.c};--cl:${k.l}`; };
const ICON_CHOICES = ['🎹', '🎼', '🎵', '🎶', '🎻', '🎷', '🎺', '🥁', '🎸', '🪗', '🎧', '🎤', '🎬', '🎮', '👾', '📖',
  '🌸', '🦢', '⚔️', '🗡️', '🛡️', '🐉', '🐺', '🦊', '🐱', '🕊️', '👑', '🏰', '🧙', '🚀', '🔥', '💧',
  '🌙', '☀️', '❄️', '🌊', '🍃', '🌈', '⭐', '💫', '❤️', '😌'];

function choiceQ(prompt, answer, options, hint) {
  return { type: 'choice', kind: 'Choisis la bonne réponse', prompt, answer: String(answer), options: shuffle(options.map(String)), hint };
}
function buildKeyboardBasics() {
  return [
    choiceQ('Dans une octave, combien y a-t-il de touches blanches ?', 7, [5, 7, 8, 12]),
    choiceQ('Et combien de touches noires ?', 5, [3, 5, 6, 7]),
    choiceQ('Les touches noires sont groupées par…', '2 et 3', ['2 et 3', '3 et 4', '1 et 2', '4 et 4']),
    choiceQ('Combien de touches en tout dans une octave ?', 12, [10, 12, 14, 7]),
    choiceQ('Vers la droite du clavier, les sons sont…', 'plus aigus', ['plus aigus', 'plus graves'])
  ];
}
function buildNoteNames() {
  const qs = [];
  const after = shuffle([0, 1, 2, 3, 4, 5, 6]).slice(0, 3);
  after.forEach((i) => {
    const next = NOTES[(i + 1) % 7].fr;
    qs.push(choiceQ(`Quelle note vient après ${NOTES[i].fr} ?`, next, pickOptions(next, NOTES.map((n) => n.fr))));
  });
  const before = (after[0] + 3) % 7;
  const prev = NOTES[(before + 6) % 7].fr;
  qs.push(choiceQ(`Quelle note vient avant ${NOTES[before].fr} ?`, prev, pickOptions(prev, NOTES.map((n) => n.fr))));
  shuffle(NOTES.slice()).slice(0, 2).forEach((n) => {
    qs.push(choiceQ(`En anglais, ${n.fr} s'écrit…`, n.en, pickOptions(n.en, NOTES.map((x) => x.en)),
      'Les partitions et tutoriels anglais utilisent des lettres.'));
  });
  return qs;
}
function buildFindKeys() {
  return shuffle(NOTES.slice()).slice(0, 6).map((n) => ({
    type: 'key', kind: 'Touche la bonne note', prompt: `Où est le ${n.fr} ?`, answer: n.en, hint: KEY_HINTS[n.en]
  }));
}

/* ---------- Outils ---------- */
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function pickOptions(answer, pool, n = 4) {
  return shuffle(pool.filter((x) => x !== answer)).slice(0, n - 1).concat(answer);
}
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function dayDiff(a, b) { return Math.round((Date.parse(b + 'T12:00:00') - Date.parse(a + 'T12:00:00')) / 86400000); }
const $ = (sel) => document.querySelector(sel);
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.add('hidden'), 2600);
}

/* ---------- Sauvegarde (sur le téléphone, dans le navigateur) ---------- */
const SAVE_KEY = 'pianoapp.save.v1';
function defaultSave() {
  return {
    version: 1, created: today(), xp: 0, lessons: {},
    streak: { count: 0, best: 0, last: null },
    daily: { day: null, xp: 0 },
    settings: { goal: 20, errorMode: 'phrase', sound: true, orientation: 'landscape', sens: 2, multi: true },
    songs: {}, // réglages du lecteur par morceau (vitesse, mains, dernière phrase)
    tutos: [], // liens de tutoriels enregistrés
    imported: [] // morceaux importés depuis un fichier MIDI
  };
}
// Complète une sauvegarde (ancienne version, fichier importé, compte Claude) avec les champs manquants.
function normalizeSave(s) {
  const base = defaultSave();
  if (!s || s.version !== 1) return base;
  return { ...base, ...s, streak: { ...base.streak, ...s.streak }, daily: { ...base.daily, ...s.daily }, settings: { ...base.settings, ...s.settings }, lessons: s.lessons || {}, songs: s.songs || {}, tutos: Array.isArray(s.tutos) ? s.tutos : [], imported: Array.isArray(s.imported) ? s.imported : [] };
}
let hadLocalSave = false; // faux sur un appareil tout neuf : la sauvegarde du compte Claude passera devant
function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (s && s.version === 1) hadLocalSave = true;
    return normalizeSave(s);
  } catch (e) { return defaultSave(); }
}
let save = loadSave();
let localWarned = false;
function persist() {
  save.updatedAt = Date.now();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); }
  catch (e) {
    // Stockage du navigateur bloqué : la sauvegarde du compte Claude prend le relais si elle est là.
    if (!localWarned && !(typeof Cloud !== 'undefined' && Cloud.ready)) { localWarned = true; toast('Impossible d’enregistrer sur ce téléphone.'); }
  }
  if (typeof cloudSchedule === 'function') cloudSchedule();
}
// Demande au navigateur de ne pas effacer les données quand le téléphone manque de place.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

function currentStreak() {
  const { count, last } = save.streak;
  return last && dayDiff(last, today()) <= 1 ? count : 0;
}
function xpToday() { return save.daily.day === today() ? save.daily.xp : 0; }
function allLessons() { return UNITS.flatMap((u) => u.lessons || []); }
function isUnlocked(id) {
  const list = allLessons(); const i = list.findIndex((l) => l.id === id);
  return i === 0 || !!(save.lessons[list[i - 1].id] && save.lessons[list[i - 1].id].done);
}
function starsFor(mistakes) { return mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1; }

function completeLesson(id, mistakes) {
  const t = today();
  const stars = starsFor(mistakes);
  const xp = 10 + (mistakes === 0 ? 5 : 0);
  const prev = save.lessons[id] || {};
  const goalBefore = xpToday() >= save.settings.goal;
  save.lessons[id] = { done: true, stars: Math.max(prev.stars || 0, stars), times: (prev.times || 0) + 1, last: t };
  save.xp += xp;
  save.daily = { day: t, xp: xpToday() + xp };
  let streakUp = false;
  if (save.streak.last !== t) {
    save.streak.count = save.streak.last && dayDiff(save.streak.last, t) === 1 ? save.streak.count + 1 : 1;
    save.streak.last = t;
    save.streak.best = Math.max(save.streak.best, save.streak.count);
    streakUp = true;
  }
  persist();
  return { stars, xp, streakUp, goalReached: !goalBefore && xpToday() >= save.settings.goal };
}

/* ---------- Son (petit synthé, aucun fichier audio) ---------- */
let audioCtx = null;
const SEMI = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
function tone(freq, start = 0, dur = 0.9, vol = 0.25) {
  if (!save.settings.sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audioCtx.currentTime + start;
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(audioCtx.destination); o.start(t0); o.stop(t0 + dur + 0.05);
  } catch (e) { /* pas de son, tant pis */ }
}
// À appeler lors d'un appui : les téléphones n'autorisent le son qu'après un geste.
function unlockAudio() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) { /* pas de son */ }
}
const noteFreq = (n) => 440 * Math.pow(2, (60 + SEMI[n] - 69) / 12);
const playNote = (n) => tone(noteFreq(n));
const sfxGood = () => { tone(784, 0, 0.18, 0.15); tone(1047, 0.1, 0.3, 0.15); };
const sfxBad = () => { tone(220, 0, 0.25, 0.15); tone(185, 0.12, 0.35, 0.15); };

/* ---------- Écrans principaux ---------- */
let tab = 'theorie';
try { tab = sessionStorage.getItem('pianoapp.tab') || 'theorie'; } catch (e) { /* stockage bloqué */ }
if (!['libre', 'theorie', 'morceaux', 'tutos', 'profil'].includes(tab)) tab = 'theorie';
const view = $('#view');

function renderTop() {
  const s = currentStreak();
  $('#stat-streak b').textContent = s;
  $('#stat-streak').classList.toggle('off', s === 0 || save.streak.last !== today());
  $('#stat-xp b').textContent = save.xp;
  const goal = save.settings.goal, x = xpToday();
  $('#goal-text').textContent = `${Math.min(x, goal)}/${goal}`;
  $('#ring-fg').style.strokeDashoffset = 94.25 * (1 - Math.min(1, x / goal));
}

function render() {
  renderTop();
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  document.body.classList.toggle('tab-libre', tab === 'libre');
  if (tab !== 'libre' && typeof stopFree === 'function') stopFree();
  if (tab === 'libre') renderFree();
  else if (tab === 'theorie') renderTheory();
  else if (tab === 'morceaux') renderSongs();
  else if (tab === 'tutos') renderTutos();
  else renderProfile();
}

function renderTheory() {
  const firstTodo = allLessons().find((l) => !(save.lessons[l.id] && save.lessons[l.id].done) && isUnlocked(l.id));
  const offsets = [0, 46, 0, -46];
  let h = '';
  UNITS.forEach((u, ui) => {
    h += `<div class="unit ${u.color} ${u.soon ? 'locked' : ''}"><small>Unité ${ui + 1}${u.soon ? ' · bientôt' : ''}</small><strong>${esc(u.title)}</strong><p>${esc(u.desc)}</p></div>`;
    h += '<div class="path">';
    const lessons = u.lessons || [{ id: null, title: '', icon: '🔒' }, { id: null, title: '', icon: '🔒' }, { id: null, title: '', icon: '🔒' }];
    lessons.forEach((l, i) => {
      const rec = l.id && save.lessons[l.id];
      const open = l.id && isUnlocked(l.id);
      const cls = !open ? 'locked' : rec && rec.done ? 'done' : 'current';
      const isNext = firstTodo && l.id === firstTodo.id;
      const stars = rec && rec.done ? '⭐'.repeat(rec.stars) : '';
      h += `<div class="node-wrap" style="transform:translateX(${offsets[i % 4]}px)">
        ${isNext ? '<div class="start-bubble">COMMENCER</div>' : ''}
        <button class="node ${cls}" ${open ? `data-lesson="${l.id}"` : 'disabled'} aria-label="${esc(l.title || 'Leçon verrouillée')}">${open ? l.icon : '🔒'}</button>
        <div class="node-label">${esc(l.title)}</div><div class="node-stars">${stars}</div>
      </div>`;
    });
    h += '</div>';
  });
  view.innerHTML = `<h1>Parcours de théorie</h1>${h}`;
  view.querySelectorAll('[data-lesson]').forEach((b) => b.addEventListener('click', () => {
    startLesson(allLessons().find((l) => l.id === b.dataset.lesson));
  }));
}

/* ---------- Éditeur nom / icône / couleur (morceaux et tutos) ---------- */
// o : { title, name, sub, subLabel, icon, color, intro, extra, after, okLabel, onOk(valeurs, fenêtre) }
// onOk renvoie false pour garder la fenêtre ouverte.
function itemDialog(o) {
  let icon = o.icon || ICON_CHOICES[0], color = o.color || 'blue';
  const icons = ICON_CHOICES.includes(icon) ? ICON_CHOICES : [icon].concat(ICON_CHOICES);
  const d = showDialog(`<p class="dlg-msg">${esc(o.title)}</p>
    ${o.intro || ''}
    <div class="card ed-prev" id="ed-prev"><div class="ico" id="ed-prev-ico"></div><div class="body"><div class="title" id="ed-prev-name"></div><div class="sub" id="ed-prev-sub"></div></div></div>
    <label class="ed-label" for="ed-name">Nom</label>
    <input class="dlg-input" id="ed-name" maxlength="60" value="${esc(o.name || '')}" placeholder="Nom">
    <label class="ed-label" for="ed-sub">${esc(o.subLabel || 'Source (facultatif)')}</label>
    <input class="dlg-input" id="ed-sub" maxlength="60" value="${esc(o.sub || '')}" placeholder="${esc(o.subHint || 'Compositeur, anime, jeu…')}">
    ${o.extra || ''}
    <div class="ed-label">Icône</div>
    <div class="icon-grid" id="ed-icons">${icons.map((i) => `<button type="button" data-icon="${esc(i)}">${esc(i)}</button>`).join('')}</div>
    <div class="ed-label">Couleur</div>
    <div class="swatches" id="ed-colors">${COLORS.map((k) => `<button type="button" data-color="${k.id}" style="background:${k.c}" aria-label="${k.id}"></button>`).join('')}</div>
    ${o.after || ''}
    <button class="btn" id="ed-ok">${esc(o.okLabel || 'Enregistrer')}</button>
    <button class="btn ghost" data-close>Annuler</button>`);
  const name = d.querySelector('#ed-name'), sub = d.querySelector('#ed-sub');
  const paint = () => {
    d.querySelector('#ed-prev').setAttribute('style', colorStyle(color));
    d.querySelector('#ed-prev-ico').textContent = icon;
    d.querySelector('#ed-prev-name').textContent = name.value.trim() || o.name || 'Sans nom';
    d.querySelector('#ed-prev-sub').textContent = sub.value.trim();
    d.querySelectorAll('#ed-icons button').forEach((b) => b.classList.toggle('on', b.dataset.icon === icon));
    d.querySelectorAll('#ed-colors button').forEach((b) => b.classList.toggle('on', b.dataset.color === color));
  };
  d.querySelector('#ed-icons').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { icon = b.dataset.icon; paint(); } });
  d.querySelector('#ed-colors').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { color = b.dataset.color; paint(); } });
  name.addEventListener('input', paint); sub.addEventListener('input', paint);
  d.querySelector('#ed-ok').addEventListener('click', () => {
    if (o.onOk({ name: name.value.trim(), sub: sub.value.trim(), icon, color }, d) !== false) closeDialog();
  });
  paint();
  return d;
}

/* ---------- Onglet Morceaux ---------- */
const tutosOf = (s) => save.tutos.filter((t) => t.songId === s.id);
const lastPlayedOf = (s) => (save.songs[s.id] && save.songs[s.id].lastPlayed) || 0;
function sortedSongs() {
  return save.imported.slice().sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || lastPlayedOf(b) - lastPlayedOf(a) || String(b.id).localeCompare(String(a.id)));
}
function touchSong(s) { s.rev = Date.now(); persist(); }

function renderSongs() {
  const list = sortedSongs();
  const cards = list.map((s) => `<div class="card-row" style="${colorStyle(s.color)}">
      <button class="card card-btn tint" data-song="${esc(s.id)}">
        <div class="ico">${esc(s.icon || '🎹')}</div>
        <div class="body"><div class="title">${esc(s.title)}</div><div class="sub">${esc(s.from || '')}</div></div>
      </button>
      <button class="row-btn" data-fav="${esc(s.id)}" aria-label="Favori">${s.fav ? '⭐' : '☆'}</button>
      <button class="row-btn" data-menu="${esc(s.id)}" aria-label="Options">⋮</button></div>`).join('');
  view.innerHTML = `<h1>Morceaux</h1>
    ${cards || '<div class="empty"><div class="big-ico">🎹</div><p>Aucun morceau pour l’instant.</p><p class="muted">Ajoute un fichier MIDI pour le jouer ici.</p></div>'}
    <button class="btn blue" id="btn-midi">＋ Ajouter un morceau</button>
    <input type="file" id="file-midi" accept=".mid,.midi,audio/midi,audio/x-midi,audio/mid" class="hidden">
    <div class="note-box">Il te faut un fichier MIDI (.mid) du morceau.
      <a href="https://www.google.com/search?q=${encodeURIComponent('piano midi download')}" target="_blank" rel="noopener noreferrer">Chercher un MIDI sur Google</a>.<br>
      Au casque : mode manuel, tu mets en pause et tu reviens en arrière quand tu veux. Sans casque : bouton 🎤 dans le lecteur.</div>`;

  view.querySelectorAll('[data-song]').forEach((b) => b.addEventListener('click', () => openPlayer(b.dataset.song)));
  view.querySelectorAll('[data-fav]').forEach((b) => b.addEventListener('click', () => {
    const s = save.imported.find((x) => x.id === b.dataset.fav); if (!s) return;
    s.fav = !s.fav; touchSong(s); render();
  }));
  view.querySelectorAll('[data-menu]').forEach((b) => b.addEventListener('click', () => songMenu(b.dataset.menu)));
  $('#btn-midi').addEventListener('click', () => $('#file-midi').click());
  $('#file-midi').addEventListener('change', (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (f) f.arrayBuffer().then((buf) => importMidi(buf, f.name)).catch(() => toast('Fichier illisible.'));
  });
}

function songMenu(id) {
  const s = save.imported.find((x) => x.id === id); if (!s) return;
  const tutos = tutosOf(s);
  const d = showDialog(`<p class="dlg-msg">${esc(s.icon || '🎹')} ${esc(s.title)}</p>
    <button class="btn blue" id="sm-edit">✏️ Modifier nom, icône, couleur</button>
    ${tutos.map((t) => `<a class="btn ghost linkbtn" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">▶️ ${esc(t.title)}</a>`).join('')}
    <button class="btn ghost danger" id="sm-del">🗑 Supprimer le morceau</button>
    <button class="btn ghost" data-close>Fermer</button>`);
  d.querySelector('#sm-edit').addEventListener('click', () => {
    itemDialog({
      title: 'Modifier le morceau', name: s.title, sub: s.from, icon: s.icon, color: s.color,
      onOk(v) { s.title = v.name || s.title; s.from = v.sub; s.icon = v.icon; s.color = v.color; touchSong(s); render(); toast('Morceau modifié.'); }
    });
  });
  d.querySelector('#sm-del').addEventListener('click', async () => {
    closeDialog();
    if (await ask(`Supprimer le morceau « ${s.title} » ?`, 'Supprimer', true)) {
      save.imported = save.imported.filter((x) => x.id !== s.id); delete save.songs[s.id];
      save.tutos.forEach((t) => { if (t.songId === s.id) delete t.songId; });
      persist(); render();
    }
  });
}

// Import d'un fichier MIDI : on lit, puis une fenêtre laisse choisir nom, icône et couleur.
function importMidi(buf, fileName) {
  let parsed;
  try { parsed = parseMidi(buf); } catch (e) { toast(e.message || 'Fichier MIDI illisible.'); return; }
  let base = fileName.replace(/\.(mid|midi)$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Morceau';
  base = base.charAt(0).toUpperCase() + base.slice(1);
  let song;
  try { song = midiToSong(parsed, base, false); } catch (e) { toast(e.message); return; }
  itemDialog({
    title: 'Nouveau morceau', name: base, icon: '🎹', color: COLORS[save.imported.length % COLORS.length].id,
    okLabel: 'Ajouter le morceau',
    intro: `<p class="muted" style="font-weight:600;margin:-8px 0 12px">${song.info.count} notes, ${song.phrases.length} phrase${song.phrases.length > 1 ? 's' : ''}, ${song.bpm} bpm. Mains séparées d’après : ${esc(song.info.how)} (droite : ${song.info.right} notes, gauche : ${song.info.count - song.info.right}).</p>`,
    after: '<label class="dlg-check"><input type="checkbox" id="midi-swap"> Inverser main droite et main gauche</label>',
    onOk(v, d) {
      const final = midiToSong(parsed, v.name || base, d.querySelector('#midi-swap').checked);
      delete final.info;
      final.icon = v.icon; final.color = v.color; final.from = v.sub; final.rev = Date.now();
      save.imported.push(final);
      persist(); render(); toast('Morceau ajouté !');
    }
  });
}

/* ---------- Onglet Tutos YouTube ---------- */
function normUrl(raw) {
  raw = (raw || '').trim();
  if (raw && !/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
  try { const u = new URL(raw); return /^https?:$/.test(u.protocol) ? u.href : null; } catch (e) { return null; }
}
function renderTutos() {
  const songName = (t) => { const s = save.imported.find((x) => x.id === t.songId); return s ? s.title : t.song || ''; };
  const cards = save.tutos.slice().reverse().map((t) => `<div class="card-row" style="${colorStyle(t.color || 'red')}">
      <a class="card card-btn tint tuto-link" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">
        <div class="ico">${esc(t.icon || '▶️')}</div>
        <div class="body"><div class="title">${esc(t.title)}</div><div class="sub">${esc([songName(t), t.sub || hostOf(t.url)].filter(Boolean).join(' · '))}</div></div>
      </a><button class="row-btn" data-tmenu="${esc(t.id)}" aria-label="Options">⋮</button></div>`).join('');
  view.innerHTML = `<h1>Tutos YouTube</h1>
    ${cards || '<div class="empty"><div class="big-ico">▶️</div><p>Aucun tuto enregistré.</p><p class="muted">Garde ici les liens des tutoriels à consulter plus tard.</p></div>'}
    <button class="btn blue" id="btn-tuto">＋ Ajouter un tuto</button>`;
  $('#btn-tuto').addEventListener('click', () => tutoDialog(null));
  view.querySelectorAll('[data-tmenu]').forEach((b) => b.addEventListener('click', () => {
    const t = save.tutos.find((x) => x.id === b.dataset.tmenu); if (!t) return;
    const d = showDialog(`<p class="dlg-msg">${esc(t.icon || '▶️')} ${esc(t.title)}</p>
      <button class="btn blue" id="tm-edit">✏️ Modifier</button>
      <button class="btn ghost danger" id="tm-del">🗑 Supprimer le tuto</button>
      <button class="btn ghost" data-close>Fermer</button>`);
    d.querySelector('#tm-edit').addEventListener('click', () => tutoDialog(t));
    d.querySelector('#tm-del').addEventListener('click', async () => {
      closeDialog();
      if (await ask(`Supprimer le tuto « ${t.title} » ?`, 'Supprimer', true)) { save.tutos = save.tutos.filter((x) => x.id !== t.id); persist(); render(); }
    });
  }));
}
// t = null : nouveau tuto ; sinon on modifie t.
function tutoDialog(t) {
  const songs = sortedSongs();
  const opts = songs.map((s) => `<option value="${esc(s.id)}" ${t && t.songId === s.id ? 'selected' : ''}>${esc(s.title)}</option>`).join('');
  itemDialog({
    title: t ? 'Modifier le tuto' : 'Nouveau tuto', name: t ? t.title : '', sub: t ? t.sub || '' : '', subLabel: 'Chaîne ou auteur (facultatif)', subHint: 'Nom de la chaîne',
    icon: t ? t.icon || '▶️' : '▶️', color: t ? t.color || 'red' : 'red', okLabel: t ? 'Enregistrer' : 'Ajouter le tuto',
    extra: `<label class="ed-label" for="ed-url">Lien</label>
      <input class="dlg-input" id="ed-url" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(t ? t.url : '')}" placeholder="Colle le lien YouTube">
      <label class="ed-label" for="ed-song">Morceau lié (facultatif)</label>
      <select class="dlg-input" id="ed-song"><option value="">Aucun</option>${opts}</select>`,
    onOk(v, d) {
      const url = normUrl(d.querySelector('#ed-url').value);
      if (!url) { toast('Ce lien n’a pas l’air valide.'); return false; }
      const songId = d.querySelector('#ed-song').value;
      const rec = t || { id: String(Date.now()), added: today() };
      Object.assign(rec, { url, title: v.name || hostOf(url), sub: v.sub, icon: v.icon, color: v.color, songId: songId || undefined });
      delete rec.song; // ancien champ texte, remplacé par songId
      if (!t) save.tutos.push(rec);
      persist(); render(); toast(t ? 'Tuto modifié.' : 'Tuto ajouté !');
    }
  });
}

function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }

let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; if (tab === 'profil') render(); });
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
// Bloque l'orientation choisie dans Profil (possible seulement dans l'appli installée).
function applyOrientation() {
  if (!isInstalled() || !screen.orientation) return;
  const o = save.settings.orientation || 'landscape';
  try {
    if (o === 'any') screen.orientation.unlock();
    else screen.orientation.lock(o).catch(() => {});
  } catch (e) { /* non géré sur cet appareil */ }
}

// Bouton « tourner l'écran » : bascule paysage <-> portrait (verrou d'orientation, retenu dans les réglages).
async function rotateScreen() {
  const next = innerWidth > innerHeight ? 'portrait' : 'landscape';
  save.settings.orientation = next; persist();
  try {
    // Dans le navigateur, le verrou d'orientation exige le plein écran.
    if (!isInstalled() && !document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
    await screen.orientation.lock(next);
  } catch (e) {
    try { screen.orientation.unlock(); } catch (e2) { /* rien */ }
    toast(isInstalled() ? 'Android bloque encore l’orientation de l’appli installée : désinstalle-la puis réinstalle-la.' : 'Ce navigateur ne permet pas de forcer l’orientation : tourne simplement le téléphone.');
  }
}

function renderProfile() {
  const done = Object.values(save.lessons).filter((l) => l.done);
  const stars = done.reduce((a, l) => a + (l.stars || 0), 0);
  const seg = (name, values, labels) => `<div class="seg" data-setting="${name}">${values.map((v, i) =>
    `<button data-value="${v}" class="${String(save.settings[name]) === String(v) ? 'on' : ''}">${labels[i]}</button>`).join('')}</div>`;
  let install = '';
  if (isInstalled()) install = '<div class="note-box">✅ L’appli est installée sur ce téléphone.</div>';
  else if (installPrompt) install = '<button class="btn blue" id="btn-install">Installer l’appli</button>';
  else if (isIOS()) install = '<div class="note-box">Pour installer : bouton Partager de Safari, puis « Sur l’écran d’accueil ».</div>';
  else install = '<div class="note-box">Pour installer : menu ⋮ du navigateur, puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».</div>';

  view.innerHTML = `<h1>Profil</h1>
    <div class="stats">
      <div class="stat-box"><div class="v">🔥 ${currentStreak()}</div><div class="l">Série de jours</div></div>
      <div class="stat-box"><div class="v">🏆 ${save.streak.best}</div><div class="l">Meilleure série</div></div>
      <div class="stat-box"><div class="v">⚡ ${save.xp}</div><div class="l">XP total</div></div>
      <div class="stat-box"><div class="v">⭐ ${stars}</div><div class="l">${done.length} leçon${done.length > 1 ? 's' : ''} finie${done.length > 1 ? 's' : ''}</div></div>
    </div>
    <h2>Objectif du jour</h2>
    ${seg('goal', [10, 20, 30, 50], ['10 XP', '20 XP', '30 XP', '50 XP'])}
    <h2>En cas d’erreur, revenir…</h2>
    ${seg('errorMode', ['note', 'mesure', 'phrase'], ['à la note', 'à la mesure', 'à la phrase'])}
    <p class="muted" style="font-size:14px;font-weight:600">Servira pour les morceaux (prochaines étapes).</p>
    <h2>Son</h2>
    ${seg('sound', [true, false], ['Activé', 'Coupé'])}
    <h2>Orientation</h2>
    ${seg('orientation', ['landscape', 'portrait', 'any'], ['Paysage', 'Portrait', 'Libre'])}
    <button class="btn ghost" id="btn-rotate" style="margin-top:12px">↻ Tourner l’écran maintenant</button>
    <p class="muted" style="font-size:14px;font-weight:600">${isInstalled() ? 'L’appli installée se tourne toute seule.' : 'Dans le navigateur, tourne simplement ton téléphone : l’appli installée, elle, se tournera toute seule.'}</p>
    <h2>Application</h2>
    ${install}
    <h2>Sauvegarde</h2>
    <div class="note-box" id="cloud-status">${esc(typeof cloudStatusText === 'function' ? cloudStatusText() : '')}</div>
    ${typeof cloudAccountHtml === 'function' ? cloudAccountHtml() : ''}
    <p class="muted" style="font-size:14px;font-weight:600">Tu peux aussi exporter une copie de secours.</p>
    <button class="btn ghost" id="btn-export">Exporter ma progression</button>
    <button class="btn ghost" id="btn-import">Importer une sauvegarde</button>
    <button class="btn ghost danger" id="btn-reset">Tout effacer</button>
    <input type="file" id="file-import" accept="application/json,.json" class="hidden">
    <p class="muted" style="text-align:center;font-size:13px;margin-top:22px">Piano-App · étape 1 (prototype)</p>`;

  view.querySelectorAll('.seg').forEach((s) => s.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const name = s.dataset.setting; let v = b.dataset.value;
    if (name === 'goal') v = Number(v); if (name === 'sound') v = v === 'true';
    save.settings[name] = v; persist(); render();
    if (name === 'orientation') applyOrientation();
  }));
  $('#btn-rotate').addEventListener('click', rotateScreen);
  const bi = $('#btn-install');
  if (bi) bi.addEventListener('click', async () => { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; render(); });
  if (typeof bindCloudAccount === 'function') bindCloudAccount();
  $('#btn-export').addEventListener('click', exportSave);
  $('#btn-import').addEventListener('click', openImport);
  $('#file-import').addEventListener('change', (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (f) f.text().then(applyImport).catch(() => toast('Fichier illisible.'));
  });
  $('#btn-reset').addEventListener('click', async () => {
    if (await ask('Effacer toute ta progression sur ce téléphone ? C’est définitif (sauf si tu as exporté une sauvegarde).', 'Tout effacer', true)) {
      save = defaultSave(); persist(); render(); toast('Progression effacée.');
    }
  });
}

// Exporter : copie la sauvegarde (texte) et tente aussi de la télécharger en fichier.
async function exportSave() {
  const txt = JSON.stringify(save);
  let copied = false;
  try { await navigator.clipboard.writeText(txt); copied = true; } catch (e) { /* refusé */ }
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' }));
    a.download = `piano-app-sauvegarde-${today()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
  } catch (e) { /* téléchargement bloqué */ }
  if (copied) toast('Sauvegarde copiée ! Colle-la dans une note pour la garder.');
  else showDialog(`<p class="dlg-msg">Copie ce texte et garde-le dans une note :</p>
    <textarea class="dlg-txt" readonly>${esc(txt)}</textarea>
    <button class="btn" data-close>Fermer</button>`);
}
function openImport() {
  const d = showDialog(`<p class="dlg-msg">Colle ta sauvegarde ici, ou choisis le fichier exporté.</p>
    <textarea class="dlg-txt" id="imp-txt" placeholder='{"version":1,...}'></textarea>
    <button class="btn" id="imp-ok">Importer</button>
    <button class="btn ghost" id="imp-file">Choisir un fichier</button>
    <button class="btn ghost" data-close>Annuler</button>`);
  d.querySelector('#imp-ok').addEventListener('click', () => { const t = d.querySelector('#imp-txt').value; closeDialog(); applyImport(t); });
  d.querySelector('#imp-file').addEventListener('click', () => { closeDialog(); $('#file-import').click(); });
}
async function applyImport(txt) {
  let s;
  try { s = JSON.parse(txt); } catch (e) { s = null; }
  if (!s || s.version !== 1 || typeof s.xp !== 'number') { toast('Ce n’est pas une sauvegarde Piano-App.'); return; }
  if (!(await ask('Remplacer ta progression actuelle par cette sauvegarde ?', 'Remplacer'))) return;
  save = normalizeSave(s); persist(); render(); toast('Sauvegarde importée !');
}

/* ---------- Fenêtres intégrées (remplacent confirm(), bloqué dans certains cadres) ---------- */
function showDialog(html) {
  closeDialog();
  const wrap = document.createElement('div');
  wrap.className = 'dlg-wrap'; wrap.id = 'dlg';
  wrap.innerHTML = `<div class="dlg pop">${html}</div>`;
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) closeDialog(); });
  document.body.appendChild(wrap);
  return wrap;
}
function closeDialog() { const d = $('#dlg'); if (d) d.remove(); }
function ask(msg, okLabel = 'OK', danger = false) {
  return new Promise((resolve) => {
    const d = showDialog(`<p class="dlg-msg">${esc(msg)}</p>
      <button class="btn ${danger ? 'red' : ''}" id="dlg-ok">${esc(okLabel)}</button>
      <button class="btn ghost" id="dlg-no">Annuler</button>`);
    d.querySelector('#dlg-ok').addEventListener('click', () => { closeDialog(); resolve(true); });
    d.querySelector('#dlg-no').addEventListener('click', () => { closeDialog(); resolve(false); });
    d.addEventListener('click', (e) => { if (e.target === d) resolve(false); });
  });
}

/* ---------- Leçon ---------- */
const lessonEl = $('#lesson');
let L = null; // état de la leçon en cours

function startLesson(lesson) {
  const qs = shuffle(lesson.build());
  L = { lesson, queue: qs, total: qs.length, correct: 0, mistakes: 0, pick: null, checked: false };
  lessonEl.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  // Le bouton « retour » du téléphone ferme la leçon (ignoré si le cadre l'interdit).
  try { history.pushState({ lesson: true }, ''); } catch (e) { /* cadre limité */ }
  renderQuestion();
}
function closeLesson(fromBack) {
  L = null; lessonEl.classList.add('hidden'); lessonEl.innerHTML = '';
  document.body.style.overflow = '';
  try { if (!fromBack && history.state && history.state.lesson) history.back(); } catch (e) { /* cadre limité */ }
  render();
}
window.addEventListener('popstate', () => {
  if (L) closeLesson(true);
  else if (typeof P !== 'undefined' && P) closePlayer(true);
});

function lessonTop() {
  return `<div class="l-top"><button class="l-close" id="l-close" aria-label="Quitter">✕</button>
    <div class="l-bar"><div style="width:${(100 * L.correct) / L.total}%"></div></div></div>`;
}
function keyboardHTML() {
  const whites = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const blacks = [[0, 'C#'], [1, 'D#'], [3, 'F#'], [4, 'G#'], [5, 'A#']];
  return `<div class="kb">${whites.map((n) => `<button class="wk" data-note="${n}"></button>`).join('')}
    ${blacks.map(([i, n]) => `<button class="bk" data-note="${n}" style="left:calc(${((i + 1) * 100) / 7}% - 4.75%)"></button>`).join('')}</div>`;
}

function renderQuestion() {
  const q = L.queue[0];
  L.pick = null; L.checked = false;
  const answers = q.type === 'choice'
    ? `<div class="choices">${q.options.map((o) => `<button class="choice" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`
    : keyboardHTML();
  lessonEl.innerHTML = `${lessonTop()}
    <div class="l-body"><div class="l-kind">${esc(q.kind)}</div><p class="l-prompt">${esc(q.prompt)}</p>
      ${q.hint ? `<div class="l-hint">${esc(q.hint)}</div>` : ''}${answers}</div>
    <div class="l-foot" id="l-foot"><button class="btn" id="l-check" disabled>Vérifier</button></div>`;
  $('#l-close').addEventListener('click', () => {
    if (L.correct === 0) closeLesson(false);
    else ask('Quitter la leçon ? Ta progression dans cette leçon sera perdue.', 'Quitter', true).then((ok) => ok && closeLesson(false));
  });
  lessonEl.querySelectorAll('.choice, .wk, .bk').forEach((b) => b.addEventListener('click', () => {
    if (L.checked) return;
    lessonEl.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
    b.classList.add('sel');
    L.pick = b.dataset.v || b.dataset.note;
    if (b.dataset.note) playNote(b.dataset.note);
    $('#l-check').disabled = false;
  }));
  $('#l-check').addEventListener('click', checkAnswer);
}

function checkAnswer() {
  const q = L.queue[0];
  const ok = L.pick === q.answer;
  L.checked = true;
  const sel = lessonEl.querySelector('.sel');
  if (sel) { sel.classList.remove('sel'); sel.classList.add(ok ? 'good' : 'bad'); }
  if (!ok) {
    const right = lessonEl.querySelector(`[data-v="${CSS.escape(q.answer)}"], [data-note="${CSS.escape(q.answer)}"]`);
    if (right) right.classList.add('good');
    L.mistakes++;
    L.queue.push(L.queue.shift()); // la question reviendra à la fin, comme dans Duolingo
  } else {
    L.correct++; L.queue.shift();
  }
  ok ? sfxGood() : sfxBad();
  lessonEl.querySelector('.l-bar > div').style.width = `${(100 * L.correct) / L.total}%`;
  const rightLabel = q.type === 'key' ? NOTES.find((n) => n.en === q.answer).fr + ' (en vert)' : q.answer;
  const foot = $('#l-foot');
  foot.className = `l-foot ${ok ? 'ok' : 'ko'}`;
  foot.innerHTML = `<div class="fb"><div class="fb-ico pop">${ok ? '✅' : '❌'}</div><div>
      <div class="big">${ok ? pickPraise() : 'Pas tout à fait…'}</div>
      ${ok ? '' : `<div class="fb-sub">Bonne réponse : ${esc(rightLabel)}</div>`}</div></div>
    <button class="btn ${ok ? '' : 'red'}" id="l-next">Continuer</button>`;
  $('#l-next').addEventListener('click', () => (L.queue.length ? renderQuestion() : finishLesson()));
}
function pickPraise() { return ['Bravo !', 'Excellent !', 'Parfait !', 'Super !', 'Bien joué !'][Math.floor(Math.random() * 5)]; }

function finishLesson() {
  const accuracy = Math.round((100 * L.total) / (L.total + L.mistakes));
  const r = completeLesson(L.lesson.id, L.mistakes);
  const starsHTML = [1, 2, 3].map((i) => `<span class="${i <= r.stars ? '' : 'off'}">⭐</span>`).join('');
  lessonEl.innerHTML = `<div class="l-body end">
      <div class="end-stars pop">${starsHTML}</div>
      <h2>Leçon terminée !</h2>
      <div class="end-boxes">
        <div class="end-box"><div class="l">XP gagnés</div><div class="v">⚡ ${r.xp}</div></div>
        <div class="end-box green"><div class="l">Précision</div><div class="v">🎯 ${accuracy}%</div></div>
        <div class="end-box blue"><div class="l">Série</div><div class="v">🔥 ${currentStreak()}</div></div>
      </div>
      ${r.streakUp ? `<div class="end-msg">🔥 Série prolongée : ${currentStreak()} jour${currentStreak() > 1 ? 's' : ''} !</div>` : ''}
      ${r.goalReached ? '<div class="end-msg" style="color:var(--green-d)">🎯 Objectif du jour atteint !</div>' : ''}
    </div>
    <div class="l-foot"><button class="btn" id="l-end">Continuer</button></div>`;
  tone(523, 0, 0.3, 0.15); tone(659, 0.12, 0.3, 0.15); tone(784, 0.24, 0.6, 0.15);
  $('#l-end').addEventListener('click', () => closeLesson(false));
}

/* ---------- Démarrage ---------- */
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
  tab = b.dataset.tab; try { sessionStorage.setItem('pianoapp.tab', tab); } catch (e) { /* ignoré */ }
  window.scrollTo(0, 0); render();
}));
// Si on change de jour pendant que l'appli est ouverte, on met à jour la série et l'objectif.
document.addEventListener('visibilitychange', () => { if (!document.hidden) renderTop(); });
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
render();
applyOrientation();

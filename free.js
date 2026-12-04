'use strict';
/* Piano libre : un clavier qu'on joue directement sur l'écran (plusieurs doigts, glissando),
   et un testeur d'écoute : le micro écoute et affiche la note reconnue (nom, octave, fréquence, volume).
   Utilise le micro de listen.js et les fonctions de dessin de player.js (noteName, isBlack, midiFreq). */

const Free = { listening: false, raf: 0, voices: new Map(), ptr: new Map(), seen: 0, lastNotes: [] };
const FREE_LO = 21, FREE_HI = 108; // clavier complet de 88 touches : La0 à Do8
const noteLabel = (m) => `${noteName(m)}${Math.floor(m / 12) - 1}`;

function renderFree() {
  const whites = []; for (let m = FREE_LO; m <= FREE_HI; m++) if (!isBlack(m)) whites.push(m);
  const ww = 100 / whites.length, bw = ww * 0.62;
  const wHtml = whites.map((m) => `<button class="fw" data-midi="${m}"><span>${m % 12 === 0 ? noteLabel(m) : ''}</span></button>`).join('');
  let bHtml = '';
  whites.forEach((m, i) => { if (isBlack(m + 1) && m + 1 <= FREE_HI) bHtml += `<button class="fb" data-midi="${m + 1}" style="left:${(i + 1) * ww - bw / 2}%;width:${bw}%"></button>`; });
  view.innerHTML = `<div class="free">
    <div class="free-top">
      <button class="l-close" id="f-close" aria-label="Fermer">✕</button>
      <div class="p-title"><b id="f-name">Piano libre</b><span id="f-info">${Free.listening ? 'Je t’écoute…' : 'Joue sur l’écran'}</span></div>
      <button class="mic-btn ${Free.listening ? 'on' : ''}" id="f-mic">${Free.listening ? '🎤 Stop' : '🎤 Écoute'}</button>
      <button class="top-btn" id="f-rot" aria-label="Tourner l'écran">↻</button>
      <button class="top-btn" id="f-gear" aria-label="Réglages">⚙️</button>
    </div>
    <div class="free-meter ${Free.listening ? '' : 'off'}" id="f-meter"><div id="f-meter-in"></div></div>
    <div class="free-kb" id="f-kb">${wHtml}${bHtml}</div>
    <div class="p-panel hidden" id="f-panel">
      <div class="p-row"><span>Accords</span><div class="seg sm" id="f-multi">
        <button data-v="true">Ensemble</button><button data-v="false">1 note</button></div></div>
      <div class="p-row"><span>Écoute</span><div class="seg sm" id="f-sens">
        ${[1, 2, 3].map((v) => `<button data-v="${v}">${['Basse', 'Normale', 'Haute'][v - 1]}</button>`).join('')}</div></div>
    </div>
  </div>`;
  const paintSens = () => document.querySelectorAll('#f-sens button').forEach((x) => x.classList.toggle('on', Number(x.dataset.v) === (save.settings.sens || 2)));
  const paintMulti = () => document.querySelectorAll('#f-multi button').forEach((x) => x.classList.toggle('on', (x.dataset.v === 'true') === multiOn()));
  paintSens(); paintMulti();
  $('#f-multi').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; save.settings.multi = b.dataset.v === 'true'; persist(); paintMulti(); });
  $('#f-mic').addEventListener('click', toggleFreeListen);
  $('#f-close').addEventListener('click', () => document.querySelector('.tab[data-tab=morceaux]').click());
  $('#f-rot').addEventListener('click', rotateScreen);
  $('#f-gear').addEventListener('click', () => { $('#f-panel').classList.toggle('hidden'); $('#f-gear').classList.toggle('on'); });
  $('#f-sens').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    save.settings.sens = Number(b.dataset.v); persist(); paintSens();
  });
  bindFreeKeys($('#f-kb'));
  if (Free.listening && !Free.raf) Free.raf = requestAnimationFrame(freeLoop);
}

/* ---------- Touches : plusieurs doigts, glissando ---------- */
function keyOf(x, y) {
  const el = document.elementFromPoint(x, y);
  return el && el.closest ? el.closest('[data-midi]') : null;
}
function bindFreeKeys(kb) {
  kb.addEventListener('pointerdown', (e) => {
    const k = e.target.closest('[data-midi]'); if (!k) return;
    e.preventDefault();
    unlockAudio();
    const m = Number(k.dataset.midi);
    Free.ptr.set(e.pointerId, m); noteOn(m);
  });
  kb.addEventListener('pointermove', (e) => {
    if (!Free.ptr.has(e.pointerId)) return;
    const k = keyOf(e.clientX, e.clientY); if (!k) return;
    const m = Number(k.dataset.midi), old = Free.ptr.get(e.pointerId);
    if (m !== old) { Free.ptr.set(e.pointerId, m); noteOff(old, e.pointerId); noteOn(m); }
  });
  const up = (e) => { if (!Free.ptr.has(e.pointerId)) return; const m = Free.ptr.get(e.pointerId); Free.ptr.delete(e.pointerId); noteOff(m, e.pointerId); };
  kb.addEventListener('pointerup', up); kb.addEventListener('pointercancel', up); kb.addEventListener('pointerleave', up);
  kb.addEventListener('contextmenu', (e) => e.preventDefault());
}
const keyEl = (m) => document.querySelector(`#f-kb [data-midi="${m}"]`);
const heldBy = (m, except) => { for (const [id, x] of Free.ptr) if (x === m && id !== except) return true; return false; };
function noteOn(m) {
  const el = keyEl(m); if (el) el.classList.add('down');
  voiceOn(m);
  if (!Free.listening) showHeld();
}
function noteOff(m, pointerId) {
  if (heldBy(m, pointerId)) return;
  const el = keyEl(m); if (el) el.classList.remove('down');
  voiceOff(m);
  if (!Free.listening) showHeld();
}
function releaseAll() { for (const m of [...Free.voices.keys()]) voiceOff(m); Free.ptr.clear(); }
function showHeld() {
  const held = [...new Set(Free.ptr.values())].sort((a, b) => a - b);
  const n = $('#f-name'), i = $('#f-info'); if (!n) return;
  if (held.length) { n.textContent = held.map(noteLabel).join(' '); i.textContent = held.length === 1 ? `${Math.round(midiFreq(held[0]))} Hz` : `${held.length} notes`; }
}

/* ---------- Son tenu tant que la touche est appuyée ---------- */
function voiceOn(m) {
  if (!save.settings.sound || Free.listening || !audioCtx) return; // pendant l'écoute, l'appli se tait
  if (Free.voices.has(m)) return;
  if (Free.voices.size >= 10) voiceOff(Free.voices.keys().next().value);
  try {
    const t = audioCtx.currentTime, o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = 'triangle'; o.frequency.value = midiFreq(m);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.1, t + 1.4);
    o.connect(g).connect(audioCtx.destination); o.start(t);
    Free.voices.set(m, { o, g });
  } catch (e) { /* pas de son, tant pis */ }
}
function voiceOff(m) {
  const v = Free.voices.get(m); if (!v) return;
  Free.voices.delete(m);
  try {
    const t = audioCtx.currentTime;
    v.g.gain.cancelScheduledValues(t);
    v.g.gain.setTargetAtTime(0.0001, t, 0.07);
    v.o.stop(t + 0.5);
  } catch (e) { /* déjà arrêté */ }
}

/* ---------- Test de l'écoute ---------- */
async function toggleFreeListen() {
  unlockAudio();
  if (Free.listening) { stopFree(); renderFree(); return; }
  try {
    releaseAll();
    Free.kind = await startInput();
    Free.listening = true; Free.seen = 0; Free.lastNotes = [];
    renderFree();
    toast(Free.kind === 'midi' ? `Piano branché en USB (${LiveMidi.name}) : écoute exacte.` : 'Écoute au micro : le son de l’appli est coupé. Joue une note sur ton piano.');
  } catch (e) {
    toast(location.hostname.endsWith('claude.ai') || window.top !== window
      ? 'Le micro n’est pas disponible dans ce lien. Il marche dans l’appli installée.'
      : 'Micro refusé ou indisponible. Autorise le micro pour cette appli.');
  }
}
function stopFree() {
  if (Free.raf) { cancelAnimationFrame(Free.raf); Free.raf = 0; }
  if (Free.listening) { Free.listening = false; stopInput(); }
  releaseAll();
}
function freeLoop(ts) {
  Free.raf = 0;
  if (!Free.listening || tab !== 'libre') return;
  if (LiveMidi.on) {
    const held = midiHeld(), info2 = $('#f-info');
    if (info2) info2.textContent = held.length ? 'Piano USB : ' + held.map(noteLabel).join(' ') : 'Piano USB branché';
    document.querySelectorAll('#f-kb .det').forEach((k) => k.classList.remove('det'));
    held.forEach((m) => { const el = keyEl(m); if (el) el.classList.add('det'); });
    Free.raf = requestAnimationFrame(freeLoop); return;
  }
  const r = readMic(), name = $('#f-name'), info = $('#f-info');
  if (name && r.fresh) {
    if (r.notes.length) {
      Free.lastNotes = r.notes; Free.seen = ts;
      info.textContent = 'Entendu : ' + r.notes.map((n) => noteLabel(n.midi)).join(' ');
    } else if (ts - Free.seen > 450) {
      Free.lastNotes = []; info.textContent = 'Je t’écoute…';
    }
    document.querySelectorAll('#f-kb .det').forEach((k) => k.classList.remove('det'));
    Free.lastNotes.forEach((n) => { const el = keyEl(n.midi); if (el) el.classList.add('det'); });
    const bar = $('#f-meter-in'); if (bar) bar.style.width = `${Math.min(100, Math.round(r.rms * 600))}%`;
  }
  Free.raf = requestAnimationFrame(freeLoop);
}
// Un morceau s'ouvre : le micro est pour le lecteur.
document.addEventListener('visibilitychange', () => { if (document.hidden && Free.listening) { stopFree(); if (tab === 'libre') renderFree(); } });

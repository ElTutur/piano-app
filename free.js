'use strict';
/* Piano libre : un clavier qu'on joue directement sur l'écran (plusieurs doigts, glissando),
   et un testeur d'écoute : le micro écoute et affiche la note reconnue (nom, octave, fréquence, volume).
   Utilise le micro de listen.js et les fonctions de dessin de player.js (noteName, isBlack, midiFreq). */

const Free = { start: null, oct: null, listening: false, raf: 0, voices: new Map(), ptr: new Map(), seen: 0, lastMidi: null };
const FREE_MIN_OCT = 1, FREE_MAX_OCT = 4;
const noteLabel = (m) => `${noteName(m)}${Math.floor(m / 12) - 1}`;

function freeDefaults() {
  const land = innerWidth > innerHeight;
  if (Free.oct == null) Free.oct = land ? 2 : 1;
  if (Free.start == null) Free.start = land ? 3 : 4; // octave du premier Do (Do4 = Do du milieu)
}
function freeRange() { // du Do de départ jusqu'au Do final inclus
  const lo = 12 * (Free.start + 1), hi = lo + 12 * Free.oct;
  return [lo, hi];
}

function renderFree() {
  freeDefaults();
  const [lo, hi] = freeRange();
  const whites = []; for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites.push(m);
  const ww = 100 / whites.length, bw = ww * 0.62;
  const wHtml = whites.map((m) => `<button class="fw" data-midi="${m}"><span>${m % 12 === 0 || whites.length <= 9 ? noteLabel(m) : ''}</span></button>`).join('');
  let bHtml = '';
  whites.forEach((m, i) => { if (isBlack(m + 1) && m + 1 < hi) bHtml += `<button class="fb" data-midi="${m + 1}" style="left:${(i + 1) * ww - bw / 2}%;width:${bw}%"></button>`; });
  view.innerHTML = `<div class="free">
    <div class="free-bar">
      <button class="fbtn" id="f-down" aria-label="Octave plus grave">◀</button>
      <span class="free-range" id="f-range">${noteLabel(lo)} – ${noteLabel(hi)}</span>
      <button class="fbtn" id="f-up" aria-label="Octave plus aiguë">▶</button>
      <span class="free-sep"></span>
      <button class="fbtn" id="f-less" aria-label="Moins de touches">−</button>
      <span class="free-range">${Free.oct} oct.</span>
      <button class="fbtn" id="f-more" aria-label="Plus de touches">＋</button>
      <div class="free-note" id="f-note"><b id="f-name">—</b><small id="f-info">${Free.listening ? 'Je t’écoute…' : 'Joue sur l’écran'}</small></div>
      <button class="mic-btn ${Free.listening ? 'on' : ''}" id="f-mic">${Free.listening ? '🎤 Stop' : '🎤 Écoute'}</button>
    </div>
    <div class="free-meter ${Free.listening ? '' : 'off'}" id="f-meter"><div id="f-meter-in"></div></div>
    <div class="free-kb" id="f-kb">${wHtml}${bHtml}</div>
  </div>`;
  const shift = (dOct, dStart) => {
    Free.oct = Math.max(FREE_MIN_OCT, Math.min(FREE_MAX_OCT, Free.oct + dOct));
    Free.start = Math.max(1, Math.min(7 - Free.oct, Free.start + dStart));
    releaseAll(); renderFree();
  };
  $('#f-down').addEventListener('click', () => shift(0, -1));
  $('#f-up').addEventListener('click', () => shift(0, 1));
  $('#f-less').addEventListener('click', () => shift(-1, 0));
  $('#f-more').addEventListener('click', () => shift(1, 0));
  $('#f-mic').addEventListener('click', toggleFreeListen);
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
  if (!Free.listening) { $('#f-name').textContent = noteLabel(m); $('#f-info').textContent = `${Math.round(midiFreq(m))} Hz`; }
}
function noteOff(m, pointerId) {
  if (heldBy(m, pointerId)) return;
  const el = keyEl(m); if (el) el.classList.remove('down');
  voiceOff(m);
}
function releaseAll() { for (const m of [...Free.voices.keys()]) voiceOff(m); Free.ptr.clear(); }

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
    await startMic();
    Free.listening = true; Free.seen = 0; Free.lastMidi = null;
    renderFree();
    toast('Écoute en marche : le son de l’appli est coupé. Joue une note sur ton piano.');
  } catch (e) {
    toast(location.hostname.endsWith('claude.ai') || window.top !== window
      ? 'Le micro n’est pas disponible dans ce lien. Il marche dans l’appli installée.'
      : 'Micro refusé ou indisponible. Autorise le micro pour cette appli.');
  }
}
function stopFree() {
  if (Free.raf) { cancelAnimationFrame(Free.raf); Free.raf = 0; }
  if (Free.listening) { Free.listening = false; stopMic(); }
  releaseAll();
}
function freeLoop(ts) {
  Free.raf = 0;
  if (!Free.listening || tab !== 'libre') return;
  const r = readMic(), name = $('#f-name'), info = $('#f-info');
  if (name) {
    if (r.midi != null) {
      Free.lastMidi = r.midi; Free.seen = ts;
      name.textContent = noteLabel(r.midi);
      info.textContent = r.f ? `${Math.round(r.f)} Hz` : '';
    } else if (ts - Free.seen > 400) {
      Free.lastMidi = null; name.textContent = '—'; info.textContent = 'Je t’écoute…';
    }
    document.querySelectorAll('#f-kb .det').forEach((k) => k.classList.remove('det'));
    if (Free.lastMidi != null) { const el = keyEl(Free.lastMidi); if (el) el.classList.add('det'); }
    const bar = $('#f-meter-in'); if (bar) bar.style.width = `${Math.min(100, Math.round(r.rms * 600))}%`;
  }
  Free.raf = requestAnimationFrame(freeLoop);
}
// Un morceau s'ouvre : le micro est pour le lecteur.
document.addEventListener('visibilitychange', () => { if (document.hidden && Free.listening) { stopFree(); if (tab === 'libre') renderFree(); } });

'use strict';
/* Écoute au micro : reconnaît PLUSIEURS notes à la fois (accords, deux mains), graves comme aiguës.
   Méthode : spectre du son (FFT de 8192 points). Pour chaque note possible (Do2 à Do8) on mesure combien
   elle (et ses harmoniques 2 à 6) dépasse le bruit AUTOUR d'elle (médiane des cases voisines : pas de seuil
   de volume fixe, donc les notes aiguës et faibles passent aussi). Puis on retient la note la plus nette, on
   retire de la place qu'elle occupe ses harmoniques, et on recommence pour trouver les notes suivantes.
   detectNotes() ne touche ni au micro ni à la page : on peut la tester sur des sons fabriqués. */

const MIC_FFT = 8192;
const NOTE_LO = 36, NOTE_HI = 108; // Do2 .. Do8
const HARM = [1, 0.6, 0.4, 0.3, 0.2, 0.15]; // poids des harmoniques 1 à 6
const HARM_SUM = HARM.reduce((a, b) => a + b, 0);
// Sensibilité (réglage « sens » 1 à 3) : sel = seuil pour retenir une note, on = note jouée, err = fausse note, rise = hausse qui compte comme une nouvelle attaque.
const MIC_SENS = {
  1: { sel: 24, on: 26, err: 31, rise: 6 },
  2: { sel: 20, on: 22, err: 27, rise: 5 },
  3: { sel: 16, on: 18, err: 23, rise: 4 }
};
const SUBHARM = [12, 19, 24, 28, 31, 34]; // écarts (en demi-tons) entre une note et ses harmoniques 2 à 7
const micThresholds = () => MIC_SENS[(typeof save !== 'undefined' && save.settings && save.settings.sens) || 2] || MIC_SENS[2];
const multiOn = () => !(typeof save !== 'undefined' && save.settings && save.settings.multi === false);
const mFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

const Mic = { ctx: null, stream: null, src: null, an: null, fbuf: null, tbuf: null, frame: 0, st: null, last: { notes: [], pcs: new Map(), midi: null, f: 0, rms: 0, fresh: false, dt: 0 }, lastTs: 0 };

async function startMic() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Micro non disponible ici.');
  // Contexte audio réservé au micro (grande mémoire tampon : pas de craquements) ; celui du synthé est mis en pause.
  try { if (typeof audioCtx !== 'undefined' && audioCtx && audioCtx.state === 'running') await audioCtx.suspend(); } catch (e) { /* tant pis */ }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }
  });
  Mic.stream = stream;
  Mic.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
  if (Mic.ctx.state === 'suspended') await Mic.ctx.resume();
  Mic.src = Mic.ctx.createMediaStreamSource(stream);
  Mic.an = Mic.ctx.createAnalyser();
  Mic.an.fftSize = MIC_FFT;
  Mic.an.smoothingTimeConstant = 0.25;
  Mic.an.minDecibels = -140; Mic.an.maxDecibels = -10;
  Mic.src.connect(Mic.an);
  Mic.fbuf = new Float32Array(Mic.an.frequencyBinCount);
  Mic.tbuf = new Float32Array(MIC_FFT);
  Mic.st = {}; Mic.frame = 0; Mic.lastTs = 0;
}
function stopMic() {
  try { if (Mic.src) Mic.src.disconnect(); } catch (e) { /* déjà coupé */ }
  if (Mic.stream) Mic.stream.getTracks().forEach((t) => t.stop());
  Mic.stream = Mic.src = Mic.an = null;
  if (Mic.ctx) { Mic.ctx.close().catch(() => {}); Mic.ctx = null; }
  try { if (typeof audioCtx !== 'undefined' && audioCtx && audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) { /* tant pis */ }
  Mic.last = { notes: [], pcs: new Map(), midi: null, f: 0, rms: 0, fresh: false, dt: 0 };
}
// À appeler à chaque image : une nouvelle analyse environ 25 fois par seconde (fresh = true), sinon on rend la dernière.
function readMic() {
  if (!Mic.an) return Mic.last;
  Mic.frame++;
  const now = performance.now();
  if (now - Mic.lastTs < 38) { Mic.last.fresh = false; return Mic.last; }
  const dt = Mic.lastTs ? now - Mic.lastTs : 40; Mic.lastTs = now;
  Mic.an.getFloatFrequencyData(Mic.fbuf);
  Mic.an.getFloatTimeDomainData(Mic.tbuf);
  let s = 0; for (let i = 0; i < Mic.tbuf.length; i += 4) s += Mic.tbuf[i] * Mic.tbuf[i];
  const rms = Math.sqrt(s / (Mic.tbuf.length / 4));
  const res = detectNotes(Mic.fbuf, Mic.ctx.sampleRate, MIC_FFT, micThresholds().sel, Mic.st);
  // Sans multinote : seule la note la plus nette compte (pas de fantômes ni de notes voisines qui traînent).
  if (!multiOn() && res.notes.length > 1) res.notes = [res.notes.slice().sort((a, b) => b.snr - a.snr)[0]];
  const pcs = new Map();
  res.notes.forEach((n) => { const pc = n.midi % 12; if (!pcs.has(pc) || pcs.get(pc) < n.snr) pcs.set(pc, n.snr); });
  const top = res.notes.slice().sort((a, b) => b.snr - a.snr)[0];
  Mic.last = { notes: res.notes, pcs, midi: top ? top.midi : null, f: top ? mFreq(top.midi) : 0, rms, fresh: true, dt };
  return Mic.last;
}

/* ---------- Analyse du spectre (fonction pure) ---------- */
// db : magnitudes en dB (AnalyserNode.getFloatFrequencyData), sr : fréquence d'échantillonnage, fft : taille de la FFT,
// sel : seuil (en dB au-dessus du bruit voisin) pour retenir une note. Rend { notes: [{ midi, snr }] }.
function detectNotes(db, sr, fft, sel, st) {
  st = st || {};
  const nb = db.length, binHz = sr / fft;
  const MW = 16; // demi-largeur de la zone où on estime le bruit (cases)
  const nm = NOTE_HI - NOTE_LO + 1;
  const E = new Float32Array(nm * 6);   // E[(m - NOTE_LO) * 6 + h] : hauteur du pic de l'harmonique h+1 au-dessus du bruit (dB)
  const A = new Float32Array(nm * 6);   // idem en amplitude (linéaire), pour retirer les harmoniques d'une note déjà trouvée
  const tmp = new Float32Array(2 * MW + 1);
  const v = (i) => { const x = db[i]; return x > -140 ? x : -140; };
  // Plancher de bruit dans le temps : un son qui dure depuis longtemps et ne bouge pas (bourdonnement, ventilateur)
  // ne compte pas comme une note. Il descend tout de suite, et remonte seulement de 0,04 dB par analyse.
  if (!st.floor || st.floor.length !== nb) { st.floor = new Float32Array(nb); for (let i = 0; i < nb; i++) st.floor[i] = v(i); }
  const fl = st.floor;
  for (let i = 0; i < nb; i++) { const x = v(i); fl[i] = x < fl[i] ? x : fl[i] + 0.04; }
  let peakAny = -140;
  for (let m = NOTE_LO; m <= NOTE_HI; m++) {
    const f0 = mFreq(m);
    for (let h = 1; h <= 6; h++) {
      const f = f0 * h, c = Math.round(f / binHz);
      if (c + MW + 2 >= nb || c - MW - 2 < 0) continue;
      const half = Math.max(1, Math.round((f * 0.0204) / binHz)); // ±35 centièmes de ton
      let k = c, best = -1e9;
      for (let i = c - half; i <= c + half; i++) { const x = v(i); if (x > best) { best = x; k = i; } }
      if (v(k) < v(k - 1) || v(k) < v(k + 1)) continue; // pas un vrai sommet (c'est le pied d'une note voisine)
      // Fréquence exacte du sommet (interpolation) : elle doit tomber sur CETTE note (±35 centièmes), pas sur la voisine.
      const y0 = v(k - 1), y1 = v(k), y2 = v(k + 1), den = y0 - 2 * y1 + y2;
      const fk = (k + (den < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / den)) : 0)) * binHz;
      if (Math.abs(1200 * Math.log2(fk / f)) > 35) continue;
      for (let i = -MW; i <= MW; i++) tmp[i + MW] = v(c + i);
      tmp.sort(); // un quart des cases est plus bas que ça : niveau du bruit autour (la médiane monte quand des notes voisines occupent la zone)
      const noise = tmp[Math.floor(0.25 * tmp.length)];
      if (best > peakAny) peakAny = best;
      const e = Math.min(60, Math.max(0, Math.min(best - noise, best - fl[k] + 2)));
      E[(m - NOTE_LO) * 6 + h - 1] = e;
      A[(m - NOTE_LO) * 6 + h - 1] = Math.pow(10, e / 20);
    }
  }
  if (peakAny < -110) return { notes: [] }; // silence numérique
  const notes = [];
  // Combien d'harmoniques on attend d'une note : les notes aiguës du piano n'en ont presque plus.
  const hmaxOf = (m) => (m >= 96 ? 1 : m >= 84 ? 2 : m >= 72 ? 4 : 6);
  const salience = (idx) => {
    const o = idx * 6, m = idx + NOTE_LO;
    const e1 = E[o], e2 = E[o + 1];
    if (!(e1 >= 4 || (m < 55 && e2 >= 4))) return 0;
    if (m >= 96 && e1 < sel + 4) return 0; // il faut le fondamental (ou, dans les graves, la 1re harmonique)
    const hm = hmaxOf(m); let w = 0, ws = 0;
    for (let h = 0; h < hm; h++) { w += HARM[h] * E[o + h]; ws += HARM[h]; }
    return 1.15 * (w / ws);
  };
  const E0 = E.slice(); // copie avant qu'on retire les harmoniques (sert à retrouver une note masquée par une plus grave)
  const pickedIdx = [];
  for (let round = 0; round < 6; round++) {
    let bi = -1, bs = 0;
    for (let i = 0; i < nm; i++) { const s = salience(i); if (s > bs) { bs = s; bi = i; } }
    if (bi < 0 || bs < sel) break;
    // Si la note retenue est en fait une harmonique d'une note plus grave presque aussi nette, c'est la grave qui joue.
    for (let again = true; again;) {
      again = false;
      for (const k of SUBHARM) {
        const lo = bi - k; if (lo < 0) continue;
        const sl = salience(lo);
        if (sl >= sel && sl >= 0.8 * bs) { bi = lo; bs = sl; again = true; break; }
      }
    }
    const m = bi + NOTE_LO;
    notes.push({ midi: m, snr: bs }); pickedIdx.push(bi);
    // On retire ce que cette note explique : ses harmoniques chez les autres notes.
    const f0 = mFreq(m);
    for (let h = 1; h <= 8; h++) {
      const fh = f0 * h;
      for (let m2 = NOTE_LO; m2 <= NOTE_HI; m2++) {
        const r = mFreq(m2);
        for (let h2 = 1; h2 <= 6; h2++) {
          if (Math.abs(1200 * Math.log2((r * h2) / fh)) > 35) continue;
          const j = (m2 - NOTE_LO) * 6 + h2 - 1;
          A[j] = 0; E[j] = 0; // cette crête est expliquée par la note trouvée
        }
      }
    }
  }
  // Note masquée par une plus grave (ex. Do3 + Sol4 : le Sol4 tombe sur la 3e harmonique du Do3) : il reste alors
  // ses propres harmoniques aiguës comme « fausses notes ». Si au moins deux d'entre elles viennent d'une même note
  // dont le fondamental est bien là, on remplace ces fausses notes par cette note.
  for (let p = 0; p < nm; p++) {
    if (notes.some((n) => n.midi === p + NOTE_LO)) continue;
    if (E0[p * 6] < sel && !(p + NOTE_LO < 55 && E0[p * 6 + 1] >= sel)) continue;
    const kids = notes.filter((n) => SUBHARM.includes(n.midi - (p + NOTE_LO)) && n.midi - (p + NOTE_LO) >= 19);
    if (kids.length >= 2) {
      kids.forEach((n) => notes.splice(notes.indexOf(n), 1));
      notes.push({ midi: p + NOTE_LO, snr: Math.max(E0[p * 6], E0[p * 6 + 1]) });
    }
  }
  notes.sort((a, b) => a.midi - b.midi);
  return { notes };
}


/* ---------- Écoute par câble USB (MIDI) : la plus fiable ---------- */
// Un piano numérique envoie « telle touche enfoncée » : aucune confusion, accords et deux mains compris, aucun micro.
// Sur Android : câble USB-C (adaptateur OTG) vers le port USB du piano ; Chrome demande l'autorisation MIDI.
const LiveMidi = { access: null, on: false, held: new Map(), events: [], name: '' };
function bindMidiInputs() {
  if (!LiveMidi.access) return;
  LiveMidi.name = '';
  for (const inp of LiveMidi.access.inputs.values()) {
    if (inp.state === 'disconnected') continue;
    inp.onmidimessage = onMidiMessage; LiveMidi.name = inp.name || 'Piano';
  }
}
function onMidiMessage(e) {
  const [st, n, v] = e.data, cmd = st & 0xf0;
  if (cmd === 0x90 && v > 0) { LiveMidi.held.set(n, performance.now()); LiveMidi.events.push({ t: performance.now(), midi: n }); }
  else if (cmd === 0x80 || (cmd === 0x90 && v === 0)) LiveMidi.held.delete(n);
}
async function midiConnect() {
  if (!navigator.requestMIDIAccess) return false;
  try {
    if (!LiveMidi.access) { LiveMidi.access = await navigator.requestMIDIAccess(); LiveMidi.access.onstatechange = bindMidiInputs; }
  } catch (e) { return false; }
  bindMidiInputs();
  return !!LiveMidi.name;
}
// Démarre l'écoute : piano branché en USB si possible, sinon micro. Rend 'midi' ou 'mic'.
async function startInput() {
  if (await midiConnect()) { LiveMidi.on = true; LiveMidi.held.clear(); LiveMidi.events.length = 0; return 'midi'; }
  LiveMidi.on = false; await startMic(); return 'mic';
}
function stopInput() { LiveMidi.on = false; LiveMidi.held.clear(); LiveMidi.events.length = 0; stopMic(); }
const midiHeld = () => [...LiveMidi.held.keys()].sort((a, b) => a - b);

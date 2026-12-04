'use strict';
/* Écoute au micro : reconnaît UNE note à la fois (la plus forte).
   Méthode : autocorrélation (on cherche la période qui se répète dans le son).
   Fiable pour une mélodie jouée note par note ; les accords ne sont pas reconnus. */

const Mic = { stream: null, src: null, an: null, buf: null, frame: 0, last: { midi: null, rms: 0 } };

async function startMic() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Micro non disponible ici.');
  unlockAudio();
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
  });
  Mic.stream = stream;
  Mic.src = audioCtx.createMediaStreamSource(stream);
  Mic.an = audioCtx.createAnalyser();
  Mic.an.fftSize = 2048;
  Mic.src.connect(Mic.an);
  Mic.buf = new Float32Array(Mic.an.fftSize);
}
function stopMic() {
  try { if (Mic.src) Mic.src.disconnect(); } catch (e) { /* déjà coupé */ }
  if (Mic.stream) Mic.stream.getTracks().forEach((t) => t.stop());
  Mic.stream = Mic.src = Mic.an = null;
  Mic.last = { midi: null, rms: 0 };
}
// À appeler à chaque image : analyse environ 20 fois par seconde.
function readMic() {
  if (!Mic.an) return Mic.last;
  if (Mic.frame++ % 3 === 0) {
    Mic.an.getFloatTimeDomainData(Mic.buf);
    Mic.last = detectPitch(Mic.buf, audioCtx.sampleRate);
  }
  return Mic.last;
}

function detectPitch(raw, sampleRate) {
  // On divise la précision par 2 pour aller 4 fois plus vite (suffisant pour le piano).
  const n = raw.length >> 1, buf = new Float32Array(n), sr = sampleRate / 2;
  let rms = 0;
  for (let i = 0; i < n; i++) { buf[i] = (raw[2 * i] + raw[2 * i + 1]) / 2; rms += buf[i] * buf[i]; }
  rms = Math.sqrt(rms / n);
  if (rms < 0.01) return { midi: null, rms };
  const maxLag = Math.min(n - 2, Math.floor(sr / 55)); // note la plus grave : ~La 1
  const minLag = Math.floor(sr / 2100);
  const c = new Float32Array(maxLag + 2);
  for (let lag = 0; lag <= maxLag + 1; lag++) {
    let s = 0; for (let j = 0; j < n - lag; j++) s += buf[j] * buf[j + lag];
    c[lag] = s;
  }
  let d = minLag; while (d < maxLag && c[d] > c[d + 1]) d++;
  let best = -1, pos = -1;
  for (let i = d; i <= maxLag; i++) if (c[i] > best) { best = c[i]; pos = i; }
  if (pos <= 0 || best / c[0] < 0.45) return { midi: null, rms };
  // Affinage entre deux échantillons
  let T = pos;
  const a = (c[pos - 1] + c[pos + 1] - 2 * c[pos]) / 2, b = (c[pos + 1] - c[pos - 1]) / 2;
  if (a) T = pos - b / (2 * a);
  const f = sr / T;
  if (f < 50 || f > 2100) return { midi: null, rms };
  return { midi: Math.round(69 + 12 * Math.log2(f / 440)), f, rms };
}

'use strict';
/* Lecture d'un fichier MIDI (.mid) et conversion en morceau jouable.
   Un fichier MIDI contient les notes (hauteur, début, fin), pas le son.
   Limites : on garde le premier tempo du fichier, la batterie (canal 10) est ignorée. */

function parseMidi(arrayBuffer) {
  const d = new DataView(arrayBuffer);
  let p = 0;
  const str = (n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(d.getUint8(p + i)); p += n; return s; };
  const u32 = () => { const v = d.getUint32(p); p += 4; return v; };
  const u16 = () => { const v = d.getUint16(p); p += 2; return v; };
  const vlq = () => { let v = 0, b; do { b = d.getUint8(p++); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };

  if (d.byteLength < 14 || str(4) !== 'MThd') throw new Error('Ce fichier n’est pas un fichier MIDI.');
  const hl = u32(); u16(); const ntr = u16(); const div = u16(); p += hl - 6;
  if (div & 0x8000) throw new Error('Ce type de fichier MIDI (temps SMPTE) n’est pas géré.');

  const tracks = []; let tempo = null, tsNum = null;
  for (let t = 0; t < ntr && p + 8 <= d.byteLength; t++) {
    const id = str(4), len = u32(), end = Math.min(p + len, d.byteLength);
    if (id !== 'MTrk') { p = end; continue; }
    const tr = { name: '', notes: [], channels: new Set() };
    const open = {}; let tick = 0, rs = 0;
    while (p < end) {
      tick += vlq();
      let st = d.getUint8(p);
      if (st < 0x80) st = rs; else p++;
      if (st === 0xff) { // méta-événement
        const type = d.getUint8(p++), l = vlq();
        if (type === 0x51 && tempo === null && l >= 3) tempo = (d.getUint8(p) << 16) | (d.getUint8(p + 1) << 8) | d.getUint8(p + 2);
        if (type === 0x58 && tsNum === null && l >= 1) tsNum = d.getUint8(p);
        if (type === 0x03 && !tr.name) tr.name = new TextDecoder().decode(new Uint8Array(arrayBuffer, p, l)).trim();
        p += l; continue;
      }
      if (st === 0xf0 || st === 0xf7) { p += vlq(); continue; }
      if (st < 0x80) throw new Error('Fichier MIDI abîmé.');
      rs = st;
      const type = st & 0xf0, ch = st & 0x0f;
      const a = d.getUint8(p++);
      const v = type === 0xc0 || type === 0xd0 ? 0 : d.getUint8(p++);
      const key = ch * 128 + a;
      if (type === 0x90 && v > 0) (open[key] = open[key] || []).push(tick);
      else if (type === 0x80 || (type === 0x90 && v === 0)) {
        const q = open[key];
        if (q && q.length) { tr.notes.push({ midi: a, s: q.shift(), e: tick, ch }); tr.channels.add(ch); }
      }
    }
    Object.keys(open).forEach((k) => open[k].forEach((s) => tr.notes.push({ midi: k % 128, s, e: tick, ch: Math.floor(k / 128) })));
    p = end;
    if (tr.notes.length) tracks.push(tr);
  }
  return { div, tempo: tempo || 500000, beatsPerMeasure: tsNum || 4, tracks };
}

// Transforme le MIDI lu en morceau : choisit les mains, découpe en phrases de 4 mesures.
function midiToSong(parsed, title, swapHands) {
  const all = [];
  parsed.tracks.forEach((tr, ti) => tr.notes.forEach((n) => { if (n.ch !== 9) all.push({ ...n, tr: ti }); }));
  if (!all.length) throw new Error('Aucune note de piano dans ce fichier.');

  // Groupes possibles : les pistes, sinon les canaux, sinon on coupe au Do du milieu.
  const byKey = (k) => { const m = new Map(); all.forEach((n) => { const g = n[k]; if (!m.has(g)) m.set(g, []); m.get(g).push(n); }); return m; };
  let groups = byKey('tr'); let how = 'pistes';
  if (groups.size < 2) { groups = byKey('ch'); how = 'canaux'; }
  let rightOf;
  if (groups.size >= 2) {
    const avg = [...groups.entries()].map(([g, ns]) => [g, ns.reduce((a, n) => a + n.midi, 0) / ns.length]);
    avg.sort((a, b) => b[1] - a[1]);
    const rightGroup = avg[0][0], k = how === 'pistes' ? 'tr' : 'ch';
    rightOf = (n) => n[k] === rightGroup;
  } else {
    how = 'hauteur (Do du milieu)';
    rightOf = (n) => n.midi >= 60;
  }

  const bpm = Math.max(30, Math.min(240, Math.round(60000000 / parsed.tempo)));
  const bpmM = parsed.beatsPerMeasure > 0 && parsed.beatsPerMeasure <= 12 ? parsed.beatsPerMeasure : 4;
  const first = Math.min(...all.map((n) => n.s)) / parsed.div;
  const offset = Math.floor(first / bpmM) * bpmM; // on enlève le silence du début (en mesures entières)
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const notes = all.map((n) => {
    const right = rightOf(n) !== !!swapHands;
    return [n.midi, r3(n.s / parsed.div - offset), r3(Math.max(0.1, (n.e - n.s) / parsed.div)), right ? 0 : 1];
  }).sort((a, b) => a[1] - b[1] || a[0] - b[0]);

  const total = Math.max(...notes.map((n) => n[1] + n[2]));
  const measures = Math.max(1, Math.ceil(total / bpmM - 1e-6));
  const phrases = [];
  for (let m = 0; m < measures; m += 4) phrases.push({ measures: Math.min(4, measures - m) });

  return {
    id: 'imp-' + Date.now(), title, from: 'Fichier MIDI importé', icon: '🎹', imported: true,
    bpm, beatsPerMeasure: bpmM, phrases, notes,
    info: { count: notes.length, right: notes.filter((n) => n[3] === 0).length, how }
  };
}

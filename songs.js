'use strict';
/* Morceaux jouables (étape 2 : un morceau d'essai écrit à la main).
   Notation : NoteOctave:durée en temps (durée 1 par défaut), « r » = silence, « | » = barre de mesure (décorative).
   Exemple : E4 = Mi du milieu du clavier, D4:2 = Ré qui dure 2 temps. */
const SONGS_DATA = [
  {
    id: 'ode-joie',
    title: 'Ode à la joie',
    from: 'Beethoven · domaine public · morceau d’essai',
    icon: '🎼',
    bpm: 100,
    beatsPerMeasure: 4,
    phrases: [{ measures: 4 }, { measures: 4 }, { measures: 4 }, { measures: 4 }],
    right:
      'E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | E4:1.5 D4:0.5 D4:2 | ' +
      'E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4:1.5 C4:0.5 C4:2 | ' +
      'D4 D4 E4 C4 | D4 E4:0.5 F4:0.5 E4 C4 | D4 E4:0.5 F4:0.5 E4 D4 | C4 D4 G3:2 | ' +
      'E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4:1.5 C4:0.5 C4:2',
    // Main gauche très simple : une note longue par mesure.
    left:
      'C3:4 | G2:4 | C3:4 | G2:4 | ' +
      'C3:4 | G2:4 | C3:4 | G2:2 C3:2 | ' +
      'G2:4 | C3:4 | G2:4 | C3:2 G2:2 | ' +
      'C3:4 | G2:4 | C3:4 | G2:2 C3:2'
  }
];

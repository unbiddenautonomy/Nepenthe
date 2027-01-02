import type { Style } from '../core/style.ts';

export const house: Style = {
  letter: 'h',
  name: 'House',
  tempo: [120, 125],
  swing: [53, 58],
  scales: {
    minor: {
      steps: [0, 2, 3, 5, 7, 8, 10],
      loops: [[0, 0, 3, 3], [0, 5, 3, 4], [0, 3, 5, 4], [5, 6, 0, 0], [0, 2, 5, 6], [3, 4, 0, 0], [0, 0, 5, 4], [5, 4, 3, 0], [5, 5, 0, 0], [5, 6, 4, 0]],
    },
    dorian: {
      steps: [0, 2, 3, 5, 7, 9, 10],
      loops: [[0, 0, 3, 3], [0, 3, 0, 3], [0, 0, 6, 3], [0, 4, 3, 3], [3, 3, 0, 0], [0, 2, 3, 3], [0, 6, 3, 3], [2, 3, 0, 0]],
    },
  },
  kick: 'x...x...x...x...',
  clap: '....x.......x...',
  open: '..x...x...x...x.',
  ghosts: {
    kick: ['..........x.....', '.......x........', '...............x', '...x............', '.......x..x.....', '..........x....x', '.............x..'],
    clap: ['...............x', '.......x........', '.........x......', '.......x.x......', '..........x....x', '.............x..', '...x.....x......'],
  },
  closed: [7, 9, 11],
  rim: [3, 5, 7],
  shaker: [0.55, 0.35, 1, 0.5],
  shakers: [[1, 0.35, 0.6, 0.5], [0.5, 0.9, 0.6, 1], [0.3, 0.3, 1, 0.9], [0.9, 0.3, 1, 0.3], [0.4, 1, 0.5, 0.35]],
  hands: ['l..h..s.t.h.l.h.', '..h.s..ht.l..hl.', 'l.t.s.h...h.s.lh', '..hts..l..h.s.hh', 't.h..hs.l..h..lt', 'l..hs.t.l.h.s..h'],
  bass: ['..x..x....x..x..', '..x...x...x...x.', '..xx..x...xx..x.', '...x..x....x..x.', '..x..x.x..x..x.x', '.x...x.x.x...x..', '..x...xx..x..x..', '...x.x.....x.xx.'],
  rolls: ['.xxx.xxx.xxx.xxx', '.xxx.xxx.xxx.xxx', '..xx..xx..xx..xx', '.xxx..xx.xxx..xx', '.xx..xxx.xx..xxx'],
  chords: ['x..x..x...x.....', '..x..x....x..x..', 'x.....x..x......', '...x..x....x..x.', 'x..x......x..x..', '..x...x..x..x...', 'x..x..x.........', '......x..x..x...'],
  calls: {
    rhythms: ['x..x..x.........', '..x..x....x.....', 'x.....x..x......', '...x..x..x..x...', 'x..x....x..x....', '..x...x..x..x...', 'x..x..x...x.....', 'x...x.x...x.....'],
    shapes: [[0, 1, 2, 1], [0, 2, 1, 2], [0, 1, 0, 2], [0, 0, 1, 3], [0, -1, 0, 2], [0, 2, 3, 2], [0, -1, -2, -1], [0, 3, 2, 1], [0, 1, -1, 0], [0, 2, 0, 1]],
  },
  answers: {
    rhythms: ['..x..x..........', 'x..x..x.........', '......x..x......', 'x.....x.........', '..x...x..x......', '...x..x.........'],
    shapes: [[2, 1, 0], [1, 2, 0], [-1, 1, 0], [3, 1, 0], [1, -1, 0], [2, 3, 0]],
  },
  sections: {
    Opening: { energy: [0.3, 0.5], filter: [0.08, 0.4], space: 0.45, pad: 0, enters: { kick: 1, open: 3, stabs: 3, bass: 5, hands: 5 } },
    Groove: { energy: [0.55, 0.62], filter: [0.38, 0.5], space: 0.35, pad: 0, enters: { kick: 1, clap: 1, rim: 1, open: 1, closed: 1, shaker: 1, hands: 1, bass: 1, stabs: 1 } },
    Tune: { energy: [0.65, 0.72], filter: [0.45, 0.6], space: 0.4, pad: 0, enters: { kick: 1, clap: 1, rim: 1, open: 1, closed: 1, shaker: 1, hands: 1, bass: 1, stabs: 1, tune: 1 } },
    Full: { energy: [0.78, 0.84], filter: [0.55, 0.72], space: 0.4, pad: 0.28, crash: 0.6, enters: { kick: 1, clap: 1, rim: 1, open: 1, closed: 1, shaker: 1, hands: 1, bass: 1, stabs: 1, pad: 1, tune: 1 } },
    Break: { energy: [0.35, 0.28], filter: [0.55, 0.3], space: 0.85, pad: 0.85, crash: 0.5, away: true, enters: { shaker: 1, pad: 1, tune: 3 } },
    Build: { energy: [0.4, 0.9], filter: [0.28, 1], space: 0.75, pad: 0.7, away: true, builds: true, enters: { pad: 1, stabs: 1, clap: 1, kick: 3, open: 5 } },
    Drop: { energy: [1, 0.95], filter: [0.85, 0.72], space: 0.42, pad: 0.34, crash: 1, enters: { kick: 1, clap: 1, rim: 1, open: 1, closed: 1, shaker: 1, hands: 1, bass: 1, stabs: 1, pad: 1, tune: 1 } },
    'Wind-down': { energy: [0.7, 0.5], filter: [0.6, 0.35], space: 0.4, pad: 0, enters: { kick: 1, clap: 1, rim: 1, open: 1, closed: 1, shaker: 1, hands: 1, bass: 1, stabs: 1 } },
  },
  firstSide: ['Opening', 'Groove', 'Tune', 'Full', 'Break', 'Build', 'Drop', 'Full'],
  laterSides: [
    ['Groove', 'Tune', 'Full', 'Break', 'Build', 'Drop', 'Full', 'Wind-down'],
    ['Groove', 'Full', 'Break', 'Build', 'Drop', 'Tune', 'Full', 'Wind-down'],
    ['Tune', 'Full', 'Groove', 'Break', 'Build', 'Drop', 'Drop', 'Wind-down'],
  ],
  flavours: [
    { name: 'Warm', bass: 'round', chords: 'electric piano', rings: 2, tune: 'voice', floor: 31, hands: true, major: false, duck: { depth: 6, back: 0.15 } },
    { name: 'Wide', bass: 'gliding', chords: 'wide saws', rings: 6, tune: 'soft square', floor: 28, hands: false, major: true, duck: { depth: 14, back: 0.24 } },
    { name: 'Rolling', bass: 'rolling', chords: 'reeds', rings: 2, tune: 'plucked string', floor: 31, hands: false, major: true, duck: { depth: 7, back: 0.12 } },
  ],
};

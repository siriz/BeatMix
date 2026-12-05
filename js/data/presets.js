// Step string notation: x = on (0.8), X = accent (1.0), o = soft (0.5), . = off
export function parseSteps(str) {
  return [...str.replace(/\s+/g, '')].map((ch) => {
    switch (ch) {
      case 'X': return { on: true, velocity: 1.0 };
      case 'x': return { on: true, velocity: 0.8 };
      case 'o': return { on: true, velocity: 0.5 };
      default:  return { on: false, velocity: 0.8 };
    }
  });
}

// Built-in patterns (16 steps, 4/4). Missing tracks are left empty.
export const PATTERNS = [
  {
    name: 'Rock Basic',
    bpm: 120,
    swing: 0,
    tracks: {
      kick:     'X...x...X...x...',
      snare:    '....X.......X...',
      hhclosed: 'x.x.x.x.x.x.x.x.',
      crash:    'x...............',
    },
  },
  {
    name: 'Hip-hop Boom Bap',
    bpm: 90,
    swing: 25,
    tracks: {
      kick:     'X.....x...x.....',
      snare:    '....X.......X...',
      hhclosed: 'x.x.x.xox.x.x.xo',
      hhopen:   '..............x.',
      clap:     '............o...',
    },
  },
  {
    name: 'House Four on the Floor',
    bpm: 124,
    swing: 0,
    tracks: {
      kick:     'X...X...X...X...',
      clap:     '....x.......x...',
      hhclosed: 'o.o.o.o.o.o.o.o.',
      hhopen:   '..x...x...x...x.',
      crash:    'x...............',
    },
  },
  {
    name: 'Techno Driver',
    bpm: 132,
    swing: 0,
    tracks: {
      kick:     'X...X...X...X...',
      hhclosed: 'x.o.x.o.x.o.x.o.',
      hhopen:   '..o...o...o...o.',
      clap:     '....o.......o...',
      ride:     'o...o...o...o...',
    },
  },
  {
    name: 'Funk Sixteenths',
    bpm: 104,
    swing: 12,
    tracks: {
      kick:     'X..x..x...x.x...',
      snare:    '....X..o.o..X..o',
      hhclosed: 'xoxoxoxoxoxoxox.',
      hhopen:   '...............x',
      stick:    '..x.......x.....',
    },
  },
  {
    name: 'Bossa Nova',
    bpm: 130,
    swing: 0,
    tracks: {
      kick:     'X..x....X..x....',
      stick:    'x..x..x...x..x..',
      hhclosed: 'o.o.o.o.o.o.o.o.',
      ride:     'x...x...x...x...',
    },
  },
  {
    name: 'Trap Rolls',
    bpm: 140,
    swing: 0,
    tracks: {
      kick:     'X......x..X.....',
      snare:    '........X.......',
      clap:     '........x.......',
      hhclosed: 'x.x.x.x.x.x.xxxx',
      hhopen:   '......x.........',
    },
  },
  {
    name: 'Drum & Bass',
    bpm: 172,
    swing: 0,
    tracks: {
      kick:     'X.........x.....',
      snare:    '....X.......X...',
      hhclosed: 'x.x.x.x.x.x.x.x.',
      hhopen:   '..............o.',
      crash:    'x...............',
    },
  },
  {
    name: 'Breakbeat',
    bpm: 110,
    swing: 15,
    tracks: {
      kick:     'X.....x..x......',
      snare:    '....X..o....X.o.',
      hhclosed: 'xoxoxoxoxoxoxoxo',
      hhopen:   '..........x.....',
    },
  },
  {
    name: 'Reggaeton Dembow',
    bpm: 96,
    swing: 0,
    tracks: {
      kick:     'X...X...X...X...',
      stick:    '...x..x....x..x.',
      snare:    '...o..x....o..x.',
      hhclosed: 'x.x.x.x.x.x.x.x.',
    },
  },
  {
    name: 'Afrobeat',
    bpm: 112,
    swing: 10,
    tracks: {
      kick:     'X..x..x.X..x..x.',
      stick:    'x.x..x.x.x..x.x.',
      hhclosed: 'xoxoxoxoxoxoxoxo',
      tomhi:    '......x.......x.',
      tomlo:    '..............x.',
    },
  },
];

// Per-track quick patterns shown in the track "preset" menu.
export const TRACK_PATTERNS = [
  { name: 'Four on the floor', steps: 'x...x...x...x...' },
  { name: '1 + 3',             steps: 'x.......x.......' },
  { name: 'Backbeat (2 + 4)',  steps: '....x.......x...' },
  { name: 'Offset',            steps: '..x...x...x...x.' },
  { name: 'Offset 2',          steps: '...x...x...x...x' },
  { name: '8ths',              steps: 'x.x.x.x.x.x.x.x.' },
  { name: '8ths off-beat',     steps: '.x.x.x.x.x.x.x.x' },
  { name: '16ths',             steps: 'XoxoXoxoXoxoXoxo' },
  { name: 'Double',            steps: 'xx..xx..xx..xx..' },
  { name: 'Double Offset',     steps: '..xx..xx..xx..xx' },
];

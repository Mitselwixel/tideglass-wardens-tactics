// Tideglass Wardens — static design data: board geometry, terrain rules,
// unit classes and the three missions. No behaviour lives here, only numbers
// and names the other modules read.

export const BOARD = { cols: 10, rows: 8, tile: 76, x: 24, y: 64 };
export const PANEL = { x: 800, w: 456 };
export const VIEW = { w: 1280, h: 720 };

// Terrain table. cost = movement points to enter (Infinity = impassable),
// evade = hit-chance penalty for attackers shooting into it,
// def = flat damage soaked, rangeBonus/dmgBonus apply to ranged attackers
// standing on it, heal = HP restored when a unit starts its turn there.
export const TERRAIN = {
  '.': { name: 'Shore grass', cost: 1, evade: 0, def: 0, blurb: 'Open ground. No cover.' },
  'F': { name: 'Saltpine grove', cost: 2, evade: 25, def: 2, blurb: 'Cover: attackers -25% hit, +2 DEF. Move cost 2.' },
  'H': { name: 'Signal hill', cost: 2, evade: 5, def: 1, rangeBonus: 1, dmgBonus: 2,
         blurb: 'High ground: ranged +1 range, +2 damage. Move cost 2.' },
  '~': { name: 'Tide channel', cost: Infinity, evade: 0, def: 0, blurb: 'Deep water. Impassable.' },
  '=': { name: 'Plank bridge', cost: 1, evade: 0, def: 0, blurb: 'A narrow crossing. No cover — do not linger.' },
  '#': { name: 'Beacon wall', cost: Infinity, evade: 0, def: 0, blurb: 'Old lighthouse stone. Impassable.' },
  '+': { name: 'Wardstone fort', cost: 1, evade: 10, def: 3, heal: 4,
         blurb: 'Fort: +3 DEF, -10% to be hit, heals 4 HP each turn.' },
};

// Unit classes. rngMin/rngMax = attack range in Manhattan tiles,
// spd = initiative, ability = the class special (cooldown in own turns).
export const CLASSES = {
  warden:    { label: 'Warden',        side: 'player', hp: 30, atk: 11, def: 5, mov: 4, rngMin: 1, rngMax: 1, spd: 7,
               color: '#e8b64c', dark: '#8a6420', weapon: 'Tideglass blade',
               ability: { name: 'Cleave', cd: 3, hint: 'Strike a foe and every enemy beside it' } },
  longbow:   { label: 'Longbow',       side: 'player', hp: 20, atk: 10, def: 2, mov: 4, rngMin: 2, rngMax: 3, spd: 10,
               color: '#7fd08a', dark: '#33663d', weapon: 'Saltpine longbow',
               ability: { name: 'Pinning Volley', cd: 3, hint: 'Shot that slows: target -4 initiative next round' } },
  tidecaller:{ label: 'Tidecaller',    side: 'player', hp: 19, atk: 12, def: 1, mov: 3, rngMin: 1, rngMax: 2, spd: 6,
               color: '#5ec8d8', dark: '#1f5f6e', weapon: 'Stormglass staff',
               ability: { name: 'Maelstrom', cd: 4, hint: '3x3 whirlpool anywhere within 3 tiles' } },
  mender:    { label: 'Lanternmender', side: 'player', hp: 22, atk: 7, def: 3, mov: 4, rngMin: 1, rngMax: 2, spd: 9,
               color: '#f2e3b3', dark: '#96793a', weapon: 'Beacon lantern',
               ability: { name: 'Mend & Ward', cd: 2, hint: 'Heal an ally 12 HP and grant a 6 HP shield' } },
  brute:     { label: 'Reef Brute',    side: 'enemy', hp: 34, atk: 12, def: 4, mov: 3, rngMin: 1, rngMax: 1, spd: 4,
               color: '#c65b4e', dark: '#6e2a22', weapon: 'Anchor maul',
               ability: { name: 'Slam', cd: 3, hint: 'Heavy blow' } },
  skirmisher:{ label: 'Gull Skirmisher', side: 'enemy', hp: 18, atk: 9, def: 2, mov: 5, rngMin: 1, rngMax: 1, spd: 12,
               color: '#d98a4b', dark: '#7a4620', weapon: 'Twin gutting knives',
               ability: { name: 'Flurry', cd: 3, hint: 'Two quick cuts' } },
  hexer:     { label: 'Drowned Hexer', side: 'enemy', hp: 18, atk: 11, def: 1, mov: 3, rngMin: 1, rngMax: 3, spd: 8,
               color: '#a06fd0', dark: '#4c2f70', weapon: 'Brine curse',
               ability: { name: 'Brine Hex', cd: 3, hint: 'Curse that saps initiative' } },
  slinger:   { label: 'Wreck Slinger', side: 'enemy', hp: 19, atk: 9, def: 2, mov: 4, rngMin: 2, rngMax: 3, spd: 9,
               color: '#b8a24e', dark: '#66591f', weapon: 'Lead shot sling',
               ability: { name: 'Deadeye', cd: 3, hint: 'Aimed shot' } },
  bellkeeper:{ label: 'Keeper of the Drowned Bell', side: 'enemy', hp: 52, atk: 13, def: 5, mov: 3, rngMin: 1, rngMax: 2, spd: 5,
               color: '#e04f6a', dark: '#701c2e', weapon: 'The drowned bell',
               ability: { name: 'Bell Toll', cd: 3, hint: 'Tolling wave hits every warden within 2 tiles' } },
};

// Missions: rows of terrain glyphs plus spawn lists [classKey, name, x, y].
export const MISSIONS = [
  {
    title: 'Mission 1 — The Plank Bridge',
    brief: 'Wreckers hold the far shore. Cross the bridge, use the pines, and rout them all.',
    map: [
      '..F....F..',
      '.F..~~..H.',
      '....~~.F..',
      '..F.==..#.',
      '.+..==.F..',
      '....~~....',
      '.H..~~..F.',
      '....~~..+.',
    ],
    players: [
      ['warden', 'Maren', 1, 3], ['longbow', 'Tomas', 0, 5],
      ['tidecaller', 'Ilya', 1, 5], ['mender', 'Sella', 0, 3],
    ],
    enemies: [
      ['brute', 'Ghor', 8, 3], ['skirmisher', 'Pell', 7, 5], ['slinger', 'Voss', 9, 2],
      ['hexer', 'Mother Brine', 8, 6], ['skirmisher', 'Kit', 6, 1],
    ],
  },
  {
    title: 'Mission 2 — Signal Hill',
    brief: 'The hill decides this fight: whoever holds it shoots farther and harder.',
    map: [
      '.F...##...',
      '...F.#..F.',
      '..H....H..',
      '.F..FF....',
      '....++..F.',
      '..H....~..',
      '.F..F.~~..',
      '....F..~+.',
    ],
    players: [
      ['warden', 'Maren', 1, 4], ['longbow', 'Tomas', 0, 6],
      ['tidecaller', 'Ilya', 1, 6], ['mender', 'Sella', 0, 4],
    ],
    enemies: [
      ['brute', 'Ghor', 8, 4], ['skirmisher', 'Pell', 7, 2], ['slinger', 'Voss', 9, 1],
      ['hexer', 'Mother Brine', 8, 6], ['skirmisher', 'Kit', 6, 5], ['brute', 'Ulag', 9, 4],
    ],
  },
  {
    title: 'Mission 3 — The Drowned Bell',
    brief: 'The Keeper tolls for the wardens. Break the bell before its wave breaks you.',
    map: [
      'F...~~...F',
      '..F.~~.H..',
      '.#..==..#.',
      '....==.F..',
      '.+..~~....',
      '..F.~~.F..',
      '.H..==..H.',
      '....~~..+.',
    ],
    players: [
      ['warden', 'Maren', 1, 3], ['longbow', 'Tomas', 0, 6],
      ['tidecaller', 'Ilya', 1, 5], ['mender', 'Sella', 0, 3],
    ],
    enemies: [
      ['bellkeeper', 'The Keeper', 8, 3], ['brute', 'Ghor', 7, 5], ['skirmisher', 'Pell', 6, 1],
      ['hexer', 'Mother Brine', 9, 6], ['slinger', 'Voss', 9, 1], ['skirmisher', 'Kit', 7, 6],
    ],
  },
];

export const CONTROLS = [
  'Mouse: click a blue tile to move, click a foe to preview, click again to strike.',
  'Arrows / WASD move the grid cursor · Enter select or confirm · Esc cancel',
  'Tab inspect next unit · 1 attack · 2 ability · 3 / E / Space end turn',
  'H help · M mute · R restart mission',
];

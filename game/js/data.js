// Ember Banner — static game data: heroes, enemies, terrain and the three
// campaign maps. Everything here is original: names, stats and layouts were
// invented for this game. The rules engine lives in game.js.
'use strict';

// Terrain keyed by the single character used in each map row.
//   cost  movement points to enter (Infinity = impassable)
//   cover damage soaked by a unit standing here, and a hit-chance penalty
//   high  an attacker standing here deals +1 damage and +5% to hit
//   burn  damage taken when a unit ends its activation here
//   los   blocks ranged line of sight
const TERRAIN = {
  '.': { name: 'Plain',   cost: 1,        cover: 0, blurb: 'Open ground.' },
  'F': { name: 'Forest',  cost: 2,        cover: 2, blurb: 'Cover −2 dmg, harder to hit. Slow to cross.' },
  'H': { name: 'Hill',    cost: 2,        cover: 1, high: true, blurb: 'High ground: +1 dmg, +5% hit. Cover −1.' },
  'R': { name: 'Ruins',   cost: 2,        cover: 3, blurb: 'Broken walls. Cover −3 dmg.' },
  '#': { name: 'Wall',    cost: Infinity, cover: 0, los: true, blurb: 'Impassable. Blocks arrows and spells.' },
  '~': { name: 'River',   cost: Infinity, cover: 0, blurb: 'Too deep to wade. Use the bridge.' },
  '=': { name: 'Bridge',  cost: 1,        cover: 0, blurb: 'A narrow crossing — hold it or rush it.' },
  'L': { name: 'Lava',    cost: 2,        cover: 0, burn: 3, blurb: 'Burns for 3 if you end your turn here.' },
  '*': { name: 'Shrine',  cost: 1,        cover: 1, heal: 4, blurb: 'Restores 4 HP at the end of your turn.' },
};

// Hero roster. range is [min, max] in Manhattan tiles; spd decides where the
// unit sits in each round's activation queue. ability is the Q-key special.
const HEROES = [
  { kind: 'knight', name: 'Ser Branna', role: 'Knight',   hp: 34, atk: 10, def: 4, move: 3, range: [1, 1], spd: 5,
    weapon: 'Emberbrand sword', color: '#e8b34b', cloak: '#8c3b2e',
    ability: { name: 'Bulwark', cd: 3, blurb: '+4 DEF until next round. No target needed.' },
    blurb: 'Front line. Soaks hits, counters hard.' },
  { kind: 'archer', name: 'Wren',       role: 'Archer',   hp: 22, atk: 9,  def: 1, move: 3, range: [2, 3], spd: 9,
    weapon: 'Yew longbow', color: '#7fc46a', cloak: '#33512e',
    ability: { name: 'Piercing Shot', cd: 3, blurb: 'Range 4, +4 dmg, ignores cover.' },
    blurb: 'Strikes first from range 2–3. Fragile up close.' },
  { kind: 'mage',   name: 'Odile',      role: 'Pyromancer', hp: 20, atk: 11, def: 0, move: 2, range: [1, 2], spd: 6,
    weapon: 'Cinder staff', color: '#e2703a', cloak: '#4a2440',
    ability: { name: 'Ember Nova', cd: 3, blurb: 'Blasts a tile and every enemy beside it.' },
    blurb: 'Slow feet, huge fire. Splash singes neighbours.' },
  { kind: 'cleric', name: 'Brother Fen', role: 'Cleric',  hp: 24, atk: 6,  def: 2, move: 3, range: [1, 2], spd: 7,
    weapon: 'Dawn mace', color: '#f2e3b3', cloak: '#5b6e8c',
    ability: { name: 'Sanctuary', cd: 4, blurb: 'Heals every living hero for 7.' },
    blurb: 'Heals allies at range 2 instead of attacking.' },
];

// Enemy kinds. The boss ends the campaign; skirmishers are fast and fragile,
// brutes are slow walls, hexers shoot over the line, cultists heal their own.
const ENEMIES = {
  skirmisher: { role: 'Ash Skirmisher', hp: 16, atk: 7,  def: 1, move: 4, range: [1, 1], spd: 8,
    weapon: 'Twin knives', color: '#b8b0a4', cloak: '#3d3a44', blurb: 'Fast. Hunts your weakest hero.' },
  brute:      { role: 'Cinder Brute',   hp: 36, atk: 11, def: 3, move: 2, range: [1, 1], spd: 3,
    weapon: 'Maul', color: '#c45a3c', cloak: '#2e2320', blurb: 'Slow wall of muscle. Do not trade blows.' },
  hexer:      { role: 'Hexer',          hp: 18, atk: 9,  def: 0, move: 3, range: [2, 3], spd: 6,
    weapon: 'Hex bolts', color: '#9a6fd6', cloak: '#2c2140', blurb: 'Shoots from range 2–3. Rush her.' },
  cultist:    { role: 'Ash Cultist',    hp: 20, atk: 6,  def: 1, move: 3, range: [1, 2], spd: 5,
    weapon: 'Ritual dagger', color: '#d6c9a8', cloak: '#57402a', healer: true,
    blurb: 'Mends wounded allies. Kill him early.' },
  boss:       { role: 'The Ashen King', hp: 52, atk: 13, def: 4, move: 3, range: [1, 2], spd: 6,
    weapon: 'Thronebrand', color: '#ffd76a', cloak: '#1c1a24', boss: true,
    blurb: 'The campaign ends when he falls — or you do.' },
};

// Three maps, each 10x8. heroes/enemies are [kindOrIndex, x, y]. A wave entry
// arrives at the start of that round, so a map can turn mid-battle.
const MAPS = [
  {
    name: 'I · The Ember Ford',
    intro: 'Ash raiders hold the far bank. Cross the bridge, break their line, and take the ford.',
    rows: [
      '..F....F..',
      '.F..~~..H.',
      '....~~.F..',
      '.H..==....',
      '....==..F.',
      '..F.~~....',
      '.H..~~.R..',
      '....~~....',
    ],
    heroes: [[0, 1, 3], [1, 0, 4], [2, 1, 5], [3, 0, 2]],
    foes: [['skirmisher', 7, 2], ['skirmisher', 8, 5], ['hexer', 9, 3], ['brute', 7, 4]],
    waves: [],
  },
  {
    name: 'II · Chapel of Cinders',
    intro: 'The cult mends its wounded behind broken walls. Use the ruins for cover — and watch the door at round 4.',
    rows: [
      '.F..##..F.',
      '...#..#...',
      '.R.#**#.R.',
      '...#..#...',
      '.F..RR..F.',
      '..H....H..',
      '.F..##..F.',
      '....FF....',
    ],
    heroes: [[0, 4, 7], [1, 3, 7], [2, 6, 7], [3, 5, 7]],
    foes: [['brute', 4, 3], ['cultist', 5, 1], ['hexer', 2, 2], ['hexer', 7, 2], ['skirmisher', 8, 5]],
    waves: [{ round: 4, foes: [['skirmisher', 0, 0], ['skirmisher', 9, 0]] }],
  },
  {
    name: 'III · The Ashen Throne',
    intro: 'Lava moats, a shrine at the centre, and the Ashen King on his throne. End it here.',
    rows: [
      '..L....L..',
      '.F.L##L.F.',
      '...L..L...',
      '.H..**..H.',
      '...L..L...',
      '.R.L..L.R.',
      '..F....F..',
      '....FF....',
    ],
    heroes: [[0, 4, 7], [1, 2, 7], [2, 7, 7], [3, 5, 7]],
    foes: [['boss', 4, 1], ['brute', 6, 2], ['hexer', 1, 2], ['hexer', 8, 2], ['cultist', 5, 1]],
    waves: [{ round: 5, foes: [['skirmisher', 0, 4], ['skirmisher', 9, 4]] }],
  },
];

const DIFFICULTIES = [
  { id: 'story',  name: 'Story',  foeHp: 0.8,  foeAtk: -2, blurb: 'A gentler war. Learn the ropes.' },
  { id: 'normal', name: 'Normal', foeHp: 1.0,  foeAtk: 0,  blurb: 'The intended fight.' },
  { id: 'hard',   name: 'Hard',   foeHp: 1.25, foeAtk: 2,  blurb: 'The Ashen King does not blink.' },
];

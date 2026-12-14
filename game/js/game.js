// Ember Banner — a complete turn-based tactics campaign in the browser.
//
// Four heroes fight across three grid maps. Every round, all living units act
// once in speed order (the turn-order rail on the right). On a hero's turn you
// may move along the blue tiles, then attack / heal / use an ability against
// the red-ringed targets — or attack first and stay put. Terrain gives cover,
// hills give high ground, walls block ranged line of sight, defenders
// counterattack, and the enemy AI hunts weak heroes, keeps its hexers at
// range and mends its wounded. Defeat every foe to clear a map; lose every
// hero and the campaign falls. Mouse, keyboard and touch all play.
'use strict';

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const W = 1280, H = 720;
const COLS = 10, ROWS = 8, TILE = 64;
const BX = 34, BY = 92;                    // board origin (top-left tile)
const PX = 700, PW = 546;                  // right panel
const params = new URLSearchParams(location.search);

// Deterministic RNG so screenshots and the autotest are reproducible; normal
// play seeds from the clock.
let rngState = (parseInt(params.get('seed') || '0', 10) || (Date.now() % 2147483647)) >>> 0;
function rnd() {
  rngState |= 0; rngState = (rngState + 0x6D2B79F5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const key = (x, y) => x + ',' + y;
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const inBoard = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
const tileCenter = (x, y) => ({ x: BX + x * TILE + TILE / 2, y: BY + y * TILE + TILE / 2 });

const G = {
  screen: 'title',            // title | battle | victory | defeat | campaign
  difficulty: DIFFICULTIES[1],
  mapIdx: 0, round: 1, units: [], queue: [], qIdx: -1, active: null,
  phase: 'move',              // move | act | anim | over
  reachable: new Map(), targets: [], abilityArmed: false,
  preMove: null, hover: null, cursor: { x: 0, y: 0 }, mouse: { x: -9, y: -9 },
  log: [], floats: [], particles: [], projectiles: [], buttons: [],
  banner: null, shake: 0, help: false, busy: false,
  score: 0, kills: 0, heroHpCarry: null, heroHpAtMapStart: null,
  mapKillsStart: 0, lastStars: 0, inspect: null, startedAt: 0,
};

function terrainAt(x, y) { return TERRAIN[MAPS[G.mapIdx].rows[y][x]]; }
function charAt(x, y) { return MAPS[G.mapIdx].rows[y][x]; }
function unitAt(x, y) { return G.units.find(u => u.alive && u.x === x && u.y === y) || null; }
function heroes() { return G.units.filter(u => u.team === 'hero'); }
function foes() { return G.units.filter(u => u.team === 'foe'); }
function log(msg, col) {
  G.log.push({ msg, col: col || '#e8dcc0' });
  if (G.log.length > 40) G.log.shift();
}
function banner(big, sub, ms) { G.banner = { big, sub: sub || '', until: performance.now() + (ms || 1600) }; }

// ---------- battle setup ----------

let nextId = 1;
function makeHero(idx, x, y, carryHp) {
  const d = HEROES[idx], c = tileCenter(x, y);
  return {
    id: nextId++, team: 'hero', heroIdx: idx, kind: d.kind, name: d.name, role: d.role,
    hp: carryHp != null ? clamp(carryHp, 1, d.hp) : d.hp, maxHp: d.hp,
    atk: d.atk, def: d.def, move: d.move, range: d.range, spd: d.spd,
    weapon: d.weapon, color: d.color, cloak: d.cloak, blurb: d.blurb,
    ability: d.ability, healer: d.kind === 'cleric',
    x, y, px: c.x, py: c.y, alive: true, acted: false, countered: false,
    cd: 0, buffDef: 0, flashUntil: 0, lunge: null, seed: rnd() * 10,
  };
}
function makeFoe(kind, x, y) {
  const d = ENEMIES[kind], c = tileCenter(x, y);
  const maxHp = Math.round(d.hp * G.difficulty.foeHp);
  return {
    id: nextId++, team: 'foe', kind, name: d.role, role: d.role,
    hp: maxHp, maxHp, atk: Math.max(1, d.atk + G.difficulty.foeAtk), def: d.def,
    move: d.move, range: d.range, spd: d.spd, weapon: d.weapon,
    color: d.color, cloak: d.cloak, blurb: d.blurb, ability: null,
    healer: !!d.healer, boss: !!d.boss,
    x, y, px: c.x, py: c.y, alive: true, acted: false, countered: false,
    cd: 0, buffDef: 0, flashUntil: 0, lunge: null, seed: rnd() * 10,
  };
}

function startCampaign() {
  G.score = 0; G.kills = 0; G.heroHpCarry = null; G.startedAt = Date.now();
  startBattle(0);
}

function startBattle(mapIdx, opts) {
  opts = opts || {};
  G.mapIdx = mapIdx; G.round = 1; G.screen = 'battle';
  G.log = []; G.floats = []; G.particles = []; G.projectiles = [];
  G.abilityArmed = false; G.preMove = null; G.inspect = null; G.busy = false;
  G.mapKillsStart = G.kills;
  const map = MAPS[mapIdx];
  G.units = map.heroes.map(([i, x, y]) =>
    makeHero(i, x, y, G.heroHpCarry ? G.heroHpCarry[i] : null));
  for (const [kind, x, y] of map.foes) G.units.push(makeFoe(kind, x, y));
  G.heroHpAtMapStart = heroes().map(u => u.hp);
  log(map.name + ' — defeat every foe.', '#ffd76a');
  log(map.intro, '#cbbd9d');
  banner(map.name, 'Defeat every foe · Round 1', 1900);
  buildQueue();
  if (!opts.manual) nextActivation();
}

function buildQueue() {
  G.queue = G.units.filter(u => u.alive)
    .sort((a, b) => b.spd - a.spd || (a.team === b.team ? a.id - b.id : a.team === 'hero' ? -1 : 1))
    .map(u => u.id);
  G.qIdx = -1;
  for (const u of G.units) u.acted = false;
}
function queueUnits() {
  return G.queue.map(id => G.units.find(u => u.id === id)).filter(Boolean);
}

// ---------- movement, range, line of sight ----------

// Dijkstra over terrain costs; occupied tiles block passage and landing.
function reachableFrom(u) {
  const best = new Map([[key(u.x, u.y), { x: u.x, y: u.y, cost: 0, prev: null }]]);
  const open = [{ x: u.x, y: u.y, cost: 0 }];
  while (open.length) {
    open.sort((a, b) => a.cost - b.cost);
    const cur = open.shift();
    if (cur.cost > best.get(key(cur.x, cur.y)).cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBoard(nx, ny)) continue;
      const t = terrainAt(nx, ny);
      if (!isFinite(t.cost)) continue;
      const occ = unitAt(nx, ny);
      if (occ && occ !== u) continue;
      const cost = cur.cost + t.cost;
      if (cost > u.move) continue;
      const k = key(nx, ny);
      if (!best.has(k) || cost < best.get(k).cost) {
        best.set(k, { x: nx, y: ny, cost, prev: key(cur.x, cur.y) });
        open.push({ x: nx, y: ny, cost });
      }
    }
  }
  return best;
}
function pathTo(reach, x, y) {
  const path = []; let k = key(x, y);
  while (k) { const n = reach.get(k); if (!n) return []; path.unshift({ x: n.x, y: n.y }); k = n.prev; }
  return path;
}
function losClear(x0, y0, x1, y1) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
  for (let i = 1; i < steps; i++) {
    const x = Math.round(x0 + (x1 - x0) * i / steps);
    const y = Math.round(y0 + (y1 - y0) * i / steps);
    if ((x !== x0 || y !== y0) && (x !== x1 || y !== y1) && terrainAt(x, y).los) return false;
  }
  return true;
}
function rangeOf(u, ability) {
  if (ability && u.kind === 'archer') return [2, 4];
  if (ability && u.kind === 'mage') return [1, 2];
  return u.range;
}
// Units `u` could strike/heal standing at (x,y). Healers target their own
// team (and themselves); everyone else targets the opposing team.
function targetsFrom(u, x, y, ability) {
  const [lo, hi] = rangeOf(u, ability);
  return G.units.filter(v => {
    if (!v.alive) return false;
    const wantAlly = u.healer && !ability;
    if (wantAlly ? v.team !== u.team : v.team === u.team) return false;
    if (wantAlly && v.hp >= v.maxHp) return false;
    const d = Math.abs(v.x - x) + Math.abs(v.y - y);
    if (d < lo || d > hi) return false;
    if (hi > 1 && !losClear(x, y, v.x, v.y)) return false;
    return true;
  });
}
function forecast(atk, def, ability) {
  const cover = ability && atk.kind === 'archer' ? 0 : terrainAt(def.x, def.y).cover;
  const high = terrainAt(atk.x, atk.y).high ? 1 : 0;
  let bonus = 0;
  if (ability && atk.kind === 'archer') bonus = 4;
  if (ability && atk.kind === 'mage') bonus = 2;
  const dmg = Math.max(1, atk.atk + bonus + high - def.def - (def.buffDef || 0) - cover);
  const hit = clamp(90 - cover * 6 + (high ? 5 : 0), 55, 97);
  let counter = null;
  const d = dist(atk, def);
  if (!(ability && atk.kind === 'mage') && !def.healer && !def.countered && d >= def.range[0] && d <= def.range[1] &&
      (def.range[1] <= 1 || losClear(def.x, def.y, atk.x, atk.y))) {
    const cCover = terrainAt(atk.x, atk.y).cover;
    counter = Math.max(1, Math.round((def.atk - atk.def - (atk.buffDef || 0) - cCover) * 0.6));
  }
  return { dmg, hit, counter, kills: dmg >= def.hp };
}

// ---------- effects ----------

function floatText(x, y, text, col, big) {
  G.floats.push({ x, y, text, col, big: !!big, t0: performance.now() });
}
function burst(x, y, col, n, speed) {
  for (let i = 0; i < (n || 14); i++) {
    const a = rnd() * Math.PI * 2, s = (0.4 + rnd()) * (speed || 90);
    G.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40,
      t0: performance.now(), life: 450 + rnd() * 450, col, r: 2 + rnd() * 3 });
  }
}
async function animateMove(u, path) {
  for (let i = 1; i < path.length; i++) {
    const from = { x: u.px, y: u.py }, to = tileCenter(path[i].x, path[i].y);
    u.x = path[i].x; u.y = path[i].y;
    const t0 = performance.now(), dur = 170;
    Sfx.step();
    while (performance.now() - t0 < dur) {
      const k = (performance.now() - t0) / dur;
      u.px = from.x + (to.x - from.x) * k;
      u.py = from.y + (to.y - from.y) * k - Math.sin(k * Math.PI) * 7;
      await sleep(16);
    }
    u.px = to.x; u.py = to.y;
  }
}
async function projectile(u, v, col) {
  const p = { x: u.px + 14, y: u.py - 18, tx: v.px, ty: v.py - 12, col, t0: performance.now(), dur: 260 };
  G.projectiles.push(p);
  await sleep(p.dur);
  G.projectiles = G.projectiles.filter(q => q !== p);
}

function applyDamage(src, dst, amount, label) {
  dst.hp -= amount; dst.flashUntil = performance.now() + 180;
  floatText(dst.px, dst.py - 44, '-' + amount + (label || ''), dst.team === 'hero' ? '#ff9a8a' : '#ffd76a', amount >= 12);
  burst(dst.px, dst.py - 14, dst.team === 'hero' ? '#ff7a5c' : '#ffb35c', 12, 100);
  if (src && src.team === 'hero') G.score += amount * 2;
  if (dst.hp <= 0 && dst.alive) {
    dst.hp = 0; dst.alive = false;
    burst(dst.px, dst.py - 12, '#e8dcc0', 26, 130);
    floatText(dst.px, dst.py - 62, dst.team === 'hero' ? 'FALLEN' : 'DEFEATED', '#ffffff', true);
    log((dst.team === 'hero' ? '✝ ' : '☠ ') + dst.name + ' falls!', dst.team === 'hero' ? '#ff9a8a' : '#a8e08a');
    Sfx.death();
    if (dst.team === 'foe') { G.kills++; G.score += dst.boss ? 300 : 60; }
  }
}
function applyHeal(src, dst, amount) {
  const real = Math.min(amount, dst.maxHp - dst.hp);
  dst.hp += real;
  floatText(dst.px, dst.py - 44, '+' + real, '#9fe8a8', real >= 9);
  burst(dst.px, dst.py - 16, '#9fe8a8', 12, 60);
  log(src.name + ' mends ' + dst.name + ' for ' + real + '.', '#9fe8a8');
  return real;
}

// One strike, with hit roll, crit, mage splash and the defender's counter.
async function strike(u, v, ability) {
  const ranged = rangeOf(u, ability)[1] > 1;
  if (u.kind === 'mage' || u.kind === 'hexer') Sfx.fire();
  else if (u.kind === 'archer') Sfx.bow();
  else Sfx.swing();
  if (ranged) await projectile(u, v, u.kind === 'archer' ? '#e8dcc0' : (u.kind === 'hexer' ? '#b98aff' : '#ff8a3c'));
  else { u.lunge = { dx: Math.sign(v.px - u.px) * 16, dy: Math.sign(v.py - u.py) * 10, t0: performance.now() }; await sleep(190); }
  const f = forecast(u, v, ability);
  if (rnd() * 100 >= f.hit) {
    floatText(v.px, v.py - 44, 'MISS', '#cfd6e4', false);
    log(u.name + ' misses ' + v.name + ' (' + f.hit + '% to hit).', '#cfd6e4');
    Sfx.miss(); await sleep(320); return;
  }
  const crit = rnd() < 0.10;
  const dmg = crit ? Math.round(f.dmg * 1.5) : f.dmg;
  log(u.name + ' hits ' + v.name + ' for ' + dmg + (crit ? ' — CRITICAL!' : '') + '.', u.team === 'hero' ? '#ffe9b0' : '#ffb0a0');
  if (crit) { Sfx.crit(); G.shake = 7; } else Sfx.hit();
  applyDamage(u, v, dmg, crit ? '!' : '');
  // Pyromancer splash: enemies beside the target are singed.
  if (u.kind === 'mage' && !ability) {
    for (const w of G.units.filter(w => w.alive && w.team !== u.team && w !== v && dist(w, v) === 1)) {
      applyDamage(u, w, Math.max(1, Math.floor(dmg / 2)), ' splash');
    }
  }
  await sleep(380);
  if (v.alive && f.counter != null && u.alive) {
    v.countered = true;
    v.lunge = { dx: Math.sign(u.px - v.px) * 14, dy: Math.sign(u.py - v.py) * 9, t0: performance.now() };
    Sfx.swing(); await sleep(190);
    log(v.name + ' counters for ' + f.counter + '.', '#e8dcc0');
    applyDamage(v, u, f.counter, ' counter');
    await sleep(340);
  }
}

async function useAbility(u, target) {
  u.cd = u.ability.cd;
  log(u.name + ' uses ' + u.ability.name + '!', '#ffd76a');
  if (u.kind === 'knight') {
    u.buffDef = 4; Sfx.heal();
    floatText(u.px, u.py - 48, 'BULWARK +4 DEF', '#ffd76a', true);
    burst(u.px, u.py - 14, '#ffd76a', 16, 70);
    await sleep(450);
  } else if (u.kind === 'cleric') {
    Sfx.heal();
    for (const h of heroes().filter(h => h.alive)) applyHeal(u, h, 7);
    banner('Sanctuary', 'Every hero is mended', 1100);
    await sleep(550);
  } else if (u.kind === 'mage') {
    banner('Ember Nova!', '', 900); Sfx.fire(); G.shake = 8;
    await projectile(u, target, '#ff8a3c');
    burst(target.px, target.py - 10, '#ff8a3c', 34, 170);
    const victims = G.units.filter(w => w.alive && w.team !== u.team && dist(w, target) <= 1);
    for (const w of victims) {
      const f = forecast(u, w, true);
      if (rnd() * 100 < 88) { log('Nova blasts ' + w.name + ' for ' + f.dmg + '.', '#ffb35c'); applyDamage(u, w, f.dmg, ' nova'); }
      else floatText(w.px, w.py - 44, 'MISS', '#cfd6e4', false);
    }
    await sleep(500);
  } else { // archer piercing shot — no counter from beyond normal range
    await strike(u, target, true);
  }
}

// ---------- turn flow ----------

function checkEnd() {
  if (G.screen !== 'battle') return true;
  if (foes().every(u => !u.alive)) {
    G.screen = 'victory'; G.phase = 'over'; G.active = null;
    const fallen = heroes().filter(u => !u.alive).length;
    G.lastStars = fallen === 0 && G.round <= 6 ? 3 : fallen <= 1 ? 2 : 1;
    G.score += 200 + G.lastStars * 50 + Math.max(0, 8 - G.round) * 20;
    // Heroes recover half their wounds before the next map; the fallen return.
    G.heroHpCarry = heroes().map(u => u.alive
      ? Math.min(u.maxHp, u.hp + Math.ceil((u.maxHp - u.hp) / 2))
      : Math.ceil(u.maxHp / 2));
    log('Victory on ' + MAPS[G.mapIdx].name + ' in ' + G.round + ' rounds!', '#a8e08a');
    Sfx.victory();
    return true;
  }
  if (heroes().every(u => !u.alive)) {
    G.screen = 'defeat'; G.phase = 'over'; G.active = null;
    log('The banner falls…', '#ff9a8a');
    Sfx.defeat();
    return true;
  }
  return false;
}

async function endActivation(u) {
  const t = terrainAt(u.x, u.y);
  if (u.alive && t.burn) {
    log(u.name + ' is burned by the lava!', '#ffb35c');
    applyDamage(null, u, t.burn, ' burn');
    await sleep(380);
  } else if (u.alive && t.heal && u.hp < u.maxHp) {
    applyHeal(u, u, t.heal); Sfx.heal(); await sleep(380);
  }
  u.acted = true;
  if (!checkEnd()) nextActivation();
}

async function nextActivation() {
  if (G.screen !== 'battle') return;
  while (true) {
    G.qIdx++;
    if (G.qIdx >= G.queue.length) {           // new round
      G.round++;
      for (const u of G.units) { u.countered = false; u.buffDef = 0; if (u.cd > 0) u.cd--; }
      spawnWaves();
      buildQueue();
      banner('Round ' + G.round, MAPS[G.mapIdx].name, 1100);
      log('— Round ' + G.round + ' —', '#ffd76a');
      Sfx.turn();
      await sleep(650);
      if (checkEnd()) return;
      continue;
    }
    const u = G.units.find(v => v.id === G.queue[G.qIdx]);
    if (u && u.alive) { G.active = u; break; }
  }
  const u = G.active;
  G.abilityArmed = false; G.preMove = null; G.inspect = u;
  G.cursor = { x: u.x, y: u.y };
  if (u.team === 'hero') {
    G.phase = 'move'; G.busy = false;
    G.reachable = reachableFrom(u);
    G.targets = targetsFrom(u, u.x, u.y, false);
    log(u.name + "'s turn — move, then strike. (Move " + u.move + ', range ' +
      u.range[0] + (u.range[1] > u.range[0] ? '–' + u.range[1] : '') + ')', '#bcd6f2');
  } else {
    G.phase = 'anim'; G.busy = true;
    G.reachable = new Map(); G.targets = [];
    await sleep(420);
    await aiTurn(u);
  }
}

function spawnWaves() {
  for (const wave of MAPS[G.mapIdx].waves) {
    if (wave.round !== G.round) continue;
    for (const [kind, x, y] of wave.foes) {
      let spot = { x, y };
      if (unitAt(x, y) || !isFinite(terrainAt(x, y).cost)) {
        outer: for (let r = 1; r < 4; r++)
          for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
            const nx = x + dx, ny = y + dy;
            if (inBoard(nx, ny) && !unitAt(nx, ny) && isFinite(terrainAt(nx, ny).cost)) { spot = { x: nx, y: ny }; break outer; }
          }
      }
      const foe = makeFoe(kind, spot.x, spot.y);
      G.units.push(foe);
      burst(foe.px, foe.py - 14, '#ff7a5c', 18, 90);
    }
    banner('Reinforcements!', 'More foes enter the map', 1500);
    log('Enemy reinforcements arrive!', '#ff9a8a');
  }
}

// Player commits an action (attack / heal / ability / wait), then turn passes.
async function playerAction(fn) {
  if (G.busy || G.screen !== 'battle') return;
  G.busy = true; G.phase = 'anim';
  await fn();
  G.abilityArmed = false;
  if (!checkEnd()) await endActivation(G.active);
}

// ---------- enemy AI ----------
// Scores every reachable tile: expected damage and kills first, then closing
// distance, cover, and keeping ranged units out of melee. Healers mend the
// most wounded ally they can reach.
async function aiTurn(u) {
  if (!u.alive || G.screen !== 'battle') return;
  const reach = reachableFrom(u);
  let best = null;
  for (const node of reach.values()) {
    const saved = { x: u.x, y: u.y };
    u.x = node.x; u.y = node.y;
    const t = terrainAt(node.x, node.y);
    let score = t.cover * 3 + (t.high ? 3 : 0) - (t.burn ? 14 : 0) - node.cost * 0.4;
    let target = null;
    if (u.healer) {
      const wounded = targetsFrom(u, node.x, node.y, false)
        .sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
      if (wounded && wounded.hp < wounded.maxHp * 0.75) {
        target = wounded;
        score += 26 + (wounded.maxHp - wounded.hp);
      }
    }
    if (!target) {
      for (const v of G.units.filter(w => w.alive && w.team !== u.team)) {
        const d = dist(u, v);
        if (d < u.range[0] || d > u.range[1]) continue;
        if (u.range[1] > 1 && !losClear(node.x, node.y, v.x, v.y)) continue;
        const f = forecast(u, v, false);
        let s = f.dmg * (f.hit / 100) + (f.kills ? 34 : 0) + (1 - v.hp / v.maxHp) * 9;
        if (f.counter) s -= f.counter * 0.55;
        if (u.boss && v.kind === 'knight') s += 4;
        if (!target || s > target.score) target = { unit: v, score: s };
      }
      if (target) score += 40 + target.score;
    }
    if (!target) {
      const nearest = Math.min(...heroes().filter(h => h.alive).map(h => dist(u, h)));
      score -= nearest * 4;
      if (u.range[1] > 1) score -= Math.max(0, 3 - nearest) * 5;  // keep distance
    }
    u.x = saved.x; u.y = saved.y;
    if (!best || score > best.score) best = { node, target: target && (target.unit || target), score };
  }
  if (best && (best.node.x !== u.x || best.node.y !== u.y)) {
    await animateMove(u, pathTo(reach, best.node.x, best.node.y));
  }
  if (best && best.target && best.target.alive && u.alive) {
    if (u.healer && best.target.team === u.team) {
      Sfx.heal(); applyHeal(u, best.target, 9); await sleep(450);
    } else {
      await strike(u, best.target, false);
    }
  } else if (u.alive) {
    log(u.name + ' advances and waits.', '#cbbd9d');
    await sleep(300);
  }
  if (!checkEnd()) await endActivation(u);
}

// ---------- input ----------

function currentTargets() {
  const u = G.active;
  if (!u || u.team !== 'hero') return [];
  return targetsFrom(u, u.x, u.y, G.abilityArmed);
}

async function clickTile(x, y) {
  if (G.screen !== 'battle' || G.busy || G.help) return;
  const u = G.active;
  if (!u || u.team !== 'hero') return;
  G.cursor = { x, y };
  const clicked = unitAt(x, y);
  if (clicked) G.inspect = clicked;
  // Strike / heal / ability target?
  const target = currentTargets().find(v => v.x === x && v.y === y);
  if (target) {
    Sfx.unlock();
    if (G.abilityArmed) await playerAction(() => useAbility(u, target));
    else if (u.healer) await playerAction(async () => { Sfx.heal(); applyHeal(u, target, 10); await sleep(480); });
    else await playerAction(() => strike(u, target, false));
    return;
  }
  if (G.abilityArmed) { Sfx.deny(); log('Pick a red-ringed target, or Esc to cancel ' + u.ability.name + '.', '#ff9a8a'); return; }
  // Move?
  if (G.phase === 'move' && G.reachable.has(key(x, y)) && !(x === u.x && y === u.y)) {
    Sfx.unlock(); Sfx.select();
    G.busy = true; G.phase = 'anim';
    G.preMove = { x: u.x, y: u.y };
    await animateMove(u, pathTo(G.reachable, x, y));
    G.phase = 'act'; G.busy = false;
    G.targets = currentTargets();
    log(u.name + ' moves. ' + (G.targets.length
      ? 'Choose a ' + (u.healer ? 'hero to mend' : 'target') + ', use Q, or Wait (Space).'
      : 'No target in range — Wait (Space) or Undo (U).'), '#bcd6f2');
    return;
  }
  if (clicked && clicked !== u) { Sfx.select(); return; }   // just inspecting
  if (G.phase === 'act') { Sfx.deny(); log('Already moved — strike, Wait (Space), or Undo (U).', '#ff9a8a'); }
}

function waitTurn() {
  const u = G.active;
  if (!u || u.team !== 'hero' || G.busy) return;
  playerAction(async () => { log(u.name + ' waits.', '#cbbd9d'); await sleep(260); });
}
function undoMove() {
  const u = G.active;
  if (!u || G.phase !== 'act' || !G.preMove || G.busy) return;
  u.x = G.preMove.x; u.y = G.preMove.y;
  const c = tileCenter(u.x, u.y); u.px = c.x; u.py = c.y;
  G.preMove = null; G.phase = 'move'; G.abilityArmed = false;
  G.reachable = reachableFrom(u); G.targets = currentTargets();
  Sfx.select(); log(u.name + ' steps back. Choose again.', '#bcd6f2');
}
function armAbility() {
  const u = G.active;
  if (!u || u.team !== 'hero' || G.busy || !u.ability) return;
  if (u.cd > 0) { Sfx.deny(); log(u.ability.name + ' recharges in ' + u.cd + ' round' + (u.cd > 1 ? 's' : '') + '.', '#ff9a8a'); return; }
  Sfx.unlock();
  if (u.kind === 'knight' || u.kind === 'cleric') { playerAction(() => useAbility(u, null)); return; }
  G.abilityArmed = !G.abilityArmed;
  G.targets = currentTargets();
  Sfx.select();
  log(G.abilityArmed
    ? u.ability.name + ' armed — pick a red-ringed target. ' + u.ability.blurb
    : u.ability.name + ' cancelled.', '#ffd76a');
}

function canvasPos(e) {
  const r = cv.getBoundingClientRect();
  const cx = (e.touches ? e.touches[0].clientX : e.clientX);
  const cy = (e.touches ? e.touches[0].clientY : e.clientY);
  return { x: (cx - r.left) * W / r.width, y: (cy - r.top) * H / r.height };
}
function handleClick(p) {
  Sfx.unlock();
  for (const b of G.buttons) {
    if (!b.disabled && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      b.action(); return;
    }
  }
  if (G.screen === 'battle' && !G.help) {
    const x = Math.floor((p.x - BX) / TILE), y = Math.floor((p.y - BY) / TILE);
    if (inBoard(x, y)) clickTile(x, y);
  }
}
cv.addEventListener('click', e => { cv.focus(); handleClick(canvasPos(e)); });
cv.addEventListener('mousemove', e => {
  G.mouse = canvasPos(e);
  const x = Math.floor((G.mouse.x - BX) / TILE), y = Math.floor((G.mouse.y - BY) / TILE);
  G.hover = inBoard(x, y) ? { x, y } : null;
  if (G.hover) G.cursor = G.hover;
});
cv.addEventListener('mouseleave', () => { G.hover = null; });

document.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab'].includes(k)) e.preventDefault();
  Sfx.unlock();
  if (k === 'm') { log(Sfx.toggle() ? 'Sound off.' : 'Sound on.'); return; }
  if (k === 'h') { G.help = !G.help; return; }
  if (G.help) { if (k === 'escape') G.help = false; return; }
  if (G.screen === 'title') {
    if (k === '1' || k === '2' || k === '3') G.difficulty = DIFFICULTIES[+k - 1];
    if (k === 'enter' || k === ' ') startCampaign();
    return;
  }
  if (G.screen === 'victory' && (k === 'enter' || k === ' ')) { advanceAfterVictory(); return; }
  if ((G.screen === 'defeat' || G.screen === 'campaign') && (k === 'enter' || k === ' ')) {
    G.screen = 'title'; return;
  }
  if (G.screen !== 'battle') return;
  const moveCursor = (dx, dy) => {
    G.cursor = { x: clamp(G.cursor.x + dx, 0, COLS - 1), y: clamp(G.cursor.y + dy, 0, ROWS - 1) };
    G.hover = G.cursor;
    const u = unitAt(G.cursor.x, G.cursor.y);
    if (u) G.inspect = u;
    Sfx.select();
  };
  if (k === 'arrowup' || k === 'w') moveCursor(0, -1);
  else if (k === 'arrowdown' || k === 's') moveCursor(0, 1);
  else if (k === 'arrowleft' || k === 'a') moveCursor(-1, 0);
  else if (k === 'arrowright' || k === 'd') moveCursor(1, 0);
  else if (k === 'enter') clickTile(G.cursor.x, G.cursor.y);
  else if (k === ' ') waitTurn();
  else if (k === 'q') armAbility();
  else if (k === 'u') undoMove();
  else if (k === 'escape') {
    if (G.abilityArmed) { G.abilityArmed = false; G.targets = currentTargets(); }
    else undoMove();
  } else if (k === 'tab') {
    const alive = G.units.filter(u => u.alive);
    const i = alive.indexOf(G.inspect);
    G.inspect = alive[(i + 1) % alive.length];
    G.cursor = { x: G.inspect.x, y: G.inspect.y };
  } else if (k === 'r') {
    G.heroHpCarry = G.heroHpAtMapStart;
    G.kills = G.mapKillsStart;
    log('Restarting ' + MAPS[G.mapIdx].name + '.', '#ffd76a');
    startBattle(G.mapIdx);
  }
});

function advanceAfterVictory() {
  if (G.mapIdx >= MAPS.length - 1) { G.screen = 'campaign'; Sfx.victory(); }
  else startBattle(G.mapIdx + 1);
}

// ---------- rendering ----------

function text(str, x, y, size, col, align, bold, font) {
  ctx.fillStyle = col || '#f2e7cf';
  ctx.font = (bold ? '700 ' : '') + size + 'px ' + (font || 'Georgia, serif');
  ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}
function wrap(str, x, y, maxW, size, col, lh) {
  ctx.font = size + 'px Georgia, serif'; ctx.fillStyle = col; ctx.textAlign = 'left';
  let line = '', yy = y;
  for (const word of String(str).split(' ')) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxW && line) { ctx.fillText(line, x, yy); yy += lh || size + 4; line = word; }
    else line = trial;
  }
  if (line) { ctx.fillText(line, x, yy); yy += lh || size + 4; }
  return yy;
}
function panel(x, y, w, h, fill) {
  Art.rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = fill || 'rgba(38,29,24,.92)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,110,.28)'; ctx.lineWidth = 1.2; ctx.stroke();
}
function button(x, y, w, h, label, action, opts) {
  opts = opts || {};
  const hov = !opts.disabled && G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + h;
  Art.rr(ctx, x, y, w, h, 9);
  ctx.fillStyle = opts.disabled ? 'rgba(80,70,60,.55)'
    : opts.primary ? (hov ? '#c96a2e' : '#a85424')
    : hov ? 'rgba(112,84,58,.95)' : 'rgba(74,58,44,.92)';
  ctx.fill();
  ctx.strokeStyle = opts.primary ? '#ffcf8a' : 'rgba(255,190,110,.45)';
  ctx.lineWidth = opts.primary ? 1.8 : 1.2; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + (opts.sub ? -1 : 6), opts.size || 17,
    opts.disabled ? '#9a8d7a' : '#fff3da', 'center', true);
  if (opts.sub) text(opts.sub, x + w / 2, y + h / 2 + 16, 11.5, '#e5cf9f', 'center');
  G.buttons.push({ x, y, w, h, action, disabled: !!opts.disabled });
}
function hpBar(x, y, w, u, hgt) {
  const k = clamp(u.hp / u.maxHp, 0, 1);
  ctx.fillStyle = 'rgba(0,0,0,.62)'; Art.rr(ctx, x, y, w, hgt || 6, 3); ctx.fill();
  ctx.fillStyle = k > 0.5 ? '#7fc46a' : k > 0.25 ? '#e8b34b' : '#e05a4b';
  if (k > 0) { Art.rr(ctx, x + 1, y + 1, Math.max(3, (w - 2) * k), (hgt || 6) - 2, 2); ctx.fill(); }
}

function drawBoard(t) {
  // frame + tiles
  ctx.fillStyle = '#241a14'; Art.rr(ctx, BX - 8, BY - 8, COLS * TILE + 16, ROWS * TILE + 16, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,110,.4)'; ctx.lineWidth = 1.6; ctx.stroke();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++)
    Art.tile(ctx, BX + x * TILE, BY + y * TILE, TILE, charAt(x, y), x, y, t);

  const u = G.active, heroTurn = u && u.team === 'hero' && (G.phase === 'move' || G.phase === 'act');
  if (heroTurn && G.phase === 'move') {
    for (const n of G.reachable.values()) {
      if (n.x === u.x && n.y === u.y) continue;
      ctx.fillStyle = 'rgba(74,144,226,.42)';
      ctx.fillRect(BX + n.x * TILE + 2, BY + n.y * TILE + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(160,205,255,.75)'; ctx.lineWidth = 1.4;
      ctx.strokeRect(BX + n.x * TILE + 2.5, BY + n.y * TILE + 2.5, TILE - 5, TILE - 5);
    }
    // hover path preview
    if (G.hover && G.reachable.has(key(G.hover.x, G.hover.y))) {
      ctx.fillStyle = '#fff3da';
      for (const p of pathTo(G.reachable, G.hover.x, G.hover.y)) {
        const c = tileCenter(p.x, p.y);
        ctx.beginPath(); ctx.arc(c.x, c.y, 5, 0, 7); ctx.fill();
      }
    }
  }
  if (heroTurn) {
    // faint range outline from where the hero stands
    const [lo, hi] = rangeOf(u, G.abilityArmed);
    ctx.strokeStyle = G.abilityArmed ? 'rgba(255,180,70,.85)' : 'rgba(255,110,90,.5)';
    ctx.lineWidth = 1.6; ctx.setLineDash([5, 4]);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const d = Math.abs(x - u.x) + Math.abs(y - u.y);
      if (d >= lo && d <= hi) ctx.strokeRect(BX + x * TILE + 4.5, BY + y * TILE + 4.5, TILE - 9, TILE - 9);
    }
    ctx.setLineDash([]);
  }
  // cursor
  if (G.screen === 'battle') {
    ctx.strokeStyle = '#fff3da'; ctx.lineWidth = 2.4;
    ctx.strokeRect(BX + G.cursor.x * TILE + 1.5, BY + G.cursor.y * TILE + 1.5, TILE - 3, TILE - 3);
  }
  // units, back to front
  const sorted = G.units.filter(v => v.alive).sort((a, b) => a.py - b.py);
  for (const v of sorted) {
    const bob = v === u ? Math.sin(t / 260) * 2.2 : Math.sin(t / 520 + v.seed) * 1.1;
    let lx = 0, ly = 0;
    if (v.lunge) {
      const k = (t - v.lunge.t0) / 340;
      if (k >= 1) v.lunge = null;
      else { const s = Math.sin(k * Math.PI); lx = v.lunge.dx * s; ly = v.lunge.dy * s; }
    }
    if (v.acted && v !== u) ctx.globalAlpha = 0.62;
    Art.unit(ctx, v.px + lx, v.py + ly, v, bob, t < v.flashUntil);
    ctx.globalAlpha = 1;
    hpBar(v.px - 23, v.py + 27, 46, v, 6);
    text(v.hp + '', v.px, v.py + 45, 11, '#fff3da', 'center', true, 'Verdana, sans-serif');
    if (v.boss) text('★ BOSS', v.px, v.py - 42, 11, '#ffd76a', 'center', true, 'Verdana, sans-serif');
    if (v.buffDef) text('🛡+' + v.buffDef, v.px + 24, v.py - 26, 12, '#ffd76a', 'center', true);
  }
  // active marker + target rings (above figures)
  if (u && u.alive && G.screen === 'battle') {
    const pulse = 3 + Math.sin(t / 200) * 2;
    ctx.strokeStyle = u.team === 'hero' ? '#ffd76a' : '#ff7a5c'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(u.px, u.py + 20, 25 + pulse, 9 + pulse / 2, 0, 0, 7); ctx.stroke();
    const ay = u.py - 52 + Math.sin(t / 220) * 4;
    ctx.fillStyle = u.team === 'hero' ? '#ffd76a' : '#ff7a5c';
    ctx.beginPath(); ctx.moveTo(u.px - 9, ay); ctx.lineTo(u.px + 9, ay); ctx.lineTo(u.px, ay + 12); ctx.closePath(); ctx.fill();
  }
  if (heroTurn) {
    for (const v of currentTargets()) {
      const heal = u.healer && !G.abilityArmed;
      ctx.strokeStyle = heal ? '#9fe8a8' : '#ff5040'; ctx.lineWidth = 3;
      const x = BX + v.x * TILE, y = BY + v.y * TILE, L = 15;
      for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + TILE, y, -1, 1], [x, y + TILE, 1, -1], [x + TILE, y + TILE, -1, -1]]) {
        ctx.beginPath(); ctx.moveTo(cx + dx * 3, cy + dy * (3 + L)); ctx.lineTo(cx + dx * 3, cy + dy * 3);
        ctx.lineTo(cx + dx * (3 + L), cy + dy * 3); ctx.stroke();
      }
      text(heal ? '✚' : '⚔', v.px + 24, v.py - 30, 17, heal ? '#9fe8a8' : '#ff8a7a', 'center', true);
    }
  }
  // projectiles, particles, floating numbers
  for (const p of G.projectiles) {
    const k = clamp((t - p.t0) / p.dur, 0, 1);
    const x = p.x + (p.tx - p.x) * k, y = p.y + (p.ty - p.y) * k - Math.sin(k * Math.PI) * 26;
    ctx.strokeStyle = p.col; ctx.lineWidth = 3; ctx.beginPath();
    ctx.moveTo(x - (p.tx - p.x) * 0.07, y - (p.ty - p.y) * 0.07 + 4); ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = '#fff3da'; ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 7); ctx.fill();
  }
  G.particles = G.particles.filter(p => t - p.t0 < p.life);
  for (const p of G.particles) {
    const age = (t - p.t0) / 1000;
    ctx.globalAlpha = 1 - (t - p.t0) / p.life;
    ctx.fillStyle = p.col;
    ctx.beginPath(); ctx.arc(p.x + p.vx * age, p.y + p.vy * age + 130 * age * age, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  G.floats = G.floats.filter(f => t - f.t0 < 1150);
  for (const f of G.floats) {
    const age = (t - f.t0) / 1150;
    ctx.globalAlpha = 1 - age * age;
    ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 4;
    ctx.font = '700 ' + (f.big ? 25 : 19) + 'px Verdana, sans-serif'; ctx.textAlign = 'center';
    ctx.strokeText(f.text, f.x, f.y - age * 42);
    text(f.text, f.x, f.y - age * 42, f.big ? 25 : 19, f.col, 'center', true, 'Verdana, sans-serif');
  }
  ctx.globalAlpha = 1;
}

function drawPanel(t) {
  const map = MAPS[G.mapIdx];
  panel(PX, BY, PW, ROWS * TILE);
  // objective
  text('⚑ ' + map.name, PX + 16, BY + 27, 20, '#ffd76a', 'left', true);
  text('Heroes ' + heroes().filter(u => u.alive).length + '/4   ·   Foes ' +
    foes().filter(u => u.alive).length + '/' + foes().length +
    '   ·   Round ' + G.round, PX + PW - 16, BY + 27, 15, '#e8dcc0', 'right', true);
  // turn order
  const ty = BY + 44;
  text('TURN ORDER  ·  fastest acts first', PX + 16, ty + 16, 13, '#c9a86a', 'left', true, 'Verdana, sans-serif');
  const q = queueUnits();
  q.forEach((v, i) => {
    const perRow = 12, cw = 41, chh = 56;
    const x = PX + 14 + (i % perRow) * (cw + 3), y = ty + 24 + Math.floor(i / perRow) * (chh + 4);
    const isActive = v === G.active, done = v.acted || !v.alive;
    Art.rr(ctx, x, y, cw, chh, 7);
    ctx.fillStyle = isActive ? 'rgba(201,106,46,.95)' : v.team === 'hero' ? 'rgba(52,84,120,.9)' : 'rgba(110,52,48,.9)';
    ctx.globalAlpha = done && !isActive ? 0.42 : 1; ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = isActive ? '#ffd76a' : 'rgba(255,255,255,.25)';
    ctx.lineWidth = isActive ? 2.6 : 1.1; ctx.stroke();
    text(v.alive ? v.name.replace(/^(Ser |Brother |The )/, '').slice(0, 2).toUpperCase() : '✕',
      x + cw / 2, y + 22, 15, '#fff3da', 'center', true, 'Verdana, sans-serif');
    text('⚡' + v.spd, x + cw / 2, y + 38, 11, '#ffe9b0', 'center', true, 'Verdana, sans-serif');
    if (v.alive) hpBar(x + 5, y + 45, cw - 10, v, 5);
  });
  // unit card: hovered unit, else inspected / active
  const hoverUnit = G.hover ? unitAt(G.hover.x, G.hover.y) : null;
  const card = hoverUnit || G.inspect || G.active;
  const cy = BY + 196;
  ctx.strokeStyle = 'rgba(255,190,110,.25)'; ctx.beginPath();
  ctx.moveTo(PX + 14, cy - 8); ctx.lineTo(PX + PW - 14, cy - 8); ctx.stroke();
  if (card) {
    const mini = Object.assign({}, card);
    Art.unit(ctx, PX + 48, cy + 42, mini, Math.sin(t / 500) * 1.2, false);
    text(card.name, PX + 92, cy + 24, 23, card.team === 'hero' ? '#bcd6f2' : '#ffb0a0', 'left', true);
    text(card.role + '  ·  ' + card.weapon, PX + 92, cy + 46, 14.5, '#cbbd9d');
    hpBar(PX + 92, cy + 56, 210, card, 11);
    text('HP ' + card.hp + '/' + card.maxHp, PX + 312, cy + 66, 15, '#f2e7cf', 'left', true);
    const stats = 'ATK ' + card.atk + '    DEF ' + (card.def + (card.buffDef || 0)) +
      '    MOVE ' + card.move + '    RANGE ' + card.range[0] +
      (card.range[1] > card.range[0] ? '–' + card.range[1] : '') + '    SPEED ' + card.spd;
    text(stats, PX + 92, cy + 88, 15.5, '#ffe9b0', 'left', true, 'Verdana, sans-serif');
    wrap(card.blurb + (card.ability
      ? '  Ability [Q] ' + card.ability.name + (card.cd ? ' (ready in ' + card.cd + ')' : ' — ready!') + ': ' + card.ability.blurb
      : ''), PX + 92, cy + 110, PW - 112, 14, '#d8c9a8', 18);
  }
  // forecast or terrain
  const fy = BY + 338;
  panel(PX + 14, fy, PW - 28, 74, 'rgba(24,18,15,.75)');
  const u = G.active;
  const hoverTarget = (u && u.team === 'hero' && G.hover)
    ? currentTargets().find(v => v.x === G.hover.x && v.y === G.hover.y) : null;
  if (hoverTarget && u.healer && !G.abilityArmed) {
    text('✚ Mend ' + hoverTarget.name + ' for ' + Math.min(10, hoverTarget.maxHp - hoverTarget.hp) + ' HP',
      PX + 30, fy + 32, 19, '#9fe8a8', 'left', true);
    text('Click to heal. No counterattack — kindness is safe here.', PX + 30, fy + 57, 14.5, '#cbbd9d');
  } else if (hoverTarget) {
    const f = forecast(u, hoverTarget, G.abilityArmed);
    text('⚔ ' + u.name + ' → ' + hoverTarget.name + ':  ' + f.dmg + ' dmg · ' + f.hit + '% hit' +
      (f.kills ? ' · LETHAL' : ''), PX + 30, fy + 32, 19, f.kills ? '#a8e08a' : '#ffd76a', 'left', true);
    text((f.counter != null ? 'Counterattack: ' + f.counter + ' dmg back.  ' : 'No counterattack.  ') +
      'Terrain cover and high ground are already counted.', PX + 30, fy + 57, 14.5, '#cbbd9d');
  } else {
    const tx = G.hover ? G.hover.x : G.cursor.x, tyy = G.hover ? G.hover.y : G.cursor.y;
    const terr = terrainAt(tx, tyy);
    text('▦ ' + terr.name + (terr.cover ? '  ·  cover −' + terr.cover : '') +
      (isFinite(terr.cost) && terr.cost > 1 ? '  ·  move cost ' + terr.cost : ''),
      PX + 30, fy + 32, 18, '#e8dcc0', 'left', true);
    text(terr.blurb, PX + 30, fy + 57, 14.5, '#cbbd9d');
  }
  // battle log (latest five)
  const ly = BY + 428;
  text('BATTLE LOG', PX + 16, ly, 12.5, '#c9a86a', 'left', true, 'Verdana, sans-serif');
  G.log.slice(-4).forEach((entry, i) => {
    let msg = entry.msg;
    ctx.font = '14px Georgia, serif';
    while (ctx.measureText(msg).width > PW - 34 && msg.length > 8) msg = msg.slice(0, -2);
    if (msg !== entry.msg) msg += '…';
    text(msg, PX + 16, ly + 20 + i * 19, 14, entry.col);
  });
}

function drawChrome(t) {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2b2019'); bg.addColorStop(1, '#171110');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  text('⚑ EMBER BANNER', BX, 44, 30, '#ffd76a', 'left', true);
  text('turn-based tactics · three maps · one banner', BX + 2, 68, 14.5, '#c9a86a');
  if (G.screen !== 'title') {
    text('Score ' + G.score + '   ·   Foes felled ' + G.kills + '   ·   ' + G.difficulty.name,
      W - 34, 44, 18, '#f2e7cf', 'right', true);
    text(MAPS[G.mapIdx].name + '  ·  Round ' + G.round, W - 34, 68, 15, '#cbbd9d', 'right');
  }
  // bottom hint + action buttons
  const u = G.active;
  let hint = 'Mouse: click blue tiles to move, red targets to strike · Keys: arrows + Enter, Space wait, Q ability, U undo, H help, M sound';
  if (G.screen === 'battle' && u && u.team === 'hero' && !G.busy) {
    hint = G.abilityArmed ? '⚡ ' + u.ability.name + ' armed — click a red-ringed target (Esc cancels).'
      : G.phase === 'move' ? '▶ ' + u.name + ': click a blue tile to move (move ' + u.move +
        '), or strike a red target now. Q = ' + u.ability.name + (u.cd ? ' (' + u.cd + ')' : ' — ready!')
      : '▶ ' + u.name + ' moved: strike a red target, Q for ' + u.ability.name + ', Space to wait, U to undo the move.';
  } else if (G.screen === 'battle' && u && u.team === 'foe') {
    hint = '☠ ' + u.name + ' is acting… watch the turn-order rail.';
  }
  panel(BX - 8, 622, COLS * TILE + 16, 74, 'rgba(38,29,24,.92)');
  wrap(hint, BX + 8, 650, COLS * TILE - 12, 16.5, '#f2e7cf', 21);
  const by = 622, bw = (PW - 24) / 3;
  const heroTurn = G.screen === 'battle' && u && u.team === 'hero' && !G.busy;
  button(PX, by, bw, 46, '⚡ Ability [Q]', armAbility,
    { disabled: !heroTurn || !u.ability || u.cd > 0, primary: heroTurn && u.ability && u.cd === 0,
      sub: heroTurn && u.ability ? u.ability.name + (u.cd ? ' · ' + u.cd + ' rounds' : ' · ready') : '' });
  button(PX + bw + 12, by, bw, 46, '⏳ Wait [Space]', waitTurn, { disabled: !heroTurn, sub: 'end this turn' });
  button(PX + 2 * (bw + 12), by, bw, 46, '↩ Undo [U]', undoMove,
    { disabled: !(heroTurn && G.phase === 'act'), sub: 'take the move back' });
  button(PX, by + 54, bw, 40, '? Help [H]', () => { G.help = true; });
  button(PX + bw + 12, by + 54, bw, 40, Sfx.muted ? '♪ Sound off [M]' : '♪ Sound on [M]',
    () => Sfx.toggle());
  button(PX + 2 * (bw + 12), by + 54, bw, 40, '↻ Restart map [R]', () => {
    if (G.screen !== 'battle') return;
    G.heroHpCarry = G.heroHpAtMapStart; G.kills = G.mapKillsStart; startBattle(G.mapIdx);
  }, { disabled: G.screen !== 'battle' });
}

function drawBanner(t) {
  if (!G.banner || t > G.banner.until) return;
  const remain = G.banner.until - t;
  ctx.globalAlpha = clamp(remain / 350, 0, 1);
  const bw = 620, bx = (BX + COLS * TILE / 2) - bw / 2, byy = 300;
  panel(bx, byy, bw, G.banner.sub ? 104 : 76, 'rgba(30,20,16,.88)');
  text(G.banner.big, bx + bw / 2, byy + 50, 36, '#ffd76a', 'center', true);
  if (G.banner.sub) text(G.banner.sub, bx + bw / 2, byy + 82, 17, '#e8dcc0', 'center');
  ctx.globalAlpha = 1;
}

function drawTitle(t) {
  Art.backdrop(ctx, W, H, t);
  ctx.fillStyle = 'rgba(16,10,10,.42)'; ctx.fillRect(0, 0, W, H);
  text('⚑', W / 2, 96, 44, '#ffd76a', 'center', true);
  text('EMBER BANNER', W / 2, 158, 74, '#ffd76a', 'center', true);
  text('A turn-based tactics campaign — four heroes, three maps, one ash-dark king.',
    W / 2, 192, 20, '#f2e7cf', 'center');
  // hero cards
  HEROES.forEach((d, i) => {
    const x = 120 + i * 268, y = 222, w = 248, h = 196;
    panel(x, y, w, h, 'rgba(30,22,20,.9)');
    const ghost = { kind: d.kind, team: 'hero', color: d.color, cloak: d.cloak };
    Art.unit(ctx, x + w / 2, y + 58, ghost, Math.sin(t / 500 + i) * 1.6, false);
    text(d.name, x + w / 2, y + 108, 21, '#fff3da', 'center', true);
    text(d.role + ' · move ' + d.move + ' · range ' + d.range[0] +
      (d.range[1] > d.range[0] ? '–' + d.range[1] : '') + ' · spd ' + d.spd,
      x + w / 2, y + 130, 12, '#c9a86a', 'center', true, 'Verdana, sans-serif');
    wrap(d.blurb, x + 16, y + 152, w - 32, 13.5, '#d8c9a8', 17);
  });
  // how to play
  const steps = [
    ['1 · Read the queue', 'Units act in speed order — the rail shows who is next. Blue tiles are moves, red rings are targets.'],
    ['2 · Use the ground', 'Forest and ruins soak damage, hills hit harder, walls block arrows, lava burns. Defenders counterattack!'],
    ['3 · End the war', 'Clear the ford and the chapel, then bring down the Ashen King. Heroes mend half their wounds between maps.'],
  ];
  steps.forEach(([head, body], i) => {
    const x = 120 + i * 360;
    text(head, x, 462, 18, '#ffd76a', 'left', true);
    wrap(body, x, 486, 330, 15, '#e8dcc0', 20);
  });
  // difficulty + start
  DIFFICULTIES.forEach((d, i) => {
    const x = 300 + i * 232;
    button(x, 566, 216, 54, d.name + '  [' + (i + 1) + ']', () => { G.difficulty = d; Sfx.select(); },
      { primary: G.difficulty === d, sub: d.blurb, size: 18 });
  });
  button(W / 2 - 190, 638, 380, 58, '⚔  Raise the banner', () => startCampaign(),
    { primary: true, size: 24 });
}

function drawEndCard(t) {
  ctx.fillStyle = 'rgba(12,8,8,.62)'; ctx.fillRect(0, 0, W, H);
  const w = 640, h = 420, x = W / 2 - w / 2, y = H / 2 - h / 2;
  panel(x, y, w, h, 'rgba(34,25,20,.97)');
  if (G.screen === 'victory') {
    text('⚑ VICTORY', W / 2, y + 78, 52, '#ffd76a', 'center', true);
    text(MAPS[G.mapIdx].name + ' is yours — cleared in ' + G.round + ' rounds.',
      W / 2, y + 116, 19, '#f2e7cf', 'center');
    text('★'.repeat(G.lastStars) + '☆'.repeat(3 - G.lastStars), W / 2, y + 172, 46, '#ffd76a', 'center', true);
    const fallen = heroes().filter(u => !u.alive).map(u => u.name);
    text(fallen.length ? fallen.join(', ') + ' fell, but will return at half strength.'
      : 'Every hero still stands. The banner flies clean.', W / 2, y + 208, 16.5, '#cbbd9d', 'center');
    text('Score ' + G.score + '   ·   Foes felled ' + G.kills, W / 2, y + 246, 19, '#ffe9b0', 'center', true);
    text('Heroes mend half their wounds before the next map.', W / 2, y + 276, 15, '#c9a86a', 'center');
    button(W / 2 - 200, y + 308, 400, 58,
      G.mapIdx >= MAPS.length - 1 ? '👑 Claim the throne' : '▶ Next map: ' + MAPS[G.mapIdx + 1].name,
      advanceAfterVictory, { primary: true, size: 21 });
  } else if (G.screen === 'defeat') {
    text('☠ THE BANNER FALLS', W / 2, y + 92, 46, '#ff9a8a', 'center', true);
    text('Every hero is down on ' + MAPS[G.mapIdx].name + ', round ' + G.round + '.',
      W / 2, y + 134, 19, '#f2e7cf', 'center');
    wrap('Try again: hold the bridge, keep Wren and Odile behind Branna, ' +
      'let Brother Fen mend from range 2, and spend abilities on the turn they matter.',
      x + 70, y + 176, w - 140, 16.5, '#d8c9a8', 23);
    text('Score ' + G.score + '   ·   Foes felled ' + G.kills, W / 2, y + 262, 19, '#ffe9b0', 'center', true);
    button(W / 2 - 200, y + 308, 400, 58, '↻ Back to the title', () => { G.screen = 'title'; },
      { primary: true, size: 21 });
  } else { // campaign complete
    Art.backdrop(ctx, W, H, t);
    ctx.fillStyle = 'rgba(16,10,10,.5)'; ctx.fillRect(0, 0, W, H);
    panel(x, y, w, h, 'rgba(34,25,20,.97)');
    text('👑 THE ASHEN KING FALLS', W / 2, y + 84, 40, '#ffd76a', 'center', true);
    text('The ford, the chapel and the throne are yours. The ember banner flies over a quiet land.',
      W / 2, y + 128, 17, '#f2e7cf', 'center');
    heroes().forEach((u, i) => {
      Art.unit(ctx, W / 2 - 180 + i * 120, y + 196, u, Math.sin(t / 450 + i) * 2, false);
      text(u.name, W / 2 - 180 + i * 120, y + 238, 14, '#e8dcc0', 'center', true);
    });
    text('Final score ' + G.score + '   ·   Foes felled ' + G.kills + '   ·   ' + G.difficulty.name,
      W / 2, y + 282, 20, '#ffe9b0', 'center', true);
    button(W / 2 - 200, y + 308, 400, 58, '⚑ Play again', () => { G.screen = 'title'; },
      { primary: true, size: 21 });
  }
}

function drawHelp() {
  ctx.fillStyle = 'rgba(12,8,8,.72)'; ctx.fillRect(0, 0, W, H);
  const w = 820, h = 560, x = W / 2 - w / 2, y = H / 2 - h / 2;
  panel(x, y, w, h, 'rgba(34,25,20,.98)');
  text('How to play Ember Banner', W / 2, y + 52, 32, '#ffd76a', 'center', true);
  const lines = [
    ['Goal', 'Defeat every foe on each of the three maps. If all four heroes fall, the campaign ends.'],
    ['Turn order', 'Each round every living unit acts once, fastest first. The rail (top right) shows the queue; gold is acting now, faded has acted.'],
    ['Move & strike', 'Blue tiles are reachable moves (forest/ruins/hills cost 2). Red corner rings are targets in range. You may strike without moving. U undoes a move before you commit.'],
    ['Forecast', 'Hover a red target to see damage, hit chance and the counterattack you would take. Cover, high ground and buffs are already counted.'],
    ['Terrain', 'Forest −2 dmg, ruins −3, hill −1 and +1 dmg/+5% hit from above. Walls block arrows and spells. Lava burns 3, shrines mend 4, at turn end.'],
    ['Abilities [Q]', 'Branna: Bulwark +4 DEF. Wren: Piercing Shot, range 4, ignores cover. Odile: Ember Nova, blasts an area. Brother Fen: Sanctuary, heals all heroes.'],
    ['Heroes', 'Wren shoots range 2–3 (not adjacent). Odile splashes neighbours. Brother Fen heals allies at range 2 instead of attacking.'],
    ['Keys', 'Arrows/WASD + Enter, Space wait, Q ability, U undo, Tab inspect, R restart map, H help, M sound. Mouse and touch work too.'],
  ];
  let yy = y + 92;
  for (const [head, body] of lines) {
    text(head, x + 36, yy, 16.5, '#ffd76a', 'left', true);
    yy = wrap(body, x + 190, yy, w - 230, 15.5, '#e8dcc0', 20) + 8;
  }
  button(W / 2 - 130, y + h - 64, 260, 46, 'Back to battle [H]', () => { G.help = false; },
    { primary: true, size: 17 });
}

function draw(t) {
  G.buttons = [];
  ctx.save();
  if (G.shake > 0) {
    ctx.translate((rnd() - 0.5) * G.shake, (rnd() - 0.5) * G.shake);
    G.shake *= 0.82; if (G.shake < 0.4) G.shake = 0;
  }
  if (G.screen === 'title') {
    drawTitle(t);
  } else {
    drawChrome(t);
    drawBoard(t);
    drawPanel(t);
    drawBanner(t);
    if (G.screen === 'victory' || G.screen === 'defeat' || G.screen === 'campaign') drawEndCard(t);
  }
  if (G.help) drawHelp();
  ctx.restore();
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
cv.focus();

// ---------- screenshot scenes (?shot=…) and the scripted playtest ----------
// Screenshots are real renders of this code in a browser, staged mid-battle so
// the grid, move/range highlights, turn order and forecasts all show at once.

function place(u, x, y, hp) {
  u.x = x; u.y = y; const c = tileCenter(x, y); u.px = c.x; u.py = c.y;
  if (hp != null) u.hp = hp;
}
function setActive(u) {
  buildQueue();
  G.qIdx = G.queue.indexOf(u.id);
  for (const v of queueUnits()) v.acted = G.queue.indexOf(v.id) < G.qIdx;
  G.active = u; G.inspect = u; G.phase = 'move'; G.busy = false;
  G.reachable = reachableFrom(u); G.targets = currentTargets();
  G.cursor = { x: u.x, y: u.y };
}

function stageShot(name) {
  if (name === 'title') { G.screen = 'title'; return; }
  if (name === 'battle') {
    startBattle(0, { manual: true });
    G.round = 2; G.score = 340; G.kills = 1;
    const [branna, wren, odile, fen] = heroes();
    const [sk1, sk2, hex, brute] = foes();
    place(branna, 4, 3, 27); place(wren, 4, 4, 22); place(odile, 3, 5, 16); place(fen, 3, 3, 24);
    place(sk1, 6, 2, 9); place(sk2, 7, 5, 16); place(hex, 7, 4, 18); place(brute, 6, 4, 29);
    G.log = [
      { msg: '— Round 2 —', col: '#ffd76a' },
      { msg: 'Ser Branna hits Cinder Brute for 6.', col: '#ffe9b0' },
      { msg: 'Hexer hits Odile for 4. Forest cover helped.', col: '#ffb0a0' },
      { msg: "Wren's turn — move, then strike. (Move 3, range 2–3)", col: '#bcd6f2' },
    ];
    G.banner = null;
    setActive(wren);
    G.hover = { x: hex.x, y: hex.y }; G.cursor = G.hover;   // forecast vs the hexer
    return;
  }
  if (name === 'attack') {
    startBattle(2, { manual: true });
    G.round = 4; G.score = 1180; G.kills = 9;
    const [branna, wren, odile, fen] = heroes();
    const [boss, brute, hex1, hex2, cult] = foes();
    place(branna, 3, 4, 19); place(wren, 2, 5, 14); place(odile, 4, 4, 20); place(fen, 5, 6, 17);
    place(boss, 4, 2, 31); place(brute, 6, 3, 22); place(hex1, 2, 2, 11);
    place(hex2, 8, 3, 18); place(cult, 5, 2, 8);
    G.log = [
      { msg: '— Round 4 —', col: '#ffd76a' },
      { msg: 'Odile uses Ember Nova!', col: '#ffd76a' },
      { msg: 'Nova blasts The Ashen King for 9.', col: '#ffb35c' },
      { msg: 'Nova blasts Ash Cultist for 11.', col: '#ffb35c' },
    ];
    G.banner = null;
    setActive(odile);
    G.abilityArmed = true; G.targets = currentTargets();
    G.hover = { x: boss.x, y: boss.y }; G.cursor = G.hover;
    // freeze a burst of embers around the boss for the capture
    for (let i = 0; i < 42; i++) {
      const a = i / 42 * Math.PI * 2;
      G.particles.push({ x: boss.px + Math.cos(a) * (18 + (i % 5) * 9),
        y: boss.py - 16 + Math.sin(a) * (14 + (i % 4) * 8),
        vx: Math.cos(a) * 60, vy: Math.sin(a) * 60 - 30,
        t0: performance.now() - 120, life: 60000, col: i % 3 ? '#ff8a3c' : '#ffd76a', r: 2.6 });
    }
    floatText(boss.px - 26, boss.py - 54, '-9 nova', '#ffd76a', true);
    floatText(cult.px + 30, cult.py - 70, '-11 nova', '#ffd76a', true);
    return;
  }
  if (name === 'victory') {
    startBattle(0, { manual: true });
    G.round = 5; G.score = 760; G.kills = 4;
    const [branna, wren, odile, fen] = heroes();
    place(branna, 6, 3, 24); place(wren, 5, 4, 22); place(odile, 4, 5, 13); place(fen, 5, 3, 24);
    for (const f of foes()) { f.alive = false; f.hp = 0; }
    G.banner = null;
    checkEnd();
    return;
  }
}
if (params.get('shot')) stageShot(params.get('shot'));

// Scripted end-to-end playtest (?autotest=1): drives the real click handler
// through select → move → attack → enemy activation → victory, then a fresh
// battle and the defeat path. Writes PASS/FAIL into #test-result and title.
async function autotest() {
  const out = [];
  const ok = (name, cond) => out.push((cond ? 'PASS ' : 'FAIL ') + name);
  const waitFor = async (fn, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < (ms || 9000)) { if (fn()) return true; await sleep(90); }
    return fn();
  };
  const click = (x, y) => { const c = tileCenter(x, y); handleClick(c); };
  try {
    G.difficulty = DIFFICULTIES[1];
    startCampaign();
    ok('battle starts', G.screen === 'battle' && heroes().length === 4 && foes().length === 4);
    ok('fastest hero acts first (Wren, spd 9)',
      await waitFor(() => G.active && G.active.kind === 'archer' && G.phase === 'move'));
    ok('move tiles highlighted', G.reachable.size > 4);
    // Put a skirmisher where Wren can shoot it after a one-tile move.
    const sk = foes().find(f => f.kind === 'skirmisher');
    place(sk, 3, 4); const skHp = sk.hp;
    click(1, 4);                                   // move east
    ok('click moves the unit', await waitFor(() => G.phase === 'act' && G.active.x === 1));
    ok('target in range after move', currentTargets().includes(sk));
    const before = { round: G.round, q: G.qIdx, log: G.log.length };
    click(3, 4);                                   // shoot the skirmisher
    ok('attack resolves and turn passes to the enemy',
      await waitFor(() => G.log.length > before.log + 1 && G.active !== null, 6000));
    ok('enemy activation runs (AI acts, then a hero is up)',
      await waitFor(() => G.active && G.active.team === 'hero' && G.phase === 'move' && !G.busy, 12000));
    ok('queue advanced past Wren', G.qIdx > before.q || G.round > before.round);
    ok('skirmisher was shot at (hp or log)', sk.hp < skHp ||
      G.log.some(e => /misses Ash Skirmisher/.test(e.msg)));
    // Ability + wait + undo paths on whoever is active now.
    const u = G.active;
    if (u.cd === 0 && (u.kind === 'knight' || u.kind === 'cleric')) {
      armAbility();
      ok('instant ability fires and passes the turn',
        await waitFor(() => G.active !== u && !G.busy || G.screen !== 'battle', 9000));
    } else {
      const dest = [...G.reachable.values()].find(n => n.cost === 1);
      if (dest) {
        click(dest.x, dest.y);
        await waitFor(() => G.phase === 'act');
        undoMove();
        ok('undo returns the unit', G.phase === 'move' && G.active === u);
      }
      waitTurn();
      ok('wait passes the turn', await waitFor(() => G.active !== u || G.screen !== 'battle', 12000));
    }
    // Victory path: clear the field and settle.
    await waitFor(() => !G.busy, 12000);
    for (const f of foes()) { f.alive = false; f.hp = 0; }
    checkEnd();
    ok('victory screen with stars', G.screen === 'victory' && G.lastStars >= 1);
    advanceAfterVictory();
    ok('next map loads', await waitFor(() => G.screen === 'battle' && G.mapIdx === 1));
    // Defeat path.
    await waitFor(() => !G.busy, 12000);
    for (const h of heroes()) { h.alive = false; h.hp = 0; }
    checkEnd();
    ok('defeat screen', G.screen === 'defeat');
    ok('no console-breaking state', Number.isFinite(G.score));
  } catch (err) {
    out.push('FAIL exception: ' + (err && err.message));
  }
  const el = document.getElementById('test-result');
  el.hidden = false;
  el.textContent = out.join('\n');
  document.title = out.some(l => l.startsWith('FAIL')) ? 'AUTOTEST FAIL' : 'AUTOTEST PASS';
}
if (params.get('autotest')) autotest();

// Exposed for the playtest harness only; the game itself needs no globals.
window.__ember = { G, handleClick, startCampaign, startBattle, currentTargets };

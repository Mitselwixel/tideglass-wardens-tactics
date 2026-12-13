// Tideglass Wardens — game flow: mission setup, the initiative loop, player
// orders (move / preview / strike / ability), animated resolution, enemy
// turns driven by ai.js, win/lose checks and the deterministic ?shot=
// states used for screenshots. Rendering, input, combat maths and AI live
// in their own modules; this file only orchestrates them.

import { MISSIONS } from './config.js';
import { makeRng } from './random.js';
import { reachableTiles, terrainAt, unitAt, inRange, manhattan, key } from './world.js';
import { spawnMission, buildInitiative, livingOf } from './units.js';
import { previewAttack, resolveStrike, healUnit } from './combat.js';
import { planEnemyTurn } from './ai.js';
import { draw } from './render.js';
import { attachInput } from './input.js';
import { sfx, unlockAudio, toggleMute } from './audio.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);
const shot = params.get('shot');

const state = {
  screen: 'title', missionIndex: 0, mission: MISSIONS[0], map: MISSIONS[0].map,
  units: [], order: [], turnIdx: 0, round: 1, activeId: null,
  reachable: new Map(), moved: false, abilityArmed: false,
  preview: null, previewTargetId: null, hover: null,
  cursor: { x: 1, y: 3 }, cursorVisible: false, inspectId: null,
  log: [], floaters: [], effects: [], message: '', help: false,
  animating: false, frozen: false, time: 0, token: 0,
  stats: { rounds: 1, kills: 0, damageDealt: 0, damageTaken: 0 },
  rng: makeRng(seed),
};

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const activeUnit = () => state.units.find((u) => u.id === state.activeId) || null;
const byId = (id) => state.units.find((u) => u.id === id) || null;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function log(text, color = '#e9e2cf') {
  state.log.push({ text, color });
  if (state.log.length > 40) state.log.shift();
}

function floater(x, y, text, color, size = 21) {
  state.floaters.push({ x, y, text, color, size, t: 0 });
}

function effect(kind, x, y, color) {
  state.effects.push({ kind, x, y, color, t: 0, seed: state.rng() * 6 });
}

// ---------------------------------------------------------------- missions

function startMission(index, screen = 'battle') {
  state.token++;
  state.missionIndex = index;
  state.mission = MISSIONS[index];
  state.map = state.mission.map;
  state.units = spawnMission(state.mission);
  state.round = 1;
  state.stats = { rounds: 1, kills: 0, damageDealt: 0, damageTaken: 0 };
  state.log = [];
  state.floaters = [];
  state.effects = [];
  state.preview = null;
  state.previewTargetId = null;
  state.abilityArmed = false;
  state.moved = false;
  state.animating = false;
  state.inspectId = null;
  state.message = '';
  state.screen = screen;
  log(state.mission.title, '#e8b64c');
  beginRound();
}

function beginRound() {
  state.order = buildInitiative(state.units);
  state.turnIdx = 0;
  state.stats.rounds = state.round;
  activateCurrent();
}

function activateCurrent() {
  while (state.turnIdx < state.order.length) {
    const u = byId(state.order[state.turnIdx]);
    if (u && u.alive) break;
    state.turnIdx++;
  }
  if (state.turnIdx >= state.order.length) {
    state.round++;
    log(`— Round ${state.round} —`, '#e8b64c');
    beginRound();
    return;
  }
  const u = byId(state.order[state.turnIdx]);
  state.activeId = u.id;
  state.moved = false;
  state.abilityArmed = false;
  state.previewTargetId = null;
  state.preview = null;
  state.inspectId = null;
  state.cursor = { x: u.x, y: u.y };
  if (u.cooldown > 0) u.cooldown--;
  const terr = terrainAt(state.map, u.x, u.y);
  if (terr.heal && u.hp < u.maxHp) {
    const gained = healUnit(u, terr.heal);
    if (gained > 0) {
      floater(u.x, u.y, `+${gained} fort`, '#69d67c', 17);
      log(`${u.name} mends ${gained} HP on the wardstone fort.`, '#69d67c');
    }
  }
  refreshReachable();
  if (state.screen === 'battle' && u.side === 'enemy' && !state.frozen) {
    runEnemyTurn(u, state.token);
  }
}

function refreshReachable() {
  const u = activeUnit();
  state.reachable = u && u.side === 'player' && !state.moved
    ? reachableTiles(state.map, state.units, u)
    : new Map();
}

function endTurn() {
  const u = activeUnit();
  if (u) u.actedThisRound = true;
  state.abilityArmed = false;
  state.preview = null;
  state.previewTargetId = null;
  if (checkMissionEnd()) return;
  state.turnIdx++;
  activateCurrent();
}

function checkMissionEnd() {
  if (state.screen !== 'battle') return true;
  if (livingOf(state.units, 'enemy').length === 0) {
    state.screen = 'victory';
    state.stats.rounds = state.round;
    log('Victory — the shore is quiet again.', '#e8b64c');
    sfx.victory();
    return true;
  }
  if (livingOf(state.units, 'player').length === 0) {
    state.screen = 'defeat';
    state.stats.rounds = state.round;
    log('Defeat — the light goes out.', '#ff7a6a');
    sfx.defeat();
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- movement

async function animateMove(u, path, token) {
  if (!path.length) return;
  state.animating = true;
  sfx.move();
  for (const step of path) {
    const fromX = u.drawX, fromY = u.drawY;
    const t0 = performance.now();
    await new Promise((resolve) => {
      const tick = () => {
        if (token !== state.token) return resolve();
        const t = Math.min(1, (performance.now() - t0) / 140);
        u.drawX = fromX + (step.x - fromX) * t;
        u.drawY = fromY + (step.y - fromY) * t;
        if (t < 1) requestAnimationFrame(tick); else resolve();
      };
      tick();
    });
    u.x = step.x; u.y = step.y;
    u.drawX = step.x; u.drawY = step.y;
  }
  state.animating = false;
  const terr = terrainAt(state.map, u.x, u.y);
  log(`${u.name} moves to ${'ABCDEFGHIJ'[u.x]}${u.y + 1} (${terr.name.toLowerCase()}).`, '#9db4bd');
}

// ------------------------------------------------------------------ combat

function recordDamage(attacker, defender, amount) {
  if (attacker.side === 'player') state.stats.damageDealt += amount;
  if (defender.side === 'player') state.stats.damageTaken += amount;
  if (!defender.alive && defender.side === 'enemy') state.stats.kills++;
}

async function animateStrike(attacker, defender, opts = {}) {
  const ranged = manhattan(attacker.x, attacker.y, defender.x, defender.y) > 1;
  sfx.swing();
  effect(ranged ? 'burst' : 'slash', defender.x, defender.y, attacker.color);
  await wait(240);
  const result = resolveStrike(state.map, state.rng, attacker, defender, opts);
  if (!result.hit) {
    floater(defender.x, defender.y, 'MISS', '#cfe3ee', 22);
    log(`${attacker.name} misses ${defender.name} — ${result.missReason}.`, '#cfe3ee');
    sfx.miss();
    return result;
  }
  recordDamage(attacker, defender, result.damage);
  floater(defender.x, defender.y,
    result.crit ? `CRIT -${result.damage}` : `-${result.damage}`,
    result.crit ? '#ffe9a8' : '#ff9a7a', result.crit ? 25 : 22);
  log(`${attacker.name} hits ${defender.name} for ${result.damage}${result.crit ? ' (critical!)' : ''}` +
      `${result.killed ? ` — ${defender.name} falls!` : ` (${defender.hp} HP left)`}`,
    result.killed ? '#e8b64c' : '#e9e2cf');
  if (result.crit) sfx.crit(); else sfx.hit();
  if (result.killed) { sfx.death(); effect('burst', defender.x, defender.y, '#e04f5a'); }
  await wait(320);
  // Counterattack: the defender answers if it survived and can reach back.
  if (!opts.noCounter && defender.alive && attacker.alive &&
      inRange(state.map, defender, attacker.x, attacker.y)) {
    log(`${defender.name} counterattacks!`, '#ffb59a');
    await animateStrike(defender, attacker, { noCounter: true, powerBonus: -2 });
  }
  return result;
}

async function playerAttack(defender, opts = {}) {
  const attacker = activeUnit();
  state.animating = true;
  state.preview = null;
  state.previewTargetId = null;
  await animateStrike(attacker, defender, opts);
  state.animating = false;
  endTurn();
}

async function playerAbility(x, y) {
  const u = activeUnit();
  const target = unitAt(state.units, x, y);
  const done = async (fn) => {
    state.animating = true;
    state.abilityArmed = false;
    u.cooldown = u.ability.cd;
    await fn();
    state.animating = false;
    endTurn();
  };
  if (u.classKey === 'warden') {
    if (!target || target.side !== 'enemy' || manhattan(u.x, u.y, x, y) !== 1) {
      state.message = 'Cleave: click an adjacent foe.'; return;
    }
    log(`${u.name} cleaves!`, '#e8b64c');
    await done(async () => {
      const splash = livingOf(state.units, 'enemy')
        .filter((e) => e.id !== target.id && manhattan(e.x, e.y, target.x, target.y) === 1);
      await animateStrike(u, target, {});
      for (const e of splash) if (e.alive) await animateStrike(u, e, { noCounter: true, powerBonus: -3 });
    });
  } else if (u.classKey === 'longbow') {
    if (!target || target.side !== 'enemy' || !inRange(state.map, u, x, y)) {
      state.message = 'Pinning Volley: click a foe within bow range (2-3, +1 from a hill).'; return;
    }
    log(`${u.name} looses a pinning volley!`, '#7fd08a');
    await done(async () => {
      const r = await animateStrike(u, target, { powerBonus: -2, hitBonus: 12 });
      if (r.hit && target.alive) {
        target.slow = 4;
        floater(target.x, target.y, 'PINNED -4 SPD', '#aee6ff', 16);
        log(`${target.name} is pinned: -4 initiative next round.`, '#aee6ff');
      }
    });
  } else if (u.classKey === 'tidecaller') {
    if (manhattan(u.x, u.y, x, y) > 3) {
      state.message = 'Maelstrom: click a tile within 3 tiles.'; return;
    }
    const victims = livingOf(state.units, 'enemy')
      .filter((e) => Math.abs(e.x - x) <= 1 && Math.abs(e.y - y) <= 1);
    if (!victims.length) { state.message = 'Maelstrom: no foe in that 3x3 area.'; return; }
    log(`${u.name} calls the maelstrom!`, '#5ec8d8');
    await done(async () => {
      effect('ring', x, y, '#5ec8d8');
      sfx.bell();
      await wait(280);
      for (const e of victims) if (e.alive) await animateStrike(u, e, { noCounter: true, powerBonus: -3 });
    });
  } else if (u.classKey === 'mender') {
    if (!target || target.side !== 'player' || manhattan(u.x, u.y, x, y) > 2) {
      state.message = 'Mend & Ward: click an ally within 2 tiles (or Sella herself).'; return;
    }
    await done(async () => {
      const gained = healUnit(target, 12);
      target.shield += 6;
      floater(target.x, target.y, `+${gained} HP · shield`, '#69d67c', 18);
      effect('ring', target.x, target.y, '#ffd97a');
      log(`${u.name} mends ${target.name} for ${gained} HP and wards them (+6 shield).`, '#69d67c');
      sfx.heal();
      await wait(380);
    });
  }
}

// --------------------------------------------------------------- enemy turns

async function runEnemyTurn(u, token) {
  state.animating = true;
  await wait(520);
  if (token !== state.token || !u.alive || state.screen !== 'battle') { state.animating = false; return; }
  const plan = planEnemyTurn(state.map, state.units, u);
  if (plan.path.length) await animateMove(u, plan.path, token);
  if (token !== state.token) return;
  await wait(260);
  const target = plan.action.targetId ? byId(plan.action.targetId) : null;
  if (plan.action.type === 'bell') {
    u.cooldown = u.ability.cd;
    log('The Keeper tolls the drowned bell!', '#ff7a6a');
    effect('ring', u.x, u.y, '#e04f6a');
    sfx.bell();
    await wait(360);
    const victims = livingOf(state.units, 'player')
      .filter((p) => manhattan(p.x, p.y, u.x, u.y) <= 2);
    for (const p of victims) if (p.alive) await animateStrike(u, p, { noCounter: true, powerBonus: -2 });
  } else if (target && target.alive && inRange(state.map, u, target.x, target.y)) {
    if (plan.action.type === 'ability') {
      u.cooldown = u.ability.cd;
      log(`${u.name} uses ${u.ability.name}!`, '#ffb59a');
      if (u.classKey === 'brute') await animateStrike(u, target, { powerBonus: 4, hitBonus: -10 });
      else if (u.classKey === 'skirmisher') {
        await animateStrike(u, target, { powerBonus: -3, noCounter: true });
        if (target.alive) await animateStrike(u, target, { powerBonus: -3 });
      } else if (u.classKey === 'hexer') {
        const r = await animateStrike(u, target, { powerBonus: -1 });
        if (r.hit && target.alive) { target.slow = 4; log(`${target.name} is hexed: -4 initiative.`, '#c9a6ff'); }
      } else if (u.classKey === 'slinger') {
        await animateStrike(u, target, { powerBonus: 2, hitBonus: 15 });
      } else await animateStrike(u, target, {});
    } else {
      await animateStrike(u, target, {});
    }
  } else {
    log(`${u.name} holds position in the ${terrainAt(state.map, u.x, u.y).name.toLowerCase()}.`, '#9db4bd');
    await wait(240);
  }
  state.animating = false;
  if (token === state.token) endTurn();
}

// ------------------------------------------------------------------- input

function updatePreview() {
  const u = activeUnit();
  state.preview = null;
  if (!u || u.side !== 'player' || state.screen !== 'battle' || state.animating) return;
  let target = state.previewTargetId ? byId(state.previewTargetId) : null;
  if (!target && state.hover) {
    const hovered = unitAt(state.units, state.hover.x, state.hover.y);
    if (hovered && hovered.side === 'enemy' && inRange(state.map, u, hovered.x, hovered.y)) target = hovered;
  }
  if (!target || !target.alive || !inRange(state.map, u, target.x, target.y)) return;
  const opts = state.abilityArmed && u.classKey === 'longbow' ? { powerBonus: -2, hitBonus: 12 } : {};
  const p = previewAttack(state.map, u, target, opts);
  state.preview = { ...p, attackerName: u.name, defenderName: target.name };
}

async function onTile(x, y) {
  unlockAudio();
  state.cursor = { x, y };
  state.cursorVisible = false;
  if (state.screen !== 'battle' || state.animating || state.frozen) return;
  const u = activeUnit();
  if (!u || u.side !== 'player') return;
  state.message = '';
  if (state.abilityArmed) { await playerAbility(x, y); updatePreview(); return; }
  const clicked = unitAt(state.units, x, y);
  if (clicked && clicked.side === 'enemy') {
    if (!inRange(state.map, u, x, y)) {
      state.inspectId = clicked.id;
      state.message = `${clicked.name} is out of ${u.name}'s range — move closer (blue tiles) or end turn.`;
      return;
    }
    if (state.previewTargetId === clicked.id) { await playerAttack(clicked); return; }
    state.previewTargetId = clicked.id;
    state.inspectId = clicked.id;
    sfx.select();
    updatePreview();
    state.message = `Previewing ${u.name} → ${clicked.name}. Click again or press Enter to strike, Esc to cancel.`;
    return;
  }
  if (clicked && clicked.side === 'player') {
    state.inspectId = clicked.id;
    sfx.select();
    return;
  }
  const dest = !state.moved && state.reachable.get(key(x, y));
  if (dest) {
    state.previewTargetId = null;
    state.moved = true;
    await animateMove(u, dest.path, state.token);
    refreshReachable();
    updatePreview();
    state.message = `${u.name} moved. Now strike a foe in the red band, use an ability, or end turn [E].`;
    return;
  }
  state.message = state.moved
    ? 'Already moved this turn — strike, use an ability, or end turn [E].'
    : 'That tile is out of reach this turn. Blue tiles are legal moves.';
}

function onButton(id) {
  unlockAudio();
  if (id === 'start') { sfx.select(); startMission(0); return; }
  if (id === 'next') { sfx.select(); startMission(state.missionIndex + 1); return; }
  if (id === 'retry') { sfx.select(); startMission(state.missionIndex); return; }
  if (id === 'restartAll') { sfx.select(); startMission(0); return; }
  const u = activeUnit();
  if (state.screen !== 'battle' || state.animating || !u || u.side !== 'player') return;
  if (id === 'attack') {
    state.abilityArmed = false;
    state.message = 'Attack: click a foe in the red band to preview, click again to strike.';
    sfx.select();
  } else if (id === 'ability') {
    if (u.cooldown > 0) { state.message = `${u.ability.name} is ready in ${u.cooldown} of ${u.name}'s turns.`; return; }
    state.abilityArmed = !state.abilityArmed;
    state.previewTargetId = null;
    state.message = state.abilityArmed
      ? `${u.ability.name}: ${u.ability.hint}. Click the target (Esc cancels).`
      : 'Ability cancelled.';
    sfx.select();
  } else if (id === 'wait') {
    log(`${u.name} ends their turn.`, '#9db4bd');
    sfx.select();
    endTurn();
  }
  updatePreview();
}

function onKey(action) {
  unlockAudio();
  if (action === 'help') { state.help = !state.help; return; }
  if (action === 'mute') { state.message = toggleMute() ? 'Sound muted [M].' : 'Sound on [M].'; return; }
  if (state.help && action === 'cancel') { state.help = false; return; }
  if (action === 'restart' && state.screen !== 'title') { startMission(state.missionIndex); return; }
  if (state.screen === 'title' && (action === 'confirm' || action === 'wait')) { startMission(0); return; }
  if (state.screen === 'victory' && action === 'confirm') {
    startMission(state.missionIndex >= 2 ? 0 : state.missionIndex + 1); return;
  }
  if (state.screen === 'defeat' && action === 'confirm') { startMission(state.missionIndex); return; }
  if (state.screen !== 'battle') return;
  const moves = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  if (moves[action]) {
    state.cursorVisible = true;
    state.cursor.x = Math.max(0, Math.min(9, state.cursor.x + moves[action][0]));
    state.cursor.y = Math.max(0, Math.min(7, state.cursor.y + moves[action][1]));
    state.hover = { ...state.cursor };
    updatePreview();
    return;
  }
  if (action === 'confirm') { onTile(state.cursor.x, state.cursor.y); return; }
  if (action === 'cancel') {
    state.abilityArmed = false;
    state.previewTargetId = null;
    state.message = '';
    updatePreview();
    return;
  }
  if (action === 'inspect') {
    const living = state.units.filter((v) => v.alive);
    const i = living.findIndex((v) => v.id === state.inspectId);
    const next = living[(i + 1) % living.length];
    state.inspectId = next.id;
    state.cursor = { x: next.x, y: next.y };
    state.cursorVisible = true;
    return;
  }
  if (action === 'attack' || action === 'ability' || action === 'wait') onButton(action);
}

// ------------------------------------------------- deterministic shot states

function place(name, x, y, hp) {
  const u = state.units.find((v) => v.name === name);
  if (!u) return null;
  u.x = x; u.y = y; u.drawX = x; u.drawY = y;
  if (hp !== undefined) u.hp = hp;
  return u;
}

function arrangeOrder(activeName, actedNames) {
  const active = state.units.find((u) => u.name === activeName);
  const acted = actedNames.map((n) => state.units.find((u) => u.name === n)).filter(Boolean);
  const rest = state.units.filter((u) => u !== active && !acted.includes(u) && u.alive)
    .sort((a, b) => b.spd - a.spd);
  const dead = state.units.filter((u) => !u.alive);
  state.order = [...acted, active, ...rest, ...dead].map((u) => u.id);
  state.turnIdx = acted.length;
  state.activeId = active.id;
  for (const u of acted) u.actedThisRound = true;
  state.cursor = { x: active.x, y: active.y };
  refreshReachable();
  return active;
}

function setupShot(name) {
  state.frozen = true;
  if (name === 'title') {
    startMission(0, 'title');
    state.frozen = true;
    return;
  }
  if (name === 'ability') {
    startMission(1);
    state.frozen = true;
    state.round = 2;
    place('Maren', 3, 4, 24); place('Tomas', 2, 2, 20);
    place('Ilya', 5, 3, 17); place('Sella', 4, 5, 22);
    place('Ghor', 7, 3, 26); place('Pell', 8, 4, 14); place('Voss', 9, 1, 19);
    place('Mother Brine', 7, 4, 18); place('Kit', 8, 2, 11); place('Ulag', 9, 5, 34);
    const ilya = arrangeOrder('Ilya', ['Kit', 'Tomas', 'Sella']);
    state.abilityArmed = true;
    state.hover = { x: 7, y: 3 };
    state.message = 'Maelstrom armed: the 3x3 whirlpool will catch Ghor, Pell and Mother Brine.';
    log('Tomas pins Kit from the signal hill — Kit slides down the order.', '#aee6ff');
    log('Ghor advances through the pines, trusting their cover.', '#ffb59a');
    log('Ilya gathers the tide…', '#5ec8d8');
    floater(8, 2, 'PINNED -4 SPD', '#aee6ff', 16);
    state.floaters[0].t = 0.3;
    void ilya;
    return;
  }
  if (name === 'victory') {
    startMission(2);
    state.frozen = true;
    state.round = 6;
    place('Maren', 6, 3, 14); place('Tomas', 2, 6, 9);
    place('Ilya', 5, 4, 12); place('Sella', 4, 3, 18);
    for (const foe of livingOf(state.units, 'enemy')) {
      foe.alive = false; foe.hp = 0; foe.fade = 0;
    }
    place('The Keeper', 8, 3, 0);
    state.order = buildInitiative(state.units);
    state.activeId = state.units[0].id;
    state.stats = { rounds: 6, kills: 6, damageDealt: 148, damageTaken: 71 };
    state.screen = 'victory';
    log('Maren strikes the bell a final time — silence.', '#e8b64c');
    log('Victory — the shore is quiet again.', '#e8b64c');
    return;
  }
  // Default 'battle': the cover — mid-fight on the plank bridge, warden to
  // act, move + range overlays up, damage preview against the brute.
  startMission(0);
  state.frozen = true;
  state.round = 3;
  place('Maren', 5, 3, 23); place('Tomas', 1, 6, 16);
  place('Ilya', 3, 5, 19); place('Sella', 1, 4, 20);
  place('Ghor', 6, 3, 21); place('Pell', 6, 5, 12); place('Voss', 8, 1, 19);
  place('Mother Brine', 7, 6, 15); place('Kit', 6, 1, 18);
  const maren = arrangeOrder('Maren', ['Kit', 'Tomas', 'Sella', 'Mother Brine']);
  const ghor = state.units.find((u) => u.name === 'Ghor');
  state.previewTargetId = ghor.id;
  state.hover = null;
  updatePreview();
  state.message = `Previewing Maren → Ghor. Click again or press Enter to strike, Esc to cancel.`;
  log('Tomas shoots from the signal hill: +1 range, +2 damage.', '#7fd08a');
  log('Kit slips into the saltpines — cover: -25% to be hit.', '#ffb59a');
  log('Sella mends Maren on the wardstone fort (+4 HP).', '#69d67c');
  log('Pell lunges at Ilya for 6. Ilya counterattacks for 5.', '#e9e2cf');
  floater(6, 5, '-6', '#ff9a7a', 22);
  floater(6, 1, 'MISS — pine cover', '#cfe3ee', 17);
  state.floaters.forEach((f) => { f.t = 0.28; });
  void maren;
}

// -------------------------------------------------------------------- loop

attachInput(canvas, state, {
  onHover: (tile) => {
    if (state.frozen) return;
    state.hover = tile;
    updatePreview();
  },
  onTile,
  onButton,
  onKey,
});

if (shot) setupShot(shot);
else startMission(0, 'title');

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  state.time += dt;
  if (!state.frozen) {
    for (const f of state.floaters) f.t += dt / 1.15;
    state.floaters = state.floaters.filter((f) => f.t < 1);
    for (const fx of state.effects) fx.t += dt / 0.55;
    state.effects = state.effects.filter((fx) => fx.t < 1);
    for (const u of state.units) {
      if (u.flash > 0) u.flash = Math.max(0, u.flash - dt * 3);
      if (!u.alive && u.fade > 0) u.fade = Math.max(0, u.fade - dt * 0.8);
    }
  }
  draw(ctx, state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

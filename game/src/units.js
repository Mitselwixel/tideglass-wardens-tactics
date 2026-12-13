// Unit construction from class data and the initiative (turn order) queue:
// every unit acts once per round, fastest first, so a skirmisher can strike
// before the warden answers and a pinned foe slides down next round's order.

import { CLASSES } from './config.js';

let nextId = 1;

export function makeUnit(classKey, name, x, y) {
  const c = CLASSES[classKey];
  return {
    id: nextId++,
    classKey, name, label: c.label, side: c.side,
    x, y, drawX: x, drawY: y,
    hp: c.hp, maxHp: c.hp, atk: c.atk, def: c.def, mov: c.mov,
    rngMin: c.rngMin, rngMax: c.rngMax, spd: c.spd,
    color: c.color, dark: c.dark, weapon: c.weapon, ability: c.ability,
    alive: true, shield: 0, cooldown: 0, slow: 0, flash: 0, fade: 1,
    actedThisRound: false,
  };
}

export function spawnMission(mission) {
  const units = [];
  for (const [cls, name, x, y] of mission.players) units.push(makeUnit(cls, name, x, y));
  for (const [cls, name, x, y] of mission.enemies) units.push(makeUnit(cls, name, x, y));
  return units;
}

// Initiative for a fresh round: speed plus a small deterministic tiebreak,
// minus any slow effect, which is then spent.
export function buildInitiative(units) {
  const living = units.filter((u) => u.alive);
  for (const u of living) u.actedThisRound = false;
  const order = [...living].sort((a, b) =>
    (b.spd - b.slow) - (a.spd - a.slow) || a.id - b.id);
  for (const u of living) u.slow = 0;
  return order.map((u) => u.id);
}

export function livingOf(units, side) {
  return units.filter((u) => u.alive && u.side === side);
}

export function isBoss(unit) {
  return unit.classKey === 'bellkeeper';
}

// Combat maths and resolution: the damage preview the player sees before
// committing, hit/crit rolls shaped by terrain cover and high ground,
// counterattacks, shields, healing and the miss reasons the log explains.

import { terrainAt, inRange, manhattan } from './world.js';
import { rollPercent } from './random.js';

// What an attack would do, shown before the player confirms it.
export function previewAttack(map, attacker, defender, opts = {}) {
  const defTerrain = terrainAt(map, defender.x, defender.y);
  const atkTerrain = terrainAt(map, attacker.x, attacker.y);
  const ranged = manhattan(attacker.x, attacker.y, defender.x, defender.y) > 1;
  const hillBonus = ranged ? (atkTerrain.dmgBonus || 0) : 0;
  const power = attacker.atk + hillBonus + (opts.powerBonus || 0);
  const damage = Math.max(1, power - defender.def - defTerrain.def);
  const hit = clamp(92 - defTerrain.evade + (opts.hitBonus || 0), 35, 99);
  const crit = clamp(10 + (ranged && atkTerrain.rangeBonus ? 8 : 0), 0, 40);
  let counter = null;
  if (!opts.noCounter && defender.alive && inRange(map, defender, attacker.x, attacker.y)) {
    const back = previewAttack(map, defender, attacker, { noCounter: true, powerBonus: -2 });
    counter = { damage: Math.max(1, Math.round(back.damage * 0.7)), hit: back.hit };
  }
  return {
    damage, hit, crit, counter,
    kills: damage >= defender.hp + defender.shield,
    coverNote: defTerrain.evade > 0
      ? `${defender.name} has cover: ${defTerrain.name.toLowerCase()} (-${defTerrain.evade}% hit, +${defTerrain.def} DEF)`
      : hillBonus > 0
        ? `High ground: ${attacker.name} shoots downhill (+${hillBonus} damage)`
        : 'Open ground: no cover either way.',
  };
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

// Apply damage through shield first; returns the HP actually lost.
export function applyDamage(unit, amount) {
  let left = amount;
  if (unit.shield > 0) {
    const absorbed = Math.min(unit.shield, left);
    unit.shield -= absorbed;
    left -= absorbed;
  }
  const lost = Math.min(unit.hp, left);
  unit.hp -= lost;
  if (unit.hp <= 0) { unit.hp = 0; unit.alive = false; }
  unit.flash = 1;
  return lost;
}

export function healUnit(unit, amount) {
  const gained = Math.min(unit.maxHp - unit.hp, amount);
  unit.hp += gained;
  return gained;
}

// Resolve one strike. Returns an event the caller animates and logs:
// { hit, crit, damage, killed, missReason }.
export function resolveStrike(map, rng, attacker, defender, opts = {}) {
  const preview = previewAttack(map, attacker, defender, opts);
  if (!rollPercent(rng, preview.hit)) {
    const defTerrain = terrainAt(map, defender.x, defender.y);
    return {
      hit: false, crit: false, damage: 0, killed: false, preview,
      missReason: defTerrain.evade > 0
        ? `the ${defTerrain.name.toLowerCase()} gives cover`
        : 'the blow glances off',
    };
  }
  const crit = rollPercent(rng, preview.crit);
  const raw = crit ? Math.round(preview.damage * 1.6) : preview.damage;
  const lost = applyDamage(defender, raw);
  return { hit: true, crit, damage: lost, killed: !defender.alive, preview, missReason: '' };
}

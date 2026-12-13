// Enemy decision-making. For every tile the unit can reach it scores every
// attack available from there — expected damage, a kill bonus, a preference
// for finishing wounded wardens, and a bonus for ending in cover — then
// takes the best. With no attack on offer it advances toward the weakest
// reachable warden and prefers groves and forts on the way.

import { reachableTiles, terrainAt, manhattan } from './world.js';
import { previewAttack } from './combat.js';
import { livingOf } from './units.js';

function rangeFrom(map, unit, x, y) {
  const bonus = unit.rngMax > 1 ? (terrainAt(map, x, y).rangeBonus || 0) : 0;
  return { min: unit.rngMin, max: unit.rngMax + bonus };
}

function coverScore(map, x, y) {
  const t = terrainAt(map, x, y);
  return t.evade * 0.12 + t.def * 1.6 + (t.heal ? 3 : 0);
}

export function planEnemyTurn(map, units, unit) {
  const foes = livingOf(units, 'player');
  if (!foes.length) return { path: [], action: { type: 'wait' } };

  // The Keeper tolls when wardens crowd it.
  if (unit.classKey === 'bellkeeper' && unit.cooldown <= 0) {
    const crowded = foes.filter((f) => manhattan(unit.x, unit.y, f.x, f.y) <= 2);
    if (crowded.length >= 2) return { path: [], action: { type: 'bell' } };
  }

  const spots = [{ x: unit.x, y: unit.y, path: [] }, ...reachableTiles(map, units, unit).values()];
  let best = null;
  for (const spot of spots) {
    const range = rangeFrom(map, unit, spot.x, spot.y);
    for (const foe of foes) {
      const d = manhattan(spot.x, spot.y, foe.x, foe.y);
      if (d < range.min || d > range.max) continue;
      const ghost = { ...unit, x: spot.x, y: spot.y };
      const preview = previewAttack(map, ghost, foe);
      const expected = preview.damage * preview.hit / 100;
      let score = expected * 2 + coverScore(map, spot.x, spot.y);
      if (preview.kills) score += 40;
      score += (1 - foe.hp / foe.maxHp) * 10; // finish the wounded
      if (foe.classKey === 'mender') score += 4; // silence the healer
      if (preview.counter) score -= preview.counter.damage * preview.counter.hit / 100;
      if (!best || score > best.score) best = { score, spot, foe };
    }
  }
  if (best) {
    const useAbility = unit.cooldown <= 0 && unit.classKey !== 'bellkeeper';
    return {
      path: best.spot.path,
      action: { type: useAbility ? 'ability' : 'attack', targetId: best.foe.id },
    };
  }

  // No shot: close on the weakest warden, favouring cover.
  const target = [...foes].sort((a, b) => a.hp - b.hp)[0];
  let bestSpot = spots[0], bestScore = -Infinity;
  for (const spot of spots) {
    const d = manhattan(spot.x, spot.y, target.x, target.y);
    const score = -d * 3 + coverScore(map, spot.x, spot.y);
    if (score > bestScore) { bestScore = score; bestSpot = spot; }
  }
  return { path: bestSpot.path, action: { type: 'wait' } };
}

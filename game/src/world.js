// The map: terrain lookup, movement reachability (Dijkstra over terrain
// costs, blocked by other units) and attack-range geometry.

import { BOARD, TERRAIN } from './config.js';

export const key = (x, y) => x + ',' + y;
export const inBoard = (x, y) => x >= 0 && y >= 0 && x < BOARD.cols && y < BOARD.rows;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

export function terrainAt(map, x, y) {
  return TERRAIN[map[y][x]] || TERRAIN['.'];
}

export function glyphAt(map, x, y) {
  return map[y][x];
}

export function unitAt(units, x, y) {
  return units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

// Every tile `unit` can end its move on, with the cheapest path to each.
// Enemies block passage entirely; allies can be passed through, not stacked on.
export function reachableTiles(map, units, unit) {
  const start = key(unit.x, unit.y);
  const dist = new Map([[start, 0]]);
  const parent = new Map();
  const queue = [[0, unit.x, unit.y]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [d, x, y] = queue.shift();
    if (d > dist.get(key(x, y))) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inBoard(nx, ny)) continue;
      const cost = terrainAt(map, nx, ny).cost;
      if (!Number.isFinite(cost)) continue;
      const occupant = unitAt(units, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const nd = d + cost;
      if (nd > unit.mov) continue;
      if (nd < (dist.get(key(nx, ny)) ?? Infinity)) {
        dist.set(key(nx, ny), nd);
        parent.set(key(nx, ny), key(x, y));
        queue.push([nd, nx, ny]);
      }
    }
  }
  const result = new Map();
  for (const [k, d] of dist) {
    if (k === start) continue;
    const [x, y] = k.split(',').map(Number);
    if (unitAt(units, x, y)) continue; // cannot end on an ally either
    const path = [];
    let cur = k;
    while (cur && cur !== start) {
      const [px, py] = cur.split(',').map(Number);
      path.unshift({ x: px, y: py });
      cur = parent.get(cur);
    }
    result.set(k, { x, y, cost: d, path });
  }
  return result;
}

// Effective attack range: ranged units on a signal hill reach one tile farther.
export function rangeOf(map, unit) {
  const bonus = unit.rngMax > 1 ? (terrainAt(map, unit.x, unit.y).rangeBonus || 0) : 0;
  return { min: unit.rngMin, max: unit.rngMax + bonus };
}

export function inRange(map, attacker, x, y) {
  const r = rangeOf(map, attacker);
  const d = manhattan(attacker.x, attacker.y, x, y);
  return d >= r.min && d <= r.max;
}

// All tiles inside the attacker's range band from where it stands
// (the red overlay), regardless of who is standing there.
export function rangeTiles(map, unit) {
  const tiles = [];
  for (let y = 0; y < BOARD.rows; y++) {
    for (let x = 0; x < BOARD.cols; x++) {
      if (inRange(map, unit, x, y)) tiles.push({ x, y });
    }
  }
  return tiles;
}

export function tilesInBand(cx, cy, min, max) {
  const tiles = [];
  for (let y = 0; y < BOARD.rows; y++) {
    for (let x = 0; x < BOARD.cols; x++) {
      const d = manhattan(cx, cy, x, y);
      if (d >= min && d <= max) tiles.push({ x, y });
    }
  }
  return tiles;
}

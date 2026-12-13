// All drawing: the board with its terrain art, range/move overlays that sit
// under the units so the grid stays readable, distinct silhouettes per class,
// the side panel (initiative order, unit card, damage preview, buttons, log)
// and the title / victory / defeat / help overlays.

import { BOARD, PANEL, VIEW, TERRAIN, CONTROLS } from './config.js';
import { glyphAt, terrainAt, unitAt, key, rangeTiles } from './world.js';
import { hash2 } from './random.js';
import { isMuted } from './audio.js';

const INK = '#e9e2cf';
const DIM = '#9db4bd';
const BRASS = '#e8b64c';
const PANEL_BG = '#102634';
const CARD_BG = '#16303f';

export const tileCenter = (x, y) => ({
  px: BOARD.x + x * BOARD.tile + BOARD.tile / 2,
  py: BOARD.y + y * BOARD.tile + BOARD.tile / 2,
});

export function panelButtons(state) {
  const u = state.units.find((v) => v.id === state.activeId);
  const playerTurn = state.screen === 'battle' && u && u.side === 'player' && !state.animating && !state.frozen;
  const y = 406, h = 46, gap = 8, x0 = PANEL.x + 16, w = (PANEL.w - 32 - gap * 2) / 3;
  return [
    { id: 'attack', x: x0, y, w, h, label: '⚔ Attack [1]', enabled: !!playerTurn, armed: !state.abilityArmed },
    { id: 'ability', x: x0 + w + gap, y, w, h,
      label: u ? `✦ ${u.ability.name} [2]` : '✦ Ability [2]',
      sub: u && u.cooldown > 0 ? `ready in ${u.cooldown}` : '',
      enabled: !!playerTurn && u.cooldown <= 0, armed: state.abilityArmed },
    { id: 'wait', x: x0 + (w + gap) * 2, y, w, h, label: 'End Turn [E]', enabled: !!playerTurn },
  ];
}

export function overlayButtons(state) {
  if (state.screen === 'title') {
    return [{ id: 'start', x: 440, y: 520, w: 400, h: 58, label: '▶  Begin Mission 1', enabled: true }];
  }
  if (state.screen === 'victory') {
    const last = state.missionIndex >= 2;
    return [{ id: last ? 'restartAll' : 'next', x: 440, y: 500, w: 400, h: 58,
              label: last ? '↻  Play Again from Mission 1' : '▶  Next Mission', enabled: true }];
  }
  if (state.screen === 'defeat') {
    return [{ id: 'retry', x: 440, y: 500, w: 400, h: 58, label: '↻  Retry Mission', enabled: true }];
  }
  return [];
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function text(ctx, str, x, y, size, color = INK, align = 'left', weight = '') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px Georgia, serif`.trim();
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

export function draw(ctx, state) {
  const bg = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  bg.addColorStop(0, '#0d2233');
  bg.addColorStop(1, '#08131c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  drawHeader(ctx, state);
  drawBoard(ctx, state);
  drawPanel(ctx, state);
  drawFooter(ctx, state);
  if (state.screen === 'title') drawTitle(ctx, state);
  if (state.screen === 'victory') drawEndScreen(ctx, state, true);
  if (state.screen === 'defeat') drawEndScreen(ctx, state, false);
  if (state.help) drawHelp(ctx);
}

function drawHeader(ctx, state) {
  ctx.fillStyle = '#0a1a28';
  ctx.fillRect(0, 0, VIEW.w, 56);
  ctx.fillStyle = BRASS;
  ctx.fillRect(0, 56, VIEW.w, 2);
  text(ctx, '⚓ TIDEGLASS WARDENS', 24, 37, 24, BRASS, 'left', 'bold');
  text(ctx, state.mission.title, 430, 37, 19, INK, 'left', 'bold');
  const foes = state.units.filter((u) => u.alive && u.side === 'enemy').length;
  const wardens = state.units.filter((u) => u.alive && u.side === 'player').length;
  text(ctx, `Round ${state.round}   ·   Wardens ${wardens}   ·   Foes left ${foes}`, 1256, 37, 17, DIM, 'right');
}

function drawBoard(ctx, state) {
  const { tile } = BOARD;
  for (let y = 0; y < BOARD.rows; y++) {
    for (let x = 0; x < BOARD.cols; x++) {
      drawTile(ctx, state, x, y);
    }
  }
  drawOverlays(ctx, state);
  const sorted = [...state.units].sort((a, b) => a.drawY - b.drawY);
  for (const u of sorted) if (u.alive || u.fade > 0) drawUnit(ctx, state, u);
  drawEffects(ctx, state);
  ctx.strokeStyle = 'rgba(232,182,76,.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(BOARD.x, BOARD.y, BOARD.cols * tile, BOARD.rows * tile);
}

function drawTile(ctx, state, x, y) {
  const { tile } = BOARD;
  const px = BOARD.x + x * tile, py = BOARD.y + y * tile;
  const glyph = glyphAt(state.map, x, y);
  const checker = (x + y) % 2 === 0;
  const base = {
    '.': checker ? '#3d6b4f' : '#38634a',
    'F': checker ? '#2c5741' : '#28503c',
    'H': checker ? '#7a7a52' : '#71714c',
    '~': checker ? '#1d5a78' : '#1a526e',
    '=': '#1d5a78',
    '#': '#4a4f5c',
    '+': checker ? '#5c6b57' : '#55634f',
  }[glyph];
  ctx.fillStyle = base;
  ctx.fillRect(px, py, tile, tile);
  // deterministic speckle so tiles feel textured, not flat
  ctx.fillStyle = 'rgba(255,255,255,.06)';
  for (let i = 0; i < 5; i++) {
    const sx = px + 6 + hash2(x, y, i) * (tile - 12);
    const sy = py + 6 + hash2(y, x, i + 9) * (tile - 12);
    ctx.fillRect(sx, sy, 3, 2);
  }
  const cx = px + tile / 2, cy = py + tile / 2;
  if (glyph === 'F') {
    pine(ctx, cx - 18, cy + 16, 30); pine(ctx, cx + 16, cy + 18, 36); pine(ctx, cx, cy + 8, 42);
  } else if (glyph === 'H') {
    ctx.strokeStyle = 'rgba(240,230,190,.5)';
    ctx.lineWidth = 2;
    for (const r of [26, 18, 10]) {
      ctx.beginPath(); ctx.ellipse(cx, cy + 8, r, r * 0.55, 0, Math.PI, 0); ctx.stroke();
    }
    ctx.fillStyle = '#d8c98a';
    ctx.beginPath(); ctx.moveTo(cx, cy - 22); ctx.lineTo(cx + 12, cy - 16); ctx.lineTo(cx, cy - 10); ctx.fill();
    ctx.strokeStyle = '#5a4a22'; ctx.beginPath(); ctx.moveTo(cx, cy - 24); ctx.lineTo(cx, cy - 4); ctx.stroke();
  } else if (glyph === '~' || glyph === '=') {
    ctx.strokeStyle = 'rgba(180,230,250,.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 16 + i * 22 + Math.sin(state.time * 1.6 + x + i) * 2;
      ctx.beginPath();
      for (let s = 0; s <= 4; s++) ctx.lineTo(px + 8 + s * 15, wy + (s % 2 ? -3 : 3));
      ctx.stroke();
    }
    if (glyph === '=') {
      ctx.fillStyle = '#8a6844';
      ctx.fillRect(px + 4, py + 14, tile - 8, tile - 28);
      ctx.strokeStyle = '#5f452a'; ctx.lineWidth = 2;
      for (let i = 1; i < 5; i++) {
        ctx.beginPath(); ctx.moveTo(px + 4 + i * (tile - 8) / 5, py + 14);
        ctx.lineTo(px + 4 + i * (tile - 8) / 5, py + tile - 14); ctx.stroke();
      }
      ctx.strokeRect(px + 4, py + 14, tile - 8, tile - 28);
    }
  } else if (glyph === '#') {
    ctx.fillStyle = '#596070';
    ctx.fillRect(px + 3, py + 10, tile - 6, tile - 16);
    ctx.fillStyle = '#6b7285';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 6 + i * 18, py + 2, 12, 12);
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.5;
    for (let r = 0; r < 3; r++) {
      ctx.beginPath(); ctx.moveTo(px + 3, py + 26 + r * 16); ctx.lineTo(px + tile - 3, py + 26 + r * 16); ctx.stroke();
    }
  } else if (glyph === '+') {
    ctx.fillStyle = '#8d97a3';
    rr(ctx, px + 8, py + 12, tile - 16, tile - 22, 5); ctx.fill();
    ctx.strokeStyle = '#5d6773'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#7fd8e8';
    ctx.beginPath();
    ctx.moveTo(cx, py + 12); ctx.lineTo(cx + 8, cy); ctx.lineTo(cx, py + tile - 14); ctx.lineTo(cx - 8, cy);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(127,216,232,.35)';
    ctx.beginPath(); ctx.arc(cx, cy, 20 + Math.sin(state.time * 2.4) * 2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(6,20,28,.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1);
  if (y === 0) text(ctx, 'ABCDEFGHIJ'[x], px + tile - 12, py + 14, 10, 'rgba(233,226,207,.55)');
  if (x === 0) text(ctx, String(y + 1), px + 4, py + tile - 5, 10, 'rgba(233,226,207,.55)');
}

function pine(ctx, cx, baseY, h) {
  ctx.fillStyle = '#4a3520';
  ctx.fillRect(cx - 2, baseY - 6, 4, 7);
  ctx.fillStyle = '#1e4630';
  for (let i = 0; i < 3; i++) {
    const w = h * (0.52 - i * 0.13), yy = baseY - 4 - i * h * 0.3;
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, yy); ctx.lineTo(cx + w / 2, yy); ctx.lineTo(cx, yy - h * 0.42);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(160,220,180,.25)';
  ctx.beginPath(); ctx.moveTo(cx, baseY - h - 2); ctx.lineTo(cx + 5, baseY - h * 0.55); ctx.lineTo(cx, baseY - h * 0.55);
  ctx.closePath(); ctx.fill();
}

function drawOverlays(ctx, state) {
  const { tile } = BOARD;
  const active = state.units.find((u) => u.id === state.activeId);
  const playerTurn = state.screen === 'battle' && active && active.side === 'player' && !state.animating;
  if (playerTurn) {
    // attack range band (red, translucent so terrain stays readable)
    for (const t of rangeTiles(state.map, active)) {
      const px = BOARD.x + t.x * tile, py = BOARD.y + t.y * tile;
      ctx.fillStyle = 'rgba(224,79,90,.20)';
      ctx.fillRect(px + 2, py + 2, tile - 4, tile - 4);
      ctx.strokeStyle = 'rgba(224,79,90,.5)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px + 2.5, py + 2.5, tile - 5, tile - 5);
    }
    // movement reach (blue)
    if (!state.moved) {
      for (const t of state.reachable.values()) {
        const px = BOARD.x + t.x * tile, py = BOARD.y + t.y * tile;
        ctx.fillStyle = 'rgba(84,168,255,.34)';
        ctx.fillRect(px + 2, py + 2, tile - 4, tile - 4);
        ctx.fillStyle = 'rgba(210,235,255,.9)';
        ctx.beginPath(); ctx.arc(px + tile / 2, py + tile / 2, 4, 0, Math.PI * 2); ctx.fill();
      }
      // path preview to the hovered / cursor tile
      const focus = state.hover || state.cursor;
      const dest = focus && state.reachable.get(key(focus.x, focus.y));
      if (dest) {
        ctx.strokeStyle = '#ffe9a8';
        ctx.lineWidth = 4;
        ctx.setLineDash([2, 7]);
        ctx.lineCap = 'round';
        ctx.beginPath();
        const s = tileCenter(active.x, active.y);
        ctx.moveTo(s.px, s.py);
        for (const step of dest.path) { const c = tileCenter(step.x, step.y); ctx.lineTo(c.px, c.py); }
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    // ability targeting footprint
    if (state.abilityArmed && active.classKey === 'tidecaller') {
      const focus = state.hover || state.cursor;
      if (focus) {
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const x = focus.x + dx, y = focus.y + dy;
          if (x < 0 || y < 0 || x >= BOARD.cols || y >= BOARD.rows) continue;
          ctx.fillStyle = 'rgba(94,200,216,.55)';
          ctx.fillRect(BOARD.x + x * tile + 2, BOARD.y + y * tile + 2, tile - 4, tile - 4);
          ctx.strokeStyle = 'rgba(155,234,255,.9)'; ctx.lineWidth = 2;
          ctx.strokeRect(BOARD.x + x * tile + 2.5, BOARD.y + y * tile + 2.5, tile - 5, tile - 5);
        }
      }
    }
    // foes that can be struck right now get a targeting reticle
    for (const u of state.units) {
      if (!u.alive || u.side !== 'enemy') continue;
      const d = Math.abs(u.x - active.x) + Math.abs(u.y - active.y);
      const band = rangeTiles(state.map, active).some((t) => t.x === u.x && t.y === u.y);
      if (!band || d === 0) continue;
      const { px, py } = tileCenter(u.x, u.y);
      ctx.strokeStyle = state.previewTargetId === u.id ? '#ffe9a8' : '#ff7a6a';
      ctx.lineWidth = state.previewTargetId === u.id ? 3.5 : 2.5;
      const r = 27 + Math.sin(state.time * 4) * 2;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        ctx.beginPath();
        ctx.moveTo(px + sx * r, py + sy * r - sy * 11);
        ctx.lineTo(px + sx * r, py + sy * r);
        ctx.lineTo(px + sx * r - sx * 11, py + sy * r);
        ctx.stroke();
      }
    }
  }
  // hover + keyboard cursor
  if (state.hover && state.screen === 'battle') {
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = 2;
    ctx.strokeRect(BOARD.x + state.hover.x * tile + 1, BOARD.y + state.hover.y * tile + 1, tile - 2, tile - 2);
  }
  if (state.cursorVisible && state.screen === 'battle') {
    ctx.strokeStyle = BRASS;
    ctx.lineWidth = 3;
    ctx.strokeRect(BOARD.x + state.cursor.x * tile + 3, BOARD.y + state.cursor.y * tile + 3, tile - 6, tile - 6);
  }
}

function drawUnit(ctx, state, u) {
  const { px, py } = tileCenter(u.drawX, u.drawY);
  const isActive = u.id === state.activeId && state.screen === 'battle';
  const bob = isActive ? Math.sin(state.time * 5) * 2 : 0;
  ctx.save();
  ctx.globalAlpha = u.fade * (u.actedThisRound && !isActive && u.alive ? 0.82 : 1);
  // side base ring
  ctx.fillStyle = u.side === 'player' ? 'rgba(84,200,255,.85)' : 'rgba(255,96,80,.9)';
  ctx.beginPath(); ctx.ellipse(px, py + 27, 24, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(8,19,28,.55)';
  ctx.beginPath(); ctx.ellipse(px, py + 26, 19, 6, 0, 0, Math.PI * 2); ctx.fill();
  if (isActive) {
    ctx.strokeStyle = BRASS;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(px, py + 27, 29 + Math.sin(state.time * 5) * 2, 10, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = BRASS;
    ctx.beginPath();
    ctx.moveTo(px - 8, py - 52 + bob); ctx.lineTo(px + 8, py - 52 + bob); ctx.lineTo(px, py - 42 + bob);
    ctx.closePath(); ctx.fill();
  }
  drawFigure(ctx, u, px, py + bob);
  if (u.flash > 0) {
    ctx.globalAlpha = u.flash * 0.75;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(px, py, 27, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = u.fade;
  }
  if (u.alive) {
    // HP bar + numbers
    const w = 48, frac = Math.max(0, u.hp / u.maxHp);
    ctx.fillStyle = 'rgba(8,19,28,.8)';
    rr(ctx, px - w / 2 - 1, py - 40, w + 2, 9, 3); ctx.fill();
    ctx.fillStyle = frac > 0.5 ? '#69d67c' : frac > 0.25 ? '#e8b64c' : '#e04f5a';
    if (frac > 0) { rr(ctx, px - w / 2, py - 39, w * frac, 7, 3); ctx.fill(); }
    if (u.shield > 0) {
      ctx.fillStyle = '#aee6ff';
      rr(ctx, px - w / 2, py - 39, Math.min(w, u.shield * 3), 3, 2); ctx.fill();
    }
    text(ctx, `${u.hp}`, px + w / 2 + 4, py - 32, 11, INK, 'left', 'bold');
    text(ctx, u.name, px, py + 40, 11, u.side === 'player' ? '#cfeaff' : '#ffd2c9', 'center', 'bold');
  }
  ctx.restore();
}

// Distinct silhouettes per class: shield wall, hood + bow, tall hat + staff,
// lantern, horned brute, slim daggers, mask, sling, and the bell itself.
function drawFigure(ctx, u, cx, cy) {
  const s = u.classKey === 'bellkeeper' ? 1.28 : u.classKey === 'brute' ? 1.14 : 1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale((u.side === 'player' ? 1 : -1) * s, s);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(10,16,22,.65)';
  const robe = (wTop, wBot, h, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-wTop, -12); ctx.lineTo(wTop, -12); ctx.lineTo(wBot, 24); ctx.lineTo(-wBot, 24);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  };
  const head = (skin = '#e8c39a', r = 8) => {
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(0, -19, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  };
  switch (u.classKey) {
    case 'warden': {
      robe(11, 15, 36, u.color);
      ctx.fillStyle = u.dark; ctx.fillRect(-13, 2, 26, 5);
      head();
      ctx.fillStyle = '#c9d4dc'; // helm + plume
      ctx.beginPath(); ctx.arc(0, -21, 9, Math.PI, 0); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e04f5a'; ctx.fillRect(-2, -36, 5, 10);
      ctx.fillStyle = '#7d8b96'; // tower shield
      rr(ctx, 8, -14, 15, 34, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = BRASS;
      ctx.beginPath(); ctx.arc(15.5, 0, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#dfe9ef'; ctx.lineWidth = 3.5; // blade
      ctx.beginPath(); ctx.moveTo(-11, -4); ctx.lineTo(-24, -24); ctx.stroke();
      break;
    }
    case 'longbow': {
      robe(9, 13, 36, u.color);
      head();
      ctx.fillStyle = u.dark; // hood
      ctx.beginPath(); ctx.moveTo(-10, -14); ctx.quadraticCurveTo(0, -36, 11, -15);
      ctx.quadraticCurveTo(0, -24, -10, -14); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#6e4f2a'; ctx.lineWidth = 3.5; // bow
      ctx.beginPath(); ctx.arc(14, -2, 19, -1.25, 1.25); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,240,220,.9)'; ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(14 + 19 * Math.cos(-1.25), -2 + 19 * Math.sin(-1.25));
      ctx.lineTo(14 + 19 * Math.cos(1.25), -2 + 19 * Math.sin(1.25)); ctx.stroke();
      ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 2; // nocked arrow
      ctx.beginPath(); ctx.moveTo(-6, -4); ctx.lineTo(26, -4); ctx.stroke();
      break;
    }
    case 'tidecaller': {
      robe(8, 16, 36, u.color);
      head('#d9b48c');
      ctx.fillStyle = u.dark; // tall storm hat
      ctx.beginPath(); ctx.moveTo(-11, -24); ctx.lineTo(13, -24); ctx.lineTo(2, -48);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#5f452a'; ctx.lineWidth = 3; // staff
      ctx.beginPath(); ctx.moveTo(15, 22); ctx.lineTo(19, -26); ctx.stroke();
      ctx.fillStyle = '#9beaff';
      ctx.beginPath(); ctx.arc(19, -30, 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(155,234,255,.35)';
      ctx.beginPath(); ctx.arc(19, -30, 11, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'mender': {
      robe(10, 15, 36, u.color);
      head();
      ctx.fillStyle = '#6e5136'; // hair bun
      ctx.beginPath(); ctx.arc(-4, -28, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = u.dark; ctx.fillRect(-11, -6, 22, 4); // sash
      ctx.strokeStyle = '#5f452a'; ctx.lineWidth = 2.5; // lantern pole
      ctx.beginPath(); ctx.moveTo(12, 10); ctx.lineTo(20, -16); ctx.stroke();
      ctx.fillStyle = '#ffd97a';
      rr(ctx, 14, -16, 13, 16, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,217,122,.4)';
      ctx.beginPath(); ctx.arc(20, -8, 15, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'brute': {
      robe(16, 19, 36, u.color);
      head('#c98f6a', 9);
      ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 4; // horns
      ctx.beginPath(); ctx.arc(-10, -26, 7, 2.6, 4.4); ctx.stroke();
      ctx.beginPath(); ctx.arc(10, -26, 7, -1.3, 0.5); ctx.stroke();
      ctx.fillStyle = u.dark; ctx.fillRect(-17, 0, 34, 7); // belt
      ctx.strokeStyle = '#4a4f5c'; ctx.lineWidth = 5; // anchor maul
      ctx.beginPath(); ctx.moveTo(14, 14); ctx.lineTo(26, -18); ctx.stroke();
      ctx.strokeStyle = '#7d8b96'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(26, -20, 9, 0.4, 2.8); ctx.stroke();
      break;
    }
    case 'skirmisher': {
      robe(8, 11, 36, u.color);
      head('#d9a878');
      ctx.fillStyle = u.dark; // swept cloak + mask band
      ctx.beginPath(); ctx.moveTo(-8, -14); ctx.lineTo(-24, 22); ctx.lineTo(-6, 22); ctx.closePath(); ctx.fill();
      ctx.fillRect(-8, -23, 16, 5);
      ctx.strokeStyle = '#dfe9ef'; ctx.lineWidth = 3; // twin daggers
      ctx.beginPath(); ctx.moveTo(9, -2); ctx.lineTo(22, -14); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(9, 8); ctx.lineTo(23, 4); ctx.stroke();
      break;
    }
    case 'hexer': {
      robe(9, 16, 36, u.color);
      ctx.fillStyle = '#efe6d8'; // drowned mask
      ctx.beginPath(); ctx.ellipse(0, -19, 7.5, 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#241a30';
      ctx.beginPath(); ctx.arc(-3, -21, 1.8, 0, Math.PI * 2); ctx.arc(3, -21, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(-3, -13, 6, 2);
      ctx.strokeStyle = '#3c2a52'; ctx.lineWidth = 3; // crooked staff
      ctx.beginPath(); ctx.moveTo(15, 22); ctx.quadraticCurveTo(10, -6, 18, -28); ctx.stroke();
      ctx.fillStyle = '#c9a6ff';
      ctx.beginPath(); ctx.arc(18, -31, 5, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'slinger': {
      robe(10, 14, 36, u.color);
      head('#c98f6a');
      ctx.fillStyle = u.dark; ctx.fillRect(-9, -28, 18, 6); // headband
      ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 2.5; // whirling sling
      ctx.beginPath(); ctx.arc(12, -30, 11, -0.4, 2.4); ctx.stroke();
      ctx.fillStyle = '#596070';
      ctx.beginPath(); ctx.arc(12 + 11 * Math.cos(2.4), -30 + 11 * Math.sin(2.4), 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = u.dark; // shot pouch
      rr(ctx, -16, 4, 10, 12, 3); ctx.fill(); ctx.stroke();
      break;
    }
    case 'bellkeeper': {
      // the bell is the body: flared bronze skirt, crown of spikes
      ctx.fillStyle = u.color;
      ctx.beginPath();
      ctx.moveTo(-9, -16); ctx.quadraticCurveTo(-20, 8, -22, 24);
      ctx.lineTo(22, 24); ctx.quadraticCurveTo(20, 8, 9, -16);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = u.dark;
      ctx.fillRect(-22, 18, 44, 6);
      ctx.beginPath(); ctx.arc(0, 27, 5, 0, Math.PI * 2); ctx.fill(); // clapper
      head('#d8c9b8', 8.5);
      ctx.fillStyle = BRASS; // spiked crown
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 6 - 3, -26); ctx.lineTo(i * 6 + 3, -26); ctx.lineTo(i * 6, -38 - (2 - Math.abs(i)) * 3);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,220,150,.85)';
      ctx.beginPath(); ctx.arc(0, 2, 6, 0, Math.PI * 2); ctx.fill();
      break;
    }
    default: robe(10, 14, 36, u.color); head();
  }
  ctx.restore();
}

function drawEffects(ctx, state) {
  for (const fx of state.effects) {
    const { px, py } = tileCenter(fx.x, fx.y);
    const t = fx.t;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - t);
    if (fx.kind === 'ring') {
      ctx.strokeStyle = fx.color;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(px, py + 10, 12 + t * 34, 6 + t * 15, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (fx.kind === 'slash') {
      ctx.strokeStyle = fx.color;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(px, py, 26, -2.2 + t * 2.4, -1.2 + t * 2.4);
      ctx.stroke();
    } else if (fx.kind === 'burst') {
      ctx.fillStyle = fx.color;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + fx.seed;
        const r = 8 + t * 36;
        ctx.beginPath();
        ctx.arc(px + Math.cos(a) * r, py + Math.sin(a) * r * 0.8 - t * 10, 3.5 - t * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  for (const f of state.floaters) {
    const { px, py } = tileCenter(f.x, f.y);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - f.t * f.t);
    text(ctx, f.text, px, py - 46 - f.t * 34, f.size || 21, f.color, 'center', 'bold');
    ctx.restore();
  }
}

function drawPanel(ctx, state) {
  const x = PANEL.x;
  ctx.fillStyle = PANEL_BG;
  ctx.fillRect(x, 58, PANEL.w, VIEW.h - 58);
  ctx.fillStyle = 'rgba(232,182,76,.5)';
  ctx.fillRect(x, 58, 2, VIEW.h - 58);
  drawInitiative(ctx, state);
  drawUnitCard(ctx, state);
  drawPreviewBox(ctx, state);
  for (const b of panelButtons(state)) drawButton(ctx, b);
  drawLog(ctx, state);
  text(ctx, 'Blue = move · Red = attack range · click foe = preview, click again = strike', x + 16, 640, 12.5, DIM);
  text(ctx, `Arrows/WASD cursor · Enter confirm · Tab inspect · H help · M ${isMuted() ? 'unmute' : 'mute'} · R restart`, x + 16, 660, 12.5, DIM);
}

function drawInitiative(ctx, state) {
  const x = PANEL.x + 16;
  text(ctx, 'TURN ORDER', x, 84, 13, BRASS, 'left', 'bold');
  text(ctx, `round ${state.round} — fastest acts first`, x + 108, 84, 12.5, DIM);
  const chipW = 34, gap = 3.4, y = 92, h = 44;
  state.order.forEach((id, i) => {
    const u = state.units.find((v) => v.id === id);
    if (!u) return;
    const cx = x + i * (chipW + gap);
    const isActive = id === state.activeId && state.screen === 'battle';
    ctx.fillStyle = !u.alive ? '#22303a' : isActive ? '#5a4718' : u.actedThisRound ? '#1a2c38' : CARD_BG;
    rr(ctx, cx, y, chipW, h, 6); ctx.fill();
    ctx.strokeStyle = isActive ? BRASS : u.side === 'player' ? 'rgba(84,200,255,.7)' : 'rgba(255,96,80,.7)';
    ctx.lineWidth = isActive ? 2.5 : 1.5;
    rr(ctx, cx, y, chipW, h, 6); ctx.stroke();
    ctx.save();
    ctx.globalAlpha = u.alive ? 1 : 0.35;
    ctx.fillStyle = u.color;
    ctx.beginPath(); ctx.arc(cx + chipW / 2, y + 15, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#10202c';
    text(ctx, u.label[0], cx + chipW / 2, y + 20, 12, '#10202c', 'center', 'bold');
    text(ctx, u.name.slice(0, 5), cx + chipW / 2, y + 33, 9.5, INK, 'center');
    const frac = Math.max(0, u.hp / u.maxHp);
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    ctx.fillRect(cx + 4, y + h - 6, chipW - 8, 3);
    ctx.fillStyle = frac > 0.4 ? '#69d67c' : '#e04f5a';
    ctx.fillRect(cx + 4, y + h - 6, (chipW - 8) * frac, 3);
    ctx.restore();
    if (!u.alive) text(ctx, '✕', cx + chipW / 2, y + 22, 16, '#e04f5a', 'center', 'bold');
  });
}

function focusedUnit(state) {
  if (state.hover) {
    const u = unitAt(state.units, state.hover.x, state.hover.y);
    if (u) return u;
  }
  if (state.inspectId) {
    const u = state.units.find((v) => v.id === state.inspectId && v.alive);
    if (u) return u;
  }
  return state.units.find((v) => v.id === state.activeId) || state.units[0];
}

function drawUnitCard(ctx, state) {
  const x = PANEL.x + 16, y = 148, w = PANEL.w - 32, h = 138;
  const u = focusedUnit(state);
  ctx.fillStyle = CARD_BG;
  rr(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = u.side === 'player' ? 'rgba(84,200,255,.6)' : 'rgba(255,96,80,.6)';
  ctx.lineWidth = 1.5;
  rr(ctx, x, y, w, h, 10); ctx.stroke();
  // portrait medallion with the class silhouette
  ctx.fillStyle = '#0d2233';
  ctx.beginPath(); ctx.arc(x + 52, y + 58, 42, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = u.color; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(x + 52, y + 58, 40, 0, Math.PI * 2); ctx.clip();
  drawFigure(ctx, u, x + 52, y + 66);
  ctx.restore();
  text(ctx, u.name, x + 108, y + 34, 21, INK, 'left', 'bold');
  text(ctx, `${u.label} · ${u.side === 'player' ? 'Warden' : 'Enemy'} · ${u.weapon}`, x + 108, y + 56, 13.5, DIM);
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = 'rgba(255,255,255,.14)';
  rr(ctx, x + 108, y + 66, 200, 12, 5); ctx.fill();
  ctx.fillStyle = frac > 0.5 ? '#69d67c' : frac > 0.25 ? BRASS : '#e04f5a';
  if (frac > 0) { rr(ctx, x + 108, y + 66, 200 * frac, 12, 5); ctx.fill(); }
  text(ctx, `HP ${u.hp}/${u.maxHp}${u.shield ? `  +${u.shield} shield` : ''}`, x + 316, y + 77, 14, INK, 'left', 'bold');
  const terr = terrainAt(state.map, u.x, u.y);
  const stats = [
    ['ATK', u.atk], ['DEF', u.def + terr.def], ['MOV', u.mov],
    ['RNG', u.rngMin === u.rngMax ? u.rngMax : `${u.rngMin}-${u.rngMax}`], ['SPD', u.spd],
  ];
  stats.forEach(([label, value], i) => {
    const sx = x + 108 + i * 62;
    text(ctx, label, sx, y + 96, 11, DIM, 'left', 'bold');
    text(ctx, String(value), sx, y + 112, 19, INK, 'left', 'bold');
  });
  text(ctx, `✦ ${u.ability.name}${u.cooldown > 0 ? ` (ready in ${u.cooldown})` : ''} — ${u.ability.hint}`,
    x + 16, y + h - 7, 12.5, '#aee6ff');
  text(ctx, `on ${terr.name.toLowerCase()}`, x + w - 14, y + 34, 12.5, DIM, 'right');
}

function drawPreviewBox(ctx, state) {
  const x = PANEL.x + 16, y = 294, w = PANEL.w - 32, h = 104;
  ctx.fillStyle = '#0d2233';
  rr(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(232,182,76,.45)';
  ctx.lineWidth = 1.5;
  rr(ctx, x, y, w, h, 10); ctx.stroke();
  const p = state.preview;
  if (p && state.screen === 'battle') {
    text(ctx, `⚔ ${p.attackerName} → ${p.defenderName}`, x + 16, y + 28, 17, BRASS, 'left', 'bold');
    text(ctx, p.kills ? 'LETHAL' : '', x + w - 16, y + 28, 15, '#ff7a6a', 'right', 'bold');
    const cells = [
      ['DAMAGE', String(p.damage)], ['HIT', p.hit + '%'], ['CRIT', p.crit + '%'],
      ['COUNTER', p.counter ? `${p.counter.damage} @ ${p.counter.hit}%` : 'none'],
    ];
    cells.forEach(([label, value], i) => {
      const cx = x + 16 + i * 104;
      text(ctx, label, cx, y + 52, 11, DIM, 'left', 'bold');
      text(ctx, value, cx, y + 78, 21, i === 3 && p.counter ? '#ffb59a' : INK, 'left', 'bold');
    });
    text(ctx, p.coverNote, x + 16, y + h - 7, 12.5, '#aee6ff');
    return;
  }
  const focus = state.hover || state.cursor;
  const terr = focus ? terrainAt(state.map, focus.x, focus.y) : null;
  text(ctx, state.abilityArmed ? '✦ Choose the ability target' : 'Objective — rout every foe on the map', x + 16, y + 28, 16, BRASS, 'left', 'bold');
  wrapText(ctx, state.mission.brief, x + 16, y + 52, w - 32, 15, INK, 2);
  if (terr && focus) {
    text(ctx, `${'ABCDEFGHIJ'[focus.x]}${focus.y + 1} · ${terr.name}: ${terr.blurb}`, x + 16, y + h - 7, 12.5, '#aee6ff');
  }
}

function wrapText(ctx, str, x, y, maxW, size, color, maxLines) {
  ctx.font = `${size}px Georgia, serif`;
  const words = str.split(' ');
  let line = '', lines = 0;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) {
      text(ctx, line.trim(), x, y + lines * (size + 4), size, color);
      lines++; line = '';
      if (lines >= maxLines) return;
    }
    line += word + ' ';
  }
  if (line && lines < maxLines) text(ctx, line.trim(), x, y + lines * (size + 4), size, color);
}

function drawButton(ctx, b) {
  ctx.save();
  ctx.globalAlpha = b.enabled ? 1 : 0.45;
  ctx.fillStyle = b.armed && b.enabled ? '#5a4718' : '#1b3a4d';
  rr(ctx, b.x, b.y, b.w, b.h, 9); ctx.fill();
  ctx.strokeStyle = b.armed && b.enabled ? BRASS : 'rgba(157,180,189,.7)';
  ctx.lineWidth = b.armed && b.enabled ? 2.5 : 1.5;
  rr(ctx, b.x, b.y, b.w, b.h, 9); ctx.stroke();
  text(ctx, b.label, b.x + b.w / 2, b.y + (b.sub ? 24 : 30), b.w > 200 ? 21 : 15.5, INK, 'center', 'bold');
  if (b.sub) text(ctx, b.sub, b.x + b.w / 2, b.y + 40, 11.5, DIM, 'center');
  ctx.restore();
}

function drawLog(ctx, state) {
  const x = PANEL.x + 16, y = 462, w = PANEL.w - 32, h = 160;
  ctx.fillStyle = 'rgba(13,34,51,.75)';
  rr(ctx, x, y, w, h, 10); ctx.fill();
  text(ctx, 'COMBAT LOG', x + 14, y + 24, 12, BRASS, 'left', 'bold');
  const lines = state.log.slice(-7);
  lines.forEach((line, i) => {
    text(ctx, line.text, x + 14, y + 48 + i * 16.5, 13, line.color || INK);
  });
}

function drawFooter(ctx, state) {
  const active = state.units.find((u) => u.id === state.activeId);
  let msg = state.message;
  if (!msg && state.screen === 'battle' && active) {
    msg = active.side === 'player'
      ? `${active.name}'s turn — ${state.moved ? 'moved; now strike, use an ability, or end turn' : 'move on blue, strike a foe in the red band, or end turn'}`
      : `${active.name} (enemy) is acting…`;
  }
  text(ctx, msg || '', 24, 700, 16, '#ffe9a8', 'left', 'bold');
}

function dim(ctx, alpha = 0.62) {
  ctx.fillStyle = `rgba(5,13,20,${alpha})`;
  ctx.fillRect(0, 58, BOARD.x + BOARD.cols * BOARD.tile, VIEW.h - 58);
}

function drawTitle(ctx, state) {
  dim(ctx, 0.55);
  const cx = 404;
  text(ctx, 'TIDEGLASS', cx, 190, 72, BRASS, 'center', 'bold');
  text(ctx, 'WARDENS', cx, 262, 72, INK, 'center', 'bold');
  text(ctx, 'Turn-based tactics on a drowning shore', cx, 302, 21, '#aee6ff', 'center');
  const lines = [
    'Four wardens hold the beacon against the wreckers and the Drowned Bell.',
    'Fastest unit acts first. Pines give cover, hills extend your bow,',
    'the fort mends wounds — and every strike previews its damage,',
    'hit chance, crit and counter before you commit.',
  ];
  lines.forEach((l, i) => text(ctx, l, cx, 348 + i * 26, 17, INK, 'center'));
  text(ctx, '3 missions · 4 classes · abilities with cooldowns · terrain that changes the plan', cx, 478, 15, DIM, 'center');
  for (const b of overlayButtons(state)) drawButton(ctx, b);
  text(ctx, 'Mouse + keyboard · H for help', cx, 612, 14, DIM, 'center');
}

function drawEndScreen(ctx, state, won) {
  dim(ctx, 0.6);
  const cx = 404;
  text(ctx, won ? '★ VICTORY ★' : 'THE LIGHT GOES OUT', cx, 210, 56, won ? BRASS : '#ff7a6a', 'center', 'bold');
  text(ctx, won
    ? (state.missionIndex >= 2 ? 'The bell is silent. The shore is safe — for now.' : `${state.mission.title} complete. The wardens press on.`)
    : 'Every warden has fallen. The tide takes the beacon… this time.',
    cx, 256, 19, INK, 'center');
  const s = state.stats;
  const survivors = state.units.filter((u) => u.alive && u.side === 'player').length;
  const rows = [
    ['Rounds fought', s.rounds], ['Wardens standing', `${survivors} / 4`],
    ['Foes defeated', s.kills], ['Damage dealt', s.damageDealt], ['Damage taken', s.damageTaken],
  ];
  rows.forEach(([label, value], i) => {
    const y = 312 + i * 34;
    text(ctx, label, cx - 170, y, 18, DIM, 'left');
    text(ctx, String(value), cx + 170, y, 18, INK, 'right', 'bold');
  });
  for (const b of overlayButtons(state)) drawButton(ctx, b);
}

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(5,13,20,.82)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const x = 290, y = 120, w = 700, h = 470;
  ctx.fillStyle = PANEL_BG;
  rr(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = BRASS; ctx.lineWidth = 2; rr(ctx, x, y, w, h, 14); ctx.stroke();
  text(ctx, 'How to play', x + 36, y + 54, 30, BRASS, 'left', 'bold');
  const lines = [
    'Units act one at a time in initiative order (top-right bar), fastest first.',
    'On a warden’s turn: move on the blue tiles, then attack or use an ability.',
    'Click a foe in the red band to preview damage / hit / crit / counter,',
    'then click the same foe again (or press Enter) to strike. Esc cancels.',
    '',
    'Terrain matters: saltpines give cover (-25% to be hit, +2 DEF),',
    'signal hills give ranged units +1 range and +2 damage,',
    'the wardstone fort soaks damage and heals 4 HP a turn,',
    'and tide channels can only be crossed at the plank bridges.',
    '',
    'Abilities: Cleave hits a foe and its neighbours · Pinning Volley slows',
    'initiative · Maelstrom floods a 3x3 area · Mend & Ward heals and shields.',
    'Rout every foe to win the mission; lose all four wardens and the light dies.',
    '',
    ...CONTROLS,
    '',
    'Press H or Esc to close.',
  ];
  lines.forEach((l, i) => text(ctx, l, x + 36, y + 96 + i * 24, 16.5, INK));
}

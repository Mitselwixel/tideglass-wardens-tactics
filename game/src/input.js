// Mouse and keyboard input: converts canvas clicks/hovers to board tiles or
// panel buttons, and keys to named actions. All game rules stay in main.js;
// this module only reports what the player did.

import { BOARD, VIEW } from './config.js';
import { panelButtons, overlayButtons } from './render.js';

function toCanvas(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return {
    px: (event.clientX - rect.left) * VIEW.w / rect.width,
    py: (event.clientY - rect.top) * VIEW.h / rect.height,
  };
}

export function tileAtPoint(px, py) {
  const x = Math.floor((px - BOARD.x) / BOARD.tile);
  const y = Math.floor((py - BOARD.y) / BOARD.tile);
  if (x < 0 || y < 0 || x >= BOARD.cols || y >= BOARD.rows) return null;
  return { x, y };
}

function buttonAt(state, px, py) {
  const all = [...overlayButtons(state), ...panelButtons(state)];
  return all.find((b) => b.enabled && px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) || null;
}

export function attachInput(canvas, state, handlers) {
  canvas.addEventListener('mousemove', (event) => {
    const { px, py } = toCanvas(canvas, event);
    handlers.onHover(tileAtPoint(px, py));
  });
  canvas.addEventListener('mouseleave', () => handlers.onHover(null));
  canvas.addEventListener('click', (event) => {
    const { px, py } = toCanvas(canvas, event);
    const button = buttonAt(state, px, py);
    if (button) { handlers.onButton(button.id); return; }
    const tile = tileAtPoint(px, py);
    if (tile) handlers.onTile(tile.x, tile.y);
  });
  window.addEventListener('keydown', (event) => {
    const k = event.key;
    const action =
      k === 'ArrowUp' || k === 'w' || k === 'W' ? 'up' :
      k === 'ArrowDown' || k === 's' || k === 'S' ? 'down' :
      k === 'ArrowLeft' || k === 'a' || k === 'A' ? 'left' :
      k === 'ArrowRight' || k === 'd' || k === 'D' ? 'right' :
      k === 'Enter' ? 'confirm' :
      k === 'Escape' ? 'cancel' :
      k === 'Tab' ? 'inspect' :
      k === '1' ? 'attack' :
      k === '2' ? 'ability' :
      k === '3' || k === 'e' || k === 'E' || k === ' ' ? 'wait' :
      k === 'h' || k === 'H' ? 'help' :
      k === 'm' || k === 'M' ? 'mute' :
      k === 'r' || k === 'R' ? 'restart' : null;
    if (action) {
      event.preventDefault();
      handlers.onKey(action);
    }
  });
}

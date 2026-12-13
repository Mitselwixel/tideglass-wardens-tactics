// Tiny procedural WebAudio feedback: no audio files, just short oscillator
// blips for select / move / hit / miss / heal / victory. Starts on the first
// user gesture, as browsers require; M toggles mute.

let ctx = null;
let muted = false;

export function isMuted() { return muted; }
export function toggleMute() { muted = !muted; return muted; }

export function unlockAudio() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

function tone(freq, dur, type = 'sine', gain = 0.08, slideTo = null, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  select: () => tone(660, 0.07, 'triangle', 0.05),
  move: () => tone(330, 0.09, 'triangle', 0.04, 440),
  swing: () => tone(900, 0.12, 'sawtooth', 0.03, 300),
  hit: () => { tone(160, 0.16, 'square', 0.07, 80); tone(520, 0.08, 'triangle', 0.05, 260); },
  crit: () => { tone(1180, 0.18, 'square', 0.06, 240); tone(180, 0.2, 'square', 0.08, 70, 0.02); },
  miss: () => tone(500, 0.16, 'sine', 0.05, 900),
  heal: () => { tone(523, 0.16, 'sine', 0.06); tone(784, 0.22, 'sine', 0.06, null, 0.1); },
  death: () => tone(300, 0.4, 'triangle', 0.07, 60),
  bell: () => { tone(196, 0.7, 'sine', 0.1); tone(294, 0.6, 'sine', 0.05, null, 0.03); },
  victory: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.28, 'triangle', 0.07, null, i * 0.13)),
  defeat: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.34, 'triangle', 0.07, null, i * 0.16)),
};

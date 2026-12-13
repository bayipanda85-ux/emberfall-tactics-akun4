// Emberfall Accord — fully synthesized WebAudio. No samples, no network.
// A soft plucked-string loop under battle, plus one-shot cues for moves,
// hits, abilities, heals and chapter ends. M toggles mute.

let audioCtx = null;
let master = null;
let muted = false;
let musicTimer = null;
let step = 0;

export function audioInit() {
  if (audioCtx) { if (audioCtx.state === "suspended") audioCtx.resume(); return; }
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    master = audioCtx.createGain();
    master.gain.value = 0.5;
    master.connect(audioCtx.destination);
  } catch (e) { audioCtx = null; }
}
export function audioMuted() { return muted; }
export function audioToggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

function tone(freq, dur, type, vol, slideTo, delay) {
  if (!audioCtx || muted) return;
  const t0 = audioCtx.currentTime + (delay || 0);
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type || "sine";
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  gain.gain.setValueAtTime(vol || 0.12, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain); gain.connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}
function noiseBurst(dur, vol, lowpass) {
  if (!audioCtx || muted) return;
  const n = Math.floor(audioCtx.sampleRate * dur);
  const buf = audioCtx.createBuffer(1, n, audioCtx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = audioCtx.createBufferSource(); src.buffer = buf;
  const filter = audioCtx.createBiquadFilter();
  filter.type = "lowpass"; filter.frequency.value = lowpass || 900;
  const gain = audioCtx.createGain(); gain.gain.value = vol || 0.15;
  src.connect(filter); filter.connect(gain); gain.connect(master);
  src.start();
}

// Named cues the game calls; each is a tiny composed sound, not a beep.
export const sfx = {
  select() { tone(660, 0.07, "triangle", 0.07); },
  move() { tone(220, 0.12, "sine", 0.05, 330); },
  sword() { noiseBurst(0.14, 0.16, 2600); tone(1180, 0.1, "square", 0.035, 420); },
  bow() { tone(900, 0.16, "sawtooth", 0.045, 180); noiseBurst(0.08, 0.06, 3200); },
  fire() { noiseBurst(0.4, 0.2, 700); tone(140, 0.35, "sawtooth", 0.06, 60); },
  heal() { [523, 659, 784].forEach((f, i) => tone(f, 0.22, "sine", 0.08, null, i * 0.07)); },
  hurt() { tone(180, 0.16, "square", 0.07, 90); },
  miss() { noiseBurst(0.1, 0.05, 3800); },
  death() { tone(320, 0.5, "triangle", 0.1, 70); noiseBurst(0.3, 0.08, 500); },
  turn() { tone(440, 0.09, "triangle", 0.06); tone(587, 0.1, "triangle", 0.06, null, 0.08); },
  win() { [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, "triangle", 0.1, null, i * 0.11)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, "triangle", 0.1, null, i * 0.16)); },
  deny() { tone(160, 0.12, "square", 0.05, 120); },
};

// D-dorian pluck pattern; quiet enough to think over.
const SCALE = [293.66, 349.23, 392, 440, 523.25, 587.33, 698.46, 880];
const PATTERN = [0, -1, 2, 4, 3, -1, 2, 1, 0, -1, 4, 5, 4, 2, 1, -1];
export function musicStart() {
  if (!audioCtx || musicTimer) return;
  musicTimer = setInterval(() => {
    if (muted) return;
    const idx = PATTERN[step % PATTERN.length];
    if (idx >= 0) tone(SCALE[idx], 0.5, "triangle", 0.035);
    if (step % 16 === 0) tone(146.83, 1.6, "sine", 0.05);
    if (step % 16 === 8) tone(110, 1.6, "sine", 0.045);
    step++;
  }, 340);
}
export function musicStop() {
  if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
}

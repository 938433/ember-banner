// Ember Banner — synthesized sound. No audio files: every effect is a few
// oscillators and filtered noise, created lazily on the first user gesture so
// the browser never blocks it. M toggles mute.
'use strict';

const Sfx = (() => {
  let ctx = null, master = null, muted = false;
  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    return true;
  }
  function tone(freq, dur, type, vol, slideTo, delay) {
    if (muted || !ensure()) return;
    const t = ctx.currentTime + (delay || 0);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
    g.gain.setValueAtTime(vol || 0.18, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, cutoff, delay) {
    if (muted || !ensure()) return;
    const t = ctx.currentTime + (delay || 0);
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff || 900;
    const g = ctx.createGain(); g.gain.value = vol || 0.2;
    src.connect(f); f.connect(g); g.connect(master); src.start(t);
  }
  return {
    get muted() { return muted; },
    toggle() { muted = !muted; return muted; },
    unlock() { ensure(); },
    select() { tone(660, 0.07, 'triangle', 0.10); },
    step() { noise(0.05, 0.05, 500); },
    swing() { noise(0.14, 0.16, 2400); tone(320, 0.12, 'sawtooth', 0.05, 90); },
    bow() { tone(880, 0.16, 'triangle', 0.10, 220); noise(0.08, 0.08, 3000); },
    fire() { noise(0.32, 0.22, 700); tone(160, 0.3, 'sawtooth', 0.08, 60); },
    hit() { noise(0.12, 0.26, 600); tone(110, 0.16, 'square', 0.10, 55); },
    crit() { noise(0.2, 0.3, 1200); tone(1240, 0.22, 'triangle', 0.14, 620); },
    miss() { noise(0.12, 0.10, 3200); },
    heal() { tone(523, 0.18, 'sine', 0.12); tone(784, 0.24, 'sine', 0.12, null, 0.1); },
    death() { tone(220, 0.45, 'triangle', 0.16, 55); noise(0.3, 0.14, 400, 0.05); },
    turn() { tone(440, 0.1, 'triangle', 0.08); tone(587, 0.14, 'triangle', 0.08, null, 0.09); },
    deny() { tone(180, 0.12, 'square', 0.07, 140); },
    victory() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.32, 'triangle', 0.14, null, i * 0.13)); },
    defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, 'triangle', 0.13, null, i * 0.16)); },
  };
})();

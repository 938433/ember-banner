// Ember Banner — all artwork is drawn with canvas paths at runtime: terrain
// tiles, little cloaked figures with distinct weapons, and title scenery.
// No images, no fonts, nothing to download. A seeded hash keeps the speckles
// on a tile identical every frame so the board never shimmers.
'use strict';

const Art = (() => {
  function hash(n) { let x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  const TILE_FILL = {
    '.': ['#8a7a52', '#7d6e49'], 'F': ['#4d6b3a', '#435e33'], 'H': ['#9a865e', '#8a774f'],
    'R': ['#7b7268', '#6d655c'], '#': ['#5a534c', '#4c463f'], '~': ['#2e5f7a', '#28536b'],
    '=': ['#8a6a44', '#7a5d3b'], 'L': ['#6e2a1c', '#5f2417'], '*': ['#a08b5e', '#8f7c52'],
  };

  function tile(c, x, y, s, ch, gx, gy, t) {
    const [a, b] = TILE_FILL[ch] || TILE_FILL['.'];
    c.fillStyle = (gx + gy) % 2 ? a : b;
    c.fillRect(x, y, s, s);
    const seed = gx * 31 + gy * 57;
    c.save(); c.beginPath(); c.rect(x, y, s, s); c.clip();
    if (ch === '.' || ch === 'H' || ch === '*') {           // dry grass flecks
      c.strokeStyle = 'rgba(60,48,26,.35)'; c.lineWidth = 1.4;
      for (let i = 0; i < 7; i++) {
        const px = x + 6 + hash(seed + i) * (s - 12), py = y + 8 + hash(seed + i + 40) * (s - 14);
        c.beginPath(); c.moveTo(px, py); c.lineTo(px + 2, py - 5); c.moveTo(px + 3, py); c.lineTo(px + 5, py - 4); c.stroke();
      }
      if (hash(seed + 99) > 0.62) {                          // a stone or ember flower
        const px = x + 12 + hash(seed + 3) * (s - 24), py = y + 14 + hash(seed + 6) * (s - 26);
        if (hash(seed + 7) > 0.5) {
          c.fillStyle = 'rgba(90,80,70,.8)';
          c.beginPath(); c.ellipse(px, py, 6, 4, 0.4, 0, 7); c.fill();
          c.fillStyle = 'rgba(255,255,255,.18)';
          c.beginPath(); c.ellipse(px - 2, py - 1.5, 3.4, 2, 0.4, 0, 7); c.fill();
        } else {
          c.fillStyle = '#e2703a';
          for (let i = 0; i < 5; i++) {
            const a = i / 5 * Math.PI * 2;
            c.beginPath(); c.arc(px + Math.cos(a) * 3.4, py + Math.sin(a) * 3.4, 2.2, 0, 7); c.fill();
          }
          c.fillStyle = '#ffd76a'; c.beginPath(); c.arc(px, py, 2, 0, 7); c.fill();
        }
      }
    }
    if (ch === 'F') {                                        // pine cluster
      for (let i = 0; i < 3; i++) {
        const px = x + s * (0.28 + 0.24 * i) + (hash(seed + i) - 0.5) * 8;
        const py = y + s * (0.62 - 0.1 * (i % 2)), h = s * (0.52 + hash(seed + i + 9) * 0.16);
        c.fillStyle = '#4a3520'; c.fillRect(px - 2, py, 4, 7);
        c.fillStyle = i % 2 ? '#2f4d28' : '#38592f';
        for (let k = 0; k < 3; k++) {
          const w = s * (0.34 - k * 0.08), ty = py - h * (k / 3);
          c.beginPath(); c.moveTo(px - w / 2, ty); c.lineTo(px + w / 2, ty); c.lineTo(px, ty - h * 0.42); c.closePath(); c.fill();
        }
      }
    }
    if (ch === 'H') {                                        // contour arcs
      c.strokeStyle = 'rgba(70,54,30,.5)'; c.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        c.beginPath(); c.arc(x + s / 2, y + s * 0.95, s * (0.22 + i * 0.17), Math.PI * 1.15, Math.PI * 1.85); c.stroke();
      }
    }
    if (ch === 'R' || ch === '#') {                          // broken stonework
      c.strokeStyle = 'rgba(30,26,22,.45)'; c.lineWidth = 1.6;
      for (let i = 0; i < 4; i++) {
        const px = x + 5 + hash(seed + i * 3) * (s - 24), py = y + 6 + hash(seed + i * 7) * (s - 20);
        c.strokeRect(px, py, 13 + hash(seed + i) * 10, 8);
      }
      if (ch === '#') {
        c.fillStyle = '#6b6259'; c.fillRect(x + 3, y + 3, s - 6, s - 6);
        c.fillStyle = '#7d7469'; c.fillRect(x + 3, y + 3, s - 6, 9);
        c.strokeStyle = 'rgba(25,21,18,.6)'; c.strokeRect(x + 3.5, y + 3.5, s - 7, s - 7);
        c.beginPath(); c.moveTo(x + s * 0.3, y + 4); c.lineTo(x + s * 0.42, y + s * 0.5); c.lineTo(x + s * 0.34, y + s - 4); c.stroke();
      }
    }
    if (ch === '~') {                                        // river current
      c.strokeStyle = 'rgba(190,225,245,.5)'; c.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const py = y + s * (0.25 + i * 0.26), off = Math.sin(t / 700 + seed + i * 2) * 4;
        c.beginPath();
        c.moveTo(x + 6 + off, py); c.quadraticCurveTo(x + s * 0.4, py - 5, x + s * 0.62 + off, py);
        c.quadraticCurveTo(x + s * 0.82, py + 4, x + s - 6, py - 2); c.stroke();
      }
    }
    if (ch === '=') {                                        // bridge planks
      c.fillStyle = '#6e5233'; c.fillRect(x, y + 5, s, s - 10);
      c.strokeStyle = 'rgba(40,26,12,.65)'; c.lineWidth = 2;
      for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(x + (s / 4) * i, y + 5); c.lineTo(x + (s / 4) * i, y + s - 5); c.stroke(); }
      c.fillStyle = '#54401f'; c.fillRect(x, y + 3, s, 5); c.fillRect(x, y + s - 8, s, 5);
    }
    if (ch === 'L') {                                        // lava crust
      const glow = 0.7 + Math.sin(t / 500 + seed) * 0.18;
      c.fillStyle = '#4a1e14';
      for (let i = 0; i < 5; i++) {                          // dark crust plates
        const px = x + 4 + hash(seed + i * 5) * (s - 26), py = y + 4 + hash(seed + i * 11) * (s - 22);
        c.beginPath(); c.ellipse(px + 9, py + 7, 11 + hash(seed + i) * 7, 7, hash(seed + i) * 2, 0, 7); c.fill();
      }
      c.strokeStyle = `rgba(255,${Math.floor(105 + glow * 55)},32,${glow})`;
      c.lineWidth = 2.6; c.lineCap = 'round';
      for (let i = 0; i < 3; i++) {                          // glowing cracks
        let px = x + 6 + hash(seed + i * 7) * 14, py = y + 10 + i * (s / 3.4);
        c.beginPath(); c.moveTo(px, py);
        for (let k = 0; k < 3; k++) {
          px += s * 0.24; py += (hash(seed + i * 13 + k) - 0.5) * 13;
          c.lineTo(px, py);
        }
        c.stroke();
      }
      c.fillStyle = `rgba(255,190,90,${glow})`;
      c.beginPath(); c.arc(x + s * (0.3 + hash(seed) * 0.4), y + s * 0.55, 3, 0, 7); c.fill();
    }
    if (ch === '*') {                                        // shrine stones
      c.fillStyle = '#e9d9a8';
      c.beginPath(); c.arc(x + s / 2, y + s / 2, s * 0.2, 0, 7); c.fill();
      c.strokeStyle = '#b39b58'; c.lineWidth = 2.4;
      c.beginPath(); c.arc(x + s / 2, y + s / 2, s * 0.3, 0, 7); c.stroke();
      c.fillStyle = '#fff3c9';
      c.beginPath(); c.arc(x + s / 2, y + s / 2 - 2 + Math.sin(t / 600 + seed) * 2, 4, 0, 7); c.fill();
    }
    c.restore();
    c.strokeStyle = 'rgba(20,14,8,.28)'; c.lineWidth = 1;
    c.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
  }

  // A little cloaked figure, ~44px tall inside a 64px tile. `u` carries kind,
  // team, color and cloak; `bob` is a small idle offset, `flash` whitens the
  // figure for a frame or two after a hit.
  function unit(c, cx, cy, u, bob, flash) {
    const teamCol = u.team === 'hero' ? '#3f7fbf' : '#bf3f3f';
    c.save(); c.translate(cx, cy + bob);
    c.fillStyle = 'rgba(0,0,0,.35)';
    c.beginPath(); c.ellipse(0, 20, 17, 6, 0, 0, 7); c.fill();
    c.fillStyle = teamCol;
    c.beginPath(); c.ellipse(0, 19, 16, 5.5, 0, 0, 7); c.fill();
    c.fillStyle = 'rgba(255,255,255,.25)';
    c.beginPath(); c.ellipse(0, 17.5, 16, 4, 0, 0, 7); c.fill();
    // cloak / body
    const body = flash ? '#ffffff' : u.cloak;
    c.fillStyle = body;
    c.beginPath();
    c.moveTo(-13, 19); c.quadraticCurveTo(-14, -4, -7, -12);
    c.lineTo(7, -12); c.quadraticCurveTo(14, -4, 13, 19);
    c.quadraticCurveTo(0, 23, -13, 19); c.closePath(); c.fill();
    c.fillStyle = flash ? '#fff' : u.color;                  // sash / trim
    c.fillRect(-8, 2, 16, 4);
    c.fillStyle = flash ? '#fff' : 'rgba(0,0,0,.22)';
    c.beginPath(); c.moveTo(0, -12); c.lineTo(7, -12); c.quadraticCurveTo(14, -4, 13, 19);
    c.quadraticCurveTo(6, 21, 0, 20); c.closePath(); c.fill();
    // head + hood / helm
    c.fillStyle = flash ? '#fff' : '#e8c39a';
    c.beginPath(); c.arc(0, -17, 7.5, 0, 7); c.fill();
    c.fillStyle = flash ? '#fff' : u.color;
    if (u.kind === 'knight' || u.kind === 'brute') {
      c.beginPath(); c.arc(0, -18, 8.4, Math.PI, 0); c.fill();
      c.fillRect(-8.4, -18, 16.8, 3);
      c.fillStyle = flash ? '#fff' : '#c33';
      c.beginPath(); c.moveTo(0, -27); c.quadraticCurveTo(7, -24, 6, -18); c.lineTo(0, -20); c.closePath(); c.fill();
    } else if (u.kind === 'boss') {
      c.beginPath(); c.arc(0, -18, 8.4, Math.PI, 0); c.fill();
      c.fillStyle = flash ? '#fff' : '#ffd76a';
      for (let i = -1; i <= 1; i++) {
        c.beginPath(); c.moveTo(i * 6 - 2.4, -24); c.lineTo(i * 6, -33); c.lineTo(i * 6 + 2.4, -24); c.closePath(); c.fill();
      }
    } else {
      c.beginPath(); c.arc(0, -18, 8.6, Math.PI * 0.95, Math.PI * 2.05); c.fill();
      c.beginPath(); c.moveTo(-8.6, -18); c.lineTo(-5, -8); c.lineTo(-9, -7); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(8.6, -18); c.lineTo(5, -8); c.lineTo(9, -7); c.closePath(); c.fill();
    }
    c.fillStyle = '#26201c';                                 // eyes
    c.fillRect(-3.6, -15.5, 2, 2.4); c.fillRect(1.8, -15.5, 2, 2.4);
    // weapon, by kind
    c.lineCap = 'round';
    const steel = flash ? '#fff' : '#d9dee6', wood = flash ? '#fff' : '#7a5a36';
    if (u.kind === 'knight' || u.kind === 'boss') {
      c.strokeStyle = steel; c.lineWidth = 3.4;
      c.beginPath(); c.moveTo(12, 4); c.lineTo(24, -14); c.stroke();
      c.strokeStyle = '#c9a24b'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(9, 0); c.lineTo(16, 6); c.stroke();
      c.fillStyle = flash ? '#fff' : u.color;                // shield
      c.beginPath(); c.moveTo(-20, -6); c.lineTo(-9, -9); c.lineTo(-9, 6);
      c.quadraticCurveTo(-14, 13, -20, 8); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = 1.6; c.stroke();
    } else if (u.kind === 'archer') {
      c.strokeStyle = wood; c.lineWidth = 3;
      c.beginPath(); c.arc(15, -4, 15, -1.25, 1.25); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(15 + 15 * Math.cos(-1.25), -4 + 15 * Math.sin(-1.25));
      c.lineTo(15 + 15 * Math.cos(1.25), -4 + 15 * Math.sin(1.25)); c.stroke();
    } else if (u.kind === 'mage' || u.kind === 'hexer') {
      c.strokeStyle = wood; c.lineWidth = 3;
      c.beginPath(); c.moveTo(13, 16); c.lineTo(17, -16); c.stroke();
      const g = c.createRadialGradient(17, -20, 1, 17, -20, 9);
      g.addColorStop(0, '#fff2cf'); g.addColorStop(0.45, u.kind === 'mage' ? '#ff8a3c' : '#b98aff');
      g.addColorStop(1, 'rgba(255,120,40,0)');
      c.fillStyle = g; c.beginPath(); c.arc(17, -20, 9, 0, 7); c.fill();
    } else if (u.kind === 'cleric' || u.kind === 'cultist') {
      c.strokeStyle = wood; c.lineWidth = 3;
      c.beginPath(); c.moveTo(11, 8); c.lineTo(19, -8); c.stroke();
      c.fillStyle = flash ? '#fff' : '#e9d9a8';
      c.beginPath(); c.arc(20, -11, 5.5, 0, 7); c.fill();
      c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1.4; c.stroke();
    } else if (u.kind === 'brute') {
      c.strokeStyle = wood; c.lineWidth = 4;
      c.beginPath(); c.moveTo(11, 10); c.lineTo(22, -10); c.stroke();
      c.fillStyle = flash ? '#fff' : '#8b8378';
      rr(c, 15, -22, 15, 13, 3); c.fill();
      c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = 1.6; c.stroke();
    } else {                                                 // skirmisher knives
      c.strokeStyle = steel; c.lineWidth = 2.8;
      c.beginPath(); c.moveTo(11, 2); c.lineTo(21, -8); c.stroke();
      c.beginPath(); c.moveTo(-11, 2); c.lineTo(-20, -6); c.stroke();
    }
    c.restore();
  }

  // Title / end-screen backdrop: dusk hills, a river of embers, banners.
  function backdrop(c, w, h, t) {
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#241a2e'); sky.addColorStop(0.55, '#5a2e33'); sky.addColorStop(1, '#8c4a2e');
    c.fillStyle = sky; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,214,150,.9)';
    c.beginPath(); c.arc(w * 0.78, h * 0.3, 44, 0, 7); c.fill();
    c.fillStyle = 'rgba(255,170,90,.28)';
    c.beginPath(); c.arc(w * 0.78, h * 0.3, 74, 0, 7); c.fill();
    const ridge = (base, amp, col, seed) => {
      c.fillStyle = col; c.beginPath(); c.moveTo(0, h);
      for (let x = 0; x <= w; x += 32) {
        c.lineTo(x, base - Math.abs(Math.sin(x * 0.004 + seed)) * amp - hash(x + seed) * 18);
      }
      c.lineTo(w, h); c.closePath(); c.fill();
    };
    ridge(h * 0.72, 120, '#3a2733', 2);
    ridge(h * 0.86, 90, '#2a1d24', 7);
    ridge(h * 1.0, 54, '#1b141b', 13);
    for (let i = 0; i < 70; i++) {                           // drifting embers
      const ex = (hash(i * 3) * w + t * 0.012 * (1 + hash(i))) % w;
      const ey = h - ((hash(i * 7) * h + t * 0.02 * (0.5 + hash(i * 11))) % h);
      c.fillStyle = `rgba(255,${150 + Math.floor(hash(i) * 70)},70,${0.35 + hash(i * 5) * 0.5})`;
      c.beginPath(); c.arc(ex, ey, 1 + hash(i * 13) * 2, 0, 7); c.fill();
    }
  }

  return { tile, unit, backdrop, rr, hash };
})();

(() => {
  'use strict';

  // ---------- Tunables ----------
  const BASE_SPEED = 130;      // px/sec at scale 1 (the slowest a lizard crawls)
  const SPEED_MAX_MULT = 2.5;  // fastest lizards crawl this many times quicker
  const FLEE_MULT = 4.5;       // speed multiplier while bolting (relative to BASE_SPEED)
  const FLEE_TIME = 1.1;       // seconds of bolting after a hit
  const INJURED_MULT = 0.3;    // speed multiplier while limping
  const PEEK_CHANCE = 0.35;    // how often a lizard peeks from a corner first
  const HIT_RADIUS = 46;       // px at scale 1 — generous, paws are imprecise
  const SEGMENTS = 16;         // spine points, head to tail tip
  const SEG_LEN = 9;           // px between spine points at scale 1
  const FRONT_LEGS = 2;        // spine index of the shoulders
  const REAR_LEGS = 6;         // spine index of the hips

  // Half-width of the body at each spine point (scale 1)
  const WIDTHS = [6, 8.5, 10.5, 11.5, 11.5, 10.5, 9, 6.5, 5.2, 4.2, 3.4, 2.7, 2.1, 1.6, 1.1, 0.6];

  // Seconds between lizards, from least to most frequent
  const FREQS = [[10, 40], [5, 20], [1, 10], [1, 5], [0.5, 3]];

  const BACKGROUNDS = {
    sand: ['Sand', '#ead9b5'],
    white: ['White', '#f7f7f2'],
    sky: ['Sky', '#bfe3f2'],
    grass: ['Grass', '#b9d99a'],
    slate: ['Slate', '#3a4450'],
    black: ['Black', '#111111'],
  };

  const LIZARDS = {
    green: ['Green', '#2f6b3a', '#8fc46a', '#1c4526'],   // name, body, stripe, spots
    blue: ['Blue', '#2a5fb0', '#8fd0f0', '#16356b'],
    orange: ['Orange', '#d9741a', '#ffd27a', '#8a3f08'],
    purple: ['Purple', '#6a3fa0', '#c9a2f0', '#3a1f60'],
    yellow: ['Yellow', '#d9b21a', '#fff3a0', '#7a5f08'],
    red: ['Red', '#b8302a', '#ff9a80', '#6b1512'],
    brown: ['Brown', '#7a5230', '#d0a878', '#40280f'],
    black: ['Black', '#1d1d1f', '#8a8a90', '#000000'],
  };

  // ---------- Settings ----------
  const DEFAULTS = {
    freq: 2, size: 1, vary: true, variation: 0.35, bg: 'sand',
    lizards: ['green', 'blue', 'orange', 'purple'],
    sfx: true, volume: 0.5, scurry: true, splat: true, crunch: true, whiff: true,
    longBreaks: false,
    playMin: 8,      // minutes of lizards before a long break (2–30)
    breakMin: 10,    // minutes a long break lasts (10–60)
  };
  const STORE_KEY = 'catbapper.settings';

  function loadSettings() {
    const s = Object.assign({}, DEFAULTS, { lizards: DEFAULTS.lizards.slice() });
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      for (const k of Object.keys(DEFAULTS)) {
        if (typeof saved[k] === typeof DEFAULTS[k]) s[k] = saved[k];
      }
    } catch (e) { /* storage unavailable; use defaults */ }

    // URL variables win over saved settings, e.g. ?size=1.5&bg=sky&lizards=green,blue&sfx=0
    try {
      const params = new URLSearchParams(window.location.search);
      for (const k of Object.keys(DEFAULTS)) {
        if (!params.has(k)) continue;
        const raw = params.get(k).trim();
        const def = DEFAULTS[k];
        if (typeof def === 'boolean') {
          if (/^(1|true|on|yes)$/i.test(raw)) s[k] = true;
          else if (/^(0|false|off|no)$/i.test(raw)) s[k] = false;
        } else if (typeof def === 'number') {
          const n = parseFloat(raw);
          if (isFinite(n)) s[k] = n;
        } else if (Array.isArray(def)) {
          s[k] = raw.split(',').map((v) => v.trim().toLowerCase());
        } else {
          s[k] = raw.toLowerCase();
        }
      }
    } catch (e) { /* no usable URL; ignore */ }

    s.freq = Math.round(s.freq);
    s.volume = Math.max(0, Math.min(1, s.volume));
    if (!FREQS[s.freq]) s.freq = DEFAULTS.freq;
    s.size = Math.max(1, Math.min(2.5, s.size));
    s.variation = Math.max(0.1, Math.min(1.5, s.variation));
    s.playMin = Math.max(2, Math.min(30, Math.round(s.playMin)));
    s.breakMin = Math.max(10, Math.min(60, Math.round(s.breakMin)));
    if (!BACKGROUNDS[s.bg]) s.bg = DEFAULTS.bg;
    s.lizards = (Array.isArray(s.lizards) ? s.lizards : []).filter((k) => LIZARDS[k]);
    if (!s.lizards.length) s.lizards = DEFAULTS.lizards.slice();
    return s;
  }
  function saveSettings() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
    syncUrl();
  }

  // Keep every setting visible in the address bar so the URL can be bookmarked or shared
  function syncUrl() {
    try {
      const query = Object.keys(DEFAULTS).map((k) => {
        const v = settings[k];
        if (typeof v === 'boolean') return `${k}=${v ? 1 : 0}`;
        if (typeof v === 'number') return `${k}=${+v.toFixed(2)}`;
        return `${k}=${Array.isArray(v) ? v.join(',') : v}`;
      }).join('&');
      history.replaceState(null, '', `${window.location.pathname}?${query}${window.location.hash}`);
    } catch (e) { /* address bar can't be updated here; ignore */ }
  }

  const settings = loadSettings();
  syncUrl();

  // ---------- Color helpers ----------
  const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  function mix(a, b, t) {
    const A = hexRgb(a), B = hexRgb(b);
    return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`;
  }
  function palette(key) {
    const [, body, stripe, spot] = LIZARDS[key];
    return { body, stripe, spot, leg: mix(body, '#000000', 0.18), dead: mix(body, '#a8a8a0', 0.6) };
  }

  let bgColor = '#ead9b5';
  let fg = '70, 55, 30';        // "r, g, b" for text / ripples, contrasting with the background
  function applyAppearance() {
    bgColor = BACKGROUNDS[settings.bg][1];
    const [r, g, b] = hexRgb(bgColor);
    const dark = (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.45;
    fg = dark ? '240, 235, 220' : '70, 55, 30';
    document.documentElement.style.setProperty('--fg', fg);
    document.body.style.background = bgColor;
  }

  // ---------- Canvas ----------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const rand = (a, b) => a + Math.random() * (b - a);
  const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

  // ---------- Sound (synthesized, no audio files) ----------
  const AC = window.AudioContext || window.webkitAudioContext;
  const audio = {
    ctx: null, master: null, noise: null, scurryGain: null,

    // Must be called from a touch/click/key handler before any sound can play
    unlock() {
      if (!AC) return;
      try {
        if (!this.ctx) {
          const c = this.ctx = new AC();
          this.master = c.createGain();
          this.master.connect(c.destination);
          this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
          const d = this.noise.getChannelData(0);
          for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

          // Continuous scurry: filtered noise whose volume is driven by the gait
          const src = c.createBufferSource();
          src.buffer = this.noise;
          src.loop = true;
          const f = c.createBiquadFilter();
          f.type = 'bandpass';
          f.frequency.value = 4200;
          f.Q.value = 0.9;
          this.scurryGain = c.createGain();
          this.scurryGain.gain.value = 0;
          src.connect(f); f.connect(this.scurryGain); this.scurryGain.connect(this.master);
          src.start();
          this.applyVolume();
        }
        if (this.ctx.state !== 'running') this.ctx.resume();
      } catch (e) { /* no audio; carry on silently */ }
    },

    applyVolume() {
      if (this.master) this.master.gain.value = settings.sfx ? settings.volume : 0;
    },

    ready(kind) {
      return this.ctx && settings.sfx && settings[kind];
    },

    burst({ type, f0, f1, Q = 1, gain, attack, dur, delay = 0 }) {
      const c = this.ctx, t = c.currentTime + delay;
      const src = c.createBufferSource();
      src.buffer = this.noise;
      const f = c.createBiquadFilter();
      f.type = type;
      f.Q.value = Q;
      f.frequency.setValueAtTime(f0, t);
      f.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t, Math.random());
      src.stop(t + dur + 0.05);
    },

    splat() {
      if (!this.ready('splat')) return;
      const c = this.ctx, t = c.currentTime;
      this.burst({ type: 'lowpass', f0: 2200, f1: 160, gain: 1, attack: 0.004, dur: 0.3 });
      this.burst({ type: 'bandpass', f0: 900, f1: 300, Q: 2, gain: 0.6, attack: 0.02, dur: 0.22, delay: 0.05 });
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
      g.gain.setValueAtTime(0.9, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + 0.25);
    },

    crunch() {
      if (!this.ready('crunch')) return;
      for (let k = 0; k < 5; k++) {
        const f = rand(1800, 4200);
        this.burst({ type: 'bandpass', f0: f, f1: f * 0.7, Q: 3, gain: 0.9, attack: 0.002, dur: 0.045, delay: k * 0.035 + rand(0, 0.012) });
      }
    },

    whiff() {
      if (!this.ready('whiff')) return;
      this.burst({ type: 'bandpass', f0: 500, f1: 3400, Q: 1.3, gain: 0.7, attack: 0.09, dur: 0.3 });
    },

    setScurry(level) {
      if (!this.scurryGain) return;
      const on = settings.sfx && settings.scurry ? level : 0;
      this.scurryGain.gain.setTargetAtTime(on, this.ctx.currentTime, 0.012);
    },
  };

  // ---------- Game state ----------
  let lizard = null;                          // at most one at a time
  let spawnIn = 0;
  let session = null;                         // long breaks: { mode: 'play' | 'break', endsAt }
  let settingsOpen = false;
  let score = 0;                              // lizards bapped since the page was opened
  const ripples = [];

  const nextGap = () => rand(FREQS[settings.freq][0], FREQS[settings.freq][1]);
  const spanMs = (mode) => (mode === 'play' ? settings.playMin : settings.breakMin) * 60000;
  spawnIn = nextGap();

  function resetSession() {
    session = settings.longBreaks ? { mode: 'play', endsAt: Date.now() + spanMs('play') } : null;
  }
  resetSession();

  function spawnLizard() {
    // The size setting is the smallest a lizard gets; variation only makes some bigger
    const scale = 1.15 * settings.size * (settings.vary ? rand(1, 1 + settings.variation) : 1);
    const margin = (SEGMENTS * SEG_LEN + 30) * scale;
    const peek = Math.random() < PEEK_CHANCE;
    let x, y, heading, cx = 0, cy = 0;

    if (peek) {
      // Start tucked just outside a corner, pointing in toward the middle
      cx = Math.random() < 0.5 ? 0 : W;
      cy = Math.random() < 0.5 ? 0 : H;
      heading = Math.atan2(rand(H * 0.35, H * 0.65) - cy, rand(W * 0.35, W * 0.65) - cx);
      x = cx - Math.cos(heading) * 45 * scale;
      y = cy - Math.sin(heading) * 45 * scale;
    } else {
      switch (Math.floor(Math.random() * 4)) {
        case 0: x = -margin; y = rand(0, H); break;
        case 1: x = W + margin; y = rand(0, H); break;
        case 2: x = rand(0, W); y = -margin; break;
        default: x = rand(0, W); y = H + margin;
      }
      // Aim through the middle part of the screen
      heading = Math.atan2(rand(H * 0.25, H * 0.75) - y, rand(W * 0.25, W * 0.75) - x);
    }

    const pts = [];
    for (let i = 0; i < SEGMENTS; i++) {
      pts.push({
        x: x - Math.cos(heading) * i * SEG_LEN * scale,
        y: y - Math.sin(heading) * i * SEG_LEN * scale,
      });
    }

    const colors = settings.lizards;
    lizard = {
      pts, scale, heading,
      goal: heading,
      speed: 0,
      speedMult: rand(1, SPEED_MAX_MULT),
      pal: palette(colors[Math.floor(Math.random() * colors.length)]),
      phase: rand(0, Math.PI * 2),
      seed: rand(0, 100),
      state: 'healthy',        // healthy | injured | dead
      mode: peek ? 'peek' : 'run',
      peekStage: 'in',         // in | hold | back | wait
      peekT: 0,
      peekDepth: rand(40, 75) * scale,
      cx, cy,
      fleeT: 0,
      pauseT: 0,
      pauseIn: rand(1.5, 4),
      deadT: 0,
      age: 0,
      entered: false,
      margin,
    };
  }

  function endLizard() {
    lizard = null;
    spawnIn = nextGap();
  }

  function startRun(l) {
    l.mode = 'run';
    l.goal = l.heading;
    l.age = 0;
    l.entered = false;
  }

  // Corner peek: creep in, look around, back out of sight, wait, then run.
  // Returns the signed speed along the heading for this frame.
  function updatePeek(l, dt) {
    const s = l.scale;
    const base = BASE_SPEED * s * l.speedMult;
    const head = l.pts[0];
    const depth = (head.x - l.cx) * Math.cos(l.heading) + (head.y - l.cy) * Math.sin(l.heading);
    switch (l.peekStage) {
      case 'in':
        if (depth < l.peekDepth) return Math.min(base * 0.7, BASE_SPEED * s * 1.2);
        l.peekStage = 'hold';
        l.peekT = rand(0.8, 2);
        return 0;
      case 'hold':
        l.peekT -= dt;
        if (l.peekT <= 0) l.peekStage = 'back';
        return 0;
      case 'back':
        if (depth > -45 * s) return -BASE_SPEED * s * 1.8;
        l.peekStage = 'wait';
        l.peekT = rand(0.6, 1.8);
        return 0;
      default:
        l.peekT -= dt;
        if (l.peekT <= 0) startRun(l);
        return 0;
    }
  }

  function flee(l, fromX, fromY) {
    const head = l.pts[0];
    const away = Math.atan2(head.y - fromY, head.x - fromX);
    l.goal = away + rand(-0.9, 0.9);
    l.fleeT = FLEE_TIME;
    l.pauseT = 0;
    l.pauseIn = rand(2, 4);
    audio.whiff();
  }

  function kill(l) {
    l.state = 'dead';
    audio.splat();
  }

  function hitLizard(l, x, y) {
    if (l.mode === 'peek') startRun(l);
    if (!l.bapped) { l.bapped = true; score++; }   // each lizard counts once, however many hits it takes
    const r = Math.random();
    if (l.state === 'healthy') {
      if (r < 1 / 3) {
        kill(l);
      } else if (r < 2 / 3) {
        flee(l, x, y);
      } else {
        l.state = 'injured';
        l.pauseT = 0;
        audio.crunch();
      }
    } else if (l.state === 'injured') {
      // Already hurt: either finished off, or a panicked hobble away
      if (r < 0.5) kill(l);
      else flee(l, x, y);
    }
  }

  function onTap(x, y) {
    let hit = false;
    const l = lizard;
    if (l && l.state !== 'dead') {
      const rad = HIT_RADIUS * l.scale;
      for (const p of l.pts) {
        const dx = p.x - x, dy = p.y - y;
        if (dx * dx + dy * dy < rad * rad) { hit = true; break; }
      }
      if (hit) hitLizard(l, x, y);
    }
    ripples.push({ x, y, t: 0, hit });
  }

  // ---------- Update ----------
  function update(dt, time) {
    for (let i = ripples.length - 1; i >= 0; i--) {
      ripples[i].t += dt;
      if (ripples[i].t > 0.45) ripples.splice(i, 1);
    }

    if (!lizard) {
      if (session) {
        const now = Date.now();
        if (now >= session.endsAt) {
          const mode = session.mode === 'play' ? 'break' : 'play';
          session = { mode, endsAt: now + spanMs(mode) };
          if (session.mode === 'play') spawnIn = nextGap();
        }
        if (session.mode === 'break') return;
      }
      spawnIn -= dt;
      if (spawnIn <= 0) spawnLizard();
      return;
    }

    const l = lizard;
    const s = l.scale;
    const head = l.pts[0];
    let v = 0;
    l.age += dt;

    if (l.state === 'dead') {
      l.deadT += dt;
      l.speed += (0 - l.speed) * Math.min(1, dt * 12);
      v = l.speed;
      if (l.deadT > 2.6) { endLizard(); return; }
    } else if (l.mode === 'peek') {
      v = updatePeek(l, dt);
      l.speed = Math.abs(v);
    } else {
      const fleeing = l.fleeT > 0;
      const injured = l.state === 'injured';
      const onScreen = head.x > 0 && head.x < W && head.y > 0 && head.y < H;

      // Lizard-style stop-and-go
      if (fleeing) {
        l.fleeT -= dt;
      } else if (l.pauseT > 0) {
        l.pauseT -= dt;
      } else if (onScreen) {
        l.pauseIn -= dt;
        if (l.pauseIn <= 0) {
          l.pauseT = rand(0.4, 1.4);
          l.pauseIn = rand(1.5, 4);
        }
      }

      // Steering: follow the goal heading with a gentle wander
      const wander = fleeing ? 0 : 0.45 * Math.sin(time * 1.3 + l.seed) + 0.2 * Math.sin(time * 2.9 + l.seed * 2);
      const turnRate = fleeing ? 14 : 3.5;
      const d = angleDiff(l.goal + wander, l.heading);
      const maxTurn = turnRate * dt;
      l.heading += Math.max(-maxTurn, Math.min(maxTurn, d));

      let target = BASE_SPEED * s * l.speedMult;
      if (injured) target = BASE_SPEED * s * INJURED_MULT * (fleeing ? 1.8 : 1);
      else if (fleeing) target = BASE_SPEED * s * Math.max(FLEE_MULT, l.speedMult * 1.8);
      if (l.pauseT > 0) target = 0;
      l.speed += (target - l.speed) * Math.min(1, dt * 10);

      // Limping lurches forward in pulses, in time with the gait
      v = l.speed;
      if (injured) v *= 0.3 + 0.7 * Math.max(0, Math.sin(l.phase));
    }

    const dist = v * dt;
    const mx = Math.cos(l.heading) * dist, my = Math.sin(l.heading) * dist;
    l.phase += (dist / s) * 0.16;
    l.v = v;

    if (l.mode === 'peek' && l.state !== 'dead') {
      // Straight in and straight back out: the whole body slides together
      for (const p of l.pts) { p.x += mx; p.y += my; }
    } else {
      head.x += mx;
      head.y += my;
      // Each spine point follows the one ahead of it
      const seg = SEG_LEN * s;
      for (let i = 1; i < l.pts.length; i++) {
        const a = l.pts[i - 1], b = l.pts[i];
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        b.x = a.x + (dx / len) * seg;
        b.y = a.y + (dy / len) * seg;
      }
    }

    // Leaving the screen ends this lizard
    if (l.state !== 'dead' && l.mode === 'run') {
      const m = l.margin;
      const inside = head.x > 0 && head.x < W && head.y > 0 && head.y < H;
      if (inside) l.entered = true;
      const farOut = head.x < -m || head.x > W + m || head.y < -m || head.y > H + m;
      if ((l.entered && farOut) || (!l.entered && l.age > 10)) endLizard();
    }
  }

  // Footstep patter: volume follows the gait and how fast the lizard is moving
  function updateScurry() {
    const l = lizard;
    let level = 0;
    if (l && !settingsOpen && l.state !== 'dead') {
      const h = l.pts[0], pad = 60 * l.scale;
      if (h.x > -pad && h.x < W + pad && h.y > -pad && h.y < H + pad) {
        const pace = Math.min(1, Math.abs(l.v || 0) / (BASE_SPEED * l.scale));
        level = 0.22 * pace * Math.pow(Math.abs(Math.sin(l.phase * 2)), 4);
      }
    }
    audio.setScurry(level);
  }

  // ---------- Drawing ----------
  function drawLeg(l, hipX, hipY, bodyAngle, side, front, swing, splay, drag) {
    const s = l.scale;
    // Angle of the upper leg relative to the body direction
    let a1 = front ? 1.15 : 1.95;       // front legs reach forward, rear legs back
    let bend = front ? -0.75 : 0.75;    // lower leg bends toward the front / rear
    a1 += swing;
    if (drag) { a1 = 2.75; bend = 0.1; }         // dragged leg trails behind
    // Dead: legs stick straight out sideways
    a1 += (Math.PI / 2 - a1) * splay;
    bend *= 1 - splay;

    const upper = 12 * s, lower = 12 * s;
    const ua = bodyAngle + side * a1;
    const kx = hipX + Math.cos(ua) * upper;
    const ky = hipY + Math.sin(ua) * upper;
    const la = ua + side * bend;
    const fx = kx + Math.cos(la) * lower;
    const fy = ky + Math.sin(la) * lower;

    ctx.strokeStyle = l.pal.leg;
    ctx.lineWidth = 4.2 * s;
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.lineTo(kx, ky);
    ctx.lineTo(fx, fy);
    ctx.stroke();

    // Toes
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    for (let t = -1; t <= 1; t++) {
      const ta = la + t * 0.55;
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + Math.cos(ta) * 6 * s, fy + Math.sin(ta) * 6 * s);
    }
    ctx.stroke();
  }

  function bodyPath(P, N, s, ox, oy) {
    const n = P.length;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const w = WIDTHS[i] * s;
      ctx.lineTo(P[i].x + N[i].x * w + ox, P[i].y + N[i].y * w + oy);
    }
    for (let i = n - 1; i >= 0; i--) {
      const w = WIDTHS[i] * s;
      ctx.lineTo(P[i].x - N[i].x * w + ox, P[i].y - N[i].y * w + oy);
    }
    ctx.closePath();
  }

  function drawLizard(l) {
    const s = l.scale;
    const n = l.pts.length;
    const dead = l.state === 'dead';
    const injured = l.state === 'injured';
    const splay = dead ? Math.min(1, l.deadT / 0.15) : 0;
    const alpha = dead ? Math.max(0, 1 - Math.max(0, l.deadT - 1.1) / 1.5) : 1;
    const moving = Math.min(1, l.speed / (BASE_SPEED * s * 0.5));

    // Spine with a travelling side-to-side wiggle that grows toward the tail
    const P = [], N = [];
    for (let i = 0; i < n; i++) {
      const a = l.pts[Math.max(0, i - 1)], b = l.pts[Math.min(n - 1, i + 1)];
      const dx = a.x - b.x, dy = a.y - b.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const amp = (0.6 + i * 0.42) * s * moving;
      const off = Math.sin(l.phase - i * 0.55) * amp;
      P.push({ x: l.pts[i].x + nx * off, y: l.pts[i].y + ny * off });
      N.push({ x: nx, y: ny });
    }
    const headAngle = Math.atan2(P[0].y - P[1].y, P[0].x - P[1].x);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Shadow
    ctx.fillStyle = 'rgba(20, 15, 5, 0.22)';
    bodyPath(P, N, s, 4 * s, 6 * s);
    ctx.fill();

    // Legs (diagonal pairs move together)
    const legs = [
      { idx: FRONT_LEGS, side: -1, front: true, ph: 0 },
      { idx: FRONT_LEGS, side: 1, front: true, ph: Math.PI },
      { idx: REAR_LEGS, side: -1, front: false, ph: Math.PI },
      { idx: REAR_LEGS, side: 1, front: false, ph: 0 },
    ];
    for (const leg of legs) {
      const p = P[leg.idx], nn = N[leg.idx];
      const bodyAngle = Math.atan2(nn.x, -nn.y) + Math.PI; // direction of travel at this point
      const w = WIDTHS[leg.idx] * s * 0.7;
      const hx = p.x + nn.x * w * leg.side;
      const hy = p.y + nn.y * w * leg.side;
      const swing = 0.5 * Math.sin(l.phase + leg.ph) * (0.25 + 0.75 * moving);
      const drag = injured && !leg.front && leg.side === 1;
      drawLeg(l, hx, hy, bodyAngle, leg.side, leg.front, swing, splay, drag);
    }

    // Body
    ctx.fillStyle = dead ? l.pal.dead : l.pal.body;
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 1.5 * s;
    bodyPath(P, N, s, 0, 0);
    ctx.fill();
    ctx.stroke();

    // Head
    ctx.save();
    ctx.translate(P[0].x, P[0].y);
    ctx.rotate(headAngle);
    ctx.beginPath();
    ctx.ellipse(7 * s, 0, 12 * s, 8.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Back stripe and spots
    ctx.strokeStyle = l.pal.stripe;
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    for (let i = 0; i < n - 2; i++) ctx.lineTo(P[i].x, P[i].y);
    ctx.stroke();

    ctx.fillStyle = l.pal.spot;
    for (let i = 1; i < 10; i++) {
      const side = i % 2 ? 1 : -1;
      const w = WIDTHS[i] * s * 0.55;
      ctx.beginPath();
      ctx.arc(P[i].x + N[i].x * w * side, P[i].y + N[i].y * w * side, Math.max(0.8, WIDTHS[i] * 0.17) * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // Eyes
    ctx.save();
    ctx.translate(P[0].x, P[0].y);
    ctx.rotate(headAngle);
    for (const side of [-1, 1]) {
      const ex = 9 * s, ey = side * 6 * s;
      if (dead) {
        ctx.fillStyle = '#f4f0e0';
        ctx.beginPath();
        ctx.arc(ex, ey, 3.6 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 1.5 * s;
        const k = 2.3 * s;
        ctx.beginPath();
        ctx.moveTo(ex - k, ey - k); ctx.lineTo(ex + k, ey + k);
        ctx.moveTo(ex - k, ey + k); ctx.lineTo(ex + k, ey - k);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#f6e9b0';
        ctx.beginPath();
        ctx.arc(ex, ey, 3.2 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.arc(ex + 0.5 * s, ey, 1.9 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    ctx.restore();
  }

  function drawBreak() {
    const left = Math.max(0, Math.ceil((session.endsAt - Date.now()) / 1000));
    const mm = Math.floor(left / 60), ss = String(left % 60).padStart(2, '0');
    const font = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = `rgba(${fg}, 0.55)`;
    ctx.font = `600 ${Math.round(Math.min(W, H) * 0.045)}px ${font}`;
    ctx.fillText('Lizards are resting. Back in', W / 2, H / 2 - Math.min(W, H) * 0.11);
    ctx.fillStyle = `rgba(${fg}, 0.7)`;
    ctx.font = `700 ${Math.round(Math.min(W, H) * 0.2)}px ${font}`;
    ctx.fillText(`${mm}:${ss}`, W / 2, H / 2 + Math.min(W, H) * 0.03);
  }

  function draw() {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, W, H);

    if (lizard) drawLizard(lizard);
    else if (session && session.mode === 'break') drawBreak();

    // Score, top right
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = `rgba(${fg}, 0.6)`;
    ctx.font = '700 30px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(`🐾 ${score}`, W - 18, 16);

    for (const r of ripples) {
      const k = r.t / 0.45;
      ctx.strokeStyle = r.hit ? `rgba(215, 70, 35, ${0.75 * (1 - k)})` : `rgba(${fg}, ${0.35 * (1 - k)})`;
      ctx.lineWidth = r.hit ? 5 : 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 12 + k * (r.hit ? 60 : 36), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // ---------- Loop ----------
  let last = 0;
  function frame(ms) {
    const time = ms / 1000;
    const dt = Math.min(0.05, last ? time - last : 0);
    last = time;
    if (!settingsOpen) update(dt, time);   // game is paused while settings are open
    updateScurry();
    draw();
    requestAnimationFrame(frame);
  }

  // ---------- Settings panel ----------
  const $ = (id) => document.getElementById(id);
  const panelEl = $('settings');

  function buildSwatches(container, items, type, isChecked, onChange) {
    for (const key of Object.keys(items)) {
      const [name, color] = items[key];
      const label = document.createElement('label');
      label.className = 'swatch';
      const input = document.createElement('input');
      input.type = type;
      input.name = container.id;
      input.value = key;
      input.checked = isChecked(key);
      const chip = document.createElement('span');
      chip.style.background = color;
      const [r, g, b] = hexRgb(color);
      chip.style.color = 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#222' : '#fff';
      label.append(input, chip, name);
      input.addEventListener('change', () => onChange(key, input));
      container.appendChild(label);
    }
  }

  function refreshLabels() {
    const [a, b] = FREQS[settings.freq];
    $('freqLabel').textContent = `every ${a}–${b} s`;
    $('sizeLabel').textContent = `${settings.size.toFixed(1)}×`;
    $('volumeLabel').textContent = `${Math.round(settings.volume * 100)}%`;
    $('sfxSub').classList.toggle('off', !settings.sfx);
    $('variationLabel').textContent = `up to +${Math.round(settings.variation * 100)}%`;
    $('varySub').classList.toggle('off', !settings.vary);
    $('playMinLabel').textContent = `${settings.playMin} min`;
    $('breakMinLabel').textContent = `${settings.breakMin} min`;
    $('breakSub').classList.toggle('off', !settings.longBreaks);
  }

  // Shrink the whole panel if it is bigger than the screen, so nothing needs scrolling
  function fitPanel() {
    const panel = panelEl.firstElementChild;
    if (!settingsOpen || !panel) return;
    const k = Math.min(1, (window.innerWidth - 24) / panel.offsetWidth, (window.innerHeight - 24) / panel.offsetHeight);
    panel.style.transform = `scale(${k})`;
  }

  function initSettingsUI() {
    $('freq').value = settings.freq;
    $('size').value = settings.size;
    $('volume').value = settings.volume;
    $('variation').value = settings.variation;
    $('vary').checked = settings.vary;
    for (const k of ['playMin', 'breakMin']) {
      $(k).value = settings[k];
      // Changing either length starts a fresh run of lizards with the new timings
      $(k).addEventListener('input', (e) => { settings[k] = +e.target.value; resetSession(); changed(); });
    }
    $('vary').addEventListener('change', (e) => { settings.vary = e.target.checked; changed(); });
    $('variation').addEventListener('input', (e) => { settings.variation = +e.target.value; changed(); });
    for (const k of ['sfx', 'scurry', 'splat', 'crunch', 'whiff', 'longBreaks']) $(k).checked = settings[k];

    $('freq').addEventListener('input', (e) => {
      settings.freq = +e.target.value;
      if (!lizard) spawnIn = Math.min(spawnIn, nextGap());
      changed();
    });
    $('size').addEventListener('input', (e) => { settings.size = +e.target.value; changed(); });
    $('volume').addEventListener('input', (e) => { settings.volume = +e.target.value; changed(); });
    $('volume').addEventListener('change', () => { audio.unlock(); if (audio.ctx && settings.sfx) audio.burst({ type: 'bandpass', f0: 2600, f1: 1800, Q: 3, gain: 0.9, attack: 0.002, dur: 0.06 }); });

    for (const k of ['sfx', 'scurry', 'splat', 'crunch', 'whiff']) {
      $(k).addEventListener('change', (e) => {
        settings[k] = e.target.checked;
        changed();
        // Preview the sound that was just switched on
        audio.unlock();
        if (e.target.checked && audio[k]) audio[k]();
      });
    }
    $('longBreaks').addEventListener('change', (e) => {
      settings.longBreaks = e.target.checked;
      resetSession();
      changed();
    });

    buildSwatches($('lizSwatches'), LIZARDS, 'checkbox', (k) => settings.lizards.includes(k), (key, input) => {
      const set = new Set(settings.lizards);
      if (input.checked) set.add(key); else set.delete(key);
      if (!set.size) { input.checked = true; return; }   // always keep at least one color
      settings.lizards = Object.keys(LIZARDS).filter((k) => set.has(k));
      changed();
    });
    buildSwatches($('bgSwatches'), BACKGROUNDS, 'radio', (k) => settings.bg === k, (key) => {
      settings.bg = key;
      changed();
    });

    $('done').addEventListener('click', closeSettings);
    panelEl.addEventListener('pointerdown', (e) => { if (e.target === panelEl) closeSettings(); });
    refreshLabels();
  }

  function changed() {
    applyAppearance();
    audio.applyVolume();
    refreshLabels();
    saveSettings();
  }

  function openSettings() {
    settingsOpen = true;
    panelEl.classList.add('open');
    fitPanel();
  }
  function closeSettings() {
    settingsOpen = false;
    panelEl.classList.remove('open');
    last = 0;
  }

  // ---------- Gear: press and hold for 3 seconds ----------
  const gear = $('gear');
  let holdTimer = 0;
  function cancelHold() {
    clearTimeout(holdTimer);
    holdTimer = 0;
    gear.classList.remove('holding');
  }
  gear.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    cancelHold();
    try { gear.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    gear.classList.add('holding');
    holdTimer = setTimeout(() => { cancelHold(); openSettings(); }, 3000);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) {
    gear.addEventListener(type, cancelHold);
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (settingsOpen) closeSettings(); else openSettings();
    }
    audio.unlock();
  });

  // ---------- Input & device setup ----------
  let wakeLock = null;
  async function keepAwake() {
    try {
      if (!wakeLock && navigator.wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } catch (e) { /* not available or denied; fine */ }
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    onTap(e.clientX, e.clientY);
    keepAwake();
  });
  // Browsers only allow sound to start from certain gestures, so try on each
  for (const type of ['pointerup', 'touchend', 'click']) {
    document.addEventListener(type, () => audio.unlock());
  }

  // Stop paws from scrolling, zooming, selecting or opening menus (the settings panel is exempt)
  const block = (e) => {
    if (e.target && e.target.closest && e.target.closest('#settings')) return;
    e.preventDefault();
  };
  for (const type of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'contextmenu', 'dblclick']) {
    document.addEventListener(type, block, { passive: false });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { last = 0; keepAwake(); }
  });
  window.addEventListener('resize', () => { resize(); fitPanel(); });

  applyAppearance();
  initSettingsUI();
  resize();
  requestAnimationFrame(frame);
})();

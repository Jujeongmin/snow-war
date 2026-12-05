// Sound, synthesised with Web Audio (no files): snow footsteps, jumps, landings, slide hiss, wind that rises with
// speed, the grapple zip, sparkles and the gift chime. Starts on the first click / key press.
declare global {
  interface Window { webkitAudioContext?: typeof AudioContext }
}

export interface GameAudio {
  on: boolean; volume: number; musicVol: number;
  start(): void;
  step(speed: number, ice: boolean): void;
  jump(kind?: 'double' | 'wall'): void;
  land(impact: number): void;
  grapple(on: boolean): void;
  climb(): void;
  gift(): void;
  slideStart(): void;
  update(speed: number, sliding: boolean, ice: boolean, airFall: number): void;
  imp(): void;
  throw(): void;
  hit(): void;
  splat(): void;
  bell(f?: number, g?: number, t0?: number): void;
  jingle(): void;
  ring(k: number): void;
  fanfare(): void;
  fail(): void;
  boom(k?: number): void;
  firework(): void;
  laugh(): void;
  scoop(): void;
  wallUp(dist01?: number): void;
  wallBreak(dist01?: number): void;
  dash(): void;
  pickup(): void;
  capture(): void;
  music(on: boolean): void;
  setMusic(lit: number, intensity: number): void;
  setVolume(v: number): void;
  setMusicVol(v: number): void;
  suspend(s: boolean): void;
}

type Loop = [AudioBufferSourceNode, BiquadFilterNode, GainNode];

export function createAudio(): GameAudio {
  let ctx: AudioContext | null = null, master: GainNode, wind: AudioBufferSourceNode, windGain: GainNode, windFilter: BiquadFilterNode,
    slide: AudioBufferSourceNode, slideGain: GainNode, slideFilter: BiquadFilterNode, noiseBuf: AudioBuffer;
  const a = { on: false, volume: 0.7, musicVol: 0.8 } as GameAudio;

  a.start = () => {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    master = ctx.createGain(); master.gain.value = a.volume; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); let b = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.6 + b * 3; } // white + a little brown
    // wind (loops forever; its loudness follows speed)
    [wind, windFilter, windGain] = loop(400, 0.6, 'bandpass');
    [slide, slideFilter, slideGain] = loop(2600, 0.8, 'bandpass');
    a.on = true;
  };
  function loop(freq: number, q: number, type: BiquadFilterType): Loop {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(f); f.connect(g); g.connect(master); src.start();
    return [src, f, g];
  }
  function burst(t0: number, dur: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'bandpass', sweep = 0) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t0); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t0 + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master); src.start(t0, Math.random() * 1.5); src.stop(t0 + dur + 0.05);
  }
  function tone(t0: number, dur: number, f0: number, f1: number, gain: number, type: OscillatorType = 'sine') {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t0); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.05);
  }

  a.step = (speed, ice) => {
    if (!a.on) return; const t = ctx.currentTime;
    if (ice) { burst(t, 0.06, 3200, 2, 0.08); tone(t, 0.04, 1800, 1500, 0.015, 'triangle'); }
    else { burst(t, 0.09, 900 + Math.random() * 400, 0.9, 0.12 + Math.min(0.1, speed * 0.008)); burst(t + 0.01, 0.05, 2400, 1.5, 0.04); }
  };
  a.jump = (kind) => {
    if (!a.on) return; const t = ctx.currentTime;
    burst(t, 0.18, 500, 0.7, 0.1, 'bandpass', 3);
    if (kind === 'double') { tone(t, 0.25, 1200, 1800, 0.05); tone(t + 0.06, 0.3, 1800, 2400, 0.04); }
    if (kind === 'wall') burst(t, 0.07, 300, 1, 0.18, 'lowpass');
  };
  a.land = (impact) => {
    if (!a.on) return; const t = ctx.currentTime, k = Math.min(1, impact / 22);
    tone(t, 0.18 + 0.15 * k, 110, 45, 0.12 + 0.3 * k);
    burst(t, 0.12 + 0.1 * k, 700, 0.8, 0.12 + 0.25 * k);
  };
  a.grapple = (on) => {
    if (!a.on) return; const t = ctx.currentTime;
    if (on) { tone(t, 0.14, 700, 2200, 0.05, 'sawtooth'); tone(t + 0.12, 0.08, 1600, 1600, 0.06, 'square'); }
    else burst(t, 0.2, 1200, 0.7, 0.08, 'bandpass', 0.4);
  };
  a.climb = () => { if (a.on) { const t = ctx.currentTime; for (let i = 0; i < 4; i++) burst(t + i * 0.09, 0.05, 1000, 1, 0.08); } };
  a.gift = () => {
    if (!a.on) return; const t = ctx.currentTime;
    [1046.5, 1318.5, 1568, 2093].forEach((f, i) => { tone(t + i * 0.08, 0.9, f, f, 0.07); tone(t + i * 0.08, 0.6, f * 2, f * 2, 0.015); });
  };
  a.slideStart = () => { if (a.on) burst(ctx.currentTime, 0.25, 1800, 0.6, 0.18, 'bandpass', 0.6); };
  // continuous sounds, every frame
  a.update = (speed, sliding, ice, airFall) => {
    if (!a.on) return; const t = ctx.currentTime;
    const w = Math.min(1, Math.max(0, (speed - 4) / 12)) ** 2 * 0.35 + Math.min(0.3, Math.max(0, airFall - 8) * 0.015);
    windGain.gain.setTargetAtTime(w, t, 0.15); windFilter.frequency.setTargetAtTime(350 + speed * 45, t, 0.2);
    slideGain.gain.setTargetAtTime(sliding ? 0.12 + Math.min(0.12, speed * 0.008) : 0, t, sliding ? 0.03 : 0.08);
    slideFilter.frequency.setTargetAtTime(ice ? 5200 : 2200 + speed * 60, t, 0.1);
  };
  // ---- more effects ----
  a.imp = () => { if (!a.on) return; const t = ctx.currentTime; tone(t, 0.12, 300, 900, 0.08, 'square'); burst(t, 0.3, 600, 0.8, 0.12, 'bandpass', 0.3); [1568, 2093, 2637].forEach((f, i) => tone(t + 0.08 + i * 0.05, 0.5, f, f, 0.05)); };
  a.throw = () => { if (a.on) burst(ctx.currentTime, 0.15, 1400, 1, 0.05, 'bandpass', 0.5); };
  a.hit = () => { if (!a.on) return; const t = ctx.currentTime; burst(t, 0.25, 900, 0.6, 0.3, 'lowpass', 0.4); tone(t, 0.2, 200, 80, 0.15); };
  a.splat = () => { if (a.on) burst(ctx.currentTime, 0.12, 1100, 0.8, 0.04); };
  a.bell = (f = 1318.5, g = 0.06, t0 = 0) => { if (!a.on) return; const t = ctx.currentTime + t0; tone(t, 1.6, f, f, g); tone(t, 1.0, f * 2.76, f * 2.76, g * 0.3); tone(t, 0.5, f * 5.4, f * 5.4, g * 0.12); };
  a.jingle = () => { if (!a.on) return; for (let i = 0; i < 10; i++) { const t = ctx.currentTime + i * 0.06; burst(t, 0.08, 5000 + Math.random() * 3000, 4, 0.05); } };
  a.ring = (k) => a.bell(880 * Math.pow(2, (k % 8) / 12 * 2), 0.07);
  a.fanfare = () => { if (!a.on) return; [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => { a.bell(f, 0.07, i * 0.12); tone(ctx.currentTime + i * 0.12, 0.9, f / 2, f / 2, 0.04, 'triangle'); }); };
  a.fail = () => { if (!a.on) return; const t = ctx.currentTime; tone(t, 0.3, 440, 330, 0.06, 'triangle'); tone(t + 0.25, 0.5, 330, 220, 0.06, 'triangle'); };
  a.boom = (k = 1) => { if (!a.on) return; const t = ctx.currentTime; burst(t, 0.6 * k, 300, 0.5, 0.35 * k, 'lowpass', 0.2); tone(t, 0.5, 90, 35, 0.3 * k); };
  a.firework = () => { if (!a.on) return; const t = ctx.currentTime + 0.3 + Math.random() * 0.3; burst(t, 0.5, 2500, 0.4, 0.12, 'bandpass', 0.2); for (let i = 0; i < 6; i++) burst(t + 0.1 + Math.random() * 0.5, 0.05, 6000, 3, 0.03); };
  a.laugh = () => { if (!a.on) return; const t = ctx.currentTime; for (let i = 0; i < 4; i++) { tone(t + i * 0.18, 0.15, 160 - i * 8, 120 - i * 8, 0.12, 'sawtooth'); } };

  // ---- snowball-fight effects (all short and mixed under throw / hit / bell) ----
  // dist01: 0 = right here, 1 = at the edge of hearing
  const fall = (d = 0) => { const k = 1 - Math.min(1, Math.max(0, d)); return k * k; };
  // packing snow: a soft squeaky crunch, two tiny grains
  a.scoop = () => { if (!a.on) return; const t = ctx.currentTime; burst(t, 0.08, 1500 + Math.random() * 500, 1.2, 0.07, 'bandpass', 0.6); burst(t + 0.03, 0.05, 3000, 2, 0.025); };
  // a wall going up: low packed thump, then two crunches as the snow settles
  a.wallUp = (d = 0) => {
    if (!a.on) return; const t = ctx.currentTime, k = fall(d); if (k < 0.02) return;
    tone(t, 0.2, 95, 50, 0.2 * k); burst(t, 0.14, 450, 0.7, 0.16 * k, 'lowpass', 0.5);
    burst(t + 0.05, 0.09, 1300, 1, 0.07 * k, 'bandpass', 0.7); burst(t + 0.12, 0.08, 1900, 1.2, 0.045 * k, 'bandpass', 0.7);
  };
  // a wall crumbling: a soft low burst and a scatter of falling lumps
  a.wallBreak = (d = 0) => {
    if (!a.on) return; const t = ctx.currentTime, k = fall(d); if (k < 0.02) return;
    burst(t, 0.3, 800, 0.5, 0.2 * k, 'lowpass', 0.3); tone(t, 0.16, 120, 55, 0.12 * k);
    for (let i = 0; i < 5; i++) burst(t + 0.04 + i * 0.045 + Math.random() * 0.03, 0.06, 900 + Math.random() * 1400, 1.2, (0.07 - i * 0.01) * k);
  };
  // dash: air rushing up past the ears, then a short snow spray
  a.dash = () => { if (!a.on) return; const t = ctx.currentTime; burst(t, 0.2, 500, 0.8, 0.13, 'bandpass', 4.5); burst(t + 0.06, 0.2, 2200, 0.6, 0.07, 'bandpass', 0.5); };
  // sack picked up: two quick rising notes (a fifth)
  a.pickup = () => { if (!a.on) return; const t = ctx.currentTime; tone(t, 0.16, 784, 784, 0.06, 'triangle'); tone(t + 0.09, 0.3, 1174.7, 1174.7, 0.06, 'triangle'); tone(t + 0.09, 0.2, 2349.3, 2349.3, 0.012); burst(t, 0.05, 6000, 4, 0.02); };
  // sack brought home: a short bright three-note call with a held top note (the long bell fanfare is kept for the match end)
  a.capture = () => {
    if (!a.on) return; const t = ctx.currentTime;
    [[783.99, 0, 0.14], [1046.5, 0.09, 0.14], [1568, 0.18, 0.55]].forEach(([f, dt, dur]) => { tone(t + dt, dur, f, f, 0.06, 'triangle'); tone(t + dt, dur * 0.7, f * 2, f * 2, 0.014); });
    tone(t + 0.18, 0.5, 1318.5, 1318.5, 0.03, 'triangle'); burst(t + 0.18, 0.12, 7000, 3, 0.025);
  };

  // ---- music: a gentle generated score; dark (minor) until districts are free, warmer as lights return,
  // faster with drums in chases and the boss fight ----
  const mus: Music = { mood: 'dark', tempo: 84, step: 0, next: 0, timer: null, gain: null, intensity: 0, lit: 0 };
  const CH_DARK = [[62, 65, 69], [58, 62, 65], [60, 64, 67], [57, 61, 64]];   // Dm Bb C A
  const CH_LIT = [[62, 66, 69], [59, 62, 66], [55, 59, 62], [57, 61, 64]];    // D Bm G A
  const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
  function pad(t: number, notes: number[], dur: number, g: number) {
    for (const m of notes) for (const det of [-4, 4]) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = mtof(m - 12); o.detune.value = det;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
      const gg = ctx.createGain(); gg.gain.setValueAtTime(0.0001, t); gg.gain.linearRampToValueAtTime(g, t + dur * 0.3); gg.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(f); f.connect(gg); gg.connect(mus.gain); o.start(t); o.stop(t + dur + 0.1);
    }
  }
  function bellN(t: number, m: number, g: number) { const f = mtof(m); for (const [k, gg, d] of [[1, 1, 1.4], [2.76, 0.25, 0.8], [5.4, 0.08, 0.4]]) { const o = ctx.createOscillator(); o.frequency.value = f * k; const e = ctx.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(g * gg, t + 0.005); e.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(e); e.connect(mus.gain); o.start(t); o.stop(t + d + 0.05); } }
  function drum(t: number, kind: 'k' | 's' | 'h') {
    if (kind === 'k') { const o = ctx.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.15); const e = ctx.createGain(); e.gain.setValueAtTime(0.35, t); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.25); o.connect(e); e.connect(mus.gain); o.start(t); o.stop(t + 0.3); }
    else { const src = ctx.createBufferSource(); src.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = kind === 'h' ? 7000 : 1800; const e = ctx.createGain(); e.gain.setValueAtTime(kind === 'h' ? 0.05 : 0.14, t); e.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'h' ? 0.05 : 0.18)); src.connect(f); f.connect(e); e.connect(mus.gain); src.start(t, Math.random()); src.stop(t + 0.2); }
  }
  function schedule() {
    const now = ctx.currentTime;
    if (mus.next < now) mus.next = now + 0.05;
    const beat = 60 / (mus.tempo + mus.intensity * 50) / 2; // eighth notes
    while (mus.next < now + 0.25) {
      const st = mus.step, bar = Math.floor(st / 16) % 4, pos = st % 16, t = mus.next;
      const lit = mus.lit > 0.5, ch = (lit ? CH_LIT : CH_DARK)[bar];
      if (pos === 0) pad(t, ch, beat * 16, 0.022);
      // a bell melody from the chord (sparser in the dark)
      const pat = lit ? [0, 2, 3, 4, 6, 8, 10, 11, 12, 14] : [0, 3, 6, 10, 12];
      if (pat.includes(pos) && Math.random() < (lit ? 0.9 : 0.75)) { const m = ch[(pos + bar) % 3] + 12 + (pos % 4 === 2 ? 12 : 0); bellN(t, m, lit ? 0.035 : 0.025); }
      if (mus.intensity > 0.3) { if (pos % 4 === 0) drum(t, 'k'); if (pos % 8 === 4) drum(t, 's'); drum(t, 'h'); if (pos % 2 === 0) bellN(t, ch[0] + 24, 0.012); }
      else if (lit && pos % 2 === 0) { drum(t, 'h'); }
      mus.step++; mus.next += beat;
    }
  }
  a.music = (on) => {
    if (!a.on) return;
    if (!mus.gain) { mus.gain = ctx.createGain(); mus.gain.gain.value = 0; mus.gain.connect(master); }
    mus.on = on; mus.gain.gain.setTargetAtTime(on ? 1.1 * a.musicVol : 0, ctx.currentTime, 0.8);
    if (on && !mus.timer) mus.timer = setInterval(schedule, 90);
  };
  a.setMusic = (lit, intensity) => { mus.lit = lit; mus.intensity += (intensity - mus.intensity) * 0.05; };
  a.setVolume = (v) => { a.volume = v; if (master) master.gain.value = v; };
  a.setMusicVol = (v) => { a.musicVol = v; if (mus.gain && mus.on) mus.gain.gain.setTargetAtTime(1.1 * v, ctx.currentTime, 0.1); };
  a.suspend = (s) => { if (ctx) { if (s) ctx.suspend(); else ctx.resume(); } };
  return a;
}

interface Music {
  mood: string; tempo: number; step: number; next: number;
  timer: ReturnType<typeof setInterval> | null; gain: GainNode | null;
  intensity: number; lit: number; on?: boolean;
}

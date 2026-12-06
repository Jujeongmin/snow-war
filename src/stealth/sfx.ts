// Sound for the stealth mission, all synthesised (no files) except radio voice lines, which play from
// vo/<id>.mp3 when present and run through the same radio chain as the squelch: band-limited, a little crushed,
// with hiss under it. Without the file the line still opens and closes the channel, so the subtitles read as radio.
type Ctx = AudioContext;

export class Sfx {
  ctx: Ctx | null = null; master!: GainNode; private noiseBuf!: AudioBuffer;
  private amb: { fire: GainNode; room: GainNode; tick: number } | null = null;
  private radioBus!: GainNode; private hiss: GainNode | null = null;
  private vo = new Map<string, AudioBuffer | null>();
  private heart = 0; private heartGain: GainNode | null = null;
  volume = 0.9;

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC(); this.ctx = ctx;
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
    this.master.connect(comp); comp.connect(ctx.destination);
    const n = ctx.sampleRate * 2; this.noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    // radio chain: bandpass 350..3200 Hz, soft clip, out
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 380; hp.Q.value = 0.8;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3100; lp.Q.value = 0.9;
    const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1700; pk.gain.value = 5; pk.Q.value = 1.2;
    const sh = ctx.createWaveShaper(); const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(x * 2.6) / Math.tanh(2.6); }
    sh.curve = curve;
    this.radioBus = ctx.createGain(); this.radioBus.gain.value = 0.9;
    this.radioBus.connect(hp); hp.connect(lp); lp.connect(pk); pk.connect(sh); sh.connect(this.master);
    this.ambience();
  }
  get t() { return this.ctx ? this.ctx.currentTime : 0; }

  private noise(dur: number, f: number, q: number, g: number, type: BiquadFilterType = 'bandpass', t0 = 0, dest?: AudioNode, attack = 0.004) {
    const ctx = this.ctx; if (!ctx) return;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const gn = ctx.createGain(); const t = this.t + t0;
    gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(g, t + attack); gn.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(fl); fl.connect(gn); gn.connect(dest ?? this.master);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  private tone(f0: number, f1: number, dur: number, g: number, type: OscillatorType = 'sine', t0 = 0, dest?: AudioNode) {
    const ctx = this.ctx; if (!ctx) return;
    const o = ctx.createOscillator(); o.type = type; const t = this.t + t0;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const gn = ctx.createGain(); gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(g, t + 0.006); gn.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(gn); gn.connect(dest ?? this.master); o.start(t); o.stop(t + dur + 0.05);
  }

  /** a footstep: soft on rugs and boards, louder when hurried */
  step(loud: number, creak: boolean) {
    const k = Math.min(1, loud / 7);
    this.noise(0.09 + k * 0.05, 180 + k * 200, 1.2, 0.08 + k * 0.28, 'lowpass');
    this.noise(0.05, 1800, 2, 0.015 + k * 0.05);
    if (creak) this.creak(0.5 + k * 0.5);
  }
  creak(k = 1) {
    const ctx = this.ctx; if (!ctx) return;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; const t = this.t;
    const f = 140 + Math.random() * 90; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * (0.7 + Math.random() * 0.2), t + 0.35);
    // judder: the board catches and slips
    const lfo = ctx.createOscillator(); lfo.frequency.value = 26 + Math.random() * 14; const lg = ctx.createGain(); lg.gain.value = 30; lfo.connect(lg); lg.connect(o.frequency);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 3;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12 * k, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    o.connect(bp); bp.connect(g); g.connect(this.master); o.start(t); lfo.start(t); o.stop(t + 0.45); lfo.stop(t + 0.45);
  }
  squeak(kind: string) {
    if (kind === 'duck') { this.tone(1300, 2100, 0.12, 0.25, 'square'); this.tone(2100, 1100, 0.18, 0.2, 'square', 0.1); }
    else if (kind === 'bell') { for (const [f, g] of [[2637, 0.18], [3520, 0.1], [5274, 0.05]]) this.tone(f, f * 0.995, 0.9, g, 'sine'); }
    else { for (let i = 0; i < 4; i++) { this.noise(0.05, 1400 + i * 300, 4, 0.22, 'bandpass', i * 0.07); this.tone(700 + i * 90, 600, 0.06, 0.08, 'triangle', i * 0.07); } }
  }
  toss() { this.noise(0.22, 900, 0.9, 0.12, 'bandpass'); }
  splat(dist: number) { const k = Math.max(0.2, 1 - dist / 14); this.noise(0.25, 500, 0.8, 0.35 * k, 'lowpass'); this.noise(0.12, 2500, 1, 0.12 * k); }
  crunch() { for (let i = 0; i < 3; i++) this.noise(0.04, 2500 + Math.random() * 1500, 1.5, 0.12, 'bandpass', i * 0.05); }
  place() { this.noise(0.25, 700, 0.6, 0.12, 'lowpass'); this.noise(0.4, 3000, 0.7, 0.03, 'highpass', 0.05); }
  rustle() { this.noise(0.6, 2200, 0.6, 0.06, 'bandpass', 0, undefined, 0.15); }
  sniff() { for (let i = 0; i < 3; i++) this.noise(0.07, 2800, 1.5, 0.05, 'bandpass', i * 0.11); }
  growl() { this.tone(90, 75, 0.7, 0.12, 'sawtooth'); }
  bark() {
    for (let i = 0; i < 2; i++) {
      const t0 = i * 0.32;
      this.tone(620, 300, 0.16, 0.32, 'sawtooth', t0); this.tone(1240, 500, 0.12, 0.12, 'square', t0);
      this.noise(0.12, 1100, 1.2, 0.2, 'bandpass', t0);
    }
  }
  gasp() { this.noise(0.35, 1500, 1.2, 0.08, 'bandpass', 0, undefined, 0.08); this.tone(520, 680, 0.25, 0.05, 'triangle'); }
  sting(kind: 'good' | 'bad' | 'done') {
    if (kind === 'bad') { this.tone(110, 98, 1.2, 0.18, 'sawtooth'); this.tone(116.5, 103, 1.2, 0.14, 'sawtooth'); this.noise(1.0, 200, 0.7, 0.2, 'lowpass'); }
    else if (kind === 'good') { this.tone(1568, 1568, 0.5, 0.06, 'sine'); this.tone(2093, 2093, 0.6, 0.05, 'sine', 0.08); }
    else { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, f, 0.8, 0.07, 'triangle', i * 0.12)); }
  }
  ui() { this.tone(1900, 1900, 0.03, 0.04, 'square'); }
  key() { this.noise(0.02, 4000, 2, 0.03 + Math.random() * 0.02, 'bandpass'); }

  // ---------------- the radio ----------------
  private squelch(open: boolean) {
    this.noise(open ? 0.09 : 0.14, 2400, 0.6, 0.18, 'bandpass', 0, this.radioBus);
    this.tone(open ? 1650 : 1250, open ? 1650 : 900, 0.05, 0.06, 'square', open ? 0 : 0.06, this.radioBus);
  }
  /** key the radio: squelch, hiss underneath, the voice line if there is a file for it; resolves when done */
  async radio(id: string, minDur: number): Promise<void> {
    const ctx = this.ctx; if (!ctx) return;
    this.squelch(true);
    // hiss bed
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.5;
    const g = ctx.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(0.035, this.t + 0.08);
    s.connect(f); f.connect(g); g.connect(this.radioBus); s.start();
    let dur = minDur;
    const buf = await this.voice(id);
    if (buf) {
      const v = ctx.createBufferSource(); v.buffer = buf; const vg = ctx.createGain(); vg.gain.value = 1.2;
      v.connect(vg); vg.connect(this.radioBus); v.start(this.t + 0.12); dur = Math.max(minDur * 0.5, buf.duration + 0.25);
    }
    await new Promise((r) => setTimeout(r, dur * 1000));
    g.gain.linearRampToValueAtTime(0, this.t + 0.05); s.stop(this.t + 0.1);
    this.squelch(false);
  }
  private async voice(id: string): Promise<AudioBuffer | null> {
    if (this.vo.has(id)) return this.vo.get(id)!;
    let b: AudioBuffer | null = null;
    try {
      const r = await fetch(`vo/${id}.mp3`);
      if (r.ok && (r.headers.get('content-type') ?? '').includes('audio')) b = await this.ctx!.decodeAudioData(await r.arrayBuffer());
    } catch { b = null; }
    this.vo.set(id, b); return b;
  }

  // ---------------- room tone ----------------
  private ambience() {
    const ctx = this.ctx!;
    // the fire's hiss and crackle
    const fire = ctx.createGain(); fire.gain.value = 0; fire.connect(this.master);
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600; s.connect(lp); lp.connect(fire); s.start();
    // wind outside
    const room = ctx.createGain(); room.gain.value = 0.035; room.connect(this.master);
    const w = ctx.createBufferSource(); w.buffer = this.noiseBuf; w.loop = true; w.playbackRate.value = 0.5;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.7;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09; const lg = ctx.createGain(); lg.gain.value = 180; lfo.connect(lg); lg.connect(wf.frequency); lfo.start();
    w.connect(wf); wf.connect(room); w.start();
    // heartbeat (louder as someone grows suspicious)
    this.heartGain = ctx.createGain(); this.heartGain.gain.value = 0; this.heartGain.connect(this.master);
    this.amb = { fire, room, tick: 0 };
  }
  /** per frame: how near the fire is (0..1), how tense things are (0..1) */
  update(dt: number, fireNear: number, tension: number) {
    if (!this.ctx || !this.amb) return;
    this.amb.fire.gain.value = 0.02 + fireNear * 0.06;
    if (Math.random() < dt * (0.6 + fireNear * 4)) this.noise(0.03, 3000 + Math.random() * 3000, 2, 0.02 + fireNear * 0.07, 'bandpass');
    // clock in the living room
    this.amb.tick += dt; if (this.amb.tick > 1) { this.amb.tick -= 1; this.noise(0.03, 3500, 6, 0.012, 'bandpass'); }
    // heart
    this.heart -= dt;
    if (tension > 0.15 && this.heart <= 0) {
      this.heart = 1.0 - tension * 0.45;
      const k = 0.15 + tension * 0.35;
      this.tone(60, 42, 0.16, k, 'sine', 0, this.heartGain!); this.tone(58, 40, 0.14, k * 0.7, 'sine', 0.17, this.heartGain!);
    }
    this.heartGain!.gain.value = 0.6;
  }
  suspend(on: boolean) { if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()); }
}

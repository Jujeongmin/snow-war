// Sound, all synthesised: sleigh bells, footsteps in snow, the whoosh of a thrown present, the chime of a delivery
// (rising with the combo), wind that grows with the sleigh's speed, and a soft music-box tune under the night.
export class Sound {
  ctx: AudioContext | null = null;
  private master!: GainNode; private wind!: GainNode; private windF!: BiquadFilterNode; private music!: GainNode;
  private noise!: AudioBuffer;
  private slideG: GainNode | null = null;
  private bellT = 0;
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0.8; this.master.connect(c.destination);
    const n = c.sampleRate * 2; this.noise = c.createBuffer(1, n, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    // wind bed
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    this.windF = c.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.frequency.value = 400; this.windF.Q.value = 0.6;
    this.wind = c.createGain(); this.wind.gain.value = 0.02;
    src.connect(this.windF); this.windF.connect(this.wind); this.wind.connect(this.master); src.start();
    this.music = c.createGain(); this.music.gain.value = 0.13; this.music.connect(this.master);
    this.loopMusic();
  }
  private get t() { return this.ctx!.currentTime; }
  private env(g: GainNode, a: number, peak: number, d: number, at = this.t) { g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + a); g.gain.exponentialRampToValueAtTime(0.0001, at + a + d); }
  private bell(f: number, vol: number, at = this.t, dest?: AudioNode) {
    const c = this.ctx!; const g = c.createGain(); g.connect(dest ?? this.master);
    for (const [m, k] of [[1, 1], [2.76, 0.45], [5.4, 0.25], [8.93, 0.12]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * m;
      const og = c.createGain(); og.gain.value = k; o.connect(og); og.connect(g); o.start(at); o.stop(at + 1.4);
    }
    this.env(g, 0.004, vol, 1.1, at);
  }
  /** a shake of sleigh bells */
  jingle(vol = 1) {
    if (!this.ctx) return;
    for (let i = 0; i < 5; i++) this.bell(2400 + Math.random() * 900, 0.05 * vol, this.t + i * 0.035 + Math.random() * 0.02);
  }
  bells(_on: boolean) { this.jingle(1); }
  private burst(f: number, q: number, vol: number, dur: number, type: BiquadFilterType = 'bandpass') {
    if (!this.ctx) return;
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = c.createGain(); s.connect(fl); fl.connect(g); g.connect(this.master);
    s.start(this.t, Math.random()); s.stop(this.t + dur + 0.05); this.env(g, 0.005, vol, dur);
  }
  step(loud: number) { this.burst(900 + Math.random() * 500, 1.2, 0.08 + loud * 0.08, 0.09); }
  jump() { this.burst(600, 0.8, 0.08, 0.15); }
  thud() { this.burst(180, 1, 0.3, 0.25, 'lowpass'); this.burst(1200, 1, 0.08, 0.12); }
  grab() { this.burst(1400, 2, 0.08, 0.08); }
  whoosh() {
    if (!this.ctx) return;
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise;
    const fl = c.createBiquadFilter(); fl.type = 'bandpass'; fl.Q.value = 2; fl.frequency.setValueAtTime(500, this.t); fl.frequency.exponentialRampToValueAtTime(2200, this.t + 0.25);
    const g = c.createGain(); s.connect(fl); fl.connect(g); g.connect(this.master); s.start(this.t, Math.random()); s.stop(this.t + 0.4); this.env(g, 0.05, 0.12, 0.3);
  }
  slide(on: boolean) {
    if (!this.ctx) return;
    if (on && !this.slideG) {
      const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
      const fl = c.createBiquadFilter(); fl.type = 'highpass'; fl.frequency.value = 1800;
      this.slideG = c.createGain(); this.slideG.gain.value = 0; this.slideG.gain.linearRampToValueAtTime(0.06, this.t + 0.1);
      s.connect(fl); fl.connect(this.slideG); this.slideG.connect(this.master); s.start();
      (this.slideG as GainNode & { src?: AudioBufferSourceNode }).src = s;
    } else if (!on && this.slideG) {
      const g = this.slideG as GainNode & { src?: AudioBufferSourceNode }; g.gain.linearRampToValueAtTime(0, this.t + 0.15); g.src?.stop(this.t + 0.2); this.slideG = null;
    }
  }
  /** Santa's laugh: three warm, falling 'ho's, a buzzy voice through two vowel formants */
  hoho() {
    if (!this.ctx) return;
    const c = this.ctx;
    [0, 0.3, 0.6].forEach((at, i) => {
      const t0 = this.t + at, f0 = 150 - i * 12;
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f0 * 0.82, t0 + 0.24);
      const g = c.createGain(); g.connect(this.master); this.env(g, 0.03, 0.22, 0.22, t0);
      for (const [ff, q, k] of [[500, 5, 1], [900, 6, 0.5]]) { const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = q; const kg = c.createGain(); kg.gain.value = k; o.connect(bp); bp.connect(kg); kg.connect(g); }
      o.start(t0); o.stop(t0 + 0.32);
    });
  }
  /** a present down a chimney: a bright arpeggio, one note higher for every link in the combo */
  deliver(combo: number) {
    if (!this.ctx) return;
    const base = 523.25 * Math.pow(2, Math.min(7, combo - 1) / 12 * 2);
    [0, 4, 7, 12].forEach((s, i) => this.bell(base * Math.pow(2, s / 12) / 2, 0.12, this.t + i * 0.07));
    this.jingle(0.8);
  }
  update(dt: number, sleighSpeed: number) {
    if (!this.ctx) return;
    const k = Math.min(1, sleighSpeed / 24);
    this.wind.gain.setTargetAtTime(0.02 + k * 0.12, this.t, 0.3);
    this.windF.frequency.setTargetAtTime(400 + k * 900, this.t, 0.3);
    if (sleighSpeed > 1) { this.bellT -= dt; if (this.bellT <= 0) { this.bellT = 0.45 - k * 0.15; this.jingle(0.5); } }
  }
  // an original music-box tune in G major, slow, looped
  private loopMusic() {
    const c = this.ctx!; if (!c) return;
    const N = [67, 71, 74, 76, 74, 71, 69, 67, 64, 67, 69, 71, 69, 67, 62, 0, 67, 71, 74, 79, 78, 76, 74, 71, 72, 71, 69, 67, 69, 71, 67, 0];
    const bass = [43, 43, 40, 40, 36, 36, 38, 38];
    const beat = 0.42, t0 = this.t + 0.2;
    N.forEach((m, i) => { if (m) this.bell(440 * Math.pow(2, (m - 69) / 12) / 2, 0.5, t0 + i * beat, this.music); });
    bass.forEach((m, i) => this.bell(440 * Math.pow(2, (m - 69) / 12), 0.35, t0 + i * beat * 4, this.music));
    setTimeout(() => this.loopMusic(), (N.length * beat) * 1000);
  }
}

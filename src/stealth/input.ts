// Controls. Keyboard and mouse: WASD, mouse look (pointer lock), C or Ctrl crouch (toggle), Shift run, hold E to
// do things, hold the left button to aim a snowball and let go to throw, Tab for the laptop.
// Touch: left thumb moves (a stick appears where it lands), right thumb drags the view, buttons on the right.
export interface Pad {
  mx: number; my: number;       // stick, camera space (x right, y forward), length 0..1
  run: boolean; crouch: boolean; use: boolean; aim: boolean;
  /** one-shot presses, cleared by take() */
  pressed: Set<'toss' | 'laptop' | 'crouch' | 'confirm' | 'back' | 'map'>;
}

export class Input {
  yaw = 0; pitch = 0;
  pad: Pad = { mx: 0, my: 0, run: false, crouch: false, use: false, aim: false, pressed: new Set() };
  touch = false; sens = 1;
  private keys = new Set<string>();
  private el: HTMLElement;
  enabled = true;
  /** true while the game wants mouse look (pointer lock) */
  lookWanted = false;
  constructor(el: HTMLElement) {
    this.el = el;
    this.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    addEventListener('keydown', (e) => {
      if (e.code === 'Tab') e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyC' || e.code === 'ControlLeft') this.pad.pressed.add('crouch');
      if (e.code === 'Tab' || e.code === 'KeyQ') this.pad.pressed.add('laptop');
      if (e.code === 'KeyM') this.pad.pressed.add('map');
      if (e.code === 'Enter' || e.code === 'Space') this.pad.pressed.add('confirm');
      if (e.code === 'Escape') this.pad.pressed.add('back');
      if (e.code === 'KeyF') this.pad.pressed.add('toss');
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.pad.aim = false; this.pad.use = false; });
    el.addEventListener('mousedown', (e) => {
      if (this.touch) return;
      if (this.lookWanted && document.pointerLockElement !== el) { void el.requestPointerLock?.(); return; }
      if (e.button === 0) this.pad.aim = true;
    });
    addEventListener('mouseup', (e) => { if (e.button === 0 && this.pad.aim) { this.pad.aim = false; this.pad.pressed.add('toss'); } });
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== el || !this.enabled) return;
      this.yaw -= e.movementX * 0.0022 * this.sens; this.pitch -= e.movementY * 0.0022 * this.sens; this.clampPitch();
    });
    if (this.touch) this.setupTouch();
  }
  private clampPitch() { this.pitch = Math.max(-1.35, Math.min(1.25, this.pitch)); }
  get locked() { return document.pointerLockElement === this.el; }
  lock() { if (!this.touch) void this.el.requestPointerLock?.(); }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  /** read the keyboard into the pad (call each frame) */
  poll() {
    if (this.touch) return;
    const k = this.keys;
    const x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const y = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const l = Math.hypot(x, y) || 1; this.pad.mx = x / l; this.pad.my = y / l;
    this.pad.run = k.has('ShiftLeft') || k.has('ShiftRight');
    this.pad.use = k.has('KeyE');
  }
  take() { const p = new Set(this.pad.pressed); this.pad.pressed.clear(); return p; }

  // ---------------- touch ----------------
  private stickId = -1; private lookId = -1; private sx = 0; private sy = 0; private lx = 0; private ly = 0; private edgeT = 0;
  stickEl!: HTMLElement; knobEl!: HTMLElement;
  private setupTouch() {
    // the stick rests bottom-left and jumps to wherever the left thumb lands
    const st = document.createElement('div'); st.id = 'stick'; st.className = 'home'; st.innerHTML = '<i></i>'; document.body.appendChild(st);
    this.stickEl = st; this.knobEl = st.firstElementChild as HTMLElement;
    const R = 52;
    this.el.addEventListener('touchstart', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.clientX < innerWidth * 0.42 && this.stickId < 0) {
          this.stickId = t.identifier; this.sx = t.clientX; this.sy = t.clientY;
          st.classList.remove('home'); st.style.left = this.sx + 'px'; st.style.top = this.sy + 'px'; this.knobEl.style.transform = '';
        } else if (this.lookId < 0) { this.lookId = t.identifier; this.lx = t.clientX; this.ly = t.clientY; }
      }
      e.preventDefault();
    }, { passive: false });
    this.el.addEventListener('touchmove', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.stickId) {
          let dx = t.clientX - this.sx, dy = t.clientY - this.sy; const l = Math.hypot(dx, dy);
          if (l > R) { dx *= R / l; dy *= R / l; }
          this.knobEl.style.transform = `translate(${dx}px,${dy}px)`;
          const k = Math.min(1, l / R), dead = 0.15, m = k < dead ? 0 : (k - dead) / (1 - dead);
          this.pad.mx = l > 0 ? dx / Math.max(l, 1e-6) * Math.min(1, m / 0.75) : 0; this.pad.my = l > 0 ? -dy / Math.max(l, 1e-6) * Math.min(1, m / 0.75) : 0;
          this.pad.run = false; if (k > 0.98) { this.edgeT += 1; if (this.edgeT > 20) this.pad.run = true; } else this.edgeT = 0;
          st.classList.toggle('run', this.pad.run);
        } else if (t.identifier === this.lookId && this.enabled) {
          const dx = t.clientX - this.lx, dy = t.clientY - this.ly; this.lx = t.clientX; this.ly = t.clientY;
          this.yaw -= dx * 0.0062 * this.sens; this.pitch -= dy * 0.0052 * this.sens; this.clampPitch();
        }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.stickId) { this.stickId = -1; this.pad.mx = this.pad.my = 0; this.pad.run = false; st.className = 'home'; st.style.left = st.style.top = ''; this.knobEl.style.transform = ''; }
        if (t.identifier === this.lookId) this.lookId = -1;
      }
    };
    this.el.addEventListener('touchend', end); this.el.addEventListener('touchcancel', end);
  }
  /** wire an on-screen button: hold (sets a pad flag while held) or tap (one-shot) */
  button(el: HTMLElement, kind: 'use' | 'aim' | 'crouch' | 'laptop' | 'map') {
    const down = (e: Event) => {
      e.preventDefault(); e.stopPropagation(); el.classList.add('on');
      if (kind === 'use') this.pad.use = true;
      else if (kind === 'aim') this.pad.aim = true;
      else this.pad.pressed.add(kind);
    };
    const up = (e: Event) => {
      e.preventDefault(); e.stopPropagation(); el.classList.remove('on');
      if (kind === 'use') this.pad.use = false;
      if (kind === 'aim' && this.pad.aim) { this.pad.aim = false; this.pad.pressed.add('toss'); }
    };
    el.addEventListener('touchstart', down, { passive: false }); el.addEventListener('touchend', up, { passive: false }); el.addEventListener('touchcancel', up);
    el.addEventListener('mousedown', down); el.addEventListener('mouseup', up);
  }
}

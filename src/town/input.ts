// Controls. Keyboard and mouse: WASD, mouse look (pointer lock), Space jump, Shift sprint, E use, F sleigh, click
// drop a gift. Touch: a stick that appears under the left thumb, drag anywhere else to look, buttons on the right.
export type Press = 'jump' | 'use' | 'sleigh' | 'drop' | 'back' | 'map' | 'e1' | 'e2' | 'e3' | 'dance';

export class Input {
  mx = 0; my = 0; sprint = false; jumpHeld = false; fire = false; downHeld = false;
  /** seconds since the player last moved the view */
  idle = 0;
  yaw = 0; pitch = -0.25; sens = 1;
  touch = matchMedia('(pointer: coarse)').matches;
  readonly keys = new Set<string>();
  private pressed = new Set<Press>();
  private canvas: HTMLCanvasElement;
  private stickId = -1; private lookId = -1; private sx = 0; private sy = 0; private lx = 0; private ly = 0;
  stickEl: HTMLElement | null = null; knobEl: HTMLElement | null = null;
  lookWanted = false;
  /** look by dragging with the left button when the mouse is not locked (the hunt locks only on Tab) */
  dragLook = false;
  /** how far the mouse moved while the button was down (a drag, not a click) */
  dragged = 0;
  /** the held button went down on the game canvas (a drag on a window or slider above it never turns the view) */
  private downOnCanvas = false;
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'Space') this.pressed.add('jump');
      if (e.code === 'KeyE') this.pressed.add('use');
      if (e.code === 'KeyF') this.pressed.add('sleigh');
      if (e.code === 'Digit1') this.pressed.add('e1');
      if (e.code === 'Digit2') this.pressed.add('e2');
      if (e.code === 'Digit3') this.pressed.add('e3');
      if (e.code === 'KeyG') this.pressed.add('dance');
      if (e.code === 'Escape') this.pressed.add('back');
      if (e.code === 'KeyM' || e.code === 'Tab') { this.pressed.add('map'); e.preventDefault(); }
      if (e.code === 'Space' || e.code === 'Tab') e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.fire = false; });
    canvas.addEventListener('mousedown', (e) => {
      if (this.touch) return;
      this.dragged = 0; this.downOnCanvas = true;
      if (this.lookWanted && document.pointerLockElement !== canvas) { this.lock(); return; }
      if (e.button === 0) { this.fire = true; this.pressed.add('drop'); }
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) { this.fire = false; this.downOnCanvas = false; } });
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas) {
        if (!this.dragLook || this.touch || !this.downOnCanvas || !(e.buttons & 1)) return;
        this.dragged += Math.abs(e.movementX) + Math.abs(e.movementY); this.look(e.movementX * 0.004, e.movementY * 0.004); return;
      }
      this.look(e.movementX * 0.0022, e.movementY * 0.0022);
    });
    // touch
    canvas.addEventListener('touchstart', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.clientX < innerWidth * 0.42 && this.stickId < 0) {
          this.stickId = t.identifier; this.sx = t.clientX; this.sy = t.clientY;
          if (this.stickEl) { this.stickEl.className = ''; this.stickEl.style.left = this.sx + 'px'; this.stickEl.style.top = this.sy + 'px'; }
        } else if (this.lookId < 0) { this.lookId = t.identifier; this.lx = t.clientX; this.ly = t.clientY; }
      }
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.stickId) {
          const dx = t.clientX - this.sx, dy = t.clientY - this.sy, l = Math.hypot(dx, dy), R = 56, k = Math.min(1, l / R);
          this.mx = l > 4 ? (dx / l) * k : 0; this.my = l > 4 ? (-dy / l) * k : 0;
          this.sprint = k > 0.96;
          if (this.knobEl) this.knobEl.style.transform = `translate(${(dx / Math.max(l, 1)) * Math.min(l, R)}px, ${(dy / Math.max(l, 1)) * Math.min(l, R)}px)`;
        } else if (t.identifier === this.lookId) {
          this.look((t.clientX - this.lx) * 0.006, (t.clientY - this.ly) * 0.005); this.lx = t.clientX; this.ly = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.stickId) { this.stickId = -1; this.mx = this.my = 0; this.sprint = false; if (this.stickEl) { this.stickEl.className = 'home'; this.stickEl.style.left = this.stickEl.style.top = ''; } if (this.knobEl) this.knobEl.style.transform = ''; }
        if (t.identifier === this.lookId) this.lookId = -1;
      }
    };
    canvas.addEventListener('touchend', end); canvas.addEventListener('touchcancel', end);
  }
  look(dx: number, dy: number) {
    if (Math.abs(dx) + Math.abs(dy) > 0.0005) this.idle = 0;
    this.yaw -= dx * this.sens; this.pitch = Math.max(-1.25, Math.min(0.75, this.pitch - dy * this.sens));
  }
  /** a touch button: press on touchstart, `hold` keeps a flag while it is down */
  button(el: HTMLElement, kind: Press, hold?: 'jumpHeld' | 'fire') {
    el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); this.pressed.add(kind); if (hold) this[hold] = true; el.classList.add('on'); }, { passive: false });
    const up = (e: TouchEvent) => { e.preventDefault(); if (hold) this[hold] = false; el.classList.remove('on'); };
    el.addEventListener('touchend', up); el.addEventListener('touchcancel', up);
  }
  lock() { if (!this.touch) this.canvas.requestPointerLock?.()?.catch?.(() => {}); }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  get locked() { return document.pointerLockElement === this.canvas; }
  poll() {
    if (this.touch) return;
    const k = this.keys;
    let x = 0, y = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    const l = Math.hypot(x, y) || 1; this.mx = x / l; this.my = y / l;
    this.sprint = k.has('ShiftLeft') || k.has('ShiftRight');
    this.jumpHeld = k.has('Space');
    this.downHeld = k.has('KeyC') || k.has('ControlLeft');
  }
  take() { const p = new Set(this.pressed); this.pressed.clear(); return p; }
  press(p: Press) { this.pressed.add(p); }
}

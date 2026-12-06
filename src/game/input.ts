// Controls for the snowball war.
// PC: WASD move, mouse aim (pointer lock), left click hold = pack / release = throw, R hold = scoop snow,
//     right click = snow wall, Shift = dash, Space = jump, E = drop the sack.
// Touch: floating stick on the left, drag anywhere else on the right to aim, buttons for the rest.
// Gamepad: left stick move, right stick aim, RT throw, X scoop, LT wall, B dash, A jump, Y drop, Start menu.

export interface Controls {
  x: number; y: number;            // move, camera-relative (y = forward)
  fire: boolean; scoop: boolean;   // held
  wall: boolean; dash: boolean; jump: boolean; drop: boolean; // pressed since the last read
  touch: boolean; pad: boolean; locked: boolean;
  /** seconds since the player last turned the camera by hand (touch drag, mouse, right stick) */
  idleLook: number;
}
export interface Look { look(dx: number, dy: number): void }

export interface Input {
  read(dt: number): Controls;
  lock(): void; unlock(): void;
  onMenu?: () => void;
  showTouch(on: boolean): void;
  setCarry(on: boolean): void;
  sens: { mouse: number; touch: number; pad: number; invert: boolean };
}

export function createInput(canvas: HTMLCanvasElement, cam: Look): Input {
  const keys = new Set<string>(), edge = new Set<string>();
  const c: Controls = { x: 0, y: 0, fire: false, scoop: false, wall: false, dash: false, jump: false, drop: false, touch: false, pad: false, locked: false, idleLook: 99 };
  const sens = { mouse: 1, touch: 1, pad: 1, invert: false };
  let mouseFire = false;
  const tb = { fire: false, scoop: false };
  let lookedAt = -99;
  const look = (dx: number, dy: number) => { if (dx || dy) lookedAt = performance.now(); cam.look(dx, sens.invert ? -dy : dy); };
  const press = (k: string) => edge.add(k);

  const GAME = ['Space', 'Tab', 'ShiftLeft', 'ShiftRight'];
  addEventListener('keydown', (e) => {
    if (GAME.includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space') press('jump');
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') press('dash');
    if (e.code === 'KeyE') press('drop');
    if (e.code === 'KeyQ' || e.code === 'KeyF') press('wall');
    if (e.code === 'Escape' || e.code === 'KeyP') api.onMenu && api.onMenu();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); mouseFire = false; });
  canvas.addEventListener('mousedown', (e) => {
    if (!c.locked) return;
    if (e.button === 0) mouseFire = true;
    if (e.button === 2) press('wall');
  });
  addEventListener('mouseup', (e) => { if (e.button === 0) mouseFire = false; });
  addEventListener('mousemove', (e) => { if (c.locked) look(e.movementX * sens.mouse, e.movementY * sens.mouse); });
  addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('pointerlockchange', () => {
    c.locked = document.pointerLockElement === canvas;
    if (!c.locked) mouseFire = false;
  });

  // ---- touch ----
  const ui = document.createElement('div'); ui.id = 'touch'; document.body.appendChild(ui);
  ui.innerHTML = `<div id="stickBase"><div id="stickKnob"></div></div>
    <button class="tb" id="tFire" data-k="fire">던지기</button>
    <button class="tb" id="tScoop" data-k="scoop">모으기</button>
    <button class="tb" id="tWall" data-k="wall">눈벽</button>
    <button class="tb" id="tDash" data-k="dash">돌진</button>
    <button class="tb" id="tJump" data-k="jump">점프</button>
    <button class="tb" id="tDrop" data-k="drop">자루</button>`;
  const base = ui.querySelector<HTMLElement>('#stickBase'), knob = ui.querySelector<HTMLElement>('#stickKnob');
  let stickId: number | null = null, lookId: number | null = null, fireLookId: number | null = null;
  let sx = 0, sy = 0, tx = 0, ty = 0, lx = 0, ly = 0, fx = 0, fy = 0;
  const RAD = 60;
  addEventListener('touchstart', (e) => {
    c.touch = true; document.body.classList.add('touch');
    for (const t of e.changedTouches) {
      const el = (t.target as Element).closest?.('.tb') as HTMLElement | null;
      if (el) {
        const k = el.dataset.k; el.classList.add('on');
        if (k === 'fire') { tb.fire = true; fireLookId = t.identifier; fx = t.clientX; fy = t.clientY; } // drag the throw button to aim
        else if (k === 'scoop') tb.scoop = true; else press(k);
        continue;
      }
      if ((t.target as Element).closest?.('.ui, button, a, input')) continue;
      if (stickId === null && t.clientX < innerWidth * 0.42) {
        stickId = t.identifier; sx = t.clientX; sy = t.clientY;
        base.style.left = sx + 'px'; base.style.top = sy + 'px'; base.classList.add('on'); knob.style.transform = 'translate(-50%,-50%)';
      } else if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
    }
  }, { passive: true });
  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) {
        let dx = t.clientX - sx, dy = t.clientY - sy; const l = Math.hypot(dx, dy);
        if (l > RAD) { dx *= RAD / l; dy *= RAD / l; }
        tx = dx / RAD; ty = -dy / RAD;
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      } else if (t.identifier === lookId) { look((t.clientX - lx) * 1.5 * sens.touch, (t.clientY - ly) * 1.5 * sens.touch); lx = t.clientX; ly = t.clientY; }
      else if (t.identifier === fireLookId) { look((t.clientX - fx) * 1.2 * sens.touch, (t.clientY - fy) * 1.2 * sens.touch); fx = t.clientX; fy = t.clientY; }
    }
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  const end = (e: TouchEvent) => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) { stickId = null; tx = ty = 0; base.classList.remove('on'); }
      if (t.identifier === lookId) lookId = null;
      if (t.identifier === fireLookId) fireLookId = null;
      const el = (t.target as Element).closest?.('.tb') as HTMLElement | null;
      if (el) { el.classList.remove('on'); if (el.dataset.k === 'fire') tb.fire = false; if (el.dataset.k === 'scoop') tb.scoop = false; }
    }
  };
  addEventListener('touchend', end); addEventListener('touchcancel', end);

  // ---- gamepad ----
  const padPrev: boolean[] = [];
  const getPad = () => { const l = navigator.getGamepads ? navigator.getGamepads() : []; for (const g of l) if (g && g.connected) return g; return null; };

  const api: Input = {
    sens,
    read(dt) {
      let x = 0, y = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) y += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) y -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
      let fire = mouseFire || tb.fire, scoop = keys.has('KeyR') || tb.scoop;
      const gp = getPad();
      c.pad = !!gp;
      if (gp) {
        const dz = (v: number) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84);
        const gx = dz(gp.axes[0] || 0), gy = -dz(gp.axes[1] || 0);
        if (gx || gy) { x = gx; y = gy; }
        const ax = dz(gp.axes[2] || 0), ay = dz(gp.axes[3] || 0);
        if (ax || ay) look(ax * Math.abs(ax) * 900 * dt * sens.pad, ay * Math.abs(ay) * 650 * dt * sens.pad);
        const b = (i: number) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.4));
        fire = fire || b(7) || b(5); scoop = scoop || b(2);
        const edges: [number, string][] = [[0, 'jump'], [1, 'dash'], [6, 'wall'], [4, 'wall'], [3, 'drop'], [9, 'menu']];
        for (const [i, k] of edges) { if (b(i) && !padPrev[i]) { if (k === 'menu') api.onMenu && api.onMenu(); else press(k); } padPrev[i] = b(i); }
      }
      if (tx || ty) {
        // thumbs rarely push a stick to its rim: a small dead zone, then full speed from about 60% out
        const l = Math.hypot(tx, ty), k = l < 0.12 ? 0 : Math.min(1, (l - 0.12) / 0.48) / l;
        x = tx * k; y = ty * k;
      }
      const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      c.x = x; c.y = y; c.fire = fire; c.scoop = scoop; c.idleLook = (performance.now() - lookedAt) / 1000;
      c.wall = edge.has('wall'); c.dash = edge.has('dash'); c.jump = edge.has('jump'); c.drop = edge.has('drop');
      edge.clear();
      return c;
    },
    lock() { try { const r = canvas.requestPointerLock?.() as unknown as Promise<void> | undefined; r?.catch?.(() => {}); } catch { /* not allowed here */ } },
    unlock() { if (document.pointerLockElement) document.exitPointerLock(); },
    showTouch(on) { ui.style.display = on ? '' : 'none'; },
    setCarry(on) { ui.classList.toggle('carry', on); },
  };
  return api;
}

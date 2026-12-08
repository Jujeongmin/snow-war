// Drawing bits the 2D minigames share: the felt mitten that shows what to do the first time, and the first-time flag.

/** a red felt mitten with a white cuff at (x, y), fingertip up; press squashes it a little */
export function mitten(g: CanvasRenderingContext2D, x: number, y: number, press: boolean) {
  g.save(); g.translate(x, y); g.scale(press ? 0.9 : 1, press ? 0.9 : 1); g.rotate(-0.3); g.globalAlpha = 0.92;
  g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 8; g.shadowOffsetY = press ? 2 : 8;
  g.fillStyle = '#c8322b'; g.beginPath(); g.roundRect(-16, -8, 32, 44, 14); g.fill(); // palm
  g.beginPath(); g.ellipse(-18, 12, 8, 13, -0.5, 0, Math.PI * 2); g.fill(); // thumb
  g.shadowColor = 'transparent'; g.fillStyle = '#f4efe6'; g.beginPath(); g.roundRect(-18, 30, 36, 14, 7); g.fill(); // cuff
  g.fillStyle = '#a92822'; g.beginPath(); g.arc(0, -4, 9, Math.PI, 0); g.fill();
  g.restore();
}

/** true the first time this minigame is opened on this device; marks it seen when `seen()` is called */
export function firstTime(kind: string) {
  const key = 'mg-hint-' + kind;
  return { show: !localStorage.getItem(key), seen: () => localStorage.setItem(key, '1') };
}

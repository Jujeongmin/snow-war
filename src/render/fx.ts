// Feel effects: snow puffs (footsteps, landings, slide spray, wall climbs), gold sparkles (double jump, gifts),
// and speed lines at the edges of the screen when running fast.
import * as THREE from 'three';

export function createFx(scene) {
  // ---- particles: one pool of soft round sprites updated on the CPU ----
  const N = 2600;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N), alpha = new Float32Array(N);
  const vel = new Float32Array(N * 3), life = new Float32Array(N), max = new Float32Array(N), grav = new Float32Array(N), size0 = new Float32Array(N), grow = new Float32Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uPx: { value: 1 } },
    vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; uniform float uPx; varying float vA; varying vec3 vC;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = uPx * size * 190.0 / -mv.z; vA = alpha; vC = color; }`,
    fragmentShader: 'varying float vA; varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vC, vA * smoothstep(0.5, 0.15, d)); }',
  });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false; scene.add(points);
  let next = 0;
  function emit(x, y, z, vx, vy, vz, s, l, c = [0.92, 0.95, 1.0], g = 6, gr = 0.9) {
    const i = next; next = (next + 1) % N;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    size0[i] = s; size[i] = s; life[i] = l; max[i] = l; grav[i] = g; grow[i] = gr; alpha[i] = 0.8;
  }
  const rnd = (a) => (Math.random() - 0.5) * 2 * a;

  // ---- speed lines: a full-screen overlay drawn after the scene ----
  const overlay = new THREE.Scene(), ocam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const lineMat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uK: { value: 0 }, uAspect: { value: 1 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 vP; uniform float uT; uniform float uK; uniform float uAspect;
      float h(float n){ return fract(sin(n) * 43758.5453); }
      void main(){
        vec2 p = vec2(vP.x * uAspect, vP.y);
        float a = atan(p.y, p.x), r = length(p);
        float k = floor(a * 60.0);
        float seed = h(k), seed2 = h(k + 17.0);
        float on = step(0.55, seed);
        float flow = fract(seed2 - uT * (1.4 + seed * 1.6));
        float streak = smoothstep(0.0, 0.08, flow) * smoothstep(0.5, 0.1, flow);
        float thin = smoothstep(0.5, 0.0, abs(fract(a * 60.0) - 0.5) * 2.0 - 0.6);
        float edge = smoothstep(0.55, 1.15, r);
        float v = on * streak * thin * edge * uK;
        gl_FragColor = vec4(vec3(0.85, 0.92, 1.0) * v, v * 0.6);
      }`,
  });
  overlay.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lineMat));

  let stepAcc = 0;
  const FW = [[3, 0.6, 0.5], [3, 2.4, 0.6], [0.6, 1.6, 3], [0.8, 3, 1.2], [2.6, 0.8, 2.6], [3, 3, 3]];
  return {
    // a sphere of sparks
    burst(p, n = 60, cols = FW, speed = 8, life = 1.2, grav = 3, size = 0.12) {
      for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = speed * (0.6 + Math.random() * 0.4), r = Math.sqrt(1 - u * u); emit(p[0], p[1], p[2], Math.cos(a) * r * s, u * s, Math.sin(a) * r * s, size, life * (0.7 + Math.random() * 0.5), cols[i % cols.length], grav, -0.3); }
    },
    firework(p) { const c = FW[Math.floor(Math.random() * FW.length)]; this.burst(p, 90, [c, c, [3, 3, 2.5]], 14, 1.6, 4, 0.22); },
    smoke(p, n = 30) { for (let i = 0; i < n; i++) emit(p[0] + rnd(0.3), p[1] + 0.5 + rnd(0.3), p[2] + rnd(0.3), rnd(2), 1 + Math.random() * 2, rnd(2), 0.3, 1.0, [0.12, 0.06, 0.16], -1, 2.5); },
    trail(p, c = [1.6, 1.2, 0.5], n = 1, spread = 0.4) { for (let i = 0; i < n; i++) emit(p[0] + rnd(spread), p[1] + rnd(spread), p[2] + rnd(spread), rnd(0.5), rnd(0.5), rnd(0.5), 0.09, 0.8, c, 0.5, -0.5); },
    setPixelRatio(pr) { mat.uniforms.uPx.value = pr; },
    // per frame: Santa's state drives the emitters
    update(dt, t, P, info) {
      const x = P.pos[0], y = P.pos[1], z = P.pos[2], sp = Math.hypot(P.vel[0], P.vel[2]);
      const bx = sp > 0.1 ? -P.vel[0] / sp : 0, bz = sp > 0.1 ? -P.vel[2] / sp : 0;
      if (P.ground && !P.sliding && sp > 2.5) {
        // a puff at every step
        stepAcc += sp * dt;
        const stride = 0.55 + sp * 0.06;
        if (stepAcc > stride) {
          stepAcc = 0;
          const n = sp > 9 ? 4 : 2;
          for (let k = 0; k < n; k++) emit(x + rnd(0.15), y + 0.05, z + rnd(0.15), bx * sp * 0.15 + rnd(0.6), 1 + Math.random() * 1.5, bz * sp * 0.15 + rnd(0.6), 0.09 + Math.random() * 0.05, 0.45, P.ice ? [0.75, 0.88, 1.0] : undefined);
          info.onStep && info.onStep(sp);
        }
      }
      if (P.sliding) {
        // a spray of snow to both sides, thicker at speed
        const n = Math.ceil(dt * (40 + sp * 8));
        const sx = -bz, sz = bx;
        for (let k = 0; k < n; k++) {
          const s = Math.random() < 0.5 ? 1 : -1;
          emit(x + bx * 0.3 + rnd(0.1), y + 0.08, z + bz * 0.3 + rnd(0.1), sx * s * (1.5 + Math.random() * 2) + bx * 1.5, 1.5 + Math.random() * 2.5, sz * s * (1.5 + Math.random() * 2) + bz * 1.5, 0.1 + Math.random() * 0.08, 0.6, P.ice ? [0.8, 0.9, 1.0] : undefined, 7);
        }
      }
      if (P.climb && Math.random() < dt * 30) emit(x + rnd(0.2), y + 0.1, z + rnd(0.2), rnd(0.5), -1, rnd(0.5), 0.08, 0.5);
      for (const e of info.events) {
        if (e[0] === 'land') {
          const k = Math.min(1, (e[1] || 0) / 20), n = Math.round(10 + 28 * k);
          for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; emit(x, y + 0.05, z, Math.cos(a) * (2 + 4 * k), 0.6 + Math.random() * 1.6 * (0.4 + k), Math.sin(a) * (2 + 4 * k), 0.12 + 0.08 * k, 0.6 + 0.3 * k, undefined, 4, 2.5); }
        } else if (e[0] === 'doubleJump') {
          for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; emit(x, y + 0.4, z, Math.cos(a) * 3.5, rnd(0.6) - 1, Math.sin(a) * 3.5, 0.07, 0.5, [1.6, 1.25, 0.5], 0, -0.5); }
        } else if (e[0] === 'jump' || e[0] === 'wallJump' || e[0] === 'climb') {
          for (let i = 0; i < 8; i++) emit(x + rnd(0.2), y + 0.05, z + rnd(0.2), rnd(1.5), 0.5 + Math.random(), rnd(1.5), 0.1, 0.45);
        } else if (e[0] === 'slideStart') {
          for (let i = 0; i < 14; i++) emit(x + rnd(0.2), y + 0.1, z + rnd(0.2), rnd(2.5) + bx, 1 + Math.random() * 2, rnd(2.5) + bz, 0.12, 0.55);
        } else if (e[0] === 'gift') {
          const g = e[1]; if (!g) continue;
          for (let i = 0; i < 60; i++) { const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = 3 + Math.random() * 4; emit(g[0], g[1] + 0.6, g[2], Math.cos(a) * Math.sqrt(1 - u * u) * s, u * s + 2, Math.sin(a) * Math.sqrt(1 - u * u) * s, 0.08, 1.0, i % 2 ? [1.8, 1.3, 0.5] : [1.6, 0.4, 0.4], 3, -0.4); }
        }
      }
      // integrate
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) { alpha[i] = 0; continue; }
        life[i] -= dt;
        const k = Math.max(0, life[i] / max[i]);
        vel[i * 3 + 1] -= grav[i] * dt;
        const drag = Math.exp(-dt * 2.5);
        vel[i * 3] *= drag; vel[i * 3 + 2] *= drag;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        size[i] = size0[i] * (1 + grow[i] * (1 - k));
        alpha[i] = 0.6 * k * Math.min(1, (max[i] - life[i]) * 20);
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.size.needsUpdate = true; geo.attributes.alpha.needsUpdate = true; geo.attributes.color.needsUpdate = true;
      // speed lines
      lineMat.uniforms.uT.value = t;
      const k = Math.min(1, Math.max(0, (sp - 9.5) / 6)) + (P.grapple ? 0.25 : 0) + (P.vel[1] < -18 ? 0.5 : 0);
      lineMat.uniforms.uK.value += (Math.min(1, k) - lineMat.uniforms.uK.value) * Math.min(1, dt * 6);
    },
    drawOverlay(renderer, aspect) {
      if (lineMat.uniforms.uK.value < 0.01) return;
      lineMat.uniforms.uAspect.value = aspect;
      const ac = renderer.autoClear; renderer.autoClear = false;
      renderer.render(overlay, ocam);
      renderer.autoClear = ac;
    },
  };
}

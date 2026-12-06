// Night sky: deep blue gradient with procedural stars, a big moon, an aurora ribbon and falling snow around the camera.
import * as THREE from 'three';

export const SNOW_COVER = 32;
/**
 * Keep the falling snow out of roofed rooms: rects (x0, z0, x1, z1) with the height of the roof over each. Looks up the
 * snowfall by name, so the arena can call it without a handle on the sky. Pass [] to clear.
 */
export function setSnowCover(scene: THREE.Scene, rects: { x0: number; z0: number; x1: number; z1: number; y: number }[]) {
  const snow = scene.getObjectByName('snowfall') as THREE.Points | undefined;
  const m = snow?.material as THREE.ShaderMaterial | undefined;
  if (!m?.uniforms?.uCover) return false;
  const n = Math.min(SNOW_COVER, rects.length);
  for (let i = 0; i < n; i++) { const r = rects[i]; m.uniforms.uCover.value[i].set(r.x0, r.z0, r.x1, r.z1); m.uniforms.uCoverY.value[i] = r.y; }
  m.uniforms.uCoverN.value = n;
  return true;
}

export function buildSky(scene: THREE.Scene, opts: { snow?: number } = {}) {
  const R = 900;
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 }, uMoon: { value: new THREE.Vector3(-0.35, 0.42, 0.84).normalize() }, uDawn: { value: 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform float uTime; uniform vec3 uMoon; uniform float uDawn;
      float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      void main(){
        vec3 d = normalize(vD);
        float y = d.y;
        vec3 hor = vec3(0.16, 0.2, 0.42), mid = vec3(0.05, 0.08, 0.22), top = vec3(0.01, 0.02, 0.07);
        vec3 c = mix(hor, mid, smoothstep(-0.02, 0.18, y));
        c = mix(c, top, smoothstep(0.18, 0.75, y));
        // city glow on the horizon
        c += vec3(0.35, 0.18, 0.12) * exp(-max(y, 0.0) * 14.0) * 0.5;
        // dawn (end of the run)
        c = mix(c, mix(vec3(1.0, 0.55, 0.35), vec3(0.35, 0.45, 0.8), smoothstep(0.0, 0.5, y)), uDawn * (1.0 - smoothstep(0.3, 0.9, y)) * 0.85);
        // stars
        vec3 g = d * 300.0; vec3 cell = floor(g); vec3 f = fract(g) - 0.5;
        float r = h(cell);
        float star = step(0.9965, r) * smoothstep(0.22, 0.0, length(f)) * smoothstep(0.02, 0.2, y);
        star *= 0.6 + 0.4 * sin(uTime * (1.5 + r * 4.0) + r * 100.0);
        c += vec3(0.9, 0.95, 1.0) * star * 1.6 * (1.0 - uDawn);
        // moon + halo
        float m = dot(d, uMoon);
        c += vec3(1.0, 0.97, 0.88) * smoothstep(0.99935, 0.9996, m) * 2.2;
        c += vec3(0.5, 0.6, 0.9) * pow(max(m, 0.0), 220.0) * 0.5 + vec3(0.25, 0.3, 0.5) * pow(max(m, 0.0), 18.0) * 0.18;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 24), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  scene.add(sky);

  // aurora ribbon high above the far side of the city
  const auroraMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uTime: { value: 0 }, uFade: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 vUv; uniform float uTime; uniform float uFade;
      float h(float n){ return fract(sin(n) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); float n = i.x + i.y * 57.;
        return mix(mix(h(n), h(n + 1.), f.x), mix(h(n + 57.), h(n + 58.), f.x), f.y); }
      void main(){
        float x = vUv.x * 10.;
        // a slow warp so the curtain folds instead of repeating, then two octaves of rays with uneven spacing
        float warp = noise(vec2(x * 0.35 + uTime * 0.02, 3.7)) * 2.4;
        float wave = noise(vec2(x * 0.6 + uTime * 0.05, uTime * 0.03)) * 0.35;
        float lowEdge = 0.1 + 0.2 * noise(vec2(x * 2.5 + warp, 7.1));
        float yy = vUv.y - wave * 0.3;
        // one continuous curtain: a crisp bright hem at the bottom, fading upwards
        float up = clamp((yy - lowEdge) / (1. - lowEdge), 0., 1.);
        float band = smoothstep(lowEdge - 0.01, lowEdge + 0.04, yy) * pow(1. - up, 1.5) * (0.65 + 0.35 * exp(-up * 9.));
        // vertical striations: only the brightness is rayed, the band itself never breaks into blobs
        float s1 = noise(vec2((x + warp) * 18. + uTime * 0.12, yy * 0.6));
        float s2 = noise(vec2((x + warp * 0.7) * 47. - uTime * 0.07, yy * 0.4 + 3.));
        float rays = 0.3 + 0.7 * (0.55 * pow(s1, 1.6) + 0.45 * pow(s2, 2.2)) * 1.6;
        float amp = 0.3 + 0.7 * smoothstep(0.15, 0.7, noise(vec2(x * 0.4 + 11.3, uTime * 0.01)));
        vec3 c = mix(vec3(0.1, 1.0, 0.55), vec3(0.45, 0.25, 1.0), smoothstep(0.25, 0.9, up));
        float edge = smoothstep(0., 0.15, vUv.x) * smoothstep(1., 0.85, vUv.x);
        float k = band * rays * amp * edge * uFade * 0.75;
        gl_FragColor = vec4(c * k * 0.7, k * 0.45);
      }`,
  });
  const aurora = new THREE.Mesh(new THREE.CylinderGeometry(600, 600, 220, 96, 1, true, Math.PI * 0.6, Math.PI * 0.9), auroraMat);
  aurora.position.y = 230; aurora.frustumCulled = false;
  scene.add(aurora);

  // snow: a box of flakes around the camera, wrapped in the shader so it never runs out
  const N = opts.snow ?? 9000, SZ = 46;
  const pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos[i * 3] = Math.random() * SZ; pos[i * 3 + 1] = Math.random() * SZ; pos[i * 3 + 2] = Math.random() * SZ; seed[i] = Math.random(); }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const snowMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: {
      uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector3(1.2, 0, 0.4) }, uPx: { value: 1 },
      // roofed footprints (x0, z0, x1, z1) and the roof height over each: no flakes fall inside them (see setSnowCover)
      uCover: { value: Array.from({ length: SNOW_COVER }, () => new THREE.Vector4(0, 0, 0, 0)) }, uCoverY: { value: new Float32Array(SNOW_COVER) }, uCoverN: { value: 0 },
    },
    vertexShader: `attribute float seed; uniform float uTime; uniform vec3 uCam; uniform vec3 uWind; uniform float uPx; varying float vA;
      uniform vec4 uCover[${SNOW_COVER}]; uniform float uCoverY[${SNOW_COVER}]; uniform int uCoverN;
      void main(){
        vec3 p = position;
        p.y -= uTime * (1.3 + seed * 1.4);
        p.xz += uWind.xz * uTime + vec2(sin(uTime * 0.8 + seed * 30.), cos(uTime * 0.6 + seed * 20.)) * 0.6;
        p = mod(p - uCam + ${SZ / 2}., ${SZ}.) + uCam - ${SZ / 2}.;
        for (int i = 0; i < ${SNOW_COVER}; i++) {
          if (i >= uCoverN) break;
          vec4 r = uCover[i];
          if (p.x > r.x && p.x < r.z && p.z > r.y && p.z < r.w && p.y < uCoverY[i]) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; vA = 0.; return; }
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        // flakes stay smaller than a snowball at any range (a 10 m throw is about 11 px at 540p) and the ones right in
        // front of the lens fade out: a soft white disc near the camera would read as an incoming throw
        gl_PointSize = min(uPx * (16. + seed * 24.) / -mv.z, 6.5 * uPx);
        vA = clamp(1. - (-mv.z) / ${SZ / 2}., 0., 1.) * smoothstep(2.0, 5.0, -mv.z);
      }`,
    fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - .5); if (d > .5) discard; gl_FragColor = vec4(1., 1., 1., (1. - d * 2.) * vA * 0.85); }',
  });
  const snow = new THREE.Points(sg, snowMat); snow.frustumCulled = false; snow.name = 'snowfall';
  scene.add(snow);

  return {
    sky, aurora, snow,
    update(t, cam, dawn = 0) {
      skyMat.uniforms.uTime.value = t; skyMat.uniforms.uDawn.value = dawn;
      sky.position.copy(cam.position);
      auroraMat.uniforms.uTime.value = t; auroraMat.uniforms.uFade.value = 1 - dawn;
      aurora.position.x = cam.position.x; aurora.position.z = cam.position.z;
      snowMat.uniforms.uTime.value = t; snowMat.uniforms.uCam.value.copy(cam.position);
    },
    setPixelRatio(pr) { snowMat.uniforms.uPx.value = pr; },
  };
}

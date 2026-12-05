// Procedural animation for the plush Santa rig: one speed-driven locomotion state (idle -> waddle -> run),
// a wave overlay, a T-pose blend, soft "piston" legs that keep the boots planted, spring bones for the hat tail,
// fur sway and blinking. Everything is evaluated in the character's own frame (rig.body).
import * as THREE from 'three';
import { NECK, POMPOM, HEAD_DROP } from './sdfSanta.ts';
import type { Vec3 } from './sdfSanta.ts';
import type { SantaRig } from './santa2.ts';

type Axis = 'x' | 'y' | 'z';
/** spring bone setup: [bone, natural frequency (Hz), damping ratio, max swing (rad), collision radius] */
type SpringDef = [string, number, number, number, number];
/** sphere collider in the head bone's frame: [centre, radius] */
type Collider = [THREE.Vector3, number];

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const TAU = Math.PI * 2;
const qa = Q(), qb = Q(), qc = Q();
// q = Rz? * ... : rotations listed in the order they are applied to the bone (first listed = innermost)
// (ops alternate axis, angle: 'z', a, 'x', b, ...)
function setRot(q: THREE.Quaternion, ...ops: (Axis | number)[]) {
  q.identity();
  for (let i = 0; i < ops.length; i += 2) {
    const ax = ops[i] === 'x' ? X : ops[i] === 'y' ? Y : Z;
    q.premultiply(qa.setFromAxisAngle(ax, ops[i + 1] as number));
  }
  return q;
}

export const GAIT = { walk: 1.0, run: 2.7 };
// tunable pose parameters (angles in radians). The clearance checker (check.js / chk.js) verifies that no value
// here lets a hand, cuff or sleeve sink into the head, the headset or the body.
export const TUNE = {
  armDown: 0.6, armDownRun: 0.4, armAmp: 0.34, armAmpRun: 0.42, armBack: 0, armBackRun: -0.1, elbow: 0.32, elbowRun: 0.9, elbowSwing: 0.15,
  armYaw: 0.1, handTwist: 0.8, handTwistRun: -0.75, handDroop: 0.3, handDroopRun: 0.1, handIn: 0.1, foreOut: 0.25, foreOutRun: 0.3,
  airDown: 0.1, airLag: 0.22,


  // wave: elbow bent, the forearm raised in front of the shoulder, palm to the front; the whole forearm rocks about the
  // elbow and the hand follows a little later. Directions are in the chest frame (x = his left, y = up, z = front);
  // the hand stays in front of the ear cup and outside the beard.
  wU: [0.8, -0.36, 0.48] as Vec3, wF: [0.32, 0.78, 0.54] as Vec3, wH: [0.14, 0.93, 0.34] as Vec3, wSwing: -0.16, wSwingAmp: 0.14, wHand: -0.1, wHandAmp: 0.2, wLag: 0.9,
  wPalmIn: 0.1, wHz: 2.1, wSpine: 0.3, wHead: 0.03,


};
export const GROUND_Y = -0.245; // sole height in the character's frame
const VCAP = 3.0; // locomotion speed (units / s) above which only the cadence grows
const K_JUMP = { v0: 4.4, g: 15 }; // take-off speed, gravity (units / s) -> ~0.65 high, ~0.6 s in the air

export function createAnimator(root: THREE.Object3D) {
  const rig = root.userData.rig as SantaRig, B = rig.bones, R = rig.restPos;
  const names = Object.keys(B);
  const restLocal: Record<string, THREE.Vector3> = {}; for (const n of names) restLocal[n] = B[n].position.clone();
  const pose: Record<string, THREE.Quaternion> = {}; for (const n of names) pose[n] = Q();

  const legs = ['L', 'R'].map((sd) => {
    const s = sd === 'L' ? 1 : -1;
    const hip = V(...R['thigh' + sd]), ank = V(...R['foot' + sd]);
    return {
      s, sd, hipLocal: hip.clone().sub(V(...R.hips)), ankRest: ank.clone(), len0: ank.distanceTo(hip), dir0: ank.clone().sub(hip).normalize(),
      target: V(), pitch: 0, k: 1, phase: 0,
    };
  });
  type Leg = (typeof legs)[number];

  // ---------- hat tail springs ----------
  const pomTail = V(POMPOM[0], POMPOM[1] - HEAD_DROP, POMPOM[2]).sub(V(...R.pom));
  // [bone, natural frequency (Hz), damping ratio, max swing (rad), collision radius] - well damped, above the step
  // frequency of the walk so the tail follows the head softly instead of resonating with it
  const springDefs: SpringDef[] = [['hat1', 3.4, 0.8, 0.4, 0], ['hat2', 3.0, 0.75, 0.6, 0.19], ['hat3', 2.8, 0.7, 0.75, 0.16], ['pom', 2.6, 0.6, 0.9, 0.19]];
  const springs = springDefs.map(([n, hz, zeta, maxA, rad], i) => {
    const tail = i < 3 ? restLocal[springDefs[i + 1][0]].clone() : pomTail.clone();
    return { bone: B[n], len: tail.length(), axis: tail.clone().normalize(), k: (TAU * hz) ** 2, c: 2 * zeta * TAU * hz, maxA, rad, p: V(), v: V(), o: V(), init: false };
  });
  // colliders in the head bone's frame: hat dome + brim, and the right ear cup
  const colliders: Collider[] = [[V(0, 2.35, -0.04).sub(V(...NECK)), 0.7], [V(-0.5, 1.9, -0.04).sub(V(...NECK)), 0.47]];
  const cw = colliders.map(() => V());

  const st = {
    time: 0, phase: 0, speed: 0, turn: 0, tpose: 0, tposeTarget: 0, wave: 0, waveT: -1, waveHold: false,
    blinkT: 2.2, blink: 0, sway: V(), prevPos: V(), hasPrev: false, hipsOff: V(), jumpY: 0,
    jumpT: -1, landT: -1, crouch: 0, air: 0, airS: 0, airA: 0, vy: 0, vyS: 0, split: 1,
    // game hooks: airborne from the physics, landing strength, slide and rope-hang blends
    extAir: 0, extVy: 0, landK: 1, slide: 0, slideS: 0, hang: 0, hangS: 0, hangDir: V(0.5, 0.85, 0.15),
  };
  const eyes = rig.eyes || [];

  const hipsQ = Q(), hipsP = V(), tmp = V(), tmp2 = V(), tmp3 = V(), origin = V(), vel = V(), restDir = V(), pq = Q(), mw = new THREE.Matrix4();
  const footQ = Q(), thighW = Q(), ident = Q();
  // wave targets: rest directions of the left arm bones and the hand's bind basis (fingers, palm normal, thumb)
  const dU0 = V(...R.foreArmL).sub(V(...R.upperArmL)).normalize(), dF0 = V(...R.handL).sub(V(...R.foreArmL)).normalize();
  const HC = Math.cos(0.6), HS = Math.sin(0.6);
  const bindHandT = new THREE.Matrix4().makeBasis(V(1, 0, 0), V(0, -HC, HS), V(0, HS, HC)).transpose();
  const wU = V(), wF = V(), wH = V(), wN = V(), wT = V(), qUw = Q(), qFw = Q(), qHw = Q(), mT = new THREE.Matrix4();

  function footPath(leg: Leg, pp: number, beta: number, S: number, lift: number, pitchA: number) {
    // stance: the boot stays where it is on the ground (moves back in the character's frame); swing: Hermite forward + lift
    let z, y = 0, pitch = 0;
    if (pp < beta) z = S * (0.5 - pp / beta);
    else {
      const s = (pp - beta) / (1 - beta), s2 = s * s, s3 = s2 * s, m = -S * (1 - beta) / beta;
      z = (2 * s3 - 3 * s2 + 1) * (-S / 2) + (s3 - 2 * s2 + s) * m + (-2 * s3 + 3 * s2) * (S / 2) + (s3 - s2) * m;
      y = lift * Math.pow(Math.sin(Math.PI * s), 0.85);
      pitch = pitchA * Math.sin(TAU * s) * Math.sin(Math.PI * s);
    }
    leg.target.set(leg.ankRest.x, leg.ankRest.y + y, leg.ankRest.z + z);
    leg.pitch = pitch;
  }

  function evaluate(dt: number) {
    // above a full run the legs keep the run pose and cycle faster (stride capped), so game speeds stay readable
    const vr = st.speed, v = Math.min(vr, VCAP), t = st.time, cad = vr > VCAP ? Math.min(Math.sqrt(vr / VCAP), 1.9) : 1;
    const m = smooth(0.05, 0.6, v), r = smooth(1.35, 2.35, v);
    const turnStep = smooth(0.5, 2.0, Math.abs(st.turn)) * (1 - m); // little steps when turning on the spot
    const beta = mix(0.62, 0.36, r);
    const T = mix(mix(0.86, 0.7, clamp(v / 1.3, 0, 1)), 0.4, r) / cad;
    st.phase = (st.phase + dt / T) % 1;
    const p = st.phase, S = Math.min(vr * beta * T, 0.62);
    const cs = Math.cos(TAU * (p - beta / 2)), c2 = Math.cos(2 * TAU * (p - beta / 2)), cp = Math.cos(TAU * p);
    const breath = Math.sin(t * 1.7), mm = Math.max(m, turnStep * 0.6);

    // ----- hips -----
    const idleSway = (1 - m) * Math.sin(t * 0.47);
    // jump: a quick crouch, dangling in the air, and a soft squash on landing
    // (a new crouch takes over from the landing squash without adding to it, so hopping repeatedly stays smooth)
    const air = st.airS, land = st.landT >= 0 ? st.landK * Math.exp(-st.landT * 8) * Math.sin(st.landT * 14) : 0, sl = st.slideS;
    const dLand = 0.25 * land, dCrouch = 0.1 * st.crouch, dip = dLand > dCrouch ? dLand : dCrouch + Math.min(dLand, 0);
    const ga = 1 - 0.75 * air; // in the air the body stops twisting with the steps
    hipsP.set(mix(0.05, 0.024, r) * mm * cs * ga + 0.014 * idleSway,
      mix(-0.008, mix(-0.03, -0.055, r), m) + mix(0.02, -0.04, r) * m * c2 * (1 - air) + 0.004 * breath - 0.012 * turnStep * (0.5 + 0.5 * c2) - dip, 0);
    const roll = -mix(0.085, 0.04, r) * mm * cs * ga - 0.012 * idleSway, yaw = -mix(0.11, 0.17, r) * m * cp * ga, lean = mix(0.02, 0.1, r) * m;
    hipsP.y -= 0.16 * sl; hipsP.z -= 0.05 * sl;
    setRot(hipsQ, 'z', roll * (1 - sl), 'x', lean * (1 - sl) - 0.42 * sl, 'y', yaw * (1 - sl) + 0.18 * sl);
    pose.hips.copy(hipsQ);
    st.hipsOff.copy(hipsP);

    // ----- spine / head -----
    const K = TUNE, calm = 1 - (1 - K.wSpine) * st.wave; // the chest twists less while waving
    setRot(pose.spine, 'z', -roll * 0.35, 'x', (mix(0.03, 0.16, r) * m) * (1 - sl) + 0.012 * breath + 0.9 * dip - 0.05 * air + 0.2 * sl, 'y', -yaw * mix(1, 1.55, calm) - 0.12 * sl);
    // idle look-around (he looks straight at you while waving)
    const look = (1 - m) * (1 - 0.85 * st.wave) * (0.13 * Math.sin(t * 0.37) + 0.06 * Math.sin(t * 0.83 + 1.0));

    // the head keeps facing forward: it undoes whatever twist the hips + chest have left
    setRot(pose.head, 'z', -roll * 0.5 + (1 - m) * 0.03 * Math.sin(t * 0.29), 'x', -mix(0.03, 0.2, r) * m * 0.75 + 0.025 * m * c2 + (1 - m) * 0.03 * Math.sin(t * 0.5) - 0.008 * breath, 'y', -yaw * (1 - mix(1, 1.55, calm)) + look - 0.06 * sl);
    pose.head.multiply(setRot(qb, 'x', 0.16 * sl));

    // ----- arms -----
    // (in the air the arms fly out to the sides, close to the bind pose; they lag behind the body: pressed down a
    // little on the way up, floating up on the way down)
    const airA = Math.max(st.airA, 0.8 * sl); // (the arms come down more slowly than the legs after landing - soft plush arms)
    const down = mix(mix(K.armDown, K.armDownRun, r) + 0.018 * breath, K.airDown + K.airLag * st.vyS, airA), amp = mix(K.armAmp, K.armAmpRun, r) * m * (1 - airA);
    const bend = mix(mix(K.elbow, K.elbowRun, r * m), 0.12, airA), fOut = 1 - airA;
    for (const s of [1, -1]) {
      const sd = s > 0 ? 'L' : 'R';
      const swing = -s * amp * cp - mix(K.armBack, K.armBackRun, r) * m; // forward positive; opposite to the leg on the same side
      setRot(pose['upperArm' + sd], 'z', -s * down, 'x', -swing, 'y', -s * K.armYaw * m);
      setRot(pose['foreArm' + sd], 'z', s * mix(K.foreOut, K.foreOutRun, r) * fOut, 'y', -s * (bend + K.elbowSwing * m * Math.max(0, swing) + 0.03 * breath));

      // the bind pose rolls the palm forward for the T-pose; hanging at the side it turns back in towards the body
      // (running: thumbs up, palms facing in, like a little karate chop)
      setRot(pose['hand' + sd], 'x', mix(mix(K.handTwist, K.handTwistRun, r * m), 0.3, airA), 'z', -s * mix(mix(K.handDroop, K.handDroopRun, r * m), -0.1, airA), 'y', -s * K.handIn);

    }

    // ----- wave overlay (left arm) -----
    if (st.wave > 0.001) {
      const w = st.wave, wt = st.waveT, sw = Math.sin(TAU * K.wHz * wt), sw2 = Math.sin(TAU * K.wHz * wt - K.wLag);
      const a = K.wSwing + K.wSwingAmp * sw, b = K.wHand + K.wHandAmp * sw2; // rotation about the front axis: negative = outwards
      wU.set(...K.wU).normalize();
      wF.set(...K.wF).normalize().applyAxisAngle(Z, a);
      wH.set(...K.wH).normalize().applyAxisAngle(Z, a + b);
      wN.set(K.wPalmIn, 0, 1); wN.addScaledVector(wH, -wN.dot(wH)).normalize(); // palm to the front
      wT.crossVectors(wH, wN).negate();
      qHw.setFromRotationMatrix(mT.makeBasis(wH, wN, wT).multiply(bindHandT));
      qUw.setFromUnitVectors(dU0, wU); qFw.setFromUnitVectors(dF0, wF);
      pose.upperArmL.slerp(qUw, w);
      pose.foreArmL.slerp(qb.copy(qUw).invert().multiply(qFw), w);
      pose.handL.slerp(qb.copy(qFw).invert().multiply(qHw), w);

      pose.spine.multiply(setRot(qb, 'z', 0.035 * w));
      pose.head.multiply(setRot(qb, 'z', K.wHead * w, 'x', -0.03 * w));

      hipsP.y += 0.012 * w * Math.abs(sw);
    }

    // ----- rope hang (left arm): the plush arm is too short to reach over the big head and headset (a straight arm
    // clears them only below ~15 degrees up), so he holds the rope like the wave pose: elbow bent, the hand up in front
    // of the shoulder, held still. That pose is already clearance-checked over the whole wave swing. -----
    if (st.hangS > 0.001) {
      const w = st.hangS, a = K.wSwing, b = a + K.wHand;
      wU.set(...K.wU).normalize();
      wF.set(...K.wF).normalize().applyAxisAngle(Z, a);
      wH.set(...K.wH).normalize().applyAxisAngle(Z, b);
      wN.set(-0.6, 0, 1); wN.addScaledVector(wH, -wN.dot(wH)).normalize(); // palm turned in, gripping
      wT.crossVectors(wH, wN).negate();
      qHw.setFromRotationMatrix(mT.makeBasis(wH, wN, wT).multiply(bindHandT));
      qUw.setFromUnitVectors(dU0, wU); qFw.setFromUnitVectors(dF0, wF);
      pose.upperArmL.slerp(qUw, w);
      pose.foreArmL.slerp(qb.copy(qUw).invert().multiply(qFw), w);
      pose.handL.slerp(qb.copy(qFw).invert().multiply(qHw), w);
      pose.spine.multiply(setRot(qb, 'z', 0.035 * w));
    }

    // ----- legs: boots follow ground targets, the soft legs stretch / squash between hip and ankle -----
    const lift = mix(0.075, 0.13, r) * m + 0.05 * turnStep, pitchA = mix(0.14, 0.3, r) * m;
    hipsP.add(V(...R.hips)); // hips position in the character frame
    for (const leg of legs) {
      const pp = (p + (leg.s > 0 ? 0 : 0.5)) % 1;
      footPath(leg, pp, beta, S, lift, pitchA);
      if (air > 0 || st.jumpY > 0) {
        // push-off / touch-down: the boot stays on the ground for as long as the soft leg can reach it ...
        leg.target.y -= Math.min(st.jumpY, 0.08);
        // ... airborne: the boots hang under the body, toes down, a little apart; when he jumps on the move the
        // leg that was in front at take-off stays in front (a little leap)
        const front = leg.s * st.split, sp = m * mix(0.06, 0.17, r);
        leg.target.lerp(tmp.set(leg.ankRest.x + leg.s * 0.03, leg.ankRest.y + 0.05 + 0.02 * sp, leg.ankRest.z - 0.02 + front * sp), air);
        leg.pitch = mix(leg.pitch, mix(0.38, front > 0 ? 0.1 : 0.55, m), air);
      }
      if (sl > 0.001) {
        // slide: the left boot out in front, toes up; the right leg tucked under
        const lead = leg.s > 0;
        leg.target.lerp(tmp.set(leg.ankRest.x + leg.s * 0.02, leg.ankRest.y + (lead ? 0.08 : 0.04), leg.ankRest.z + (lead ? 0.36 : 0.2)), sl);
        leg.pitch = mix(leg.pitch, lead ? -0.35 : 0.2, sl);
      }
      // hip joint in the character frame
      tmp.copy(leg.hipLocal).applyQuaternion(hipsQ).add(hipsP);
      tmp2.copy(leg.target).sub(tmp);
      const len = tmp2.length(); tmp2.divideScalar(len);
      leg.k = clamp(len / leg.len0, 0.5, 1.25);
      // thigh aims at the ankle
      tmp3.copy(tmp2).applyQuaternion(qc.copy(hipsQ).invert());
      pose['thigh' + leg.sd].setFromUnitVectors(leg.dir0, tmp3);
      pose['shin' + leg.sd].identity();
      // boot: flat on the ground, toes slightly out; pitched while it swings
      thighW.copy(hipsQ).multiply(pose['thigh' + leg.sd]);
      setRot(footQ, 'x', leg.pitch, 'y', leg.s * 0.07 * (1 - st.tpose));
      pose['foot' + leg.sd].copy(thighW.invert()).multiply(footQ);
    }
    hipsP.sub(V(...R.hips));
  }

  function apply() {
    const w = st.tpose; // 1 = bind pose
    for (const n of names) {
      const b = B[n];
      if (n.startsWith('hat') || n === 'pom') continue; // springs
      b.quaternion.copy(pose[n]);
      if (w > 0) b.quaternion.slerp(ident, w);
    }
    B.hips.position.copy(restLocal.hips).addScaledVector(hipsP, 1 - w);
    rig.body.position.y = st.jumpY * (1 - w);
    for (const leg of legs) {
      const k = mix(leg.k, 1, w);
      B['shin' + leg.sd].position.copy(restLocal['shin' + leg.sd]).multiplyScalar(k);
      B['foot' + leg.sd].position.copy(restLocal['foot' + leg.sd]).multiplyScalar(k);
    }
  }

  function stepSprings(dt: number) {
    const head = B.head;
    colliders.forEach(([c], i) => cw[i].copy(c).applyMatrix4(head.matrixWorld));
    const sc = root.getWorldScale(tmp3).x;
    for (const sp of springs) {
      const b = sp.bone, par = b.parent;
      // parent world rotation + this bone's world origin (parent already updated)
      origin.copy(b.position).applyMatrix4(par.matrixWorld);
      par.matrixWorld.decompose(tmp, pq, tmp2);
      restDir.copy(sp.axis).applyQuaternion(pq);
      const L = sp.len * sc;
      if (!sp.init) { sp.p.copy(origin).addScaledVector(restDir, L); sp.v.set(0, 0, 0); sp.o.copy(origin); sp.init = true; }
      vel.copy(origin).sub(sp.o).divideScalar(dt); sp.o.copy(origin);
      // damped spring towards the rest direction; damping acts on the motion relative to the bone, plus a little air drag
      tmp.copy(origin).addScaledVector(restDir, L).sub(sp.p).multiplyScalar(sp.k);
      tmp.addScaledVector(tmp2.copy(sp.v).sub(vel), -sp.c).addScaledVector(sp.v, -4.5);
      sp.v.addScaledVector(tmp, dt);
      sp.p.addScaledVector(sp.v, dt);
      // keep the length, limit the swing, stay out of the head
      tmp.copy(sp.p).sub(origin).normalize();
      const ang = tmp.angleTo(restDir);
      if (ang > sp.maxA) { tmp2.copy(tmp).addScaledVector(restDir, -tmp.dot(restDir)).normalize(); tmp.copy(restDir).multiplyScalar(Math.cos(sp.maxA)).addScaledVector(tmp2, Math.sin(sp.maxA)); }
      sp.p.copy(origin).addScaledVector(tmp, L);
      if (sp.rad > 0) {
        for (let i = 0; i < colliders.length; i++) {
          const rr = (colliders[i][1] + sp.rad) * sc, d = tmp2.copy(sp.p).sub(cw[i]), dl = d.length();
          if (dl < rr) sp.p.copy(cw[i]).addScaledVector(d, rr / dl);
        }
        tmp.copy(sp.p).sub(origin).normalize();
        sp.p.copy(origin).addScaledVector(tmp, L);
      }
      // velocity: drop the part along the bone (relative to its origin)
      tmp2.copy(sp.v).sub(vel); tmp2.addScaledVector(tmp, -tmp2.dot(tmp)); sp.v.copy(vel).add(tmp2);
      // aim the bone
      tmp2.copy(tmp).applyQuaternion(pq.invert());
      b.quaternion.setFromUnitVectors(sp.axis, tmp2);
      b.updateMatrix(); b.matrixWorld.multiplyMatrices(par.matrixWorld, b.matrix);
    }
  }

  function update(dt: number) {
    dt = clamp(dt, 1 / 240, 1 / 24);
    st.time += dt;
    // transitions
    st.tpose += (st.tposeTarget - st.tpose) * (1 - Math.exp(-dt * 7));
    if (st.waveT >= 0) {
      st.waveT += dt;
      const dur = 2.6, on = st.waveHold || st.waveT < dur - 0.35;
      st.wave += ((on ? 1 : 0) - st.wave) * (1 - Math.exp(-dt * (on ? 9 : 7)));
      if (!on && st.wave < 0.004) { st.wave = 0; st.waveT = -1; }
    }
    if (st.jumpT >= 0) {
      st.jumpT += dt;
      const tc = 0.11, ta = st.jumpT - tc, y = K_JUMP.v0 * ta - 0.5 * K_JUMP.g * ta * ta, tAir = 2 * K_JUMP.v0 / K_JUMP.g;
      if (ta < 0) { st.crouch = smooth(0, tc, st.jumpT); st.jumpY = 0; st.air = 0; st.vy = 0; }
      // (the legs start reaching for the ground a moment before touch-down)
      else if (y > 0) { st.jumpY = y; st.air = ta < tAir - 0.09 ? 1 : 0; st.vy = K_JUMP.v0 - K_JUMP.g * ta; st.crouch = Math.max(0, 1 - ta / 0.06); }
      else { st.jumpY = 0; st.air = 0; st.vy = 0; st.crouch = 0; st.jumpT = -1; st.landT = 0; }
    }
    if (st.jumpT < 0 && st.extAir) { st.air = 1; st.vy = st.extVy; } else if (st.jumpT < 0) { st.air = 0; st.vy = 0; }
    st.slideS += (st.slide - st.slideS) * (1 - Math.exp(-dt * (st.slide ? 14 : 9)));
    st.hangS += (st.hang - st.hangS) * (1 - Math.exp(-dt * (st.hang ? 18 : 8)));
    if (st.landT >= 0) { st.landT += dt; if (st.landT > 0.6) st.landT = -1; }
    st.airS += (st.air - st.airS) * (1 - Math.exp(-dt * (st.air ? 16 : 13)));
    const airArm = st.jumpY > 0 || st.extAir ? 1 : 0;
    st.airA += (airArm - st.airA) * (1 - Math.exp(-dt * (airArm ? 16 : 7)));
    st.vyS += (st.vy / K_JUMP.v0 - st.vyS) * (1 - Math.exp(-dt * 10));
    evaluate(dt);
    apply();
    // blink
    st.blinkT -= dt;
    if (st.blinkT < 0) { st.blink = 0.15; st.blinkT = 2.4 + 2.6 * Math.abs(Math.sin(st.time * 12.9898)); }
    if (st.blink > 0) st.blink -= dt;
    const bk = st.blink > 0 && st.tpose < 0.5 ? 1 - Math.abs(st.blink / 0.075 - 1) : 0;
    for (const e of eyes) e.scale.y = mix(1, 0.1, smooth(0, 1, bk));

    root.updateMatrixWorld(true);
    stepSprings(dt);
    if (rig.update) rig.update();

    // fur lags behind the body's motion (expressed in the body's frame)
    rig.body.getWorldPosition(tmp);
    if (!st.hasPrev) { st.prevPos.copy(tmp); st.hasPrev = true; }
    vel.copy(tmp).sub(st.prevPos).divideScalar(dt); st.prevPos.copy(tmp);
    vel.multiplyScalar(-0.3); if (vel.length() > 1.3) vel.setLength(1.3);
    root.getWorldQuaternion(pq); vel.applyQuaternion(pq.invert());
    st.sway.lerp(vel, 1 - Math.exp(-dt * 6));
    rig.furSway.copy(st.sway);
  }

  return {
    state: st, legs, springs,
    update,
    setSpeed(v: number) { st.speed = Math.max(0, v); },
    setTurn(w: number) { st.turn = w; },
    setTPose(on: boolean) { st.tposeTarget = on ? 1 : 0; },
    wave(hold = false) { if (st.waveT < 0) st.waveT = 0; else if (!hold && !st.waveHold) st.waveT = Math.min(st.waveT, 0.4); st.waveHold = hold; },
    stopWave() { st.waveHold = false; st.waveT = Math.max(st.waveT, 2.25); },
    jump() { if (st.jumpT < 0 && st.tposeTarget === 0) { st.jumpT = 0; st.split = legs[0].target.z >= legs[1].target.z ? 1 : -1; } },


    get grounded() { return st.jumpT < 0; },
    // game hooks: the physics owns the height, the animator only poses the body
    setAir(on: boolean, vy = 0) { st.extAir = on ? 1 : 0; st.extVy = vy * K_JUMP.v0 / 10; }, // vy in m/s (10 = take-off)
    land(k = 1) { st.landT = 0; st.landK = clamp(k, 0.3, 1.5); st.extAir = 0; },
    setSlide(on: boolean) { st.slide = on ? 1 : 0; },
    setHang(dir: THREE.Vector3 | null) { if (dir) { st.hang = 1; st.hangDir.copy(dir).normalize(); } else st.hang = 0; },
    resetSprings() { for (const sp of springs) sp.init = false; st.hasPrev = false; },
    reset() {
      Object.assign(st, { time: 0, phase: 0, speed: 0, turn: 0, tpose: 0, tposeTarget: 0, wave: 0, waveT: -1, waveHold: false, blinkT: 2.2, blink: 0, hasPrev: false, jumpY: 0,
        jumpT: -1, landT: -1, crouch: 0, air: 0, airS: 0, airA: 0, vy: 0, vyS: 0, split: 1, extAir: 0, extVy: 0, landK: 1, slide: 0, slideS: 0, hang: 0, hangS: 0 });
      rig.body.position.y = 0;
      st.sway.set(0, 0, 0);
      for (const sp of springs) { sp.init = false; sp.bone.quaternion.identity(); }
    },

  };
}
/** the animator driving one Santa rig (see createAnimator) */
export type Animator = ReturnType<typeof createAnimator>;

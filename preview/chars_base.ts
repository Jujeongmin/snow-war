// Shared preview harness: renderer, night lighting, Santa loader (worker) and a deterministic stepping hook for screenshots.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { SantaMeshData, PoseName } from '../src/santa/sdfSanta.ts';

export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.style.margin = '0';
document.body.appendChild(renderer.domElement);

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d1533);
scene.fog = new THREE.FogExp2(0x0d1533, 0.012);
export const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.05, 500);
export const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.add(new THREE.HemisphereLight(0x8098d8, 0x241c30, 0.9));
const moon = new THREE.DirectionalLight(0xb0c6ff, 1.4);
moon.position.set(-4, 8, 7); moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048);
Object.assign(moon.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 0.5, far: 40 });
moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.03;
scene.add(moon);
const warm = new THREE.PointLight(0xffb060, 18, 18, 1.6); warm.position.set(3, 3, 4); scene.add(warm);
const back = new THREE.DirectionalLight(0x9fb4ff, 0.9); back.position.set(2, 5, -8); scene.add(back);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0xdfe6f2, roughness: 0.9 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

export function loadMeshData(step: number, pose: PoseName = 'rest'): Promise<SantaMeshData> {
  return new Promise((resolve) => {
    const w = new Worker(new URL('../src/santa/santaWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { w.terminate(); resolve(e.data); };
    w.postMessage({ step, pose });
  });
}

export function render() { renderer.render(scene, camera); }
(window as any).__ready = false;

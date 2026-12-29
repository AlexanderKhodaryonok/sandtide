import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { createFalconetTowerModel } from "../packages/client-web/src/renderer/buildings/FalconetTowerModel";
import {
  FalconetShotEffects, SHOT_FLIGHT_SECONDS, SHOT_IMPACT_LIFT
} from "../packages/client-web/src/renderer/FalconetShotEffects";
import { posePirateCannoneer } from "../packages/client-web/src/renderer/units/PirateCannoneerModel";

const RECOIL_SECONDS = 0.62;
const RECOIL_DISTANCE = 0.22;
const RECOIL_HOP = 0.11;
const RECOIL_PITCH = 0.07;
const KICK_BACK = 0.09;
const KICK_HOP = 0.055;

const canvas = document.getElementById("scene") as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9ec9e8);
scene.fog = new THREE.Fog(0x9ec9e8, 16, 34);

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(4.0, 3.7, 5.0);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 1.55, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 1.6;
controls.maxDistance = 12;
controls.maxPolarAngle = Math.PI * 0.49;
controls.update();

scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x8a6b45, 1.7));
const sun = new THREE.DirectionalLight(0xfff0d2, 3.2);
sun.position.set(4.5, 7.5, 5.0);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -4.5;
sun.shadow.camera.right = 4.5;
sun.shadow.camera.top = 5.5;
sun.shadow.camera.bottom = -2;
sun.shadow.camera.near = 0.5;
sun.shadow.camera.far = 22;
sun.shadow.bias = -0.0005;
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.CircleGeometry(12, 64),
  new THREE.MeshStandardMaterial({ color: 0xd9c08a, roughness: 0.95 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const model = createFalconetTowerModel(5);
scene.add(model.root);
const effects = new FalconetShotEffects(scene);

const targetRing = new THREE.Mesh(
  new THREE.RingGeometry(0.36, 0.46, 28),
  new THREE.MeshBasicMaterial({
    color: 0xef4444, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false
  })
);
targetRing.rotation.x = -Math.PI / 2;
targetRing.visible = false;
scene.add(targetRing);

let ammo = 5;
let autoRotate = true;
let fireStartMs: number | null = null;
let frozenRecoil: number | null = null;
let hoverYaw = 0.35;
let pendingImpact: { remaining: number; target: THREE.Vector3 } | null = null;
let shotCount = 0;
let effectsPaused = false;

function triggerFire(): void {
  frozenRecoil = null;
  fireStartMs = performance.now();
  model.root.updateMatrixWorld(true);
  const muzzlePos = model.muzzle.getWorldPosition(new THREE.Vector3());
  const quat = model.muzzle.getWorldQuaternion(new THREE.Quaternion());
  const direction = new THREE.Vector3(0, 1, 0).applyQuaternion(quat).normalize();
  const yaw = model.turretPivot.rotation.y;
  const target = new THREE.Vector3(
    Math.sin(yaw) * 4.4, SHOT_IMPACT_LIFT, Math.cos(yaw) * 4.4
  );
  shotCount++;
  effects.fire(shotCount, muzzlePos, direction, target);
  pendingImpact = { remaining: SHOT_FLIGHT_SECONDS, target };
  targetRing.position.set(target.x, SHOT_IMPACT_LIFT - 0.07, target.z);
  targetRing.visible = true;
}

function advancePendingImpact(seconds: number): void {
  if (pendingImpact === null) return;
  pendingImpact.remaining -= seconds;
  if (pendingImpact.remaining > 0) return;
  effects.impact(shotCount, pendingImpact.target);
  pendingImpact = null;
  targetRing.visible = false;
}

function stepEffects(seconds: number): void {
  let left = seconds;
  while (left > 1e-6) {
    const step = Math.min(left, 1 / 60);
    effects.update(step);
    advancePendingImpact(step);
    left -= step;
  }
}

function setAmmo(count: number): void {
  ammo = Math.max(0, Math.min(model.ballSlots.length, Math.round(count)));
  for (let i = 0; i < model.ballSlots.length; i++) {
    model.ballSlots[i].visible = i < ammo;
  }
  const label = document.getElementById("ammo-label");
  if (label !== null) label.textContent = `Ядра: ${ammo}/${model.ballSlots.length}`;
}

function applyPose(p: number | null, timeSec: number): void {
  let back = 0;
  let hop = 0;
  let brace = 0;
  let kick = 0;
  if (p !== null) {
    back = p < 0.16 ? p / 0.16 : Math.pow(1 - (p - 0.16) / 0.84, 2.2);
    hop = Math.sin(Math.min(1, p / 0.55) * Math.PI) * (1 - p * 0.15);
    brace = p < 0.12 ? p / 0.12 : p > 0.65 ? Math.max(0, 1 - (p - 0.65) / 0.35) : 1;
    kick = Math.sin(Math.min(1, p / 0.45) * Math.PI);
  }
  model.carriage.position.z = model.carriageBaseZ - back * RECOIL_DISTANCE;
  model.carriage.position.y = model.carriageBaseY + hop * RECOIL_HOP;
  model.carriage.rotation.x = -back * RECOIL_PITCH;
  model.cannoneer.root.position.set(
    model.cannoneerBase.x,
    model.cannoneerBase.y + kick * KICK_HOP,
    model.cannoneerBase.z - kick * KICK_BACK
  );
  posePirateCannoneer(model.cannoneer, timeSec, brace, kick);
}

const VIEWS: Record<string, { pos: [number, number, number]; target: [number, number, number]; yaw: number }> = {
  hero: { pos: [4.0, 3.7, 5.0], target: [0, 1.55, 0], yaw: 0.35 },
  top: { pos: [2.6, 5.4, 3.4], target: [0, 1.9, 0], yaw: 0.85 },
  deck: { pos: [2.0, 3.35, 2.6], target: [0, 2.55, 0], yaw: 0.35 },
  back: { pos: [-4.2, 3.6, -4.8], target: [0, 1.5, 0], yaw: 0 },
  pyramid: { pos: [-1.45, 3.75, -2.75], target: [-0.1, 2.5, -0.4], yaw: 0 },
  pirate: { pos: [-1.35, 3.08, 1.45], target: [-0.22, 2.67, -0.16], yaw: 0 },
  pirateBack: { pos: [-1.45, 3.1, -1.6], target: [-0.28, 2.65, -0.18], yaw: 0 },
  shot: { pos: [6.6, 4.9, -2.3], target: [1.45, 1.7, 1.75], yaw: 0.72 }
};

interface PreviewApi {
  version: string;
  pauseEffects(on: boolean): void;
  stepEffects(seconds: number): void;
  setView(name: string): void;
  setYaw(yaw: number): void;
  setAutoRotate(on: boolean): void;
  setAmmo(count: number): void;
  freezeRecoil(p: number | null): void;
  fire(): void;
  cameraInfo(): { pos: number[]; target: number[]; yaw: number };
}

declare global {
  interface Window { falconetPreview?: PreviewApi }
}

window.falconetPreview = {
  version: "preview-5",
  pauseEffects(on: boolean): void {
    effectsPaused = on;
  },
  stepEffects(seconds: number): void {
    stepEffects(seconds);
  },
  cameraInfo(): { pos: number[]; target: number[]; yaw: number } {
    return {
      pos: camera.position.toArray(),
      target: controls.target.toArray(),
      yaw: model.turretPivot.rotation.y
    };
  },
  setView(name: string): void {
    const view = VIEWS[name];
    if (view === undefined) return;
    camera.position.set(...view.pos);
    controls.target.set(...view.target);
    controls.update();
    hoverYaw = view.yaw;
    model.turretPivot.rotation.y = hoverYaw;
  },
  setYaw(yaw: number): void {
    autoRotate = false;
    hoverYaw = yaw;
    model.turretPivot.rotation.y = yaw;
  },
  setAutoRotate(on: boolean): void {
    autoRotate = on;
  },
  setAmmo,
  freezeRecoil(p: number | null): void {
    frozenRecoil = p;
    if (p !== null) fireStartMs = null;
  },
  fire(): void {
    triggerFire();
  }
};

const ammoSlider = document.getElementById("ammo") as HTMLInputElement | null;
if (ammoSlider !== null) {
  ammoSlider.addEventListener("input", () => setAmmo(Number(ammoSlider.value)));
}
document.getElementById("fire")?.addEventListener("click", () => {
  triggerFire();
});
document.getElementById("rotate")?.addEventListener("click", () => {
  autoRotate = !autoRotate;
});
setAmmo(5);

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastMs = performance.now();
function frame(nowMs: number): void {
  const dt = Math.min(0.05, (nowMs - lastMs) * 0.001);
  lastMs = nowMs;
  const timeSec = nowMs * 0.001;

  if (autoRotate && frozenRecoil === null) {
    hoverYaw = (hoverYaw + dt * 0.55) % (Math.PI * 2);
    model.turretPivot.rotation.y = hoverYaw;
  }
  let p: number | null = frozenRecoil;
  if (p === null && fireStartMs !== null) {
    const elapsed = (nowMs - fireStartMs) * 0.001;
    if (elapsed >= RECOIL_SECONDS) {
      fireStartMs = null;
    } else {
      p = elapsed / RECOIL_SECONDS;
    }
  }
  applyPose(p, timeSec);
  if (!effectsPaused) {
    effects.update(dt);
    advancePendingImpact(dt);
  }
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

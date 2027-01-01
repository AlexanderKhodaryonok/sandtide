import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { BuildingModel } from "./renderer/buildings/BuildingModel";

export interface ShorePreviewOptions {
  /** Water surface relative to the model root (matches the game's shore height). */
  readonly waterY: number;
  /** Z centre of the shore disc toward which the boardwalk leads. */
  readonly centerZ: number;
  readonly radius: number;
}

export interface ModelPreviewOptions {
  /** Registered building whose buffer limits are used; omit for a planned, not-yet-added building. */
  readonly buildingType?: BuildingType;
  /** Replaces the default floating sand disc with sea plus a raised shore bank. */
  readonly shore?: ShorePreviewOptions;
  /** Far zoom limit override for models with a long shore boardwalk. */
  readonly maxDistance?: number;
  /** Radius of the floating sand diorama disc; defaults to 3. */
  readonly dioramaRadius?: number;
  /** Explicit buffer limits for planned buildings without an economy.json definition. */
  readonly inputMax?: number;
  readonly outputMax?: number;
  readonly createModel: () => BuildingModel;
  readonly defaultInputCount?: number;
  readonly defaultOutputCount?: number;
  /** When true, the page may include a #slow-motion checkbox that plays time at 0.25x. */
  readonly slowMotionToggle?: boolean;
  readonly homeTarget: THREE.Vector3;
  readonly homeOffset: THREE.Vector3;
}

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Preview element #${id} is missing`);
  return element as T;
}

/** Shared orbitable sand-diorama preview for a single building model. */
export function startModelPreview(options: ModelPreviewOptions): void {
  const def = options.buildingType === undefined ? null : getBuildingDef(options.buildingType);
  const INPUT_MAX = Math.max(1, options.inputMax ?? def?.inputBufferMax ?? 1);
  const OUTPUT_MAX = Math.max(1, options.outputMax ?? def?.outputBufferMax ?? 1);

  const canvas = byId<HTMLCanvasElement>("scene");
  const workingInput = byId<HTMLInputElement>("working");
  const inputRange = document.getElementById("input-fill") as HTMLInputElement | null;
  const outputRange = byId<HTMLInputElement>("output-fill");
  const inputValue = document.getElementById("input-value");
  const outputValue = byId<HTMLElement>("output-value");
  const statusBadge = byId<HTMLElement>("status");
  const autoRotateInput = byId<HTMLInputElement>("auto-rotate");
  const resetViewButton = byId<HTMLButtonElement>("reset-view");
  const slowMotionInput = options.slowMotionToggle
    ? byId<HTMLInputElement>("slow-motion")
    : null;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const dioramaRadius = options.dioramaRadius ?? 3;
  const dioramaExtra = Math.max(0, dioramaRadius - 3);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8ec5d6);
  scene.fog = new THREE.Fog(0x8ec5d6, 8.5 + dioramaExtra * 1.8, 18 + dioramaExtra * 3.2);

  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 100);
  const HOME_TARGET = options.homeTarget;
  const HOME_OFFSET = options.homeOffset;

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.enablePan = false;
  controls.minDistance = 2.2;
  controls.maxDistance = options.maxDistance ?? 8.5;
  controls.minPolarAngle = 0.18;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.autoRotateSpeed = 1.2;

  function resetView(): void {
    const fit = camera.aspect < 1 ? 1.28 : 1;
    camera.position.copy(HOME_TARGET).addScaledVector(HOME_OFFSET, fit);
    controls.target.copy(HOME_TARGET);
    controls.update();
  }
  resetView();

  // Bright diorama lighting: warm sun with crisp soft shadows and cool sky fill.
  const hemi = new THREE.HemisphereLight(0xe6f4ff, 0x8f6d45, 1.25);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff0d2, 2.7);
  sun.position.set(3.6, 5.6, 3.9);
  sun.target.position.set(0, 0.75, -0.05);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const shadowExtent = Math.max(3.2, dioramaRadius * 1.04);
  sun.shadow.camera.left = -shadowExtent;
  sun.shadow.camera.right = shadowExtent;
  sun.shadow.camera.top = shadowExtent;
  sun.shadow.camera.bottom = -shadowExtent;
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 16 + dioramaExtra * 2;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  const fill = new THREE.DirectionalLight(0xa9d4e8, 0.85);
  fill.position.set(-4, 2.5, -3.5);
  scene.add(fill);

  // Sea plane: either the default floating-sand diorama or a shore bank for a pier.
  const waterSize = Math.max(40, dioramaRadius * 9);
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(waterSize, waterSize),
    new THREE.MeshStandardMaterial({ color: 0x3f8ea8, roughness: 0.42, metalness: 0.08 })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = options.shore?.waterY ?? -0.22;
  scene.add(water);

  const sandMaterial = new THREE.MeshStandardMaterial({
    color: 0xd9b36c, roughness: 0.96, metalness: 0.01
  });
  if (options.shore !== undefined) {
    const shore = options.shore;
    const bank = new THREE.Mesh(
      new THREE.CylinderGeometry(shore.radius, shore.radius * 0.97, -shore.waterY, 64),
      sandMaterial
    );
    bank.position.set(0, shore.waterY * 0.5, shore.centerZ);
    bank.receiveShadow = true;
    scene.add(bank);
  } else {
    const sand = new THREE.Mesh(new THREE.CircleGeometry(dioramaRadius, 64), sandMaterial);
    sand.rotation.x = -Math.PI / 2;
    sand.position.y = -0.006;
    sand.receiveShadow = true;
    scene.add(sand);
  }

  const model = options.createModel();
  scene.add(model.root);

  const startInput = Math.min(INPUT_MAX, Math.max(0, options.defaultInputCount ?? INPUT_MAX));
  const startOutput = Math.min(OUTPUT_MAX, Math.max(0, options.defaultOutputCount ?? 2));
  let inputFill = startInput / INPUT_MAX;
  let outputFill = startOutput / OUTPUT_MAX;
  let working = true;

  const mockBuilding = {
    getInputFill: () => inputFill,
    getOutputFill: () => outputFill
  } as unknown as Building;

  function updateLabels(): void {
    if (inputValue !== null) {
      inputValue.textContent = `${Math.round(inputFill * INPUT_MAX)} / ${INPUT_MAX}`;
    }
    outputValue.textContent = `${Math.round(outputFill * OUTPUT_MAX)} / ${OUTPUT_MAX}`;
    statusBadge.textContent = working ? "работает" : "простой";
    statusBadge.dataset.state = working ? "on" : "off";
  }

  function syncBuffers(): void {
    model.sync(mockBuilding);
    updateLabels();
  }

  if (inputRange !== null) {
    inputRange.max = String(INPUT_MAX);
    inputRange.value = String(startInput);
    inputRange.addEventListener("input", () => {
      inputFill = Number(inputRange.value) / INPUT_MAX;
      syncBuffers();
    });
  }
  outputRange.max = String(OUTPUT_MAX);
  outputRange.value = String(startOutput);
  syncBuffers();

  workingInput.addEventListener("change", () => {
    working = workingInput.checked;
    updateLabels();
  });

  outputRange.addEventListener("input", () => {
    outputFill = Number(outputRange.value) / OUTPUT_MAX;
    syncBuffers();
  });

  autoRotateInput.addEventListener("change", () => {
    controls.autoRotate = autoRotateInput.checked;
  });

  resetViewButton.addEventListener("click", resetView);

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  let lastFrameMs = performance.now();
  let timeTicks = 0;
  let timeScale = 1;

  slowMotionInput?.addEventListener("change", () => {
    timeScale = slowMotionInput.checked ? 0.25 : 1;
  });

  renderer.setAnimationLoop((nowMs: number) => {
    const deltaMs = Math.min(Math.max(nowMs - lastFrameMs, 0), 100);
    lastFrameMs = nowMs;
    timeTicks += (deltaMs / 1000) * 10 * timeScale;
    model.animate(timeTicks, working);
    controls.update();
    renderer.render(scene, camera);
  });
}

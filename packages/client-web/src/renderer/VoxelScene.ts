import {
  BlockType,
  BuildRejectReason,
  BuildingType,
  GridPos,
  MAX_CARRIERS,
  SiegeOutcome,
  SiegePhase,
  SimulationEngine,
  SquadFacing,
  isSolidBlock,
  squadFacingFromVector
} from "@sandtide/core-sim";
import type { SimEvent } from "@sandtide/core-sim";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { BuildingRenderer } from "./BuildingRenderer";
import { CannonWarningRenderer } from "./CannonWarningRenderer";
import { CarrierRenderer, readWalkerPosition } from "./CarrierRenderer";
import {
  CHUNK_SIZE,
  markChunkForCell,
  parseChunkKey,
  TERRAIN_CHUNK_MARGIN,
  TRAIL_CHUNK_MARGIN
} from "./ChunkGrid";
import { DualGridBuilder } from "./DualGridBuilder";
import { EnemyRenderer } from "./EnemyRenderer";
import { FalconetRenderer } from "./FalconetRenderer";
import { GridChangeTracker } from "./GridChangeTracker";
import { MountainMesher } from "./MountainMesher";
import { PropRenderer } from "./PropRenderer";
import { SandTerrainBuilder } from "./SandTerrainBuilder";
import { SquadAimPreview, SquadRenderer } from "./SquadRenderer";
import type { SurfaceProbe } from "./SurfaceProbe";
import { TownHallRenderer } from "./TownHallRenderer";
import { TrailRenderer } from "./TrailRenderer";
import { DraftLink, TrapRenderer } from "./TrapRenderer";

// The test carrier: a capsule ~0.4 cells wide standing on the floor of its cell.
const UNIT_RADIUS = 0.2;
const UNIT_BODY_HEIGHT = 0.35;
// A press that moved further than this before its release was a camera drag, not a click.
const CLICK_SLOP_PX = 4;
// Nudges a hit point off the face it landed on, into the free cell in front of that face.
const FACE_NUDGE = 0.1;
// Lifts the goal marker off the top of a block so the two do not z-fight.
const MARKER_LIFT = 0.03;
// Tactical slow-mo while Space or the order button is held (UX_UI_SPEC 1.1 / 1.3).
const TACTICAL_TIME_SCALE = 0.2;
// A drag shorter than this on the ground plane does not turn the squad.
const AIM_DRAG_MIN = 0.08;
const AIM_DRAG_MIN_SQ = AIM_DRAG_MIN * AIM_DRAG_MIN;

interface OrderAim {
  readonly pointerId: number;
  readonly squadId: number;
  readonly goal: GridPos;
  readonly startX: number;
  readonly startY: number;
  readonly startWorld: THREE.Vector3;
  facing: SquadFacing | null;
}

interface TrailStroke {
  readonly pointerId: number;
  readonly on: boolean;
  lastX: number;
  lastY: number;
  lastZ: number;
}

function waterNoise(x: number, y: number, cell: number, seed: number): number {
  const gx = x / cell;
  const gy = y / cell;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const h = (ax: number, ay: number): number => {
    let v = Math.imul(ax, 374761393) ^ Math.imul(ay, 668265263) ^ Math.imul(seed, 2246822519);
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967295;
  };
  const a = h(ix, iy);
  const b = h(ix + 1, iy);
  const c = h(ix, iy + 1);
  const d = h(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function makeWaterNormalTexture(): THREE.CanvasTexture {
  const SIZE = 256;
  const height = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const n1 = waterNoise(x, y, 32, 7) + waterNoise(x + 128, y + 128, 32, 7);
      const n2 = waterNoise(x, y, 16, 19) + waterNoise(x + 128, y + 128, 16, 19);
      height[y * SIZE + x] = n1 * 0.3 + n2 * 0.2;
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4;
      const hl = height[y * SIZE + ((x + SIZE - 1) % SIZE)];
      const hr = height[y * SIZE + ((x + 1) % SIZE)];
      const hu = height[((y + SIZE - 1) % SIZE) * SIZE + x];
      const hd = height[((y + 1) % SIZE) * SIZE + x];
      const nx = -(hr - hl) * 3.2;
      const ny = -(hd - hu) * 3.2;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      img.data[i] = (nx * inv * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny * inv * 0.5 + 0.5) * 255;
      img.data[i + 2] = (0.5 + 0.5 * inv) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export class VoxelScene {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly terrainGroup = new THREE.Group();
  private readonly hitTargets: THREE.Object3D[] = [];
  private readonly gridBuilder = new DualGridBuilder();
  private readonly waterMaterial: THREE.MeshStandardMaterial;
  private readonly waterGeometry: THREE.BoxGeometry;
  private waterMesh: THREE.InstancedMesh;
  private waterCapacity = 0;
  private waterRendered = 0;
  private readonly oceanPlane: THREE.Mesh;
  private readonly seaSurface: THREE.Mesh;
  private readonly waterNormal: THREE.CanvasTexture;
  private readonly sandBuilder: SandTerrainBuilder;
  private readonly mountainBuilder = new MountainMesher();
  private readonly changeTracker: GridChangeTracker;
  private readonly dirtyTerrain = new Set<string>();
  private readonly dirtyProps = new Set<string>();
  private readonly dirtyTrails = new Set<string>();
  private readonly changedTerrainCells: { x: number; z: number }[] = [];
  private initialized = false;
  private readonly unitMesh: THREE.Mesh;
  private readonly goalMarker: THREE.Mesh;
  private readonly buildingRenderer: BuildingRenderer;
  private readonly falconetRenderer: FalconetRenderer;
  private readonly carrierRenderer: CarrierRenderer;
  private readonly squadRenderer: SquadRenderer;
  private readonly enemyRenderer: EnemyRenderer;
  private readonly townHallRenderer: TownHallRenderer;
  private readonly cannonWarningRenderer: CannonWarningRenderer;
  private readonly trapRenderer: TrapRenderer;
  private readonly trailRenderer: TrailRenderer;
  private readonly propRenderer: PropRenderer;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly dummy = new THREE.Object3D();
  private readonly unitFrom = new THREE.Vector3();
  private readonly unitTo = new THREE.Vector3();
  private readonly dragPoint = new THREE.Vector3();
  private readonly draftPoint = new THREE.Vector3();
  /** Camera-to-target distance at the default zoom; panning is normalized to it. */
  private readonly panReferenceDistance: number;

  private readonly columnTopSolid: Int16Array;
  private readonly mountainProbe: SurfaceProbe = { height: 0, normalY: 1, rock: true };
  private readonly sandProbe: SurfaceProbe = { height: 0, normalY: 1, rock: false };
  private readonly surfaceProbe: SurfaceProbe = { height: 0, normalY: 1, rock: false };
  private readonly waterProbe: SurfaceProbe = { height: 0, normalY: 1, rock: false };
  private lastUnitTick = -1;
  private movePress: { button: number; x: number; y: number } | null = null;
  private clickPress: { pointerId: number; button: number; x: number; y: number } | null = null;
  private trailStroke: TrailStroke | null = null;
  /** Where the pointer last was over the canvas, in client pixels; null while it is off the canvas. */
  private ghostAt: { x: number; y: number } | null = null;
  private orderAim: OrderAim | null = null;
  private spaceHeld = false;
  /** The doubloon picked first in trigger-link mode; null until one is clicked. */
  private linkAnchor: GridPos | null = null;
  private audioCtx: AudioContext | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly sim: SimulationEngine,
    private readonly getSelectedBlock: () => BlockType,
    private readonly getSelectedBuilding: () => BuildingType | null,
    private readonly cancelBuilding: () => void,
    private readonly getSelectedSquadId: () => number | null,
    private readonly selectSquad: (id: number | null) => void,
    private readonly getLinkMode: () => boolean,
    private readonly setLinkMode: (on: boolean) => void,
    private readonly getTrailTool: () => boolean
  ) {
    const { width, depth } = sim.grid;
    const centerX = width * 0.5 - 0.5;
    const centerZ = depth * 0.5 - 0.5;
    const span = Math.max(width, depth);
    this.columnTopSolid = new Int16Array(width * depth).fill(-1);

    this.scene.background = new THREE.Color(0x7dd3fc);
    this.scene.fog = new THREE.FogExp2(0x7dd3fc, 0.33 / span);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, span * 12);
    this.camera.position.set(centerX + span * 0.02, span * 0.82, centerZ + span * 0.88);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(centerX, 1, centerZ);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.45;
    // LMB is reserved for building/selection, RMB pans, MMB rotates the camera (UX_UI_SPEC 1.1).
    this.controls.mouseButtons = {
      LEFT: null,
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: THREE.MOUSE.PAN
    };
    this.controls.update();
    this.panReferenceDistance = this.camera.position.distanceTo(this.controls.target);
    this.syncPanSpeed();

    this.setupLights();

    const oceanSize = span * 7.5;
    const oceanGeo = new THREE.PlaneGeometry(oceanSize, oceanSize);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshStandardMaterial({
      color: 0x0d7285,
      roughness: 0.3,
      metalness: 0.1
    });
    this.oceanPlane = new THREE.Mesh(oceanGeo, oceanMat);
    this.oceanPlane.position.set(centerX, -0.75, centerZ);
    this.oceanPlane.receiveShadow = true;

    const seaGeo = new THREE.PlaneGeometry(oceanSize, oceanSize);
    seaGeo.rotateX(-Math.PI / 2);

    this.waterGeometry = new THREE.BoxGeometry(1.02, 1, 1.02);
    this.waterMaterial = new THREE.MeshStandardMaterial({
      color: 0x55cdd4,
      transparent: true,
      opacity: 0.56,
      roughness: 0.16
    });
    this.waterMesh = this.createWaterMesh(1024);
    this.waterNormal = makeWaterNormalTexture();
    const waterRepeat = Math.max(1, Math.round(span * (140 / 68)));
    this.waterNormal.repeat.set(waterRepeat, waterRepeat);
    const seaMaterial = this.waterMaterial.clone();
    seaMaterial.color.setHex(0x66d6dc);
    seaMaterial.opacity = 0.5;
    seaMaterial.roughness = 0.12;
    seaMaterial.normalMap = this.waterNormal;
    seaMaterial.normalScale = new THREE.Vector2(0.5, 0.5);
    this.seaSurface = new THREE.Mesh(seaGeo, seaMaterial);
    this.seaSurface.position.set(centerX, 0.36, centerZ);
    this.sandBuilder = new SandTerrainBuilder(this.sim.grid);
    this.changeTracker = new GridChangeTracker(this.sim.grid);

    const unitGeo = new THREE.CapsuleGeometry(UNIT_RADIUS, UNIT_BODY_HEIGHT, 6, 16);
    const unitMat = new THREE.MeshStandardMaterial({
      color: 0xff2020,
      emissive: 0x8a0000,
      roughness: 0.4
    });
    this.unitMesh = new THREE.Mesh(unitGeo, unitMat);
    this.unitMesh.castShadow = true;

    const markerGeo = new THREE.RingGeometry(0.28, 0.44, 32);
    markerGeo.rotateX(-Math.PI / 2);
    const markerMat = new THREE.MeshBasicMaterial({
      color: 0xff1744,
      transparent: true,
      opacity: 0.95,
      depthWrite: false
    });
    this.goalMarker = new THREE.Mesh(markerGeo, markerMat);
    this.goalMarker.visible = false;

    this.scene.add(
      this.oceanPlane, this.seaSurface, this.terrainGroup, this.sandBuilder.group,
      this.mountainBuilder.group, this.waterMesh, this.unitMesh, this.goalMarker
    );
    this.buildingRenderer = new BuildingRenderer(this.scene);
    this.falconetRenderer = new FalconetRenderer(this.scene);
    // Carriers spawn only once the warehouse is placed: size the buffers for the full crew up front.
    this.carrierRenderer = new CarrierRenderer(this.scene, MAX_CARRIERS);
    this.squadRenderer = new SquadRenderer(this.scene);
    this.enemyRenderer = new EnemyRenderer(this.scene);
    this.townHallRenderer = new TownHallRenderer(this.scene);
    this.cannonWarningRenderer = new CannonWarningRenderer(this.scene);
    this.trapRenderer = new TrapRenderer(this.scene);
    this.trailRenderer = new TrailRenderer(this.scene);
    this.propRenderer = new PropRenderer(this.scene);

    window.addEventListener("resize", this.onResize);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onWindowBlur);
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);
    this.renderer.domElement.addEventListener("pointercancel", this.onPointerCancel);
    this.renderer.domElement.addEventListener("pointermove", this.onPointerMove);
    this.renderer.domElement.addEventListener("pointerleave", this.onPointerLeave);
  }

  private createWaterMesh(capacity: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(this.waterGeometry, this.waterMaterial, capacity);
    mesh.count = 0;
    this.waterCapacity = capacity;
    return mesh;
  }

  private growWaterMesh(needed: number): void {
    let capacity = Math.max(1024, this.waterCapacity);
    while (capacity < needed) capacity *= 2;
    const previous = this.waterMesh;
    const next = this.createWaterMesh(capacity);
    if (this.waterRendered > 0) {
      next.instanceMatrix.array.set(
        previous.instanceMatrix.array.subarray(0, this.waterRendered * 16)
      );
    }
    this.scene.remove(previous);
    previous.dispose();
    this.waterMesh = next;
    this.scene.add(next);
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0xfde68a, 0.85);
    this.scene.add(hemi);

    const { width, depth } = this.sim.grid;
    const centerX = width * 0.5 - 0.5;
    const centerZ = depth * 0.5 - 0.5;
    const span = Math.max(width, depth);

    const dir = new THREE.DirectionalLight(0xfffbeb, 1.25);
    dir.position.set(centerX + span * 0.44, span * 1.42, centerZ + span * 0.52);
    dir.target.position.set(centerX, 0, centerZ);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.near = 5;
    dir.shadow.camera.far = span * 3.75;
    const d = span * 0.75;
    dir.shadow.camera.left = -d;
    dir.shadow.camera.right = d;
    dir.shadow.camera.top = d;
    dir.shadow.camera.bottom = -d;
    dir.shadow.bias = -0.0005;
    dir.shadow.camera.updateProjectionMatrix();
    this.scene.add(dir, dir.target);
  }

  /**
   * OrbitControls scales panning by the camera-to-target distance, so panning crawls at
   * close zoom. Counter-scale panSpeed to keep the world-space pan speed zoom-independent.
   */
  private syncPanSpeed(): void {
    const distance = this.camera.position.distanceTo(this.controls.target);
    this.controls.panSpeed = this.panReferenceDistance / Math.max(distance, 1e-3);
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.syncCameraMode();
    this.clickPress = null;
    if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
      // The order goes out on release (onPointerUp), so dragging with these buttons still moves the camera.
      e.preventDefault();
      this.movePress = { button: e.button, x: e.clientX, y: e.clientY };
      return;
    }

    if (this.getLinkMode()) {
      if (e.button === 0 || e.button === 2) {
        this.clickPress = { pointerId: e.pointerId, button: e.button, x: e.clientX, y: e.clientY };
      }
      return;
    }

    const selectedSquad = this.getSelectedSquadId();
    if (selectedSquad !== null) {
      if (e.button === 0) this.beginSquadOrder(e, selectedSquad);
      return;
    }

    if (this.getTrailTool()) {
      if (e.button === 0) {
        const hitSquad = this.pickSquad(e.clientX, e.clientY);
        if (hitSquad !== null) {
          this.selectSquad(hitSquad);
          return;
        }
      }
      this.beginTrailStroke(e);
      return;
    }

    if (e.button !== 0 && e.button !== 2) return;
    // Place/remove actions wait for release: a drag past the slop threshold is a camera move.
    this.clickPress = { pointerId: e.pointerId, button: e.button, x: e.clientX, y: e.clientY };
  };

  private handleClick(e: PointerEvent): void {
    if (this.getLinkMode()) {
      this.onLinkPointerDown(e);
      return;
    }

    if (this.getSelectedSquadId() !== null) return;

    if (e.button === 0) {
      const hitSquad = this.pickSquad(e.clientX, e.clientY);
      if (hitSquad !== null) {
        this.selectSquad(hitSquad);
        return;
      }
    }

    if (this.getTrailTool()) return;

    if (e.button === 2 && this.getSelectedBuilding() !== null) {
      // With a building in hand the right click puts it away instead of digging.
      this.cancelBuilding();
      this.ghostAt = null;
      return;
    }
    if (e.button !== 0 && e.button !== 2) return;

    const hit = this.pickTerrain(e.clientX, e.clientY);
    if (hit === null) return;

    const cell = this.terrainCell(hit);
    // In the build phase a click on an existing plate starts trigger-link mode (UX_UI_SPEC 1.2).
    if (e.button === 0 && this.canLink() && this.isDoubloonAt(cell)) {
      this.setLinkMode(true);
      this.linkAnchor = { x: cell.x, y: cell.y, z: cell.z };
      this.ghostAt = { x: e.clientX, y: e.clientY };
      return;
    }
    if (e.button === 2) {
      this.sim.executeCommand({ type: "PLACE_BLOCK", ...cell, block: BlockType.Air });
      this.trackLocalTerrainChange(cell.x, cell.z);
    } else if (hit.face) {
      const target = this.frontCell(cell, hit.face.normal);
      const building = this.getSelectedBuilding();
      if (building !== null) {
        this.sim.executeCommand({ type: "BUILD", building, ...target });
        // The ghost stays off until the pointer moves again: it would lie right over what was just built.
        this.ghostAt = null;
      } else {
        this.sim.executeCommand({ type: "PLACE_BLOCK", ...target, block: this.getSelectedBlock() });
        this.trackLocalTerrainChange(target.x, target.z);
      }
    }
  }

  /** Marks a player block command's column immediately instead of diffing the whole island next frame. */
  private trackLocalTerrainChange(x: number, z: number): void {
    if (!this.initialized) return;
    const grid = this.sim.grid;
    const margin = this.sandBuilder.haloMargin;
    this.changeTracker.syncTerrainColumn(grid, x, z, (cx, cz) => {
      markChunkForCell(this.dirtyTerrain, cx, cz, grid.width, grid.depth, margin);
      this.changedTerrainCells.push({ x: cx, z: cz });
    });
  }

  /** Marks a brush trail cell immediately instead of diffing the whole trail mask next frame. */
  private trackLocalTrailChange(x: number, y: number, z: number): void {
    if (!this.initialized) return;
    const grid = this.sim.grid;
    this.changeTracker.syncTrailCell(grid, x, y, z, (cx, cz) => {
      markChunkForCell(this.dirtyTrails, cx, cz, grid.width, grid.depth, TRAIL_CHUNK_MARGIN);
    });
  }

  private onPointerUp = (e: PointerEvent): void => {
    if (this.trailStroke !== null && e.pointerId === this.trailStroke.pointerId) {
      this.endTrailStroke(e.pointerId);
      return;
    }
    const press = this.movePress;
    this.movePress = null;
    if (press !== null) {
      if (e.button !== press.button) return;
      const dist = Math.hypot(e.clientX - press.x, e.clientY - press.y);
      if (dist > CLICK_SLOP_PX) return;

      const goal = this.pickMoveGoal(e);
      if (goal !== null) {
        this.sim.executeCommand({ type: "MOVE_TEST_UNIT", x: goal.x, y: goal.y, z: goal.z });
      }
      return;
    }

    const click = this.clickPress;
    if (click !== null && e.pointerId === click.pointerId && e.button === click.button) {
      this.clickPress = null;
      const dist = Math.hypot(e.clientX - click.x, e.clientY - click.y);
      if (dist > CLICK_SLOP_PX) return;
      this.syncCameraMode();
      this.handleClick(e);
      return;
    }

    if (this.orderAim !== null && e.button === 0) this.finishOrderAim(e);
  };

  private onPointerCancel = (e: PointerEvent): void => {
    this.movePress = null;
    this.clickPress = null;
    if (this.trailStroke !== null && e.pointerId === this.trailStroke.pointerId) {
      this.endTrailStroke(e.pointerId);
    }
    this.cancelAim();
  };

  private onPointerMove = (e: PointerEvent): void => {
    this.ghostAt = { x: e.clientX, y: e.clientY };
    if (this.trailStroke !== null) this.continueTrailStroke(e);
    if (this.orderAim !== null) this.updateAimFromPointer(e.clientX, e.clientY);
  };

  private onPointerLeave = (): void => {
    this.ghostAt = null;
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.isTypingTarget(e.target)) return;
    if (e.code === "Space") {
      if (this.sim.squadManager.count > 0) e.preventDefault();
      this.spaceHeld = true;
      return;
    }
    if (e.repeat) return;

    if (e.code === "Escape" && this.getLinkMode()) {
      this.cancelLinking();
      return;
    }

    if (e.code === "Digit1" || e.code === "Digit2") {
      const squads = this.sim.squadManager.getAll();
      const squad = squads[e.code === "Digit1" ? 0 : 1];
      if (squad !== undefined) {
        this.cancelAim();
        this.selectSquad(squad.id);
      }
    } else if (e.code === "Escape" && this.getSelectedSquadId() !== null) {
      this.cancelAim();
      this.selectSquad(null);
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === "Space") this.spaceHeld = false;
  };

  private onWindowBlur = (): void => {
    this.spaceHeld = false;
    this.movePress = null;
    this.clickPress = null;
    if (this.trailStroke !== null) this.endTrailStroke(this.trailStroke.pointerId);
    this.cancelAim();
    if (this.getLinkMode()) this.cancelLinking();
  };

  /** LMB paints a trail on the clicked surface cell, RMB erases it; dragging continues the stroke. */
  private beginTrailStroke(e: PointerEvent): void {
    if (e.button !== 0 && e.button !== 2) return;
    const hit = this.pickTerrain(e.clientX, e.clientY);
    if (hit === null || !hit.face) return;
    const target = this.frontCell(this.terrainCell(hit), hit.face.normal);
    const on = e.button === 0;
    this.sim.executeCommand({ type: "SET_TRAIL", x: target.x, y: target.y, z: target.z, on });
    this.trackLocalTrailChange(target.x, target.y, target.z);
    this.trailStroke = {
      pointerId: e.pointerId, on,
      lastX: target.x, lastY: target.y, lastZ: target.z
    };
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture is only a convenience; a release over the canvas still ends the stroke.
    }
    this.ghostAt = { x: e.clientX, y: e.clientY };
    e.preventDefault();
  }

  private continueTrailStroke(e: PointerEvent): void {
    const stroke = this.trailStroke;
    if (stroke === null || e.pointerId !== stroke.pointerId) return;
    const hit = this.pickTerrain(e.clientX, e.clientY);
    if (hit === null || !hit.face) return;
    const target = this.frontCell(this.terrainCell(hit), hit.face.normal);
    if (target.x === stroke.lastX && target.y === stroke.lastY && target.z === stroke.lastZ) return;

    // Fill the cells between two pointer samples with a 4-connected Bresenham line:
    // fast diagonal drags become an even staircase trail instead of leaving gaps or
    // dragging all cells on one axis first.
    const fromY = stroke.lastY;
    if (fromY === target.y) {
      let x = stroke.lastX;
      let z = stroke.lastZ;
      const dx = Math.abs(target.x - x);
      const dz = Math.abs(target.z - z);
      const sx = Math.sign(target.x - x);
      const sz = Math.sign(target.z - z);
      let err = dx - dz;
      while (x !== target.x || z !== target.z) {
        const e2 = err * 2;
        if (e2 > -dz) {
          err -= dz;
          x += sx;
        } else {
          err += dx;
          z += sz;
        }
        this.sim.executeCommand({ type: "SET_TRAIL", x, y: fromY, z, on: stroke.on });
        this.trackLocalTrailChange(x, fromY, z);
      }
    } else {
      this.sim.executeCommand({
        type: "SET_TRAIL", x: target.x, y: target.y, z: target.z, on: stroke.on
      });
      this.trackLocalTrailChange(target.x, target.y, target.z);
    }
    stroke.lastX = target.x;
    stroke.lastY = target.y;
    stroke.lastZ = target.z;
  }

  private endTrailStroke(pointerId: number): void {
    const canvas = this.renderer.domElement;
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    this.trailStroke = null;
  }

  /** Tactical time scale for the next simulation update: 20% while aiming or holding Space. */
  public getSimulationTimeScale(): number {
    if (this.sim.squadManager.count === 0) return 1;
    return this.spaceHeld || this.orderAim !== null ? TACTICAL_TIME_SCALE : 1;
  }

  private beginSquadOrder(e: PointerEvent, squadId: number): void {
    const hitSquad = this.pickSquad(e.clientX, e.clientY);
    if (hitSquad !== null && hitSquad !== squadId) {
      this.cancelAim();
      this.selectSquad(hitSquad);
      return;
    }

    let goal: GridPos | null;
    if (hitSquad === squadId) {
      // Clicking the selected squad itself aims at its own cell, so a drag can turn it in place.
      const squad = this.sim.squadManager.get(squadId);
      goal = squad === null ? null : { x: squad.x, y: squad.y, z: squad.z };
    } else {
      goal = this.pickMoveGoal(e);
    }
    if (goal === null) return;

    const floorY = goal.y - 0.5;
    const startWorld = new THREE.Vector3(goal.x, floorY, goal.z);
    if (this.groundPointAt(e.clientX, e.clientY, floorY, this.dragPoint)) {
      startWorld.copy(this.dragPoint);
    }

    this.cancelAim();
    this.orderAim = {
      pointerId: e.pointerId,
      squadId,
      goal,
      startX: e.clientX,
      startY: e.clientY,
      startWorld,
      facing: null
    };
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture is a convenience; the canvas still receives the release in most cases.
    }
    e.preventDefault();
  }

  private finishOrderAim(e: PointerEvent): void {
    const aim = this.orderAim;
    if (aim === null || e.pointerId !== aim.pointerId) return;
    this.updateAimFromPointer(e.clientX, e.clientY);
    this.orderAim = null;
    this.releasePointer(aim.pointerId);
    this.sim.executeCommand({
      type: "MOVE_SQUAD",
      squadId: aim.squadId,
      x: aim.goal.x,
      y: aim.goal.y,
      z: aim.goal.z,
      facing: aim.facing ?? undefined
    });
  }

  private updateAimFromPointer(clientX: number, clientY: number): void {
    const aim = this.orderAim;
    if (aim === null) return;
    const dxPx = clientX - aim.startX;
    const dyPx = clientY - aim.startY;
    if (dxPx * dxPx + dyPx * dyPx <= CLICK_SLOP_PX * CLICK_SLOP_PX) {
      aim.facing = null;
      return;
    }
    const floorY = aim.goal.y - 0.5;
    if (!this.groundPointAt(clientX, clientY, floorY, this.dragPoint)) return;
    const dx = this.dragPoint.x - aim.startWorld.x;
    const dz = this.dragPoint.z - aim.startWorld.z;
    if (dx * dx + dz * dz < AIM_DRAG_MIN_SQ) {
      aim.facing = null;
      return;
    }
    aim.facing = squadFacingFromVector(dx, dz);
  }

  private cancelAim(): void {
    const aim = this.orderAim;
    this.orderAim = null;
    if (aim !== null) this.releasePointer(aim.pointerId);
  }

  private releasePointer(pointerId: number): void {
    const canvas = this.renderer.domElement;
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
  }

  private isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;
    return target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";
  }

  /** Trigger linking happens in the build phase while the siege is still undecided. */
  private canLink(): boolean {
    return (
      this.sim.siege.phase === SiegePhase.Build && this.sim.siege.outcome === SiegeOutcome.Ongoing
    );
  }

  private blockAt(cell: GridPos): BlockType {
    const grid = this.sim.grid;
    if (!grid.isInBounds(cell.x, cell.y, cell.z)) return BlockType.Air;
    return grid.blockType[grid.getIndex(cell.x, cell.y, cell.z)] as BlockType;
  }

  private isDoubloonAt(cell: GridPos): boolean {
    return this.blockAt(cell) === BlockType.Doubloon;
  }

  /**
   * In link mode: LMB on a doubloon picks it (or re-picks the anchor), then LMB on a
   * sluice sends LINK_DOUBLOON. RMB cancels the whole mode.
   */
  private onLinkPointerDown(e: PointerEvent): void {
    if (e.button === 2) {
      this.cancelLinking();
      return;
    }
    if (e.button !== 0) return;
    if (!this.canLink()) {
      this.cancelLinking();
      return;
    }
    const hit = this.pickTerrain(e.clientX, e.clientY);
    if (hit === null) return;
    const cell = this.terrainCell(hit);
    const block = this.blockAt(cell);
    this.ghostAt = { x: e.clientX, y: e.clientY };

    if (this.linkAnchor === null) {
      if (block === BlockType.Doubloon) this.linkAnchor = { x: cell.x, y: cell.y, z: cell.z };
      return;
    }
    if (block === BlockType.Doubloon) {
      this.linkAnchor = { x: cell.x, y: cell.y, z: cell.z };
      return;
    }
    if (block === BlockType.SluiceClosed || block === BlockType.SluiceOpen) {
      const anchor = this.linkAnchor;
      this.sim.executeCommand({
        type: "LINK_DOUBLOON",
        x: anchor.x, y: anchor.y, z: anchor.z,
        sluiceX: cell.x, sluiceY: cell.y, sluiceZ: cell.z
      });
      this.cancelLinking();
    }
  }

  private cancelLinking(): void {
    this.linkAnchor = null;
    if (this.getLinkMode()) this.setLinkMode(false);
  }

  /** Keeps the anchor honest when the mode is toggled in the HUD or the plate disappears. */
  private syncLinkState(): void {
    if (!this.getLinkMode()) {
      this.linkAnchor = null;
      return;
    }
    const anchor = this.linkAnchor;
    if (anchor !== null && !this.isDoubloonAt(anchor)) this.linkAnchor = null;
  }

  private getDraftLink(): DraftLink | null {
    const anchor = this.linkAnchor;
    if (anchor === null || !this.getLinkMode()) return null;
    let end: THREE.Vector3 | null = null;
    if (this.ghostAt !== null && this.canLink()) {
      const planeY = anchor.y - 0.5 + 0.3;
      if (this.groundPointAt(this.ghostAt.x, this.ghostAt.y, planeY, this.draftPoint)) {
        end = this.draftPoint;
      }
    }
    return { anchorX: anchor.x, anchorY: anchor.y, anchorZ: anchor.z, end };
  }

  /** Short synthesized click when an enemy steps on a doubloon (UX_UI_SPEC 3). */
  private playDoubloonClick(): void {
    try {
      if (this.audioCtx === null) this.audioCtx = new AudioContext();
      const ctx = this.audioCtx;
      if (ctx.state === "suspended") void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(1500, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(420, ctx.currentTime + 0.09);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch {
      // Sound is feedback only; the trap works without audio.
    }
  }

  /**
   * Turn off OrbitControls rotation while a squad is selected or a trigger link is being
   * made, and camera dragging while the trail brush is in hand.
   */
  private syncCameraMode(): void {
    const trailTool = this.getTrailTool();
    this.controls.enableRotate = this.getSelectedSquadId() === null && !this.getLinkMode() && !trailTool;
    this.controls.enablePan = !trailTool;
  }

  /**
   * With a building in hand, shows it over the cell under the pointer: green where it can
   * go, red where it cannot. Done every frame, not only when the pointer moves: carriers
   * walk into the footprint and the stock changes under a pointer that stands still.
   */
  private updateGhost(): void {
    const building = this.getSelectedBuilding();
    const pointer = this.ghostAt;
    if (building === null || pointer === null) {
      this.buildingRenderer.hideGhost();
      return;
    }

    const hit = this.pickTerrain(pointer.x, pointer.y);
    if (hit === null || !hit.face) {
      this.buildingRenderer.hideGhost();
      return;
    }
    const cell = this.frontCell(this.terrainCell(hit), hit.face.normal);
    const ok = this.sim.canBuild(building, cell.x, cell.y, cell.z) === BuildRejectReason.None;
    this.buildingRenderer.showGhost(building, cell.x, cell.y, cell.z, ok);
  }

  /** Aims the shared raycaster through a point given in client pixels. */
  private setRayFromClient(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  /** Squad whose tile is under the client point, or null. */
  private pickSquad(clientX: number, clientY: number): number | null {
    this.setRayFromClient(clientX, clientY);
    return this.squadRenderer.pick(this.raycaster);
  }

  /** Intersects the pointer ray with the horizontal plane at planeY (grid units). */
  private groundPointAt(clientX: number, clientY: number, planeY: number, target: THREE.Vector3): boolean {
    this.setRayFromClient(clientX, clientY);
    const ray = this.raycaster.ray;
    if (Math.abs(ray.direction.y) < 1e-5) return false;
    const distance = (planeY - ray.origin.y) / ray.direction.y;
    if (distance < 0) return false;
    target.copy(ray.origin).addScaledVector(ray.direction, distance);
    return true;
  }

  /** Frontmost terrain block under the point (in client pixels), or null over the sea and the sky. */
  private pickTerrain(clientX: number, clientY: number): THREE.Intersection | null {
    this.setRayFromClient(clientX, clientY);
    const hits = this.raycaster.intersectObjects(this.hitTargets, false);
    if (hits.length === 0 || hits[0].instanceId === undefined) return null;
    return hits[0];
  }

  /** Grid cell of the terrain block that was hit. */
  private terrainCell(hit: THREE.Intersection): GridPos {
    const matrix = new THREE.Matrix4();
    (hit.object as THREE.InstancedMesh).getMatrixAt(hit.instanceId!, matrix);
    const position = new THREE.Vector3().setFromMatrixPosition(matrix);
    return { x: Math.round(position.x), y: Math.round(position.y), z: Math.round(position.z) };
  }

  /** The free cell in front of a hit face: where a placed block, or a building's corner, goes. */
  private frontCell(block: GridPos, normal: THREE.Vector3): GridPos {
    return {
      x: block.x + Math.round(normal.x),
      y: block.y + Math.round(normal.y),
      z: block.z + Math.round(normal.z)
    };
  }

  /**
   * The cell a move order aims at: the free cell in front of the clicked face, or the
   * ground below it when that cell is in the air. A face looking out over the sea or off
   * the grid sends the unit to the top of the clicked block instead.
   */
  private pickMoveGoal(e: PointerEvent): GridPos | null {
    const hit = this.pickTerrain(e.clientX, e.clientY);
    if (hit === null || !hit.face) return null;

    const free = hit.point.clone().addScaledVector(hit.face.normal, FACE_NUDGE);
    const block = hit.point.clone().addScaledVector(hit.face.normal, -FACE_NUDGE);
    const goal = this.findSurfaceBelow(Math.round(free.x), Math.round(free.y), Math.round(free.z));
    if (goal !== null) return goal;
    return this.findSurfaceBelow(
      Math.round(block.x),
      this.sim.grid.height - 1,
      Math.round(block.z)
    );
  }

  /** The highest cell of a column that a unit can stand in at or below y. */
  private findSurfaceBelow(x: number, y: number, z: number): GridPos | null {
    for (; y >= 1; y--) {
      if (this.sim.grid.isStandable(x, y, z)) return { x, y, z };
    }
    return null;
  }

  private getAimPreview(): SquadAimPreview | null {
    const aim = this.orderAim;
    if (aim === null) return null;
    return { x: aim.goal.x, y: aim.goal.y, z: aim.goal.z, facing: aim.facing };
  }

  /** Topmost rendered terrain height (mountain or smoothed land) at a world point. */
  public getSurfaceHeightAt(wx: number, wz: number): number {
    return this.sampleRenderedSurface(wx, wz, this.surfaceProbe)
      ? this.surfaceProbe.height
      : NaN;
  }

  private sampleRenderedSurface(
    wx: number, wz: number, out: SurfaceProbe
  ): boolean {
    const hasMountain = this.mountainBuilder.sampleSurface(wx, wz, this.mountainProbe);
    const hasGround = this.sandBuilder.sampleSurface(wx, wz, this.sandProbe);
    let source: SurfaceProbe | null = null;
    if (hasMountain && hasGround) {
      source = this.mountainProbe.height >= this.sandProbe.height
        ? this.mountainProbe
        : this.sandProbe;
    } else if (hasMountain) {
      source = this.mountainProbe;
    } else if (hasGround) {
      source = this.sandProbe;
    }
    if (source === null) return false;
    out.height = source.height;
    out.normalY = source.normalY;
    out.rock = source.rock;
    return true;
  }

  private refreshWaterOccluders(dirty?: Set<string>): void {
    const grid = this.sim.grid;
    const W = grid.width;
    const D = grid.depth;
    const refreshRect = (x0: number, x1: number, z0: number, z1: number): void => {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          let top = -1;
          for (let y = grid.height - 1; y >= 0; y--) {
            const type = grid.blockType[grid.getIndex(x, y, z)] as BlockType;
            if (!isSolidBlock(type)) continue;
            top = y;
            break;
          }
          this.columnTopSolid[z * W + x] = top;
        }
      }
    };
    if (dirty === undefined) {
      refreshRect(0, W - 1, 0, D - 1);
      return;
    }
    for (const key of dirty) {
      const [cx, cz] = parseChunkKey(key);
      const x0 = cx * CHUNK_SIZE;
      const x1 = Math.min(W - 1, x0 + CHUNK_SIZE - 1);
      const z0 = cz * CHUNK_SIZE;
      const z1 = Math.min(D - 1, z0 + CHUNK_SIZE - 1);
      if (x0 > x1 || z0 > z1) continue;
      refreshRect(x0, x1, z0, z1);
    }
  }

  private refreshHitTargets(): void {
    this.hitTargets.length = 0;
    const gridTargets = this.gridBuilder.getPickTargets();
    for (let i = 0; i < gridTargets.length; i++) this.hitTargets.push(gridTargets[i]);
    const propTargets = this.propRenderer.getPickTargets();
    for (let i = 0; i < propTargets.length; i++) this.hitTargets.push(propTargets[i]);
  }

  public syncAndRender(): void {
    this.syncLinkState();
    this.syncCameraMode();
    this.controls.update();
    this.syncPanSpeed();

    const grid = this.sim.grid;
    const terrainMargin = this.initialized ? this.sandBuilder.haloMargin : TERRAIN_CHUNK_MARGIN;
    const events = this.sim.drainEvents();
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      if (event.type === "BLOCK_DESTROYED" || event.type === "BLOCK_COLLAPSED") {
        markChunkForCell(
          this.dirtyTerrain, event.x, event.z, grid.width, grid.depth, terrainMargin
        );
      }
    }
    this.changeTracker.syncTerrain((x, z) => {
      markChunkForCell(this.dirtyTerrain, x, z, grid.width, grid.depth, terrainMargin);
      this.changedTerrainCells.push({ x, z });
    });
    this.changeTracker.syncProps((x, z) => {
      markChunkForCell(this.dirtyProps, x, z, grid.width, grid.depth, 1);
    });
    this.changeTracker.syncTrails((x, z) => {
      markChunkForCell(this.dirtyTrails, x, z, grid.width, grid.depth, TRAIL_CHUNK_MARGIN);
    });

    if (!this.initialized) {
      this.initialized = true;
      this.sandBuilder.rebuildAll(grid);
      this.mountainBuilder.rebuildAll(grid);
      this.gridBuilder.rebuildAll(grid, this.terrainGroup);
      this.refreshWaterOccluders();
      const sampleSurface = (wx: number, wz: number, out: SurfaceProbe): boolean =>
        this.sampleRenderedSurface(wx, wz, out);
      this.propRenderer.rebuildAll(
        grid, sampleSurface, this.mountainBuilder.vegetationCeiling
      );
      this.trailRenderer.rebuildAll(grid, this.sandBuilder, this.mountainBuilder);
      this.refreshHitTargets();
      this.dirtyTerrain.clear();
      this.dirtyProps.clear();
      this.dirtyTrails.clear();
    } else {
      const terrainChanged = this.dirtyTerrain.size > 0;
      const propsChanged = this.dirtyProps.size > 0;
      const trailsChanged = this.dirtyTrails.size > 0;
      if (terrainChanged) {
        this.sandBuilder.rebuildDirty(grid, this.dirtyTerrain);
        this.mountainBuilder.rebuildDirty(grid, this.changedTerrainCells);
        this.gridBuilder.rebuildDirty(grid, this.dirtyTerrain);
        this.refreshWaterOccluders(this.dirtyTerrain);
      }
      const sampleSurface = (wx: number, wz: number, out: SurfaceProbe): boolean =>
        this.sampleRenderedSurface(wx, wz, out);
      if (terrainChanged || propsChanged) {
        const propDirty = new Set<string>();
        for (const key of this.dirtyTerrain) propDirty.add(key);
        for (const key of this.dirtyProps) propDirty.add(key);
        this.propRenderer.rebuildDirty(
          grid, propDirty, sampleSurface, this.mountainBuilder.vegetationCeiling
        );
      }
      if (terrainChanged || trailsChanged) {
        const trailDirty = new Set<string>();
        for (const key of this.dirtyTerrain) trailDirty.add(key);
        for (const key of this.dirtyTrails) trailDirty.add(key);
        this.trailRenderer.rebuildDirty(
          grid, trailDirty, this.sandBuilder, this.mountainBuilder
        );
      }
      if (terrainChanged || propsChanged) this.refreshHitTargets();
      this.dirtyTerrain.clear();
      this.dirtyProps.clear();
      this.dirtyTrails.clear();
    }
    this.changedTerrainCells.length = 0;

    const { width, depth, waterLevel, seaMask } = this.sim.grid;
    let wCount = 0;
    const highestWaterY = this.sim.water.highestWaterY;

    for (let y = 0; y <= highestWaterY; y++) {
      for (let z = 0; z < depth; z++) {
        for (let x = 0; x < width; x++) {
          if (y === 0 && seaMask[this.sim.grid.getFlatIndex(x, z)] === 1) continue;
          const idx = this.sim.grid.getIndex(x, y, z);
          const w = waterLevel[idx];
          if (w > 0) {
            const flat = this.sim.grid.getFlatIndex(x, z);
            if (y <= this.columnTopSolid[flat]) continue;
            const h = (w / 4) * 0.86;
            const waterTop = y - 0.5 + h;
            if (
              this.sampleRenderedSurface(x, z, this.waterProbe) &&
              this.waterProbe.height + 0.02 >= waterTop
            ) {
              continue;
            }
            if (wCount >= this.waterCapacity) {
              this.waterRendered = wCount;
              this.growWaterMesh(wCount + 1);
            }
            this.dummy.position.set(x, y - 0.5 + h * 0.5, z);
            this.dummy.scale.set(1, h, 1);
            this.dummy.updateMatrix();
            this.waterMesh.setMatrixAt(wCount, this.dummy.matrix);
            wCount++;
          }
        }
      }
    }

    this.waterRendered = wCount;
    this.waterMesh.count = wCount;
    this.waterMesh.instanceMatrix.needsUpdate = true;

    const timeTicks = this.sim.tick + this.sim.tickProgress;
    this.waterNormal.offset.set(timeTicks * 0.0021, timeTicks * 0.0013);
    this.buildingRenderer.sync(this.sim.buildings.getAll(), timeTicks);
    this.falconetRenderer.sync(this.sim.buildings.getAll());
    this.updateGhost();
    this.syncUnit(events);
    this.carrierRenderer.sync(this.sim.logistics.carriers, this.sim.tick, this.sim.tickProgress);
    this.squadRenderer.sync(
      this.sim.squadManager.getAll(),
      this.getSelectedSquadId(),
      this.sim.combatTick,
      this.sim.combatTickProgress,
      this.getAimPreview()
    );
    this.enemyRenderer.sync(this.sim.enemyManager.getAll(), this.sim.combatTick, this.sim.combatTickProgress);
    this.townHallRenderer.sync(this.sim.townHall);
    this.cannonWarningRenderer.sync(this.sim.artillery.getPendingShots());
    this.trapRenderer.sync(
      this.sim.grid,
      this.sim.doubloons.getAll(),
      this.getDraftLink(),
      this.sim.combatTick
    );
    this.renderer.render(this.scene, this.camera);
  }

  /** Plays sim events into the scene and puts the capsule where the sim is between its last two ticks. */
  private syncUnit(events: SimEvent[]): void {
    for (const event of events) {
      // The ring marks what just failed: a move order with no route, or a building that did not fit.
      if (
        event.type === "TEST_UNIT_PATH_FAILED" || event.type === "BUILD_REJECTED" ||
        event.type === "SQUAD_PATH_FAILED" || event.type === "DOUBLOON_REJECTED" ||
        event.type === "DOUBLOON_LINK_REJECTED"
      ) {
        this.goalMarker.position.set(event.x, event.y - 0.5 + MARKER_LIFT, event.z);
        this.goalMarker.visible = true;
      } else if (
        event.type === "TEST_UNIT_MOVE_STARTED" || event.type === "TEST_UNIT_ARRIVED" ||
        event.type === "BUILDING_PLACED" || event.type === "SQUAD_MOVE_STARTED" ||
        event.type === "SQUAD_ARRIVED" || event.type === "DOUBLOON_PLACED" ||
        event.type === "DOUBLOON_LINKED"
      ) {
        this.goalMarker.visible = false;
      } else if (event.type === "DOUBLOON_PRESSED") {
        this.playDoubloonClick();
      }
    }

    const tick = this.sim.tick;
    if (tick !== this.lastUnitTick) {
      this.lastUnitTick = tick;
      this.unitFrom.copy(this.unitTo);
      readWalkerPosition(this.sim.testUnit, UNIT_RADIUS, UNIT_BODY_HEIGHT, this.unitTo);
      // Further than any step or fall of one cell moves it in a tick (a respawn): follow at once.
      if (this.unitFrom.distanceToSquared(this.unitTo) > 1) this.unitFrom.copy(this.unitTo);
    }
    this.unitMesh.position.lerpVectors(this.unitFrom, this.unitTo, this.sim.tickProgress);
  }

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  public dispose(): void {
    this.spaceHeld = false;
    this.movePress = null;
    this.clickPress = null;
    if (this.trailStroke !== null) this.endTrailStroke(this.trailStroke.pointerId);
    this.cancelAim();
    this.linkAnchor = null;
    if (this.getLinkMode()) this.setLinkMode(false);
    if (this.audioCtx !== null) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
    this.trapRenderer.dispose();
    this.trailRenderer.dispose();
    this.propRenderer.dispose();
    this.gridBuilder.dispose();
    this.sandBuilder.dispose();
    this.scene.remove(this.mountainBuilder.group);
    this.mountainBuilder.dispose();
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onWindowBlur);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    this.renderer.domElement.removeEventListener("pointercancel", this.onPointerCancel);
    this.renderer.domElement.removeEventListener("pointermove", this.onPointerMove);
    this.renderer.domElement.removeEventListener("pointerleave", this.onPointerLeave);
    this.renderer.domElement.remove();
    this.renderer.dispose();
  }
}

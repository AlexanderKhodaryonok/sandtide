import {
  BlockType,
  BuildRejectReason,
  BuildingRotation,
  BuildingType,
  GridPos,
  INITIAL_CARRIER_CAPACITY,
  SiegeOutcome,
  SiegePhase,
  SimulationEngine,
  SquadFacing,
  computeBuildingAccessOnGrid,
  findBoardwalkPlan,
  getBuildingDef,
  isAccessClear,
  isSolidBlock,
  squadFacingFromVector
} from "@sandtide/core-sim";
import type { SimEvent } from "@sandtide/core-sim";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  AdaptiveResolution,
  MAX_BASE_PIXEL_RATIO,
  type QualityChange
} from "./AdaptiveResolution";
import { BlobShadowBatch } from "./BlobShadows";
import { BuildingRenderer } from "./BuildingRenderer";
import { CannonWarningRenderer } from "./CannonWarningRenderer";
import { CarrierRenderer, readWalkerPosition } from "./CarrierRenderer";
import {
  CHUNK_SIZE,
  markChunkForCell,
  parseChunkKey,
  TERRAIN_CHUNK_MARGIN
} from "./ChunkGrid";
import { DualGridBuilder } from "./DualGridBuilder";
import { EnemyRenderer } from "./EnemyRenderer";
import { FalconetRenderer } from "./FalconetRenderer";
import { GpuFrameTimer } from "./GpuFrameTimer";
import { GridChangeTracker } from "./GridChangeTracker";
import { MountainMesher } from "./MountainMesher";
import type { PlantedTreeEvent } from "./propPlacement";
import type { RemovedTreeEvent } from "./WoodcutterHutRenderer";
import { PropRenderer } from "./PropRenderer";
import { SandTerrainBuilder, WATER_SURFACE_Y } from "./SandTerrainBuilder";
import { SquadAimPreview, SquadRenderer } from "./SquadRenderer";
import type { SurfaceProbe } from "./SurfaceProbe";
import { TownHallRenderer } from "./TownHallRenderer";
import { LanternRenderer } from "./LanternRenderer";
import { RoadRibbonMesher } from "./RoadRibbonMesher";
import { DraftLink, TrapRenderer } from "./TrapRenderer";
import { buildWaterGeometry } from "./WaterMesher";

// The test carrier: a capsule ~0.4 cells wide standing on the floor of its cell.
const UNIT_RADIUS = 0.2;
const UNIT_BODY_HEIGHT = 0.35;
const UNIT_BLOB_RADIUS = 0.26;
// A press that moved further than this before its release was a camera drag, not a click.
const CLICK_SLOP_PX = 4;
// Camera drags start past the same slop: a jittery click must not move the view at all,
// and a press stops being a click on the very pixel it becomes a camera drag (no dead zone).
const CAMERA_DRAG_THRESHOLD_PX = CLICK_SLOP_PX;
// Nudges a hit point off the face it landed on, into the free cell in front of that face.
const FACE_NUDGE = 0.1;
// Lifts the goal marker off the top of a block so the two do not z-fight.
const MARKER_LIFT = 0.03;
// Road drag endpoints quantize to the planner's half-cell subgrid (5 deci-cells).
const ROAD_POINTER_STEP_DECI = 5;
// Tactical slow-mo while Space or the order button is held (UX_UI_SPEC 1.1 / 1.3).
const TACTICAL_TIME_SCALE = 0.2;
// A drag shorter than this on the ground plane does not turn the squad.
const AIM_DRAG_MIN = 0.08;
const AIM_DRAG_MIN_SQ = AIM_DRAG_MIN * AIM_DRAG_MIN;
// Keyboard camera controls (UX_UI_SPEC 1.1): WASD/arrows pan on XZ, Q/E orbit the target,
// Backspace resets the view angle.
const CAMERA_PAN_KEYS = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"
]);
const CAMERA_ROTATE_KEYS = new Set(["KeyQ", "KeyE"]);
// Scales with camera distance so the island moves at a constant screen speed at any zoom.
const CAMERA_KEY_PAN_RATE = 1.1;
const CAMERA_KEY_ROTATE_RATE = Math.PI * 0.5;
// Longest frame step a stalled tab may apply to keyboard motion, in seconds.
const CAMERA_MAX_FRAME_DT = 0.1;
// Closest zoom keeps the orbit target beyond the near plane (and outside nearby geometry);
// the far limit is a fraction of the island span so the whole island stays readable.
const CAMERA_MIN_DISTANCE = 2.0;
const CAMERA_MAX_DISTANCE_SPAN = 2.5;
// Fixed clip planes: the near plane keeps the 24-bit depth buffer precise enough for the
// island's default far distance (far/near ratio stays well under 2000).
const CAMERA_NEAR = 1.5;
const CAMERA_FAR_MIN = 1200;
const CAMERA_FAR_SPAN = 3;
// Short grace period after returning from a hidden tab before adaptive quality judges frames.
const RESUME_GRACE_MS = 500;
// Local dev diagnostics only: quality step changes are logged and exposed on the canvas dataset.
const LOCAL_DIAGNOSTICS =
  typeof window !== "undefined" && (
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname === "::1"
  );
// Fixed vertical FOV; horizontal FOV depends on the viewport aspect and drives island framing.
const CAMERA_FOV_DEGREES = 42;
// Slight margin around the island footprint so its coastline never sits on the frame edge.
const CAMERA_FIT_PADDING = 1.06;
const CAMERA_ZOOM_SPEED = 2;
// OrbitControls' default damping factor assumes 60 update() calls per second; rescale it
// to the frame dt so coasting inertia takes the same real time at any frame rate.
const CAMERA_DAMPING_BASE = 0.05;
const CAMERA_DAMPING_REFERENCE_FPS = 60;
// One wheel step moves a target boom distance; the camera eases toward it exponentially.
const CAMERA_ZOOM_SMOOTHING_RATE = 14;
const CAMERA_ZOOM_SETTLE_DISTANCE = 0.001;
// Cursor zoom pivots about the ground point under the pointer, but pulls that pivot no farther
// than this fraction of the boom distance from the target so a horizon hit cannot sling the
// target across the island.
const CAMERA_ZOOM_ANCHOR_MAX_RADIUS = 0.5;
// Camera collision keeps this gap to terrain and objects, sampling along the boom.
const CAMERA_COLLISION_MARGIN = 0.35;
const CAMERA_COLLISION_STEP = 0.4;
const CAMERA_COLLISION_EXIT_SEARCH = 96;
// A collision that would shrink the boom by more than this (or below minDistance) is rolled
// back to the last clear view instead of teleporting the camera toward the target.
const CAMERA_COLLISION_JUMP_FRACTION = 0.5;
const CAMERA_COLLISION_JUMP_MIN = 2;
// Zooming out into a slope tilts the boom steeper at this angular rate (rad/s) until it clears.
const CAMERA_COLLISION_LIFT_RATE = 2;
const CAMERA_COLLISION_LIFT_SAMPLES = 4;
// Polar limits keep the view off the exact zenith (no gimbal lock when orbiting)
// and above the horizon enough that the camera cannot slip under mountain ridges.
const CAMERA_MIN_POLAR_ANGLE = Math.PI * 0.12;
const CAMERA_MAX_POLAR_ANGLE = Math.PI * 0.4;
// Panning is clamped to the island plus this many cells so the island cannot be lost off-screen.
const CAMERA_TARGET_MARGIN = 2;
// Lowest orbit target height (over the sea); on land it rides the rendered surface plus a lift.
const CAMERA_TARGET_Y = 1;
const CAMERA_TARGET_SURFACE_OFFSET = 0.5;
// Eases the target vertically as the terrain under it changes, so crossing a terraced slope
// does not snap the whole view up or down.
const CAMERA_TARGET_HEIGHT_SMOOTHING_RATE = 10;
// Conservative heights of rendered building bodies, used as camera collision boxes.
function cameraBuildingHeight(type: BuildingType): number {
  switch (type) {
    case BuildingType.TownHall:
      return 4.4;
    case BuildingType.FalconetTurret:
      return 4.0;
    case BuildingType.Smeltery:
      return 3.1;
    case BuildingType.TradingPier:
      return 2.85;
    default:
      return 2.6;
  }
}

interface OrderAim {
  readonly pointerId: number;
  readonly squadId: number;
  readonly goal: GridPos;
  readonly startX: number;
  readonly startY: number;
  readonly startWorld: THREE.Vector3;
  facing: SquadFacing | null;
}

interface RoadStroke {
  readonly pointerId: number;
  readonly startX: number;
  readonly startZ: number;
  lastX: number;
  lastZ: number;
}

/** A mouse press held back from OrbitControls until it has moved enough to be a drag. */
interface CameraDragGate {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly button: number;
  readonly buttons: number;
  readonly x: number;
  readonly y: number;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

const WATER_TEXTURE_SIZE = 256;

/** Tileable value noise: lattice coordinates wrap, so the texture repeats without seams. */
function waterNoise(x: number, y: number, cell: number, seed: number): number {
  const period = WATER_TEXTURE_SIZE / cell;
  const gx = x / cell;
  const gy = y / cell;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const wrap = (v: number): number => ((v % period) + period) % period;
  const h = (ax: number, ay: number): number => {
    let v = Math.imul(wrap(ax), 374761393) ^ Math.imul(wrap(ay), 668265263) ^
      Math.imul(seed, 2246822519);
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
  const SIZE = WATER_TEXTURE_SIZE;
  const height = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const n1 = waterNoise(x, y, 32, 7);
      const n2 = waterNoise(x, y, 16, 19);
      height[y * SIZE + x] = n1 * 0.6 + n2 * 0.4;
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
  private controls: OrbitControls;
  private readonly terrainGroup = new THREE.Group();
  private readonly hitTargets: THREE.Object3D[] = [];
  private readonly gridBuilder = new DualGridBuilder();
  private readonly waterMaterial: THREE.MeshStandardMaterial;
  private readonly waterMesh: THREE.Mesh;
  private waterBuildTick = -1;
  private waterBuildTerrainVersion = -1;
  private readonly waterPlane: THREE.Mesh;
  private readonly waterNormal: THREE.CanvasTexture;
  private readonly sandBuilder: SandTerrainBuilder;
  private readonly mountainBuilder = new MountainMesher();
  private readonly changeTracker: GridChangeTracker;
  private readonly dirtyTerrain = new Set<string>();
  private readonly dirtyProps = new Set<string>();
  private readonly changedTerrainCells: { x: number; z: number }[] = [];
  private initialized = false;
  private readonly unitMesh: THREE.Mesh;
  private readonly unitBlob: BlobShadowBatch;
  private readonly goalMarker: THREE.Mesh;
  private readonly buildingRenderer: BuildingRenderer;
  private readonly falconetRenderer: FalconetRenderer;
  private readonly carrierRenderer: CarrierRenderer;
  private readonly squadRenderer: SquadRenderer;
  private readonly enemyRenderer: EnemyRenderer;
  private readonly townHallRenderer: TownHallRenderer;
  private readonly cannonWarningRenderer: CannonWarningRenderer;
  private readonly trapRenderer: TrapRenderer;
  private readonly roadMesher: RoadRibbonMesher;
  private readonly lanternRenderer: LanternRenderer;
  private lastRoadVersion = -1;
  private lastLanternVersion = -1;
  private readonly propRenderer: PropRenderer;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly dummy = new THREE.Object3D();
  private readonly unitFrom = new THREE.Vector3();
  private readonly unitTo = new THREE.Vector3();
  private readonly dragPoint = new THREE.Vector3();
  private readonly draftPoint = new THREE.Vector3();
  private readonly heldCameraKeys = new Set<string>();
  private readonly activeCanvasPointers = new Set<number>();
  private zoomTargetDistance = 0;
  /** Screen point (NDC) of the last wheel zoom; null while zooming about the target. */
  private readonly zoomCursorNdc = new THREE.Vector2();
  private zoomAtCursor = false;
  private zoomOutRequested = false;
  private readonly zoomAnchor = new THREE.Vector3();
  private readonly zoomRayDir = new THREE.Vector3();
  private readonly zoomCheckTarget = new THREE.Vector3();
  private readonly lastSafeCamera = new THREE.Vector3();
  private readonly lastSafeTarget = new THREE.Vector3();
  private lastCameraTime = performance.now();
  private readonly cameraOffset = new THREE.Vector3();
  private readonly cameraForward = new THREE.Vector3();
  private readonly cameraRight = new THREE.Vector3();
  private readonly cameraPan = new THREE.Vector3();
  private readonly cameraTargetDelta = new THREE.Vector3();
  private readonly cameraHomeDirection = new THREE.Vector3();
  private readonly cameraAxis = new THREE.Vector3(0, 1, 0);
  private readonly cameraDir = new THREE.Vector3();
  private readonly cameraLiftDir = new THREE.Vector3();
  private readonly cameraFitRight = new THREE.Vector3();
  private readonly cameraFitUp = new THREE.Vector3();
  private readonly cameraProbe: SurfaceProbe = { height: 0, normalY: 1, rock: false };
  /** Furthest island cell edges from the grid centre, used for aspect-aware camera framing. */
  private readonly cameraFitHalfX: number;
  private readonly cameraFitHalfZ: number;
  private readonly resizeObserver: ResizeObserver;
  private readonly adaptiveResolution = new AdaptiveResolution();
  private readonly gpuTimer: GpuFrameTimer;
  private lastGpuFrameMs: number | null = null;
  private pixelRatioQuery: MediaQueryList | null = null;
  private pixelRatioQueryDpr = 0;
  private viewportWidth = 0;
  private viewportHeight = 0;
  private basePixelRatio = 1;
  /** Effective backing-store pixel ratio: base DPR times adaptive quality scale. */
  private viewportPixelRatio = 0;

  private readonly columnTopSolid: Int16Array;
  private readonly mountainProbe: SurfaceProbe = { height: 0, normalY: 1, rock: true };
  private readonly sandProbe: SurfaceProbe = { height: 0, normalY: 1, rock: false };
  private readonly surfaceProbe: SurfaceProbe = { height: 0, normalY: 1, rock: false };
  private readonly waterProbe: SurfaceProbe = { height: 0, normalY: 1, rock: false };
  private lastUnitTick = -1;
  private movePress: { button: number; x: number; y: number } | null = null;
  private clickPress: { pointerId: number; button: number; x: number; y: number } | null = null;
  private pendingCameraDrag: CameraDragGate | null = null;
  private roadStroke: RoadStroke | null = null;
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
    private readonly getPlacementRotation: () => BuildingRotation,
    private readonly rotatePlacement: (delta: number) => void,
    private readonly cancelBuilding: () => void,
    private readonly getSelectedSquadId: () => number | null,
    private readonly selectSquad: (id: number | null) => void,
    private readonly getLinkMode: () => boolean,
    private readonly setLinkMode: (on: boolean) => void,
    private readonly getRoadTool: () => boolean
  ) {
    const { width, depth } = sim.grid;
    const centerX = width * 0.5 - 0.5;
    const centerZ = depth * 0.5 - 0.5;
    const span = Math.max(width, depth);
    this.columnTopSolid = new Int16Array(width * depth).fill(-1);

    this.scene.background = new THREE.Color(0x7dd3fc);
    this.scene.fog = new THREE.FogExp2(0x7dd3fc, 0.33 / span);

    const w = Math.max(1, container.clientWidth || window.innerWidth);
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    const aspect = w / h;
    const extents = this.measureIslandExtents();
    this.cameraFitHalfX = extents.halfX;
    this.cameraFitHalfZ = extents.halfZ;
    this.camera = new THREE.PerspectiveCamera(
      CAMERA_FOV_DEGREES,
      aspect,
      CAMERA_NEAR,
      Math.max(CAMERA_FAR_MIN, span * CAMERA_FAR_SPAN)
    );
    this.cameraHomeDirection
      .set(span * 0.02, span * 0.82 - CAMERA_TARGET_Y, span * 0.88)
      .normalize();
    const target = new THREE.Vector3(centerX, CAMERA_TARGET_Y, centerZ);
    const fitDistance = Math.max(CAMERA_MIN_DISTANCE, this.computeFitDistance(aspect));
    this.camera.position.copy(target).addScaledVector(this.cameraHomeDirection, fitDistance);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true
    });
    this.basePixelRatio = Math.min(window.devicePixelRatio || 1, MAX_BASE_PIXEL_RATIO);
    const pixelRatio = this.basePixelRatio;
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(pixelRatio);
    this.viewportWidth = w;
    this.viewportHeight = h;
    this.viewportPixelRatio = pixelRatio;
    this.gpuTimer = new GpuFrameTimer(this.renderer);
    this.writeRenderQualityDiagnostics();
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    container.appendChild(this.renderer.domElement);

    this.controls = this.createCameraControls(target);
    this.zoomTargetDistance = this.camera.position.distanceTo(this.controls.target);
    this.lastSafeCamera.copy(this.camera.position);
    this.lastSafeTarget.copy(this.controls.target);

    this.setupLights();

    const seaSize = span * 7.5;
    const seaGeo = new THREE.PlaneGeometry(seaSize, seaSize);
    seaGeo.rotateX(-Math.PI / 2);
    this.waterNormal = makeWaterNormalTexture();
    const waterRepeat = Math.max(1, Math.round(span * (140 / 68)));
    this.waterNormal.repeat.set(waterRepeat, waterRepeat);
    // One opaque sea plane replaces the old translucent plane plus its dark underlay;
    // an opaque depth-writing surface sorts cleanly against the sand shoreline.
    const seaMaterial = new THREE.MeshStandardMaterial({
      color: 0x2b94a6,
      roughness: 0.14,
      metalness: 0.1,
      normalMap: this.waterNormal,
      normalScale: new THREE.Vector2(0.5, 0.5),
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1
    });
    this.waterPlane = new THREE.Mesh(seaGeo, seaMaterial);
    this.waterPlane.position.set(centerX, WATER_SURFACE_Y, centerZ);
    this.waterPlane.receiveShadow = true;

    this.waterMaterial = new THREE.MeshStandardMaterial({
      color: 0x55cdd4,
      roughness: 0.16,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1
    });
    this.waterMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.waterMaterial);
    this.waterMesh.visible = false;
    this.sandBuilder = new SandTerrainBuilder(this.sim.grid);
    this.changeTracker = new GridChangeTracker(this.sim.grid);

    const unitGeo = new THREE.CapsuleGeometry(UNIT_RADIUS, UNIT_BODY_HEIGHT, 6, 16);
    const unitMat = new THREE.MeshStandardMaterial({
      color: 0xff2020,
      emissive: 0x8a0000,
      roughness: 0.4
    });
    this.unitMesh = new THREE.Mesh(unitGeo, unitMat);
    this.unitMesh.castShadow = false;
    this.unitBlob = new BlobShadowBatch(this.scene, 1);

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
      this.waterPlane, this.terrainGroup, this.sandBuilder.group,
      this.mountainBuilder.group, this.waterMesh, this.unitMesh, this.goalMarker
    );
    this.buildingRenderer = new BuildingRenderer(this.scene);
    this.falconetRenderer = new FalconetRenderer(this.scene);
    // Carriers spawn with the warehouse and every further building grows the pool; buffers grow on demand.
    this.carrierRenderer = new CarrierRenderer(this.scene, INITIAL_CARRIER_CAPACITY);
    this.squadRenderer = new SquadRenderer(this.scene);
    this.enemyRenderer = new EnemyRenderer(this.scene);
    this.townHallRenderer = new TownHallRenderer(this.scene);
    this.cannonWarningRenderer = new CannonWarningRenderer(this.scene);
    this.trapRenderer = new TrapRenderer(this.scene);
    this.roadMesher = new RoadRibbonMesher(this.scene);
    this.lanternRenderer = new LanternRenderer(this.scene);
    this.propRenderer = new PropRenderer(this.scene);

    window.addEventListener("resize", this.onResize);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onWindowBlur);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    window.addEventListener("pointerdown", this.onWindowPointer, true);
    window.addEventListener("pointerup", this.onWindowPointer, true);
    window.addEventListener("pointercancel", this.onWindowPointer, true);
    // Capture phase on the parent runs before OrbitControls' wheel listener on the canvas.
    this.container.addEventListener("wheel", this.onWheel, { passive: false, capture: true });
    // Capture phase runs before OrbitControls' bubble-phase pointerdown listener.
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDownCapture, true);
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);
    this.renderer.domElement.addEventListener("pointercancel", this.onPointerCancel);
    this.renderer.domElement.addEventListener("pointermove", this.onPointerMove);
    this.renderer.domElement.addEventListener("pointerleave", this.onPointerLeave);
    this.resizeObserver = new ResizeObserver(this.onResize);
    this.resizeObserver.observe(this.container);
    this.refreshPixelRatioWatcher();
  }

  /** Furthest island cell edges from the grid centre (falls back to the whole grid on no land). */
  private measureIslandExtents(): { halfX: number; halfZ: number } {
    const grid = this.sim.grid;
    const centerX = grid.width * 0.5 - 0.5;
    const centerZ = grid.depth * 0.5 - 0.5;
    let minX = grid.width;
    let maxX = -1;
    let minZ = grid.depth;
    let maxZ = -1;
    for (let z = 0; z < grid.depth; z++) {
      for (let x = 0; x < grid.width; x++) {
        if (grid.seaMask[grid.getFlatIndex(x, z)] !== 0) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
    }
    if (maxX < minX || maxZ < minZ) {
      return { halfX: grid.width * 0.5, halfZ: grid.depth * 0.5 };
    }
    return {
      halfX: Math.max(maxX + 0.5 - centerX, centerX - (minX - 0.5)),
      halfZ: Math.max(maxZ + 0.5 - centerZ, centerZ - (minZ - 0.5))
    };
  }

  /**
   * Boom distance that keeps the whole island inside the frame for this aspect: fits the
   * island footprint corners against both the horizontal and vertical half-FOV.
   */
  private computeFitDistance(aspect: number): number {
    const tanHalfV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) * 0.5);
    const tanHalfH = tanHalfV * Math.max(aspect, 1e-3);
    const forward = this.cameraForward.copy(this.cameraHomeDirection).multiplyScalar(-1);
    const right = this.cameraFitRight.set(-forward.z, 0, forward.x).normalize();
    const up = this.cameraFitUp.crossVectors(right, forward);
    const bottom = -0.5 - CAMERA_TARGET_Y;
    const top = this.sim.grid.height - 0.5 - CAMERA_TARGET_Y;
    let required = 0;
    for (let ix = 0; ix < 2; ix++) {
      const px = ix === 0 ? -this.cameraFitHalfX : this.cameraFitHalfX;
      for (let iz = 0; iz < 2; iz++) {
        const pz = iz === 0 ? -this.cameraFitHalfZ : this.cameraFitHalfZ;
        for (let iy = 0; iy < 2; iy++) {
          const py = iy === 0 ? bottom : top;
          const alongView = px * forward.x + py * forward.y + pz * forward.z;
          const lateral = Math.abs(px * right.x + py * right.y + pz * right.z);
          const vertical = Math.abs(px * up.x + py * up.y + pz * up.z);
          required = Math.max(
            required,
            lateral / tanHalfH - alongView,
            vertical / tanHalfV - alongView
          );
        }
      }
    }
    return Math.max(required, 0) * CAMERA_FIT_PADDING;
  }

  /** Base far zoom limit, capped so the whole island stays inside the far clip plane. */
  private computeCameraMaxDistance(aspect: number): number {
    const { width, depth, height } = this.sim.grid;
    const base = Math.max(width, depth) * CAMERA_MAX_DISTANCE_SPAN;
    const fit = this.computeFitDistance(aspect);
    const islandReach = Math.hypot(this.cameraFitHalfX, this.cameraFitHalfZ) + height;
    const farCap = Math.max(CAMERA_MIN_DISTANCE, this.camera.far - islandReach);
    return Math.max(fit, Math.min(base, farCap));
  }

  /** Builds OrbitControls with the app's camera limits and button mapping (initial and reset). */
  private createCameraControls(target: THREE.Vector3): OrbitControls {
    const controls = new OrbitControls(this.camera, this.renderer.domElement);
    controls.target.copy(target);
    controls.enableDamping = true;
    controls.minPolarAngle = CAMERA_MIN_POLAR_ANGLE;
    controls.maxPolarAngle = CAMERA_MAX_POLAR_ANGLE;
    controls.minDistance = CAMERA_MIN_DISTANCE;
    controls.maxDistance = this.computeCameraMaxDistance(this.camera.aspect);
    controls.zoomSpeed = CAMERA_ZOOM_SPEED;
    // Pan along the ground plane so the target never drifts vertically.
    controls.screenSpacePanning = false;
    // LMB is reserved for building/selection; RMB click removes/deselects and RMB drag pans;
    // MMB click sends a carrier and MMB drag rotates the camera (UX_UI_SPEC 1.1/1.2).
    controls.mouseButtons = {
      LEFT: null,
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: THREE.MOUSE.PAN
    };
    // Controls are PC-only (mouse + keyboard per UX_UI_SPEC 1.1): disable OrbitControls'
    // default touch gestures so a touch cannot fight the mouse mapping or game clicks.
    controls.touches = { ONE: null, TWO: null };
    controls.update();
    return controls;
  }

  /** Rebuilds the merged raised-water mesh when the simulation or terrain changed. */
  private rebuildWaterMesh(): void {
    const grid = this.sim.grid;
    const geometry = buildWaterGeometry(grid, {
      highestY: this.sim.water.highestWaterY,
      minSurfaceY: WATER_SURFACE_Y,
      isVisible: (x, y, z, topY) => {
        if (y <= this.columnTopSolid[z * grid.width + x]) return false;
        return !(
          this.sampleRenderedSurface(x, z, this.waterProbe) &&
          this.waterProbe.height + 0.02 >= topY
        );
      }
    });
    const previous = this.waterMesh.geometry;
    this.waterMesh.geometry = geometry;
    previous.dispose();
    this.waterMesh.visible = geometry.getAttribute("position").count > 0;
  }

  /** Marks the cached static shadow map for one redraw on the next render. */
  private invalidateShadows(): void {
    this.renderer.shadowMap.needsUpdate = true;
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
    dir.shadow.mapSize.set(1024, 1024);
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
   * Holds back mouse clicks that double as camera drags (RMB place/remove, MMB move order):
   * OrbitControls stays disabled until the pointer moves past CAMERA_DRAG_THRESHOLD_PX, so a
   * click with a few pixels of jitter never nudges the camera or skews its terrain pick.
   */
  private onPointerDownCapture = (e: PointerEvent): void => {
    if (!e.isTrusted || e.pointerType === "touch") return;
    if (!this.shouldGateCameraDrag(e)) return;
    this.pendingCameraDrag = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      button: e.button,
      buttons: e.buttons,
      x: e.clientX,
      y: e.clientY,
      shiftKey: e.shiftKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      altKey: e.altKey
    };
    this.controls.enabled = false;
    window.addEventListener("pointermove", this.onCameraGateMove);
    window.addEventListener("pointerup", this.onCameraGateEnd);
    window.addEventListener("pointercancel", this.onCameraGateEnd);
    try {
      // Keep receiving moves/release even if the pointer leaves the canvas before the threshold.
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture is only a convenience; window listeners still see events inside the page.
    }
  };

  /** Mouse presses OrbitControls would turn into a camera drag while they also carry a click action. */
  private shouldGateCameraDrag(e: PointerEvent): boolean {
    if (this.pendingCameraDrag !== null || !this.controls.enabled) return false;
    // MMB is the move-test-unit order in every mode and rotate/pan in OrbitControls.
    if (e.button === 1) return true;
    if (e.button !== 2) return false;
    // RMB is a click in link mode and outside squad/road modes; in those it is a pure camera drag.
    if (this.getLinkMode()) return true;
    if (this.getSelectedSquadId() !== null) return false;
    return !this.getRoadTool();
  }

  private onCameraGateMove = (e: PointerEvent): void => {
    const gate = this.pendingCameraDrag;
    if (gate === null || e.pointerId !== gate.pointerId) return;
    const dx = e.clientX - gate.x;
    const dy = e.clientY - gate.y;
    if (dx * dx + dy * dy <= CAMERA_DRAG_THRESHOLD_PX * CAMERA_DRAG_THRESHOLD_PX) return;
    this.startGatedCameraDrag(gate, e);
  };

  private onCameraGateEnd = (e: PointerEvent): void => {
    const gate = this.pendingCameraDrag;
    if (gate === null || e.pointerId !== gate.pointerId) return;
    if (e.type === "pointerup" && e.button !== gate.button) return;
    this.clearCameraDragGate(true);
  };

  private clearCameraDragGate(releaseCapture: boolean): void {
    const gate = this.pendingCameraDrag;
    if (gate === null) return;
    this.pendingCameraDrag = null;
    window.removeEventListener("pointermove", this.onCameraGateMove);
    window.removeEventListener("pointerup", this.onCameraGateEnd);
    window.removeEventListener("pointercancel", this.onCameraGateEnd);
    if (releaseCapture) {
      const canvas = this.renderer.domElement;
      try {
        if (canvas.hasPointerCapture(gate.pointerId)) canvas.releasePointerCapture(gate.pointerId);
      } catch {
        // The pointer may already be gone (blur/cancel); nothing left to release.
      }
    }
    this.controls.enabled = true;
  }

  /**
   * Once the threshold is crossed, replays the held press to OrbitControls from the original
   * press point and then catches up to the current pointer, so the drag has no dead offset.
   * The pointer capture is kept: OrbitControls' own pointerup releases it.
   */
  private startGatedCameraDrag(gate: CameraDragGate, move: PointerEvent): void {
    this.clearCameraDragGate(false);
    // The press is a drag now: even if the pointer returns to its start before release,
    // it must not fire the click action that shared this mouse button.
    if (
      this.clickPress !== null && this.clickPress.pointerId === gate.pointerId &&
      this.clickPress.button === gate.button
    ) {
      this.clickPress = null;
    }
    if (this.movePress !== null && this.movePress.button === gate.button) this.movePress = null;
    const canvas = this.renderer.domElement;
    canvas.dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      pointerId: gate.pointerId,
      pointerType: gate.pointerType,
      isPrimary: true,
      button: gate.button,
      buttons: gate.buttons,
      clientX: gate.x,
      clientY: gate.y,
      shiftKey: gate.shiftKey,
      ctrlKey: gate.ctrlKey,
      metaKey: gate.metaKey,
      altKey: gate.altKey
    }));
    canvas.dispatchEvent(new PointerEvent("pointermove", {
      bubbles: true,
      cancelable: true,
      pointerId: gate.pointerId,
      pointerType: gate.pointerType,
      isPrimary: true,
      button: -1,
      buttons: move.buttons,
      clientX: move.clientX,
      clientY: move.clientY,
      shiftKey: move.shiftKey,
      ctrlKey: move.ctrlKey,
      metaKey: move.metaKey,
      altKey: move.altKey
    }));
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (!e.isTrusted || e.pointerType === "touch") return;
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

    if (this.getRoadTool()) {
      if (e.button === 0) {
        const hitSquad = this.pickSquad(e.clientX, e.clientY);
        if (hitSquad !== null) {
          this.selectSquad(hitSquad);
          return;
        }
      }
      this.beginRoadStroke(e);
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

    if (this.getRoadTool()) return;

    if (e.button === 2 && this.getSelectedBuilding() !== null) {
      // With a building in hand the right click puts it away instead of digging.
      this.cancelBuilding();
      this.ghostAt = null;
      return;
    }
    if (e.button !== 0 && e.button !== 2) return;

    const handBuilding = this.getSelectedBuilding();
    if (e.button === 0 && handBuilding !== null && getBuildingDef(handBuilding).waterFootprint) {
      const waterCell = this.pickWaterBuildCell(e.clientX, e.clientY);
      if (waterCell !== null) {
        this.sim.executeCommand({
          type: "BUILD", building: handBuilding, ...waterCell, rotation: this.getPlacementRotation()
        });
      }
      this.ghostAt = null;
      return;
    }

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
        this.sim.executeCommand({
          type: "BUILD", building, ...target, rotation: this.getPlacementRotation()
        });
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

  private onPointerUp = (e: PointerEvent): void => {
    if (e.pointerType === "touch") return;
    if (this.roadStroke !== null && e.pointerId === this.roadStroke.pointerId) {
      this.endRoadStroke(true);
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
    if (e.pointerType === "touch") return;
    this.clearCameraDragGate(true);
    this.movePress = null;
    this.clickPress = null;
    if (this.roadStroke !== null && e.pointerId === this.roadStroke.pointerId) {
      this.endRoadStroke(false);
    }
    this.cancelAim();
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!e.isTrusted || e.pointerType === "touch") return;
    this.ghostAt = { x: e.clientX, y: e.clientY };
    if (this.roadStroke !== null) this.continueRoadStroke(e);
    if (this.orderAim !== null) this.updateAimFromPointer(e.clientX, e.clientY);
  };

  private onPointerLeave = (e: PointerEvent): void => {
    if (e.pointerType === "touch") return;
    this.ghostAt = null;
  };

  /** Tracks active canvas pointers so capture can be released on focus loss. */
  private onWindowPointer = (e: PointerEvent): void => {
    if (e.type === "pointerdown") {
      if (e.target !== this.renderer.domElement) return;
      this.activeCanvasPointers.add(e.pointerId);
    } else {
      this.activeCanvasPointers.delete(e.pointerId);
    }
  };

  /**
   * Intercepts the wheel before OrbitControls so zoom eases toward a target boom distance
   * instead of jumping a whole notch in one update(). Touch gestures are disabled (PC-only).
   */
  private onWheel = (e: WheelEvent): void => {
    if (e.target !== this.renderer.domElement) return;
    e.preventDefault();
    e.stopPropagation();
    if (!this.controls.enabled || e.deltaY === 0) return;

    // Same normalization as OrbitControls: line/page deltas and trackpad pinch (ctrlKey).
    let deltaY = e.deltaY;
    if (e.deltaMode === 1) deltaY *= 16;
    else if (e.deltaMode === 2) deltaY *= 100;
    if (e.ctrlKey) deltaY *= 10;

    const scale = Math.pow(0.95, this.controls.zoomSpeed * Math.abs(deltaY) * 0.01);
    if (!Number.isFinite(scale) || scale === 1) return;
    const next = deltaY < 0
      ? this.zoomTargetDistance * scale
      : this.zoomTargetDistance / scale;
    this.zoomTargetDistance = this.clampZoomDistance(next);
    this.zoomOutRequested = deltaY > 0;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.zoomCursorNdc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.zoomAtCursor = true;
    }
  };

  private clampZoomDistance(distance: number): number {
    return Math.min(
      Math.max(distance, this.controls.minDistance),
      this.controls.maxDistance
    );
  }

  private isCameraKey(code: string): boolean {
    return CAMERA_PAN_KEYS.has(code) || CAMERA_ROTATE_KEYS.has(code);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.isTypingTarget(e.target)) return;
    if (this.isCameraKey(e.code)) {
      this.heldCameraKeys.add(e.code);
      if (e.code.startsWith("Arrow")) e.preventDefault();
      return;
    }
    if (e.code === "Space") {
      if (this.sim.squadManager.count > 0) e.preventDefault();
      this.spaceHeld = true;
      return;
    }
    if (
      e.code === "KeyR" && !e.ctrlKey && !e.metaKey && !e.altKey &&
      this.getSelectedBuilding() !== null
    ) {
      e.preventDefault();
      this.rotatePlacement(e.shiftKey ? -1 : 1);
      return;
    }
    if (e.repeat) return;

    if (e.code === "Backspace") {
      e.preventDefault();
      this.resetCameraRotation();
      return;
    }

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
    if (this.isCameraKey(e.code)) this.heldCameraKeys.delete(e.code);
    if (e.code === "Space") this.spaceHeld = false;
  };

  private onWindowBlur = (): void => {
    this.spaceHeld = false;
    this.heldCameraKeys.clear();
    this.clearCameraDragGate(true);
    this.movePress = null;
    this.clickPress = null;
    if (this.roadStroke !== null) this.endRoadStroke(false);
    this.cancelAim();
    if (this.getLinkMode()) this.cancelLinking();
    this.resetOrbitControls();
  };

  private onVisibilityChange = (): void => {
    const now = performance.now();
    if (document.visibilityState === "hidden") {
      this.onWindowBlur();
      this.adaptiveResolution.resetSampling(now);
    } else {
      this.adaptiveResolution.resetSampling(now, RESUME_GRACE_MS);
    }
  };

  /**
   * OrbitControls keeps pointer ids and drag state privately, and r172 has no public drag reset.
   * On focus loss, release canvas captures and rebuild the controller so a missed pointerup
   * cannot leave a stale guard or stuck PAN/ROTATE that swallows the next press.
   */
  private resetOrbitControls(): void {
    this.releasePointerCaptures();
    const target = this.controls.target;
    this.controls.dispose();
    this.controls = this.createCameraControls(target);
    this.syncCameraMode();
    this.zoomTargetDistance = this.camera.position.distanceTo(this.controls.target);
    this.zoomAtCursor = false;
    this.zoomOutRequested = false;
  }

  private releasePointerCaptures(): void {
    const canvas = this.renderer.domElement;
    for (const pointerId of this.activeCanvasPointers) {
      try {
        if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
      } catch {
        // The pointer may already be gone (blur/cancel); nothing left to release.
      }
    }
    this.activeCanvasPointers.clear();
  }

  /** LMB drag lays a vector road; RMB removes the nearest public edge under the cursor. */
  private beginRoadStroke(e: PointerEvent): void {
    if (e.button !== 0 && e.button !== 2) return;
    const hit = this.pickTerrain(e.clientX, e.clientY);
    if (hit === null) return;
    const wx = Math.round(hit.point.x * 10);
    const wz = Math.round(hit.point.z * 10);
    if (e.button === 2) {
      this.removeRoadAt(wx, wz);
      e.preventDefault();
      return;
    }
    const qx = Math.round(wx / ROAD_POINTER_STEP_DECI) * ROAD_POINTER_STEP_DECI;
    const qz = Math.round(wz / ROAD_POINTER_STEP_DECI) * ROAD_POINTER_STEP_DECI;
    this.roadStroke = {
      pointerId: e.pointerId, startX: qx, startZ: qz, lastX: qx, lastZ: qz
    };
    this.ghostAt = { x: e.clientX, y: e.clientY };
    e.preventDefault();
  }

  private continueRoadStroke(e: PointerEvent): void {
    const stroke = this.roadStroke;
    if (stroke === null || e.pointerId !== stroke.pointerId) return;
    const hit = this.pickTerrain(e.clientX, e.clientY);
    if (hit === null) return;
    const wx = Math.round(hit.point.x * 10);
    const wz = Math.round(hit.point.z * 10);
    const qx = Math.round(wx / ROAD_POINTER_STEP_DECI) * ROAD_POINTER_STEP_DECI;
    const qz = Math.round(wz / ROAD_POINTER_STEP_DECI) * ROAD_POINTER_STEP_DECI;
    if (qx === stroke.lastX && qz === stroke.lastZ) return;
    stroke.lastX = qx;
    stroke.lastZ = qz;
    const plan = this.sim.planRoad(stroke.startX, stroke.startZ, qx, qz);
    this.roadMesher.setPreview(plan, this.sim.grid, (x, z) => this.getSurfaceHeightAt(x, z));
  }

  private removeRoadAt(wx: number, wz: number): void {
    let bestId = -1;
    let bestD2 = 36;
    const roads = this.sim.roads;
    const edges = roads.getEdges();
    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i];
      if (edge.ownerBuildingId !== -1) continue;
      for (let k = 0; k + 1 < edge.waypoints.length; k++) {
        const a = edge.waypoints[k];
        const b = edge.waypoints[k + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len2 = dx * dx + dz * dz;
        let t = len2 > 0 ? ((wx - a.x) * dx + (wz - a.z) * dz) / len2 : 0;
        t = Math.max(0, Math.min(1, t));
        const ex = wx - (a.x + dx * t);
        const ez = wz - (a.z + dz * t);
        const d2 = ex * ex + ez * ez;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestId = edge.id;
        }
      }
    }
    if (bestId >= 0) this.sim.executeCommand({ type: "REMOVE_ROAD", edgeId: bestId });
  }

  private endRoadStroke(commit: boolean): void {
    const stroke = this.roadStroke;
    if (stroke === null) return;
    if (commit && (stroke.lastX !== stroke.startX || stroke.lastZ !== stroke.startZ)) {
      this.sim.executeCommand({
        type: "BUILD_ROAD",
        fromX: stroke.startX, fromZ: stroke.startZ,
        toX: stroke.lastX, toZ: stroke.lastZ
      });
    }
    this.roadMesher.setPreview(null, this.sim.grid, (x, z) => this.getSurfaceHeightAt(x, z));
    this.roadStroke = null;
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
    // Keep OrbitControls' capture until the real pointerup so Esc cannot leave it stale.
    e.preventDefault();
  }

  private finishOrderAim(e: PointerEvent): void {
    const aim = this.orderAim;
    if (aim === null || e.pointerId !== aim.pointerId) return;
    this.updateAimFromPointer(e.clientX, e.clientY);
    this.orderAim = null;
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
    this.orderAim = null;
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
   * Applies held camera keys for this frame: WASD/arrows pan along the ground relative to the
   * camera's azimuth, Q/E orbit the target. Moves the camera directly so it works in every
   * game mode, including those where OrbitControls mouse gestures are disabled.
   */
  private updateCamera(): number {
    const now = performance.now();
    const dt = Math.min(Math.max((now - this.lastCameraTime) / 1000, 0), CAMERA_MAX_FRAME_DT);
    this.lastCameraTime = now;
    // OrbitControls applies dampingFactor once per update() call (and ignores update(dt) for
    // damping in r172), so convert the 60 FPS reference factor to this frame's real duration.
    this.controls.dampingFactor = 1 - Math.pow(
      1 - CAMERA_DAMPING_BASE, dt * CAMERA_DAMPING_REFERENCE_FPS
    );
    if (dt === 0) return dt;
    this.updateZoom(dt);
    const keys = this.heldCameraKeys;
    if (keys.size === 0) return dt;

    const offset = this.cameraOffset.subVectors(this.camera.position, this.controls.target);
    const distance = offset.length();
    if (distance < 1e-4) return dt;

    let turn = 0;
    if (keys.has("KeyQ")) turn += 1;
    if (keys.has("KeyE")) turn -= 1;
    if (turn !== 0) {
      offset.applyAxisAngle(this.cameraAxis, turn * CAMERA_KEY_ROTATE_RATE * dt);
      this.camera.position.copy(this.controls.target).add(offset);
    }

    let forward = 0;
    let strafe = 0;
    if (keys.has("KeyW") || keys.has("ArrowUp")) forward += 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) forward -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) strafe += 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) strafe -= 1;
    if (forward === 0 && strafe === 0) return dt;

    this.cameraForward.set(-offset.x, 0, -offset.z);
    if (this.cameraForward.lengthSq() < 1e-8) return dt;
    this.cameraForward.normalize();
    this.cameraRight.set(-this.cameraForward.z, 0, this.cameraForward.x);
    this.cameraPan
      .copy(this.cameraForward).multiplyScalar(forward)
      .addScaledVector(this.cameraRight, strafe);
    if (this.cameraPan.lengthSq() < 1e-8) return dt;
    this.cameraPan.normalize().multiplyScalar(distance * CAMERA_KEY_PAN_RATE * dt);
    this.controls.target.add(this.cameraPan);
    this.camera.position.add(this.cameraPan);
    return dt;
  }

  /**
   * Scales the camera boom about the ground point under the wheel cursor so that point stays
   * on its screen pixel while zooming (orientation and target height stay unchanged). The
   * pivot is pulled within CAMERA_ZOOM_ANCHOR_MAX_RADIUS of the target so a far or horizon
   * hit cannot move the target across the island in one step. Returns false when the cursor
   * ray misses the ground plane, letting the caller zoom centred.
   */
  private zoomAboutCursor(scale: number, distance: number): boolean {
    if (!this.zoomAtCursor) return false;
    this.camera.updateMatrixWorld();
    this.zoomAnchor.set(this.zoomCursorNdc.x, this.zoomCursorNdc.y, 0.5).unproject(this.camera);
    this.zoomRayDir.subVectors(this.zoomAnchor, this.camera.position);
    const rayLength = this.zoomRayDir.length();
    if (rayLength < 1e-6) return false;
    this.zoomRayDir.multiplyScalar(1 / rayLength);
    const target = this.controls.target;
    if (this.zoomRayDir.y >= 0) return false;
    const hitDistance = (target.y - this.camera.position.y) / this.zoomRayDir.y;
    if (!Number.isFinite(hitDistance) || hitDistance <= 0 || hitDistance > 1e12) return false;
    this.zoomAnchor.copy(this.camera.position).addScaledVector(this.zoomRayDir, hitDistance);
    if (
      !Number.isFinite(this.zoomAnchor.x) ||
      !Number.isFinite(this.zoomAnchor.z)
    ) {
      return false;
    }
    this.zoomAnchor.y = target.y;
    const offsetX = this.zoomAnchor.x - target.x;
    const offsetZ = this.zoomAnchor.z - target.z;
    const offsetSq = offsetX * offsetX + offsetZ * offsetZ;
    const maxRadius = distance * CAMERA_ZOOM_ANCHOR_MAX_RADIUS;
    if (offsetSq > maxRadius * maxRadius) {
      const pull = maxRadius / Math.sqrt(offsetSq);
      this.zoomAnchor.x = target.x + offsetX * pull;
      this.zoomAnchor.z = target.z + offsetZ * pull;
    }
    const nextDistance = distance * scale;
    const rawTargetX = this.zoomAnchor.x + (target.x - this.zoomAnchor.x) * scale;
    const rawTargetZ = this.zoomAnchor.z + (target.z - this.zoomAnchor.z) * scale;
    const { width, depth } = this.sim.grid;
    const nextTargetX = Math.min(Math.max(rawTargetX, -CAMERA_TARGET_MARGIN), width - 1 + CAMERA_TARGET_MARGIN);
    const nextTargetZ = Math.min(Math.max(rawTargetZ, -CAMERA_TARGET_MARGIN), depth - 1 + CAMERA_TARGET_MARGIN);
    let nextTargetY = CAMERA_TARGET_Y;
    let hasSurface = false;
    let surfaceY = 0;
    if (this.sampleRenderedSurface(nextTargetX, nextTargetZ, this.cameraProbe)) {
      hasSurface = true;
      surfaceY = this.cameraProbe.height;
      nextTargetY = Math.max(nextTargetY, surfaceY + CAMERA_TARGET_SURFACE_OFFSET);
    }
    // The target eases vertically, so check the boom at the lowest height it will pass while
    // rising; a ridge that blocks only midway would otherwise snap the camera later.
    let checkY = nextTargetY;
    if (nextTargetY > target.y) {
      checkY = Math.max(target.y, hasSurface ? surfaceY + 1e-3 : target.y);
    }
    this.zoomCheckTarget.set(nextTargetX, checkY, nextTargetZ);
    this.zoomRayDir.subVectors(this.camera.position, target);
    const boomLength = this.zoomRayDir.length();
    if (boomLength < 1e-6) return false;
    this.zoomRayDir.multiplyScalar(1 / boomLength);
    if (
      this.isCameraPointBlocked(nextTargetX, nextTargetY, nextTargetZ) ||
      this.safeBoomDistance(this.zoomCheckTarget, this.zoomRayDir, nextDistance) < nextDistance - 1e-3
    ) {
      // The new target would leave the boom blocked (e.g. sliding onto a ridge); stay centred.
      return false;
    }
    this.camera.position.sub(this.zoomAnchor).multiplyScalar(scale).add(this.zoomAnchor);
    target.sub(this.zoomAnchor).multiplyScalar(scale).add(this.zoomAnchor);
    return true;
  }

  /** Exponential ease of the camera boom toward zoomTargetDistance, independent of frame rate. */
  private updateZoom(dt: number): void {
    const target = this.controls.target;
    const offset = this.cameraOffset.subVectors(this.camera.position, target);
    const distance = offset.length();
    if (distance < 1e-4) return;

    const goal = this.clampZoomDistance(this.zoomTargetDistance);
    this.zoomTargetDistance = goal;
    const remaining = goal - distance;
    if (Math.abs(remaining) <= CAMERA_ZOOM_SETTLE_DISTANCE) {
      if (remaining !== 0) {
        const scale = goal / distance;
        if (!this.zoomAboutCursor(scale, distance)) {
          offset.multiplyScalar(scale);
          this.camera.position.copy(target).add(offset);
        }
      }
      this.zoomAtCursor = false;
      this.zoomOutRequested = false;
      return;
    }

    const alpha = 1 - Math.exp(-CAMERA_ZOOM_SMOOTHING_RATE * dt);
    const scale = (distance + remaining * alpha) / distance;
    if (!this.zoomAboutCursor(scale, distance)) {
      offset.multiplyScalar(scale);
      this.camera.position.copy(target).add(offset);
    }
  }

  /**
   * Keeps the orbit target over the island and above the rendered terrain. X/Z are clamped
   * to the island; Y rides the sampled surface plus a lift so the boom never starts inside
   * a mountain. Rising ground lifts the target at once, dropping ground eases it down.
   * The camera moves by the same delta, preserving the orbit angle and zoom distance.
   */
  private clampCameraTarget(dt: number): void {
    const target = this.controls.target;
    const { width, depth } = this.sim.grid;
    const clampedX = Math.min(
      Math.max(target.x, -CAMERA_TARGET_MARGIN), width - 1 + CAMERA_TARGET_MARGIN
    );
    const clampedZ = Math.min(
      Math.max(target.z, -CAMERA_TARGET_MARGIN), depth - 1 + CAMERA_TARGET_MARGIN
    );
    let desiredY = CAMERA_TARGET_Y;
    if (this.sampleRenderedSurface(clampedX, clampedZ, this.cameraProbe)) {
      desiredY = Math.max(desiredY, this.cameraProbe.height + CAMERA_TARGET_SURFACE_OFFSET);
    }
    const heightAlpha = dt > 0
      ? 1 - Math.exp(-CAMERA_TARGET_HEIGHT_SMOOTHING_RATE * dt)
      : 1;
    const clampedY = target.y + (desiredY - target.y) * heightAlpha;
    const dx = clampedX - target.x;
    const dy = clampedY - target.y;
    const dz = clampedZ - target.z;
    if (dx === 0 && dy === 0 && dz === 0) return;
    this.cameraTargetDelta.set(dx, dy, dz);
    target.set(clampedX, clampedY, clampedZ);
    this.camera.position.add(this.cameraTargetDelta);
  }

  /**
   * Resets only the view direction to the initial one (Backspace): keeps the panned target
   * and the current zoom distance. Clears any OrbitControls damping momentum as well.
   */
  private resetCameraRotation(): void {
    const target = this.controls.target;
    const distance = this.camera.position.distanceTo(target);
    if (distance < 1e-4) return;
    this.camera.position.copy(target).addScaledVector(this.cameraHomeDirection, distance);
    this.zoomTargetDistance = distance;
    this.zoomAtCursor = false;
    this.zoomOutRequested = false;
    this.lastSafeCamera.copy(this.camera.position);
    this.lastSafeTarget.copy(target);
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = true;
  }

  /** True when a world point is inside the rendered terrain, a solid block, a prop or a building. */
  private isCameraPointBlocked(x: number, y: number, z: number): boolean {
    if (y < WATER_SURFACE_Y) return true;
    const grid = this.sim.grid;
    const gx = Math.round(x);
    const gy = Math.round(y);
    const gz = Math.round(z);
    if (grid.isInBounds(gx, gy, gz)) {
      const idx = grid.getIndex(gx, gy, gz);
      const block = grid.blockType[idx] as BlockType;
      if (block !== BlockType.Air && block !== BlockType.SluiceOpen && block !== BlockType.Doubloon) {
        return true;
      }
      if (grid.propType[idx] !== 0) return true;
    }
    if (
      y <= grid.height + 4 &&
      this.sampleRenderedSurface(x, z, this.cameraProbe) &&
      y < this.cameraProbe.height
    ) {
      return true;
    }
    const buildings = this.sim.buildings.getAll();
    for (let i = 0; i < buildings.length; i++) {
      const building = buildings[i];
      const size = building.def.size;
      const half = size * 0.5;
      const cx = building.x + (size - 1) * 0.5;
      const cz = building.z + (size - 1) * 0.5;
      const floor = building.y - 0.5;
      if (
        Math.abs(x - cx) < half && Math.abs(z - cz) < half &&
        y > floor && y < floor + cameraBuildingHeight(building.type)
      ) {
        return true;
      }
    }
    return false;
  }

  /** Binary-searches the point along the camera boom where blocked state flips between two samples. */
  private findCameraTransition(
    target: THREE.Vector3, dir: THREE.Vector3, low: number, high: number, lowBlocked: boolean
  ): number {
    let lo = low;
    let hi = high;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) * 0.5;
      const blocked = this.isCameraPointBlocked(
        target.x + dir.x * mid,
        target.y + dir.y * mid,
        target.z + dir.z * mid
      );
      if (blocked === lowBlocked) lo = mid;
      else hi = mid;
    }
    return (lo + hi) * 0.5;
  }

  /** Distance to the first obstruction along a boom from a clear target, capped at maxDistance. */
  private safeBoomDistance(
    target: THREE.Vector3, dir: THREE.Vector3, maxDistance: number
  ): number {
    let prevT = 0;
    for (let t = CAMERA_COLLISION_STEP; ; t += CAMERA_COLLISION_STEP) {
      const sampleT = Math.min(t, maxDistance);
      const px = target.x + dir.x * sampleT;
      const py = target.y + dir.y * sampleT;
      const pz = target.z + dir.z * sampleT;
      if (this.isCameraPointBlocked(px, py, pz)) {
        const hit = this.findCameraTransition(target, dir, prevT, sampleT, false);
        return Math.max(0.05, hit - CAMERA_COLLISION_MARGIN);
      }
      if (sampleT >= maxDistance) return maxDistance;
      prevT = sampleT;
    }
  }

  /**
   * Keeps the camera out of terrain and objects after OrbitControls moves it. With a clear
   * target the camera stops before the first obstruction on the boom; if the camera itself
   * is already inside geometry it is pushed out to the surface instead.
   */
  private resolveCameraCollision(): boolean {
    const target = this.controls.target;
    const camera = this.camera.position;
    const dir = this.cameraDir.subVectors(camera, target);
    const dist = dir.length();
    if (dist < 1e-4) return false;
    dir.multiplyScalar(1 / dist);

    if (!this.isCameraPointBlocked(target.x, target.y, target.z)) {
      const safe = this.safeBoomDistance(target, dir, dist);
      if (safe < dist) {
        if (!this.isCameraPointBlocked(camera.x, camera.y, camera.z)) {
          // The camera itself is in open air; only something close to the target (a ridge the
          // target slid onto) crosses the sight line. Collapsing the whole boom onto the
          // target would teleport the view, so keep the clear camera position.
          return false;
        }
        camera.copy(target).addScaledVector(dir, safe);
        return true;
      }
      return false;
    }

    if (!this.isCameraPointBlocked(camera.x, camera.y, camera.z)) return false;
    let prevT = dist;
    const limit = dist + CAMERA_COLLISION_EXIT_SEARCH;
    for (let t = dist + CAMERA_COLLISION_STEP; t <= limit; t += CAMERA_COLLISION_STEP) {
      const px = target.x + dir.x * t;
      const py = target.y + dir.y * t;
      const pz = target.z + dir.z * t;
      if (!this.isCameraPointBlocked(px, py, pz)) {
        const exit = this.findCameraTransition(target, dir, prevT, t, true);
        camera.copy(target).addScaledVector(dir, exit + CAMERA_COLLISION_MARGIN);
        return true;
      }
      prevT = t;
    }
    return false;
  }

  /**
   * When zooming out drives the boom into a slope, tilt it steeper (towards top-down) about the
   * target so the camera climbs over the obstruction instead of freezing against it. Limited
   * to CAMERA_COLLISION_LIFT_RATE and reports success only if it found a clear point farther
   * out than currentDistance.
   */
  private liftCameraForZoomOut(
    currentDistance: number, maxDistance: number, dt: number
  ): boolean {
    if (dt <= 0 || maxDistance <= currentDistance + 1e-4) return false;
    const target = this.controls.target;
    if (this.isCameraPointBlocked(target.x, target.y, target.z)) return false;
    const dir = this.cameraDir.subVectors(this.camera.position, target);
    const dist = dir.length();
    if (dist < 1e-4) return false;
    dir.multiplyScalar(1 / dist);
    const phi = Math.acos(Math.max(-1, Math.min(1, dir.y)));
    const horizontal = Math.hypot(dir.x, dir.z);
    if (horizontal < 1e-6 || phi <= CAMERA_MIN_POLAR_ANGLE + 1e-4) return false;
    const hx = dir.x / horizontal;
    const hz = dir.z / horizontal;
    const maxStep = CAMERA_COLLISION_LIFT_RATE * dt;
    let bestPhi = phi;
    let bestSafe = currentDistance;
    for (let i = 1; i <= CAMERA_COLLISION_LIFT_SAMPLES; i++) {
      const candidatePhi = Math.max(
        CAMERA_MIN_POLAR_ANGLE,
        phi - maxStep * (i / CAMERA_COLLISION_LIFT_SAMPLES)
      );
      if (candidatePhi >= phi - 1e-4) break;
      const sinPhi = Math.sin(candidatePhi);
      this.cameraLiftDir.set(hx * sinPhi, Math.cos(candidatePhi), hz * sinPhi);
      const safe = this.safeBoomDistance(target, this.cameraLiftDir, maxDistance);
      if (safe > bestSafe + 1e-4) {
        bestSafe = safe;
        bestPhi = candidatePhi;
      }
    }
    if (bestPhi >= phi - 1e-4) return false;
    const sinPhi = Math.sin(bestPhi);
    this.cameraLiftDir.set(hx * sinPhi, Math.cos(bestPhi), hz * sinPhi);
    this.camera.position.copy(target).addScaledVector(this.cameraLiftDir, bestSafe);
    this.camera.lookAt(target);
    return true;
  }

  /**
   * The camera works in every mode (UX_UI_SPEC 1.1). Rotation stays on everywhere; RMB
   * panning stays on except in the road tool, where RMB removes roads and the keyboard
   * plus MMB still steer the camera.
   */
  private syncCameraMode(): void {
    this.controls.enableRotate = true;
    this.controls.enablePan = !this.getRoadTool();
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

    const def = getBuildingDef(building);
    const grid = this.sim.grid;
    let cell: GridPos;
    if (def.waterFootprint) {
      const waterCell = this.pickWaterBuildCell(pointer.x, pointer.y);
      if (waterCell === null) {
        this.buildingRenderer.hideGhost();
        return;
      }
      cell = waterCell;
    } else {
      const hit = this.pickTerrain(pointer.x, pointer.y);
      if (hit === null || !hit.face) {
        this.buildingRenderer.hideGhost();
        return;
      }
      cell = this.frontCell(this.terrainCell(hit), hit.face.normal);
    }
    const rotation = this.getPlacementRotation();
    const ok = this.sim.canBuild(building, cell.x, cell.y, cell.z, rotation) ===
      BuildRejectReason.None;
    const plan = def.waterFootprint
      ? findBoardwalkPlan(grid, def, cell.x, cell.y, cell.z, rotation)
      : null;
    const accessClear = def.waterFootprint
      ? plan !== null
      : isAccessClear(grid, def, cell.x, cell.y, cell.z, rotation);
    const accessLayout = def.waterFootprint
      ? computeBuildingAccessOnGrid(grid, def, cell.x, cell.y, cell.z, rotation)
      : undefined;
    this.buildingRenderer.showGhost(
      building, cell.x, cell.y, cell.z, rotation, ok, accessClear, accessLayout,
      plan?.length ?? 0
    );
  }

  /** Grid cell at the water surface under the pointer for water-footprint buildings. */
  private pickWaterBuildCell(clientX: number, clientY: number): GridPos | null {
    const target = new THREE.Vector3();
    if (!this.groundPointAt(clientX, clientY, WATER_SURFACE_Y, target)) return null;
    const grid = this.sim.grid;
    const x = Math.round(target.x);
    const z = Math.round(target.z);
    if (x < 0 || z < 0 || x >= grid.width || z >= grid.depth) return null;
    return { x, y: 1, z };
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
    const cameraDt = this.updateCamera();
    this.controls.update();
    this.clampCameraTarget(cameraDt);
    const attemptedDistance = this.camera.position.distanceTo(this.controls.target);
    if (this.resolveCameraCollision()) {
      const reached = this.camera.position.distanceTo(this.controls.target);
      const previousDistance = this.lastSafeCamera.distanceTo(this.lastSafeTarget);
      const collapsed = reached < this.controls.minDistance - 1e-4 ||
        reached < previousDistance * CAMERA_COLLISION_JUMP_FRACTION &&
        previousDistance - reached > CAMERA_COLLISION_JUMP_MIN;
      const climbed = !collapsed &&
        this.zoomOutRequested &&
        this.zoomTargetDistance > reached + 1e-4 &&
        this.liftCameraForZoomOut(reached, attemptedDistance, cameraDt);
      if (collapsed) {
        // The boom was cut through a ridge/tree: keep the previous clear view instead of
        // snapping the camera onto the target, and stop pushing in that direction.
        this.camera.position.copy(this.lastSafeCamera);
        this.controls.target.copy(this.lastSafeTarget);
        this.camera.lookAt(this.controls.target);
        this.zoomTargetDistance = previousDistance;
        this.zoomAtCursor = false;
        this.zoomOutRequested = false;
      } else if (!climbed) {
        // A wall stopped the boom: adopt the reached distance so zoom does not keep pushing into it.
        this.zoomTargetDistance = reached;
        if (this.zoomOutRequested) this.zoomOutRequested = false;
      }
    }
    this.lastSafeCamera.copy(this.camera.position);
    this.lastSafeTarget.copy(this.controls.target);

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
    const plantedTrees: PlantedTreeEvent[] = [];
    const removedTrees: RemovedTreeEvent[] = [];
    this.changeTracker.syncProps(
      (x, z) => {
        markChunkForCell(this.dirtyProps, x, z, grid.width, grid.depth, 1);
      },
      (x, y, z, type) => {
        plantedTrees.push({ x, y, z, type });
      },
      (x, y, z, type, growth) => {
        removedTrees.push({ x, y, z, type, growth });
      }
    );
    if (plantedTrees.length > 0) {
      this.propRenderer.queueForesterTrees(plantedTrees, this.sim.buildings.getAll());
    }
    if (removedTrees.length > 0) {
      this.propRenderer.queueWoodcutterTrees(removedTrees, this.sim.buildings.getAll());
    }
    if (!this.initialized) {
      this.initialized = true;
      this.sandBuilder.rebuildAll(grid);
      this.mountainBuilder.rebuildAll(grid);
      this.mountainBuilder.updateLod(this.camera.position, performance.now(), true);
      this.gridBuilder.rebuildAll(grid, this.terrainGroup);
      this.refreshWaterOccluders();
      const sampleSurface = (wx: number, wz: number, out: SurfaceProbe): boolean =>
        this.sampleRenderedSurface(wx, wz, out);
      this.propRenderer.rebuildAll(
        grid, sampleSurface, this.mountainBuilder.vegetationCeiling
      );
      this.roadMesher.rebuild(this.sim.roads, grid, (x, z) => this.getSurfaceHeightAt(x, z));
      this.lanternRenderer.sync(this.sim.roads, (x, z) => this.getSurfaceHeightAt(x, z), grid.terrainVersion);
      this.lastRoadVersion = this.sim.roads.version;
      this.lastLanternVersion = this.sim.roads.version;
      this.refreshHitTargets();
      this.dirtyTerrain.clear();
      this.dirtyProps.clear();
      this.invalidateShadows();
    } else {
      const terrainChanged = this.dirtyTerrain.size > 0;
      const propsChanged = this.dirtyProps.size > 0;
      const roadsChanged = this.sim.roads.version !== this.lastRoadVersion;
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
        this.invalidateShadows();
      }
      if (roadsChanged || terrainChanged) {
        this.roadMesher.rebuild(this.sim.roads, grid, (x, z) => this.getSurfaceHeightAt(x, z));
        this.lastRoadVersion = this.sim.roads.version;
      }
      if (roadsChanged || terrainChanged || this.sim.roads.version !== this.lastLanternVersion) {
        const lanternsChanged = this.lanternRenderer.sync(
          this.sim.roads, (x, z) => this.getSurfaceHeightAt(x, z), grid.terrainVersion
        );
        this.lastLanternVersion = this.sim.roads.version;
        if (lanternsChanged) this.invalidateShadows();
      }
      if (terrainChanged || propsChanged) this.refreshHitTargets();
      this.dirtyTerrain.clear();
      this.dirtyProps.clear();
    }
    this.changedTerrainCells.length = 0;

    const waterGrid = this.sim.grid;
    if (
      this.sim.tick !== this.waterBuildTick ||
      waterGrid.terrainVersion !== this.waterBuildTerrainVersion
    ) {
      this.waterBuildTick = this.sim.tick;
      this.waterBuildTerrainVersion = waterGrid.terrainVersion;
      this.rebuildWaterMesh();
    }

    const timeTicks = this.sim.tick + this.sim.tickProgress;
    const now = performance.now();
    this.waterNormal.offset.set(timeTicks * 0.0021, timeTicks * 0.0013);
    if (this.buildingRenderer.sync(this.sim.buildings.getAll(), timeTicks, now)) {
      this.invalidateShadows();
    }
    const revealedTrees = this.propRenderer.syncWorkers(
      this.sim.buildings.getAll(), grid, timeTicks, this.sim.tickProgress,
      (x, z) => this.getSurfaceHeightAt(x, z),
      (buildingId, open) => this.buildingRenderer.setDoorOpen(buildingId, open)
    );
    for (let i = 0; i < revealedTrees.length; i++) {
      const cell = revealedTrees[i];
      markChunkForCell(this.dirtyProps, cell.x, cell.z, grid.width, grid.depth, 1);
    }
    if (this.falconetRenderer.sync(
      this.sim.buildings.getAll(),
      this.sim.enemyManager.getAll(),
      this.sim.artillery.getPendingShots(),
      events,
      timeTicks
    )) this.invalidateShadows();
    this.updateGhost();
    this.syncUnit(events);
    this.carrierRenderer.sync(
      this.sim.logistics.carriers, this.sim.tickProgress, timeTicks,
      (x, z) => this.getSurfaceHeightAt(x, z)
    );
    this.squadRenderer.sync(
      this.sim.squadManager.getAll(),
      this.getSelectedSquadId(),
      this.sim.combatTick,
      this.sim.combatTickProgress,
      this.getAimPreview()
    );
    this.enemyRenderer.sync(this.sim.enemyManager.getAll(), this.sim.combatTick, this.sim.combatTickProgress);
    if (this.townHallRenderer.sync(this.sim.townHall, now)) this.invalidateShadows();
    this.cannonWarningRenderer.sync(this.sim.artillery.getPendingShots());
    this.trapRenderer.sync(
      this.sim.grid,
      this.sim.doubloons.getAll(),
      this.getDraftLink(),
      this.sim.combatTick
    );
    if (this.mountainBuilder.updateLod(this.camera.position, now)) {
      // Mountains are shadow casters: a LOD swap changes what the cached shadow map holds.
      this.invalidateShadows();
    }
    this.gpuTimer.begin();
    this.renderer.render(this.scene, this.camera);
    this.lastGpuFrameMs = this.gpuTimer.end();
  }

  /**
   * Feeds frame timing into the adaptive resolution controller. Called by the game loop after
   * syncAndRender(): deltaMs is the rAF interval, workMs the CPU time spent in the loop.
   */
  public recordFrame(now: number, deltaMs: number, workMs: number): void {
    const change = this.adaptiveResolution.recordFrame(
      now,
      deltaMs,
      workMs,
      this.lastGpuFrameMs
    );
    if (change !== null) this.applyQualityScale(change);
  }

  private applyQualityScale(change: QualityChange): void {
    const nextPixelRatio = this.basePixelRatio * change.scale;
    if (nextPixelRatio === this.viewportPixelRatio) return;
    this.viewportPixelRatio = nextPixelRatio;
    // setPixelRatio resizes the backing store via setSize(width, height, false), keeping the
    // CSS size, camera aspect and pointer mapping untouched.
    this.renderer.setPixelRatio(nextPixelRatio);
    this.writeRenderQualityDiagnostics();
    if (LOCAL_DIAGNOSTICS) {
      console.info(
        `[render-quality] ${change.previousScale.toFixed(2)} -> ${change.scale.toFixed(2)} ` +
        `(${change.reason}; load ${change.avgLoadMs.toFixed(1)} ms, ` +
        `frame ${change.avgDeltaMs.toFixed(1)} ms, ` +
        `effective DPR ${nextPixelRatio.toFixed(2)})`
      );
    }
  }

  private writeRenderQualityDiagnostics(): void {
    const dataset = this.renderer.domElement.dataset;
    dataset.renderScale = this.adaptiveResolution.scale.toFixed(2);
    dataset.renderPixelRatio = this.viewportPixelRatio.toFixed(3);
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
    this.unitBlob.begin();
    this.unitBlob.add(
      this.unitMesh.position.x,
      this.unitMesh.position.y - UNIT_RADIUS - UNIT_BODY_HEIGHT * 0.5,
      this.unitMesh.position.z,
      UNIT_BLOB_RADIUS
    );
    this.unitBlob.commit();
  }

  /** Keeps pixel-ratio sharpness updated when the window moves to a display with another DPR. */
  private refreshPixelRatioWatcher(): void {
    const dpr = window.devicePixelRatio || 1;
    if (this.pixelRatioQuery !== null && this.pixelRatioQueryDpr === dpr) return;
    if (this.pixelRatioQuery !== null) {
      this.pixelRatioQuery.removeEventListener("change", this.onPixelRatioChange);
      this.pixelRatioQuery = null;
    }
    this.pixelRatioQueryDpr = dpr;
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(`(resolution: ${dpr}dppx)`);
    this.pixelRatioQuery = query;
    query.addEventListener("change", this.onPixelRatioChange);
  }

  private onPixelRatioChange = (): void => {
    this.onResize();
  };

  /** Rescales the camera boom and zoom target so the island keeps its relative framing. */
  private scaleCameraDistance(ratio: number): void {
    if (!Number.isFinite(ratio) || ratio <= 0) return;
    this.zoomAtCursor = false;
    this.zoomOutRequested = false;
    this.zoomTargetDistance = this.clampZoomDistance(this.zoomTargetDistance * ratio);
    const target = this.controls.target;
    const offset = this.cameraOffset.subVectors(this.camera.position, target);
    const distance = offset.length();
    if (distance < 1e-4) return;
    const next = this.clampZoomDistance(distance * ratio);
    offset.multiplyScalar(next / distance);
    this.camera.position.copy(target).add(offset);
    this.lastSafeCamera.copy(this.camera.position);
    this.lastSafeTarget.copy(target);
  }

  private onResize = (): void => {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    const basePixelRatio = Math.min(window.devicePixelRatio || 1, MAX_BASE_PIXEL_RATIO);
    const displayChanged = basePixelRatio !== this.basePixelRatio;
    this.basePixelRatio = basePixelRatio;
    const pixelRatio = basePixelRatio * this.adaptiveResolution.scale;
    this.refreshPixelRatioWatcher();
    const sizeChanged = width !== this.viewportWidth || height !== this.viewportHeight;
    const pixelRatioChanged = pixelRatio !== this.viewportPixelRatio;
    if (
      sizeChanged ||
      pixelRatioChanged
    ) {
      this.viewportWidth = width;
      this.viewportHeight = height;
      this.viewportPixelRatio = pixelRatio;
      this.renderer.setPixelRatio(pixelRatio);
      this.renderer.setSize(width, height);
      this.writeRenderQualityDiagnostics();
    }
    if (sizeChanged || displayChanged) {
      this.adaptiveResolution.resetSampling(performance.now());
    }
    const aspect = width / height;
    if (Math.abs(aspect - this.camera.aspect) < 1e-6) return;
    const previousFit = this.computeFitDistance(this.camera.aspect);
    const nextFit = this.computeFitDistance(aspect);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.controls.maxDistance = this.computeCameraMaxDistance(aspect);
    if (previousFit > 1e-4 && nextFit > 1e-4) {
      this.scaleCameraDistance(nextFit / previousFit);
    }
  };

  public dispose(): void {
    this.spaceHeld = false;
    this.heldCameraKeys.clear();
    this.clearCameraDragGate(true);
    this.movePress = null;
    this.clickPress = null;
    if (this.roadStroke !== null) this.endRoadStroke(false);
    this.cancelAim();
    this.linkAnchor = null;
    if (this.getLinkMode()) this.setLinkMode(false);
    if (this.audioCtx !== null) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
    this.trapRenderer.dispose();
    this.unitBlob.dispose();
    this.carrierRenderer.dispose();
    this.squadRenderer.dispose();
    this.enemyRenderer.dispose();
    this.roadMesher.dispose();
    this.lanternRenderer.dispose();
    this.propRenderer.dispose();
    this.gridBuilder.dispose();
    this.sandBuilder.dispose();
    this.scene.remove(this.mountainBuilder.group);
    this.mountainBuilder.dispose();
    this.resizeObserver.disconnect();
    if (this.pixelRatioQuery !== null) {
      this.pixelRatioQuery.removeEventListener("change", this.onPixelRatioChange);
      this.pixelRatioQuery = null;
    }
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onWindowBlur);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    window.removeEventListener("pointerdown", this.onWindowPointer, true);
    window.removeEventListener("pointerup", this.onWindowPointer, true);
    window.removeEventListener("pointercancel", this.onWindowPointer, true);
    this.container.removeEventListener("wheel", this.onWheel, true);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDownCapture, true);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    this.renderer.domElement.removeEventListener("pointercancel", this.onPointerCancel);
    this.renderer.domElement.removeEventListener("pointermove", this.onPointerMove);
    this.renderer.domElement.removeEventListener("pointerleave", this.onPointerLeave);
    this.releasePointerCaptures();
    // Unhooks OrbitControls' document-level keydown listener and canvas pointer/wheel listeners.
    this.controls.dispose();
    this.gpuTimer.dispose();
    this.renderer.domElement.remove();
    this.renderer.dispose();
  }
}

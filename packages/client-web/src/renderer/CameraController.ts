import {
  blocksMovementType, BuildingType, HeightmapGrid, NaturalObjectType,
  type Building, type NaturalObject
} from "@sandtide/core-sim";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  isTrustedMousePointer, isTypingTarget, POINTER_CLICK_SLOP_PX
} from "../utils/pointerInput";
import { buildingBaseY } from "./BuildingRenderer";
import { WorldSampler } from "./world/WorldSampler";

/** Live, read-only world occupancy used for camera collision tests. */
export interface CameraWorldAccess {
  buildingAtCell(x: number, z: number): Building | null;
  objectAtCell(x: number, z: number): NaturalObject | null;
}

export interface CameraControllerCallbacks {
  isRoadTool(): boolean;
  /** A press became a camera drag: cancel the game action that shared this pointer/button. */
  onCameraDragStart(pointerId: number, button: number): void;
}

interface IslandFrame {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly centerX: number;
  readonly centerZ: number;
  readonly halfX: number;
  readonly halfZ: number;
  readonly minY: number;
  readonly maxY: number;
  readonly span: number;
}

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

const CAMERA_PAN_KEYS = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"
]);
const CAMERA_ROTATE_KEYS = new Set(["KeyQ", "KeyE"]);
const CAMERA_KEY_PAN_RATE = 1.1;
const CAMERA_KEY_ROTATE_RATE = Math.PI * 0.5;
const CAMERA_MAX_FRAME_DT = 0.1;

const CAMERA_MIN_DISTANCE = 2.0;
const CAMERA_MAX_DISTANCE_SPAN = 2.5;
const CAMERA_NEAR = 1.5;
const CAMERA_FAR_MIN = 1200;
const CAMERA_FAR_SPAN = 3;
const CAMERA_FOV_DEGREES = 42;
const CAMERA_FIT_PADDING = 1.06;
const CAMERA_ZOOM_SPEED = 2;
const CAMERA_DAMPING_BASE = 0.05;
const CAMERA_DAMPING_REFERENCE_FPS = 60;
const CAMERA_ZOOM_SMOOTHING_RATE = 14;
const CAMERA_ZOOM_SETTLE_DISTANCE = 0.001;
const CAMERA_ZOOM_ANCHOR_MAX_RADIUS = 0.5;

const CAMERA_COLLISION_MARGIN = 0.35;
const CAMERA_COLLISION_STEP = 0.4;
const CAMERA_COLLISION_EXIT_SEARCH = 96;
const CAMERA_COLLISION_JUMP_FRACTION = 0.5;
const CAMERA_COLLISION_JUMP_MIN = 2;
const CAMERA_COLLISION_LIFT_RATE = 2;
const CAMERA_COLLISION_LIFT_SAMPLES = 4;

const CAMERA_MIN_POLAR_ANGLE = Math.PI * 0.12;
const CAMERA_MAX_POLAR_ANGLE = Math.PI * 0.4;
const CAMERA_TARGET_MARGIN = 2;
const CAMERA_TARGET_Y = 1;
const CAMERA_TARGET_SURFACE_OFFSET = 0.5;
const CAMERA_TARGET_HEIGHT_SMOOTHING_RATE = 10;

const PALM_CAMERA_HEIGHT = 1.8;
const FOREST_CAMERA_HEIGHT = 2.7;
const BOULDER_CAMERA_HEIGHT = 1.3;

/** Conservative rendered heights used as camera collision boxes. */
function buildingCameraHeight(type: BuildingType): number {
  switch (type) {
    case BuildingType.Warehouse: return 3.2;
    case BuildingType.Sawmill: return 2.4;
    case BuildingType.Distillery: return 2.6;
    case BuildingType.Quarry: return 2.4;
    case BuildingType.FalconetTurret: return 4.0;
    case BuildingType.TownHall: return 4.4;
    case BuildingType.ForesterHut: return 1.6;
    case BuildingType.WoodcutterHut: return 1.8;
    case BuildingType.FishermanHut: return 2.0;
    case BuildingType.CaneFarm: return 1.6;
    case BuildingType.CoalMine: return 2.8;
    case BuildingType.Smeltery: return 3.1;
    case BuildingType.PowderMill: return 2.8;
    case BuildingType.IronMine: return 2.4;
    case BuildingType.Tavern: return 2.8;
    case BuildingType.Mint: return 2.4;
    case BuildingType.TradingPier: return 2.4;
    case BuildingType.WheatFarm: return 1.8;
    case BuildingType.Windmill: return 3.2;
    case BuildingType.Bakery: return 2.4;
    case BuildingType.PigFarm: return 2.6;
    case BuildingType.Smokehouse: return 2.8;
  }
}

function naturalCameraHeight(type: NaturalObjectType): number {
  switch (type) {
    case NaturalObjectType.PalmTree: return PALM_CAMERA_HEIGHT;
    case NaturalObjectType.ForestTree: return FOREST_CAMERA_HEIGHT;
    case NaturalObjectType.Boulder: return BOULDER_CAMERA_HEIGHT;
    default: return 0;
  }
}

/**
 * Owns the orbit camera, zoom, keyboard steering, camera collisions and the
 * click-versus-drag gate. Gameplay pointer actions remain in WorldScene.
 */
export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private readonly island: IslandFrame;
  private readonly fitReferenceTargetY: number;
  private readonly cameraHomeDirection = new THREE.Vector3();
  private readonly heldCameraKeys = new Set<string>();
  private readonly activeCanvasPointers = new Set<number>();

  private readonly cameraOffset = new THREE.Vector3();
  private readonly cameraForward = new THREE.Vector3();
  private readonly cameraRight = new THREE.Vector3();
  private readonly cameraPan = new THREE.Vector3();
  private readonly cameraTargetDelta = new THREE.Vector3();
  private readonly cameraAxis = new THREE.Vector3(0, 1, 0);
  private readonly cameraDir = new THREE.Vector3();
  private readonly cameraLiftDir = new THREE.Vector3();
  private readonly cameraFitRight = new THREE.Vector3();
  private readonly cameraFitUp = new THREE.Vector3();
  private readonly zoomAnchor = new THREE.Vector3();
  private readonly zoomUnprojected = new THREE.Vector3();
  private readonly zoomRayDir = new THREE.Vector3();
  private readonly zoomCheckTarget = new THREE.Vector3();
  private readonly boomDir = new THREE.Vector3();
  private readonly lastSafeCamera = new THREE.Vector3();
  private readonly lastSafeTarget = new THREE.Vector3();
  private readonly zoomCursorNdc = new THREE.Vector2();

  private zoomTargetDistance = CAMERA_MIN_DISTANCE;
  private zoomAtCursor = false;
  private zoomOutRequested = false;
  private pendingCameraDrag: CameraDragGate | null = null;
  private cameraDragPointerId: number | null = null;

  public constructor(
    private readonly container: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly grid: HeightmapGrid,
    private readonly sampler: WorldSampler,
    private readonly worldAccess: CameraWorldAccess,
    private readonly callbacks: CameraControllerCallbacks
  ) {
    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);
    const aspect = width / height;
    this.island = this.measureIsland();
    const initialTargetY = this.targetHeightAt(this.island.centerX, this.island.centerZ);
    this.fitReferenceTargetY = initialTargetY;
    this.cameraHomeDirection
      .set(
        this.island.span * 0.02,
        this.island.span * 0.82 - initialTargetY,
        this.island.span * 0.88
      )
      .normalize();
    const verticalRange = this.island.maxY - this.island.minY;
    const far = Math.max(
      CAMERA_FAR_MIN, this.island.span * CAMERA_FAR_SPAN + verticalRange
    );
    this.camera = new THREE.PerspectiveCamera(
      CAMERA_FOV_DEGREES, aspect, CAMERA_NEAR, far
    );
    const target = new THREE.Vector3(this.island.centerX, initialTargetY, this.island.centerZ);
    const fitDistance = Math.max(
      CAMERA_MIN_DISTANCE, this.computeFitDistance(aspect, this.fitReferenceTargetY)
    );
    this.camera.position.copy(target).addScaledVector(this.cameraHomeDirection, fitDistance);

    this.controls = this.createCameraControls(target);
    this.zoomTargetDistance = fitDistance;
    this.lastSafeCamera.copy(this.camera.position);
    this.lastSafeTarget.copy(this.controls.target);

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onWindowBlur);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    window.addEventListener("pointerdown", this.onWindowPointer, true);
    window.addEventListener("pointerup", this.onWindowPointer, true);
    window.addEventListener("pointercancel", this.onWindowPointer, true);
    this.container.addEventListener("wheel", this.onWheel, { passive: false, capture: true });
    this.canvas.addEventListener("pointerdown", this.onPointerDownCapture, true);
    this.canvas.addEventListener("lostpointercapture", this.onLostPointerCapture);
  }

  private measureIsland(): IslandFrame {
    const grid = this.grid;
    let minX = grid.width;
    let maxX = -1;
    let minZ = grid.depth;
    let maxZ = -1;
    let found = false;
    let maxY = grid.seaLevel;
    for (let z = 0; z < grid.depth; z++) {
      for (let x = 0; x < grid.width; x++) {
        const flat = x + z * grid.width;
        if (grid.seaMask[flat] !== 0) continue;
        found = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
        const elevation = grid.elevation[flat];
        if (elevation > maxY) maxY = elevation;
      }
    }
    if (!found) {
      minX = 0;
      maxX = grid.width - 1;
      minZ = 0;
      maxZ = grid.depth - 1;
      for (let i = 0; i < grid.elevation.length; i++) {
        if (grid.elevation[i] > maxY) maxY = grid.elevation[i];
      }
    }
    return {
      minX, maxX, minZ, maxZ,
      centerX: (minX + maxX) * 0.5,
      centerZ: (minZ + maxZ) * 0.5,
      halfX: (maxX - minX + 1) * 0.5,
      halfZ: (maxZ - minZ + 1) * 0.5,
      minY: grid.seaLevel,
      maxY,
      span: Math.max(grid.width, grid.depth)
    };
  }

  private targetHeightAt(x: number, z: number): number {
    const surface = this.sampler.groundAt(x, z);
    return Math.max(CAMERA_TARGET_Y, surface + CAMERA_TARGET_SURFACE_OFFSET);
  }

  /**
   * Boom distance that keeps the whole island inside the frame at the home
   * angle for this aspect ratio, fitting both horizontal and vertical FOV.
   */
  private computeFitDistance(aspect: number, targetY: number): number {
    const tanHalfV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) * 0.5);
    const tanHalfH = tanHalfV * Math.max(aspect, 1e-3);
    const forward = this.cameraForward.copy(this.cameraHomeDirection).multiplyScalar(-1);
    const right = this.cameraFitRight.set(-forward.z, 0, forward.x).normalize();
    const up = this.cameraFitUp.crossVectors(right, forward);
    const bottom = this.island.minY - targetY;
    const top = this.island.maxY - targetY;
    let required = 0;
    for (let ix = 0; ix < 2; ix++) {
      const px = ix === 0 ? -this.island.halfX : this.island.halfX;
      for (let iz = 0; iz < 2; iz++) {
        const pz = iz === 0 ? -this.island.halfZ : this.island.halfZ;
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

  private computeCameraMaxDistance(aspect: number): number {
    const base = this.island.span * CAMERA_MAX_DISTANCE_SPAN;
    const fit = this.computeFitDistance(aspect, this.fitReferenceTargetY);
    const islandReach =
      Math.hypot(this.island.halfX, this.island.halfZ) +
      (this.island.maxY - this.island.minY);
    const farCap = Math.max(CAMERA_MIN_DISTANCE, this.camera.far - islandReach);
    return Math.max(fit, Math.min(base, farCap));
  }

  private createCameraControls(target: THREE.Vector3): OrbitControls {
    const controls = new OrbitControls(this.camera, this.canvas);
    controls.target.copy(target);
    controls.enableDamping = true;
    controls.minPolarAngle = CAMERA_MIN_POLAR_ANGLE;
    controls.maxPolarAngle = CAMERA_MAX_POLAR_ANGLE;
    controls.minDistance = CAMERA_MIN_DISTANCE;
    controls.maxDistance = this.computeCameraMaxDistance(this.camera.aspect);
    controls.zoomSpeed = CAMERA_ZOOM_SPEED;
    controls.enableZoom = false;
    controls.screenSpacePanning = false;
    controls.mouseButtons = {
      LEFT: null,
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: THREE.MOUSE.PAN
    };
    controls.touches = { ONE: null, TWO: null };
    controls.update();
    return controls;
  }

  private syncCameraMode(): void {
    this.controls.enableRotate = true;
    this.controls.enablePan = !this.callbacks.isRoadTool();
  }

  private onPointerDownCapture = (e: PointerEvent): void => {
    if (!isTrustedMousePointer(e)) return;
    this.syncCameraMode();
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
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture is only a convenience; window listeners still see events in the page.
    }
  };

  private shouldGateCameraDrag(e: PointerEvent): boolean {
    if (this.pendingCameraDrag !== null || this.cameraDragPointerId !== null) return false;
    if (!this.controls.enabled) return false;
    // Left stays a pure game button. Right is also gated in road mode so OrbitControls
    // never starts a pan there; its short click removes a road while a drag does nothing.
    return e.button === 1 || e.button === 2;
  }

  private onCameraGateMove = (e: PointerEvent): void => {
    const gate = this.pendingCameraDrag;
    if (gate === null || e.pointerId !== gate.pointerId) return;
    const dx = e.clientX - gate.x;
    const dy = e.clientY - gate.y;
    if (dx * dx + dy * dy <= POINTER_CLICK_SLOP_PX * POINTER_CLICK_SLOP_PX) return;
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
      try {
        if (this.canvas.hasPointerCapture(gate.pointerId)) {
          this.canvas.releasePointerCapture(gate.pointerId);
        }
      } catch {
        // The pointer may already be gone (blur/cancel); nothing left to release.
      }
    }
    this.controls.enabled = true;
  }

  /**
   * Replays the held press to OrbitControls from the original press point and
   * catches up to the current pointer, so a drag starts without a dead offset.
   * Synthetic events are untrusted and therefore ignored by every game handler.
   */
  private startGatedCameraDrag(gate: CameraDragGate, move: PointerEvent): void {
    if (gate.button === 2 && this.callbacks.isRoadTool()) {
      // RMB panning is off in road mode: a drag cancels the remove-road click but never moves the camera.
      this.clearCameraDragGate(true);
      this.callbacks.onCameraDragStart(gate.pointerId, gate.button);
      return;
    }
    this.clearCameraDragGate(false);
    if (this.cameraDragPointerId !== null) return;
    this.cameraDragPointerId = gate.pointerId;
    this.callbacks.onCameraDragStart(gate.pointerId, gate.button);
    this.syncCameraMode();
    this.canvas.dispatchEvent(new PointerEvent("pointerdown", {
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
    this.canvas.dispatchEvent(new PointerEvent("pointermove", {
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

  private onLostPointerCapture = (e: PointerEvent): void => {
    const gate = this.pendingCameraDrag;
    if (gate !== null && gate.pointerId === e.pointerId) {
      this.clearCameraDragGate(false);
    }
  };

  private onWindowPointer = (e: PointerEvent): void => {
    if (!e.isTrusted) return;
    if (e.type === "pointerdown") {
      if (e.target === this.canvas) this.activeCanvasPointers.add(e.pointerId);
      return;
    }
    this.activeCanvasPointers.delete(e.pointerId);
    if (this.cameraDragPointerId === e.pointerId) this.cameraDragPointerId = null;
  };

  private onWheel = (e: WheelEvent): void => {
    if (e.target !== this.canvas) return;
    e.preventDefault();
    e.stopPropagation();
    if (!this.controls.enabled || e.deltaY === 0) return;
    let deltaY = e.deltaY;
    if (e.deltaMode === 1) deltaY *= 16;
    else if (e.deltaMode === 2) deltaY *= 100;
    if (e.ctrlKey) deltaY *= 10;
    const scale = Math.pow(
      0.95, this.controls.zoomSpeed * Math.abs(deltaY) * 0.01
    );
    if (!Number.isFinite(scale) || scale === 1) return;
    const next = deltaY < 0
      ? this.zoomTargetDistance * scale
      : this.zoomTargetDistance / scale;
    this.zoomTargetDistance = this.clampZoomDistance(next);
    this.zoomOutRequested = deltaY > 0;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.zoomCursorNdc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.zoomAtCursor = true;
    } else {
      this.zoomAtCursor = false;
    }
  };

  private clampZoomDistance(distance: number): number {
    return Math.min(
      Math.max(distance, this.controls.minDistance),
      this.controls.maxDistance
    );
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (isTypingTarget(e.target)) return;
    if (CAMERA_PAN_KEYS.has(e.code) || CAMERA_ROTATE_KEYS.has(e.code)) {
      this.heldCameraKeys.add(e.code);
      if (e.code.startsWith("Arrow")) e.preventDefault();
      return;
    }
    if (e.repeat) return;
    if (e.code === "Backspace") {
      e.preventDefault();
      this.resetCameraRotation();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.heldCameraKeys.delete(e.code);
  };

  private onWindowBlur = (): void => {
    this.heldCameraKeys.clear();
    this.resetOrbitControls();
  };

  private onVisibilityChange = (): void => {
    if (document.visibilityState === "hidden") this.onWindowBlur();
  };

  private resetOrbitControls(): void {
    this.clearCameraDragGate(true);
    this.releasePointerCaptures();
    this.cameraDragPointerId = null;
    const target = this.controls.target.clone();
    this.controls.dispose();
    this.controls = this.createCameraControls(target);
    this.syncCameraMode();
    this.zoomTargetDistance = this.clampZoomDistance(
      this.camera.position.distanceTo(this.controls.target)
    );
    this.zoomAtCursor = false;
    this.zoomOutRequested = false;
    this.lastSafeCamera.copy(this.camera.position);
    this.lastSafeTarget.copy(this.controls.target);
  }

  private releasePointerCaptures(): void {
    for (const pointerId of this.activeCanvasPointers) {
      try {
        if (this.canvas.hasPointerCapture(pointerId)) {
          this.canvas.releasePointerCapture(pointerId);
        }
      } catch {
        // The pointer may already be gone (blur/cancel); nothing left to release.
      }
    }
    this.activeCanvasPointers.clear();
  }

  /** Resets only the view angle (Backspace): target and boom distance stay unchanged. */
  private resetCameraRotation(): void {
    const target = this.controls.target;
    const distance = this.camera.position.distanceTo(target);
    if (distance < 1e-4) return;
    this.resetOrbitControls();
    const keptTarget = this.controls.target;
    this.camera.position.copy(keptTarget).addScaledVector(this.cameraHomeDirection, distance);
    this.zoomTargetDistance = this.clampZoomDistance(distance);
    this.zoomAtCursor = false;
    this.zoomOutRequested = false;
    this.camera.lookAt(keptTarget);
    this.controls.update();
    this.lastSafeCamera.copy(this.camera.position);
    this.lastSafeTarget.copy(keptTarget);
  }

  /**
   * Scales the boom about the ground point under the wheel cursor so that point
   * keeps its screen pixel. The anchor is capped to a fraction of the boom and
   * rejected when the cursor ray misses the island; otherwise zoom stays centred.
   */
  private zoomAboutCursor(scale: number, distance: number): boolean {
    if (!this.zoomAtCursor) return false;
    this.camera.updateMatrixWorld();
    this.zoomUnprojected.set(this.zoomCursorNdc.x, this.zoomCursorNdc.y, 0.5).unproject(this.camera);
    this.zoomRayDir.subVectors(this.zoomUnprojected, this.camera.position);
    const rayLength = this.zoomRayDir.length();
    if (rayLength < 1e-6) return false;
    this.zoomRayDir.multiplyScalar(1 / rayLength);
    const target = this.controls.target;
    if (this.zoomRayDir.y >= -1e-4) return false;
    const hitDistance = (target.y - this.camera.position.y) / this.zoomRayDir.y;
    if (!Number.isFinite(hitDistance) || hitDistance <= 0 || hitDistance > 1e12) return false;
    this.zoomAnchor.copy(this.camera.position).addScaledVector(this.zoomRayDir, hitDistance);
    if (!Number.isFinite(this.zoomAnchor.x) || !Number.isFinite(this.zoomAnchor.z)) return false;
    const minX = this.island.minX - CAMERA_TARGET_MARGIN;
    const maxX = this.island.maxX + CAMERA_TARGET_MARGIN;
    const minZ = this.island.minZ - CAMERA_TARGET_MARGIN;
    const maxZ = this.island.maxZ + CAMERA_TARGET_MARGIN;
    if (
      this.zoomAnchor.x < minX || this.zoomAnchor.x > maxX ||
      this.zoomAnchor.z < minZ || this.zoomAnchor.z > maxZ
    ) return false;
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
    const nextTargetX = Math.min(Math.max(rawTargetX, minX), maxX);
    const nextTargetZ = Math.min(Math.max(rawTargetZ, minZ), maxZ);
    const surfaceY = this.sampler.groundAt(nextTargetX, nextTargetZ);
    const nextTargetY = Math.max(CAMERA_TARGET_Y, surfaceY + CAMERA_TARGET_SURFACE_OFFSET);
    let checkY = nextTargetY;
    if (nextTargetY > target.y) {
      checkY = Math.max(target.y, surfaceY + 1e-3);
    }
    this.zoomCheckTarget.set(nextTargetX, checkY, nextTargetZ);
    this.boomDir.subVectors(this.camera.position, target);
    const boomLength = this.boomDir.length();
    if (boomLength < 1e-6) return false;
    this.boomDir.multiplyScalar(1 / boomLength);
    if (
      this.isCameraPointBlocked(nextTargetX, nextTargetY, nextTargetZ) ||
      this.safeBoomDistance(this.zoomCheckTarget, this.boomDir, nextDistance) < nextDistance - 1e-3
    ) {
      return false;
    }
    this.camera.position.sub(this.zoomAnchor).multiplyScalar(scale).add(this.zoomAnchor);
    target.sub(this.zoomAnchor).multiplyScalar(scale).add(this.zoomAnchor);
    return true;
  }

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

  private updateCameraKeys(dt: number): void {
    const keys = this.heldCameraKeys;
    if (dt <= 0 || keys.size === 0) return;
    const offset = this.cameraOffset.subVectors(this.camera.position, this.controls.target);
    const distance = offset.length();
    if (distance < 1e-4) return;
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
    if (forward === 0 && strafe === 0) return;
    this.cameraForward.set(-offset.x, 0, -offset.z);
    if (this.cameraForward.lengthSq() < 1e-8) return;
    this.cameraForward.normalize();
    this.cameraRight.set(-this.cameraForward.z, 0, this.cameraForward.x);
    this.cameraPan
      .copy(this.cameraForward).multiplyScalar(forward)
      .addScaledVector(this.cameraRight, strafe);
    if (this.cameraPan.lengthSq() < 1e-8) return;
    this.cameraPan.normalize().multiplyScalar(distance * CAMERA_KEY_PAN_RATE * dt);
    this.controls.target.add(this.cameraPan);
    this.camera.position.add(this.cameraPan);
  }

  /**
   * Keeps the target over the island and on the rendered relief. Rising ground
   * lifts the target immediately; falling ground eases down. The camera moves by
   * the same delta, preserving orbit angle and boom distance.
   */
  private clampCameraTarget(dt: number): void {
    const target = this.controls.target;
    const clampedX = Math.min(
      Math.max(target.x, this.island.minX - CAMERA_TARGET_MARGIN),
      this.island.maxX + CAMERA_TARGET_MARGIN
    );
    const clampedZ = Math.min(
      Math.max(target.z, this.island.minZ - CAMERA_TARGET_MARGIN),
      this.island.maxZ + CAMERA_TARGET_MARGIN
    );
    const desiredY = this.targetHeightAt(clampedX, clampedZ);
    const alpha = dt > 0 ? 1 - Math.exp(-CAMERA_TARGET_HEIGHT_SMOOTHING_RATE * dt) : 1;
    const clampedY = desiredY >= target.y
      ? desiredY
      : target.y + (desiredY - target.y) * alpha;
    const dx = clampedX - target.x;
    const dy = clampedY - target.y;
    const dz = clampedZ - target.z;
    if (dx === 0 && dy === 0 && dz === 0) return;
    this.cameraTargetDelta.set(dx, dy, dz);
    target.set(clampedX, clampedY, clampedZ);
    this.camera.position.add(this.cameraTargetDelta);
  }

  /** True when a world point is below water/terrain or inside a solid object. */
  private isCameraPointBlocked(x: number, y: number, z: number): boolean {
    if (y < this.grid.seaLevel) return true;
    const inTerrain =
      x >= -0.5 && x <= this.grid.width - 0.5 &&
      z >= -0.5 && z <= this.grid.depth - 0.5;
    if (inTerrain && y < this.sampler.groundAt(x, z)) return true;
    const cx = Math.round(x);
    const cz = Math.round(z);
    if (cx < 0 || cz < 0 || cx >= this.grid.width || cz >= this.grid.depth) return false;
    const building = this.worldAccess.buildingAtCell(cx, cz);
    if (building !== null && this.pointInBuilding(building, x, y, z)) return true;
    const object = this.worldAccess.objectAtCell(cx, cz);
    if (
      object !== null && object.alive && object.hp > 0 &&
      blocksMovementType(object.type) && this.pointInObject(object, x, y, z)
    ) return true;
    return false;
  }

  private pointInBuilding(building: Building, x: number, y: number, z: number): boolean {
    const size = building.def.size;
    const half = size * 0.5;
    const cx = building.x + (size - 1) * 0.5;
    const cz = building.z + (size - 1) * 0.5;
    if (Math.abs(x - cx) >= half || Math.abs(z - cz) >= half) return false;
    const base = buildingBaseY(
      building.type, building.x, building.z, building.rotation,
      this.sampler, this.grid.seaLevel
    );
    return y > base - 0.05 && y < base + buildingCameraHeight(building.type);
  }

  private pointInObject(object: NaturalObject, x: number, y: number, z: number): boolean {
    const cx = object.anchorX + (object.footprintWidth - 1) * 0.5;
    const cz = object.anchorZ + (object.footprintDepth - 1) * 0.5;
    const halfX = object.footprintWidth * 0.5 + 0.25;
    const halfZ = object.footprintDepth * 0.5 + 0.25;
    if (Math.abs(x - cx) >= halfX || Math.abs(z - cz) >= halfZ) return false;
    const ground = this.sampler.groundAt(cx, cz);
    const top = ground + naturalCameraHeight(object.type);
    return y > ground - 0.1 && y < top;
  }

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

  /** Stops the boom before geometry, or pushes a camera that ended up inside back out. */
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
        if (!this.isCameraPointBlocked(camera.x, camera.y, camera.z)) return false;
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
   * Resets active camera input and rebuilds OrbitControls after a viewport resize,
   * then updates aspect, framing limits and the current zoom.
   */
  public setViewport(aspect: number): void {
    if (!Number.isFinite(aspect) || aspect <= 0) return;
    const target = this.controls.target.clone();
    this.heldCameraKeys.clear();
    this.clearCameraDragGate(true);
    this.releasePointerCaptures();
    this.cameraDragPointerId = null;
    this.controls.dispose();
    this.controls = this.createCameraControls(target);
    this.syncCameraMode();
    this.zoomAtCursor = false;
    this.zoomOutRequested = false;
    if (Math.abs(aspect - this.camera.aspect) >= 1e-6) {
      const previousFit = this.computeFitDistance(
        this.camera.aspect, this.fitReferenceTargetY
      );
      const nextFit = this.computeFitDistance(aspect, this.fitReferenceTargetY);
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.controls.maxDistance = this.computeCameraMaxDistance(aspect);
      if (previousFit > 1e-4 && nextFit > 1e-4) {
        const scale = nextFit / previousFit;
        this.camera.position.sub(this.controls.target).multiplyScalar(scale).add(this.controls.target);
        this.zoomTargetDistance *= scale;
      }
    }
    this.zoomTargetDistance = this.clampZoomDistance(this.zoomTargetDistance);
    this.controls.update();
    this.lastSafeCamera.copy(this.camera.position);
    this.lastSafeTarget.copy(this.controls.target);
  }

  /** Advances camera input, target following, smoothing and collisions by one frame. */
  public update(dt: number): void {
    const step = Math.min(Math.max(dt, 0), CAMERA_MAX_FRAME_DT);
    this.syncCameraMode();
    this.controls.dampingFactor = step > 0
      ? 1 - Math.pow(1 - CAMERA_DAMPING_BASE, step * CAMERA_DAMPING_REFERENCE_FPS)
      : 0;
    if (step > 0) this.updateZoom(step);
    this.updateCameraKeys(step);
    this.controls.update();
    this.clampCameraTarget(step);

    const attemptedDistance = this.camera.position.distanceTo(this.controls.target);
    if (this.resolveCameraCollision()) {
      const reached = this.camera.position.distanceTo(this.controls.target);
      const previousDistance = this.lastSafeCamera.distanceTo(this.lastSafeTarget);
      const collapsed = reached < this.controls.minDistance - 1e-4 ||
        (
          reached < previousDistance * CAMERA_COLLISION_JUMP_FRACTION &&
          previousDistance - reached > CAMERA_COLLISION_JUMP_MIN
        );
      const lastSafeStillClear =
        !this.isCameraPointBlocked(
          this.lastSafeCamera.x, this.lastSafeCamera.y, this.lastSafeCamera.z
        ) &&
        !this.isCameraPointBlocked(
          this.lastSafeTarget.x, this.lastSafeTarget.y, this.lastSafeTarget.z
        );
      const climbed = !collapsed &&
        this.zoomOutRequested &&
        this.zoomTargetDistance > reached + 1e-4 &&
        this.liftCameraForZoomOut(reached, attemptedDistance, step);
      if (collapsed && lastSafeStillClear) {
        this.camera.position.copy(this.lastSafeCamera);
        this.controls.target.copy(this.lastSafeTarget);
        this.camera.lookAt(this.controls.target);
        this.zoomTargetDistance = this.clampZoomDistance(previousDistance);
        this.zoomAtCursor = false;
        this.zoomOutRequested = false;
      } else if (collapsed || !climbed) {
        this.zoomTargetDistance = this.clampZoomDistance(reached);
        this.zoomAtCursor = false;
        this.zoomOutRequested = false;
      }
    }
    if (!this.isCameraPointBlocked(
      this.camera.position.x, this.camera.position.y, this.camera.position.z
    )) {
      this.lastSafeCamera.copy(this.camera.position);
      if (!this.isCameraPointBlocked(
        this.controls.target.x, this.controls.target.y, this.controls.target.z
      )) {
        this.lastSafeTarget.copy(this.controls.target);
      }
    }
  }

  public dispose(): void {
    this.heldCameraKeys.clear();
    this.clearCameraDragGate(true);
    this.releasePointerCaptures();
    this.cameraDragPointerId = null;
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onWindowBlur);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    window.removeEventListener("pointerdown", this.onWindowPointer, true);
    window.removeEventListener("pointerup", this.onWindowPointer, true);
    window.removeEventListener("pointercancel", this.onWindowPointer, true);
    this.container.removeEventListener("wheel", this.onWheel, true);
    this.canvas.removeEventListener("pointerdown", this.onPointerDownCapture, true);
    this.canvas.removeEventListener("lostpointercapture", this.onLostPointerCapture);
    this.controls.dispose();
  }
}

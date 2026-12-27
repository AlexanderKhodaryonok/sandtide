import { BlockType, BuildRejectReason, BuildingType, GridPos, SimulationEngine } from "@sandtide/core-sim";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { BuildingRenderer } from "./BuildingRenderer";
import { CarrierRenderer, readWalkerPosition } from "./CarrierRenderer";
import { DualGridBuilder } from "./DualGridBuilder";
import { FalconetRenderer } from "./FalconetRenderer";

// The test carrier: a capsule ~0.4 cells wide standing on the floor of its cell.
const UNIT_RADIUS = 0.2;
const UNIT_BODY_HEIGHT = 0.35;
// A press that moved further than this before its release was a camera drag, not a click.
const CLICK_SLOP_PX = 4;
// Nudges a hit point off the face it landed on, into the free cell in front of that face.
const FACE_NUDGE = 0.1;
// Lifts the goal marker off the top of a block so the two do not z-fight.
const MARKER_LIFT = 0.03;

export class VoxelScene {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly terrainGroup = new THREE.Group();
  private readonly hitTargets: THREE.Object3D[] = [];
  private readonly gridBuilder = new DualGridBuilder();
  private readonly waterMesh: THREE.InstancedMesh;
  private readonly oceanPlane: THREE.Mesh;
  private readonly unitMesh: THREE.Mesh;
  private readonly goalMarker: THREE.Mesh;
  private readonly buildingRenderer: BuildingRenderer;
  private readonly falconetRenderer: FalconetRenderer;
  private readonly carrierRenderer: CarrierRenderer;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly dummy = new THREE.Object3D();
  private readonly unitFrom = new THREE.Vector3();
  private readonly unitTo = new THREE.Vector3();

  private lastSignature = "";
  private lastUnitTick = -1;
  private movePress: { button: number; x: number; y: number } | null = null;
  /** Where the pointer last was over the canvas, in client pixels; null while it is off the canvas. */
  private ghostAt: { x: number; y: number } | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly sim: SimulationEngine,
    private readonly getSelectedBlock: () => BlockType,
    private readonly getSelectedBuilding: () => BuildingType | null,
    private readonly cancelBuilding: () => void
  ) {
    this.scene.background = new THREE.Color(0x7dd3fc);
    this.scene.fog = new THREE.FogExp2(0x7dd3fc, 0.014);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 250);
    this.camera.position.set(12, 20, 32);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(11.5, 1, 11.5);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.45;
    this.controls.update();

    this.setupLights();

    const oceanGeo = new THREE.PlaneGeometry(180, 180);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.25,
      metalness: 0.1
    });
    this.oceanPlane = new THREE.Mesh(oceanGeo, oceanMat);
    this.oceanPlane.position.set(12, -0.15, 12);
    this.oceanPlane.receiveShadow = true;

    const waterGeo = new THREE.BoxGeometry(1.02, 1, 1.02);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      roughness: 0.2
    });
    this.waterMesh = new THREE.InstancedMesh(waterGeo, waterMat, sim.grid.totalCells);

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

    this.scene.add(this.oceanPlane, this.terrainGroup, this.waterMesh, this.unitMesh, this.goalMarker);
    this.buildingRenderer = new BuildingRenderer(this.scene);
    this.falconetRenderer = new FalconetRenderer(this.scene);
    this.carrierRenderer = new CarrierRenderer(this.scene, sim.logistics.carriers.length);

    window.addEventListener("resize", this.onResize);
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);
    this.renderer.domElement.addEventListener("pointercancel", this.onPointerCancel);
    this.renderer.domElement.addEventListener("pointermove", this.onPointerMove);
    this.renderer.domElement.addEventListener("pointerleave", this.onPointerLeave);
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0xfde68a, 0.85);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xfffbeb, 1.25);
    dir.position.set(22, 34, 24);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.near = 5;
    dir.shadow.camera.far = 90;
    const d = 18;
    dir.shadow.camera.left = -d;
    dir.shadow.camera.right = d;
    dir.shadow.camera.top = d;
    dir.shadow.camera.bottom = -d;
    dir.shadow.bias = -0.0005;
    this.scene.add(dir);
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
      // The order goes out on release (onPointerUp), so dragging with these buttons still moves the camera.
      e.preventDefault();
      this.movePress = { button: e.button, x: e.clientX, y: e.clientY };
      return;
    }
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
    if (e.button === 2) {
      this.sim.executeCommand({ type: "PLACE_BLOCK", ...cell, block: BlockType.Air });
    } else if (hit.face) {
      const target = this.frontCell(cell, hit.face.normal);
      const building = this.getSelectedBuilding();
      if (building !== null) {
        this.sim.executeCommand({ type: "BUILD", building, ...target });
        // The ghost stays off until the pointer moves again: it would lie right over what was just built.
        this.ghostAt = null;
      } else {
        this.sim.executeCommand({ type: "PLACE_BLOCK", ...target, block: this.getSelectedBlock() });
      }
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    const press = this.movePress;
    this.movePress = null;
    if (press === null || e.button !== press.button) return;

    const dx = e.clientX - press.x;
    const dy = e.clientY - press.y;
    if (dx * dx + dy * dy > CLICK_SLOP_PX * CLICK_SLOP_PX) return;

    const goal = this.pickMoveGoal(e);
    if (goal !== null) {
      this.sim.executeCommand({ type: "MOVE_TEST_UNIT", x: goal.x, y: goal.y, z: goal.z });
    }
  };

  private onPointerCancel = (): void => {
    this.movePress = null;
  };

  private onPointerMove = (e: PointerEvent): void => {
    this.ghostAt = { x: e.clientX, y: e.clientY };
  };

  private onPointerLeave = (): void => {
    this.ghostAt = null;
  };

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

  /** Frontmost terrain block under the point (in client pixels), or null over the sea and the sky. */
  private pickTerrain(clientX: number, clientY: number): THREE.Intersection | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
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

  private computeTerrainSignature(): string {
    const bt = this.sim.grid.blockType;
    let hash = 2166136261;
    for (let i = 0; i < bt.length; i++) {
      hash ^= bt[i];
      hash = Math.imul(hash, 16777619);
    }
    return String(hash >>> 0);
  }

  public syncAndRender(): void {
    this.controls.update();

    const sig = this.computeTerrainSignature();
    if (sig !== this.lastSignature) {
      this.lastSignature = sig;
      this.gridBuilder.rebuildMesh(this.sim.grid, this.terrainGroup, this.hitTargets);
    }

    const { width, depth, height, waterLevel, seaMask } = this.sim.grid;
    let wCount = 0;

    for (let y = 0; y < height; y++) {
      for (let z = 0; z < depth; z++) {
        for (let x = 0; x < width; x++) {
          if (y === 0 && seaMask[this.sim.grid.getFlatIndex(x, z)] === 1) continue;
          const idx = this.sim.grid.getIndex(x, y, z);
          const w = waterLevel[idx];
          if (w > 0) {
            const h = w / 4;
            this.dummy.position.set(x, y - 0.5 + h * 0.5, z);
            this.dummy.scale.set(1, h, 1);
            this.dummy.updateMatrix();
            this.waterMesh.setMatrixAt(wCount, this.dummy.matrix);
            wCount++;
          }
        }
      }
    }

    this.waterMesh.count = wCount;
    this.waterMesh.instanceMatrix.needsUpdate = true;

    this.buildingRenderer.sync(this.sim.buildings.getAll());
    this.falconetRenderer.sync(this.sim.buildings.getAll());
    this.updateGhost();
    this.syncUnit();
    this.carrierRenderer.sync(this.sim.logistics.carriers, this.sim.tick, this.sim.tickProgress);
    this.renderer.render(this.scene, this.camera);
  }

  /** Plays sim events into the scene and puts the capsule where the sim is between its last two ticks. */
  private syncUnit(): void {
    for (const event of this.sim.drainEvents()) {
      // The ring marks what just failed: a move order with no route, or a building that did not fit.
      if (event.type === "TEST_UNIT_PATH_FAILED" || event.type === "BUILD_REJECTED") {
        this.goalMarker.position.set(event.x, event.y - 0.5 + MARKER_LIFT, event.z);
        this.goalMarker.visible = true;
      } else if (event.type === "TEST_UNIT_MOVE_STARTED" || event.type === "TEST_UNIT_ARRIVED" || event.type === "BUILDING_PLACED") {
        this.goalMarker.visible = false;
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
    window.removeEventListener("resize", this.onResize);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    this.renderer.domElement.removeEventListener("pointercancel", this.onPointerCancel);
    this.renderer.domElement.removeEventListener("pointermove", this.onPointerMove);
    this.renderer.domElement.removeEventListener("pointerleave", this.onPointerLeave);
    this.renderer.domElement.remove();
    this.renderer.dispose();
  }
}

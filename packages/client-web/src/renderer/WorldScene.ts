import {
  BuildingRotation,
  BuildingType,
  evaluateBuildingPlacement,
  getBuildingDef,
  PlaceRejectReason,
  SimulationEngine
} from "@sandtide/core-sim";
import * as THREE from "three";
import { isTrustedMousePointer, isTypingTarget, POINTER_CLICK_SLOP_PX } from "../utils/pointerInput";
import { buildingBaseY, BuildingRenderer } from "./BuildingRenderer";
import { CameraController } from "./CameraController";
import { CannonWarningRenderer } from "./CannonWarningRenderer";
import { CarrierRenderer } from "./CarrierRenderer";
import { EnemyRenderer } from "./EnemyRenderer";
import { FalconetRenderer } from "./FalconetRenderer";
import { SquadRenderer } from "./SquadRenderer";
import { TownHallRenderer } from "./TownHallRenderer";
import { FieldFarmRenderer } from "./world/FieldFarmRenderer";
import { NaturalObjectRenderer } from "./world/NaturalObjectRenderer";
import { RoadRenderer } from "./world/RoadRenderer";
import { RockTerrain } from "./world/RockTerrain";
import { TerrainMesh } from "./world/TerrainMesh";
import { WorldSampler } from "./world/WorldSampler";

export interface WorldSceneCallbacks {
  getSelectedBuilding(): BuildingType | null;
  getPlacementRotation(): BuildingRotation;
  rotatePlacement(delta: number): void;
  cancelBuilding(): void;
  getSelectedSquadId(): number | null;
  selectSquad(id: number | null): void;
  getRoadTool(): boolean;
  setPlacementReason(reason: PlaceRejectReason | null): void;
}

interface ClickPress {
  readonly pointerId: number;
  readonly button: number;
  readonly x: number;
  readonly y: number;
}

interface RoadStroke {
  readonly pointerId: number;
  readonly startX: number;
  readonly startZ: number;
  endX: number;
  endZ: number;
}

const TACTICAL_TIME_SCALE = 0.2;

/** Main Three.js scene for the heightmap world: terrain, sea, buildings, objects and interaction. */
export class WorldScene {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly cameraController: CameraController;
  private readonly resizeObserver: ResizeObserver;
  private readonly sampler: WorldSampler;
  private readonly terrain: TerrainMesh;
  private readonly rockTerrain: RockTerrain;
  private readonly sea: THREE.Mesh;
  private readonly pickTargets: THREE.Object3D[] = [];
  private readonly buildingRenderer: BuildingRenderer;
  private readonly townHallRenderer: TownHallRenderer;
  private readonly falconetRenderer: FalconetRenderer;
  private readonly naturalRenderer: NaturalObjectRenderer;
  private readonly fieldRenderer: FieldFarmRenderer;
  private readonly roadRenderer: RoadRenderer;
  private readonly carrierRenderer: CarrierRenderer;
  private readonly squadRenderer: SquadRenderer;
  private readonly enemyRenderer: EnemyRenderer;
  private readonly cannonWarningRenderer: CannonWarningRenderer;
  private readonly footprint: THREE.Mesh;
  private readonly footprintMaterial: THREE.MeshBasicMaterial;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly centerX: number;
  private readonly centerZ: number;
  private readonly gameCapturedPointers = new Set<number>();

  private clickPress: ClickPress | null = null;
  private roadStroke: RoadStroke | null = null;
  private ghostAt: { x: number; y: number } | null = null;
  private lastReason: PlaceRejectReason | null = null;
  private spaceHeld = false;
  private lastFrameTime = performance.now();
  private viewportWidth: number;
  private viewportHeight: number;

  public constructor(
    private readonly container: HTMLElement,
    private readonly sim: SimulationEngine,
    private readonly callbacks: WorldSceneCallbacks
  ) {
    const grid = sim.world.grid;
    this.sampler = new WorldSampler(grid);
    this.centerX = grid.width * 0.5 - 0.5;
    this.centerZ = grid.depth * 0.5 - 0.5;
    const span = Math.max(grid.width, grid.depth);

    this.scene.background = new THREE.Color(0x7dd3fc);
    this.scene.fog = new THREE.FogExp2(0x7dd3fc, 0.26 / span);

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);
    this.viewportWidth = width;
    this.viewportHeight = height;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.cameraController = new CameraController(
      container,
      this.renderer.domElement,
      grid,
      this.sampler,
      {
        buildingAtCell: (x, z) => {
          if (!sim.world.inBounds(x, z)) return null;
          return sim.buildings.tryGet(sim.world.buildingId[sim.world.flatIndex(x, z)]);
        },
        objectAtCell: (x, z) => sim.objects.objectAt(x, z)
      },
      {
        isRoadTool: () => this.callbacks.getRoadTool(),
        onCameraDragStart: this.onCameraDragStart
      }
    );
    this.camera = this.cameraController.camera;

    this.setupLights();

    this.terrain = new TerrainMesh(this.sampler, grid);
    this.rockTerrain = new RockTerrain(grid, this.sampler);
    this.scene.add(this.terrain.group, this.rockTerrain.group);
    this.pickTargets.push(...this.terrain.pickTargets, ...this.rockTerrain.pickTargets);

    const seaGeo = new THREE.PlaneGeometry(span * 12, span * 12);
    seaGeo.rotateX(-Math.PI / 2);
    const seaMat = new THREE.MeshStandardMaterial({
      color: 0x2b94a6, roughness: 0.32, metalness: 0.08
    });
    this.sea = new THREE.Mesh(seaGeo, seaMat);
    this.sea.position.set(this.centerX, grid.seaLevel, this.centerZ);
    this.sea.receiveShadow = true;
    this.scene.add(this.sea);
    this.pickTargets.push(this.sea);

    this.buildingRenderer = new BuildingRenderer(this.scene);
    this.townHallRenderer = new TownHallRenderer(this.scene);
    this.falconetRenderer = new FalconetRenderer(this.scene, (x, z) => this.sampler.groundAt(x, z));
    this.naturalRenderer = new NaturalObjectRenderer(this.scene);
    this.fieldRenderer = new FieldFarmRenderer(this.scene);
    this.roadRenderer = new RoadRenderer(this.scene);
    this.carrierRenderer = new CarrierRenderer(this.scene, 16);
    this.squadRenderer = new SquadRenderer(this.scene);
    this.enemyRenderer = new EnemyRenderer(this.scene);
    this.cannonWarningRenderer = new CannonWarningRenderer(this.scene);

    this.footprintMaterial = new THREE.MeshBasicMaterial({
      color: 0x22c55e, transparent: true, opacity: 0.32,
      depthWrite: false, side: THREE.DoubleSide
    });
    const footprintGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.footprint = new THREE.Mesh(footprintGeo, this.footprintMaterial);
    this.footprint.renderOrder = 6;
    this.footprint.visible = false;
    this.scene.add(this.footprint);

    window.addEventListener("resize", this.onResize);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onWindowBlur);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    const canvas = this.renderer.domElement;
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerCancel);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerleave", this.onPointerLeave);
    canvas.addEventListener("contextmenu", this.onContextMenu);
    this.resizeObserver = new ResizeObserver(this.onResize);
    this.resizeObserver.observe(this.container);
  }

  private setupLights(): void {
    this.scene.add(new THREE.HemisphereLight(0xdff4ff, 0x7b6a50, 1.35));
    const sun = new THREE.DirectionalLight(0xfff4de, 2.2);
    sun.position.set(this.centerX + 150, 300, this.centerZ + 170);
    sun.target.position.set(this.centerX, 0, this.centerZ);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const cam = sun.shadow.camera;
    cam.left = -260;
    cam.right = 260;
    cam.top = 260;
    cam.bottom = -260;
    cam.near = 10;
    cam.far = 800;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun, sun.target);
  }

  private setRay(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  private pickCell(clientX: number, clientY: number): { x: number; z: number; y: number } | null {
    this.setRay(clientX, clientY);
    const hits = this.raycaster.intersectObjects(this.pickTargets, false);
    if (hits.length === 0) return null;
    const p = hits[0].point;
    const x = Math.round(p.x);
    const z = Math.round(p.z);
    if (!this.sampler.cellInBounds(x, z)) return null;
    return { x, z, y: p.y };
  }

  private setPlacementReason(reason: PlaceRejectReason | null): void {
    if (reason === this.lastReason) return;
    this.lastReason = reason;
    this.callbacks.setPlacementReason(reason);
  }

  private hideGhost(): void {
    this.buildingRenderer.hideGhost();
    this.footprint.visible = false;
    this.setPlacementReason(null);
  }

  private updateGhost(): void {
    const type = this.callbacks.getSelectedBuilding();
    const pointer = this.ghostAt;
    const road = this.callbacks.getRoadTool();
    if (type === null || pointer === null || road || this.callbacks.getSelectedSquadId() !== null) {
      this.hideGhost();
      return;
    }
    const hit = this.pickCell(pointer.x, pointer.y);
    if (hit === null) {
      this.hideGhost();
      return;
    }
    const def = getBuildingDef(type);
    const rotation = this.callbacks.getPlacementRotation();
    const inset = Math.floor((def.size - 1) * 0.5);
    const x = hit.x - inset;
    const z = hit.z - inset;
    const reason = this.sim.canBuild(type, x, z, rotation);
    this.setPlacementReason(reason);
    const ok = reason === PlaceRejectReason.None;
    const seaLevel = this.sampler.seaLevel;
    const baseY = buildingBaseY(type, x, z, rotation, this.sampler, seaLevel);
    let boardwalk = 0;
    try {
      const plan = evaluateBuildingPlacement(
        this.sim.world, this.sim.objects, type, x, z, rotation
      ).plan;
      boardwalk = plan?.boardwalk?.length ?? 0;
    } catch {
      boardwalk = 0;
    }
    this.buildingRenderer.showGhost(type, x, z, rotation, baseY, ok, boardwalk);
    const offset = (def.size - 1) * 0.5;
    this.footprint.position.set(x + offset, baseY + 0.06, z + offset);
    this.footprint.scale.set(Math.max(0.5, def.size - 0.08), 1, Math.max(0.5, def.size - 0.08));
    this.footprintMaterial.color.setHex(ok ? 0x22c55e : 0xff2f2f);
    this.footprint.visible = true;
  }

  private captureGamePointer(pointerId: number): void {
    try {
      this.renderer.domElement.setPointerCapture(pointerId);
      this.gameCapturedPointers.add(pointerId);
    } catch {
      // Pointer capture is a convenience; the canvas listeners still handle in-page releases.
    }
  }

  private releaseGamePointer(pointerId: number): void {
    if (!this.gameCapturedPointers.delete(pointerId)) return;
    const canvas = this.renderer.domElement;
    try {
      if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    } catch {
      // The pointer may already be gone; nothing left to release.
    }
  }

  private releaseAllGamePointers(): void {
    for (const pointerId of this.gameCapturedPointers) {
      try {
        if (this.renderer.domElement.hasPointerCapture(pointerId)) {
          this.renderer.domElement.releasePointerCapture(pointerId);
        }
      } catch {
        // The pointer may already be gone; nothing left to release.
      }
    }
    this.gameCapturedPointers.clear();
  }

  private onCameraDragStart = (pointerId: number, button: number): void => {
    // The camera controller owns this capture from here; never release it as a game press.
    this.gameCapturedPointers.delete(pointerId);
    const press = this.clickPress;
    if (press !== null && press.pointerId === pointerId && press.button === button) {
      this.clickPress = null;
    }
    const stroke = this.roadStroke;
    if (stroke !== null && stroke.pointerId === pointerId) {
      this.roadStroke = null;
      this.roadRenderer.setPreview(null, this.sim.world.width, this.sampler);
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (!isTrustedMousePointer(e)) return;
    if (this.clickPress !== null || this.roadStroke !== null) return;
    this.ghostAt = { x: e.clientX, y: e.clientY };
    if (this.callbacks.getRoadTool()) {
      if (e.button === 2) {
        this.clickPress = {
          pointerId: e.pointerId, button: e.button, x: e.clientX, y: e.clientY
        };
        this.captureGamePointer(e.pointerId);
        e.preventDefault();
        return;
      }
      if (e.button !== 0) return;
      const cell = this.pickCell(e.clientX, e.clientY);
      if (cell === null) return;
      e.preventDefault();
      this.captureGamePointer(e.pointerId);
      this.roadStroke = {
        pointerId: e.pointerId, startX: cell.x, startZ: cell.z, endX: cell.x, endZ: cell.z
      };
      this.roadRenderer.setPreview(null, this.sim.world.width, this.sampler);
      return;
    }
    if (e.button === 0 || e.button === 1 || e.button === 2) {
      this.clickPress = { pointerId: e.pointerId, button: e.button, x: e.clientX, y: e.clientY };
      this.captureGamePointer(e.pointerId);
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!isTrustedMousePointer(e)) return;
    this.ghostAt = { x: e.clientX, y: e.clientY };
    const press = this.clickPress;
    if (
      press !== null && press.pointerId === e.pointerId &&
      Math.hypot(e.clientX - press.x, e.clientY - press.y) > POINTER_CLICK_SLOP_PX
    ) {
      this.clickPress = null;
    }
    const stroke = this.roadStroke;
    if (stroke === null || stroke.pointerId !== e.pointerId) return;
    const cell = this.pickCell(e.clientX, e.clientY);
    if (cell === null || (cell.x === stroke.endX && cell.z === stroke.endZ)) return;
    stroke.endX = cell.x;
    stroke.endZ = cell.z;
    const plan = this.sim.planRoad(stroke.startX, stroke.startZ, stroke.endX, stroke.endZ);
    this.roadRenderer.setPreview(plan, this.sim.world.width, this.sampler);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!isTrustedMousePointer(e)) return;
    this.releaseGamePointer(e.pointerId);
    if (this.roadStroke !== null) {
      if (this.roadStroke.pointerId !== e.pointerId) return;
      const stroke = this.roadStroke;
      this.roadStroke = null;
      this.roadRenderer.setPreview(null, this.sim.world.width, this.sampler);
      if (stroke.startX !== stroke.endX || stroke.startZ !== stroke.endZ) {
        this.sim.executeCommand({
          type: "BUILD_ROAD",
          fromX: stroke.startX, fromZ: stroke.startZ,
          toX: stroke.endX, toZ: stroke.endZ
        });
      }
      return;
    }
    const press = this.clickPress;
    this.clickPress = null;
    if (
      press === null || press.pointerId !== e.pointerId || press.button !== e.button ||
      Math.hypot(e.clientX - press.x, e.clientY - press.y) > POINTER_CLICK_SLOP_PX
    ) return;
    if (this.callbacks.getRoadTool()) {
      if (press.button !== 2) return;
      const cell = this.pickCell(e.clientX, e.clientY);
      if (cell === null) return;
      const roadId = this.roadRenderer.roadIdAtCell(this.sim.world.flatIndex(cell.x, cell.z));
      if (roadId !== null) this.sim.executeCommand({ type: "REMOVE_ROAD", roadId });
      return;
    }
    this.handleClick(e);
  };

  private onPointerCancel = (e: PointerEvent): void => {
    if (!e.isTrusted) return;
    this.releaseGamePointer(e.pointerId);
    if (this.clickPress !== null && this.clickPress.pointerId === e.pointerId) {
      this.clickPress = null;
    }
    if (this.roadStroke !== null && this.roadStroke.pointerId === e.pointerId) {
      this.roadStroke = null;
      this.roadRenderer.setPreview(null, this.sim.world.width, this.sampler);
    }
  };

  private onPointerLeave = (): void => {
    this.ghostAt = null;
  };

  private handleClick(e: PointerEvent): void {
    const selectedSquad = this.callbacks.getSelectedSquadId();
    if (selectedSquad !== null) {
      if (e.button !== 0) return;
      this.setRay(e.clientX, e.clientY);
      const pickedSquad = this.squadRenderer.pick(this.raycaster);
      if (pickedSquad !== null) {
        this.callbacks.selectSquad(pickedSquad);
        return;
      }
      const cell = this.pickCell(e.clientX, e.clientY);
      if (cell !== null) {
        this.sim.executeCommand({ type: "MOVE_SQUAD", squadId: selectedSquad, x: cell.x, z: cell.z });
      }
      return;
    }

    const building = this.callbacks.getSelectedBuilding();
    if (building !== null) {
      if (e.button === 2) {
        this.callbacks.cancelBuilding();
        this.hideGhost();
        return;
      }
      if (e.button !== 0) return;
      const cell = this.pickCell(e.clientX, e.clientY);
      if (cell === null) return;
      const def = getBuildingDef(building);
      const inset = Math.floor((def.size - 1) * 0.5);
      this.sim.executeCommand({
        type: "BUILD", building,
        x: cell.x - inset, z: cell.z - inset,
        rotation: this.callbacks.getPlacementRotation()
      });
      this.ghostAt = null;
      this.hideGhost();
      return;
    }

    if (e.button === 0) {
      this.setRay(e.clientX, e.clientY);
      const pickedSquad = this.squadRenderer.pick(this.raycaster);
      if (pickedSquad !== null) this.callbacks.selectSquad(pickedSquad);
    }
  }

  private onContextMenu = (e: Event): void => e.preventDefault();

  public getSimulationTimeScale(): number {
    if (this.sim.squadManager.count === 0) return 1;
    return this.spaceHeld ? TACTICAL_TIME_SCALE : 1;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (isTypingTarget(e.target)) return;
    if (e.code === "Space") {
      if (this.sim.squadManager.count > 0) e.preventDefault();
      this.spaceHeld = true;
      return;
    }
    if (e.repeat) return;
    if (e.code === "KeyR" && this.callbacks.getSelectedBuilding() !== null) {
      e.preventDefault();
      this.callbacks.rotatePlacement(e.shiftKey ? -1 : 1);
      return;
    }
    if (e.code === "Escape") {
      if (this.callbacks.getSelectedBuilding() !== null) this.callbacks.cancelBuilding();
      else if (this.callbacks.getSelectedSquadId() !== null) this.callbacks.selectSquad(null);
      return;
    }
    if (e.code === "Digit1" || e.code === "Digit2") {
      const squad = this.sim.squadManager.getAll()[e.code === "Digit1" ? 0 : 1];
      if (squad !== undefined) this.callbacks.selectSquad(squad.id);
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === "Space") this.spaceHeld = false;
  };

  private onWindowBlur = (): void => {
    this.spaceHeld = false;
    this.clickPress = null;
    this.roadStroke = null;
    this.releaseAllGamePointers();
    this.roadRenderer.setPreview(null, this.sim.world.width, this.sampler);
  };

  private onVisibilityChange = (): void => {
    if (document.visibilityState === "hidden") this.onWindowBlur();
  };

  public syncAndRender(): void {
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    const events = this.sim.drainEvents();
    this.roadRenderer.handleEvents(events, this.sim.roads, this.sim);
    this.roadRenderer.sync(this.sim, this.sampler);

    const timeTicks = this.sim.tick + this.sim.tickProgress;
    const buildings = this.sim.buildings.getAll();
    const structureChanged = this.buildingRenderer.sync(
      buildings, this.sampler, this.sampler.seaLevel, timeTicks, now
    );
    if (this.sim.townHall !== null) {
      const hall = this.sim.townHall;
      const baseY = buildingBaseY(
        hall.type, hall.x, hall.z, hall.rotation, this.sampler, this.sampler.seaLevel
      );
      this.townHallRenderer.sync(hall, baseY, now);
    } else {
      this.townHallRenderer.sync(null, 0, now);
    }
    this.falconetRenderer.sync(
      buildings, this.sim.enemyManager.getAll(), this.sim.artillery.getPendingShots(),
      events, timeTicks
    );
    this.naturalRenderer.sync(this.sim.objects, this.sampler);
    this.fieldRenderer.sync(buildings, this.sampler, this.sim.world);
    this.cameraController.update(dt);
    this.updateGhost();
    this.carrierRenderer.sync(
      this.sim.logistics.carriers, this.sim.tickProgress, timeTicks,
      (x, z) => this.sampler.groundAt(x, z)
    );
    this.squadRenderer.sync(
      this.sim.squadManager.getAll(), this.callbacks.getSelectedSquadId(),
      this.sim.combatTick, this.sim.combatTickProgress, null,
      (x, z) => this.sampler.groundAt(x, z)
    );
    this.enemyRenderer.sync(
      this.sim.enemyManager.getAll(), this.sim.combatTick, this.sim.combatTickProgress,
      (x, z) => this.sampler.groundAt(x, z)
    );
    this.cannonWarningRenderer.sync(
      this.sim.artillery.getPendingShots(), (x, z) => this.sampler.groundAt(x, z)
    );
    if (structureChanged) {
      // Static shadow casters (buildings, foundations) changed.
    }
    this.renderer.render(this.scene, this.camera);
  }

  public getSurfaceHeightAt(wx: number, wz: number): number {
    return this.sampler.groundAt(wx, wz);
  }

  private onResize = (): void => {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    if (w === this.viewportWidth && h === this.viewportHeight) return;
    this.viewportWidth = w;
    this.viewportHeight = h;
    this.spaceHeld = false;
    this.clickPress = null;
    this.roadStroke = null;
    this.releaseAllGamePointers();
    this.roadRenderer.setPreview(null, this.sim.world.width, this.sampler);
    this.renderer.setSize(w, h);
    this.cameraController.setViewport(w / h);
  };

  public dispose(): void {
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onWindowBlur);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.resizeObserver.disconnect();
    this.releaseAllGamePointers();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.onPointerDown);
    canvas.removeEventListener("pointerup", this.onPointerUp);
    canvas.removeEventListener("pointercancel", this.onPointerCancel);
    canvas.removeEventListener("pointermove", this.onPointerMove);
    canvas.removeEventListener("pointerleave", this.onPointerLeave);
    canvas.removeEventListener("contextmenu", this.onContextMenu);
    this.cameraController.dispose();
    this.terrain.dispose();
    this.rockTerrain.dispose();
    this.buildingRenderer.dispose();
    this.naturalRenderer.dispose();
    this.fieldRenderer.dispose();
    this.roadRenderer.dispose();
    this.carrierRenderer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.scene.clear();
  }
}

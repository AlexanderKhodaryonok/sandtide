import {
  Building, BuildingAccessLayout, BuildingRotation, BuildingType, computeBuildingAccess,
  getBuildingDef
} from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { buildingYaw } from "../utils/buildingRotation";
import { PopIn } from "./buildings/BuildingParts";
import { BuildingModel, isBuildingWorking, isDoorAnimatedModel } from "./buildings/BuildingModel";
import { createBakeryModel } from "./buildings/BakeryModel";
import { createCaneFarmModel } from "./buildings/CaneFarmModel";
import { createCoalMineModel } from "./buildings/CoalMineModel";
import { createDistilleryModel } from "./buildings/DistilleryModel";
import { createFishermanHutModel } from "./buildings/FishermanHutModel";
import { createForesterHutModel } from "./buildings/ForesterHutModel";
import { createIronMineModel } from "./buildings/IronMineModel";
import { createMintModel } from "./buildings/MintModel";
import { createPigFarmModel } from "./buildings/PigFarmModel";
import { createPowderMillModel } from "./buildings/PowderMillModel";
import { createQuarryModel } from "./buildings/QuarryModel";
import { createSawmillModel } from "./buildings/SawmillModel";
import { createSmelteryModel } from "./buildings/SmelteryModel";
import { createSmokehouseModel } from "./buildings/SmokehouseModel";
import { createTavernModel } from "./buildings/TavernModel";
import { TradingPierModel, createTradingPierModel } from "./buildings/TradingPierModel";
import { createWarehouseModel } from "./buildings/WarehouseModel";
import { createWheatFarmModel } from "./buildings/WheatFarmModel";
import { createWindmillModel } from "./buildings/WindmillModel";
import { createWoodcutterHutModel } from "./buildings/WoodcutterHutModel";

/** Procedural model factories for the buildings this renderer draws. */
const MODEL_FACTORIES: Partial<Record<BuildingType, () => BuildingModel>> = {
  [BuildingType.Warehouse]: createWarehouseModel,
  [BuildingType.ForesterHut]: createForesterHutModel,
  [BuildingType.WoodcutterHut]: createWoodcutterHutModel,
  [BuildingType.Sawmill]: createSawmillModel,
  [BuildingType.FishermanHut]: createFishermanHutModel,
  [BuildingType.CaneFarm]: createCaneFarmModel,
  [BuildingType.WheatFarm]: createWheatFarmModel,
  [BuildingType.Windmill]: createWindmillModel,
  [BuildingType.Bakery]: createBakeryModel,
  [BuildingType.PigFarm]: createPigFarmModel,
  [BuildingType.Smokehouse]: createSmokehouseModel,
  [BuildingType.Distillery]: createDistilleryModel,
  [BuildingType.Quarry]: createQuarryModel,
  [BuildingType.CoalMine]: createCoalMineModel,
  [BuildingType.IronMine]: createIronMineModel,
  [BuildingType.Smeltery]: createSmelteryModel,
  [BuildingType.PowderMill]: createPowderMillModel,
  [BuildingType.Mint]: createMintModel,
  [BuildingType.Tavern]: createTavernModel,
  [BuildingType.TradingPier]: createTradingPierModel
};

/** Bounding-box heights of the buildings drawn by their own renderers, for their ghost only. */
const GHOST_BOX_HEIGHTS: Partial<Record<BuildingType, number>> = {
  [BuildingType.TownHall]: 1.5,
  [BuildingType.FalconetTurret]: 3.2
};

const GHOST_OPACITY = 0.55;
const GHOST_RENDER_ORDER = 10; // after the water, which is transparent as well
const GHOST_OK = 0x22c55e;
const GHOST_BLOCKED = 0xff2f2f;
const GHOST_ACCESS_CLEAR = 0x22d3ee;
const ARROW_WIDTH = 0.14;
const ARROW_HEAD_WIDTH = 0.46;
const ARROW_HEAD_LENGTH = 0.34;
const ARROW_TIP_EXTENSION = 0.18;
const DECI_PER_CELL = 10;
const BODY_INSET = 0.06;

interface ModelView {
  readonly model: BuildingModel;
  readonly popIn: PopIn;
}

/**
 * Draws the island's workshops and warehouse with their own procedural models
 * (sawmill, distillery, quarry, warehouse) and shows the placement ghost: the
 * building's silhouette tinted green where it can go, red where it cannot.
 * The Town Hall and the Falconet have their own renderers.
 */
export class BuildingRenderer {
  private readonly group = new THREE.Group();
  private readonly models = new Map<number, ModelView>();
  private readonly ghostRoot = new THREE.Group();
  private readonly ghostMaterial: THREE.MeshBasicMaterial;
  private readonly ghostTemplates = new Map<string, THREE.Group>();
  private ghostKey: string | null = null;
  private readonly ghostAccess = new THREE.Group();
  private readonly ghostAccessMaterial: THREE.MeshBasicMaterial;
  private readonly accessShaft: THREE.Mesh;
  private readonly accessHead: THREE.Mesh;

  public constructor(scene: THREE.Scene) {
    scene.add(this.group);
    // Unlit, so green and red stay green and red; drawn over whatever hides its spot
    // (water, a building), so the player always sees the verdict.
    this.ghostMaterial = new THREE.MeshBasicMaterial({
      transparent: true, opacity: GHOST_OPACITY, depthWrite: false, depthTest: false
    });
    this.ghostRoot.visible = false;
    scene.add(this.ghostRoot);

    // Ground arrow from door to lantern, coloured by walkability independently of the ghost.
    this.ghostAccessMaterial = new THREE.MeshBasicMaterial({
      transparent: true, opacity: 0.9, depthWrite: false, depthTest: false,
      side: THREE.DoubleSide, toneMapped: false
    });
    const shaftGeometry = new THREE.BoxGeometry(ARROW_WIDTH, 0.02, 1);
    shaftGeometry.translate(0, 0, 0.5);
    this.accessShaft = new THREE.Mesh(shaftGeometry, this.ghostAccessMaterial);
    const headShape = new THREE.Shape();
    headShape.moveTo(-ARROW_HEAD_WIDTH * 0.5, 0);
    headShape.lineTo(ARROW_HEAD_WIDTH * 0.5, 0);
    headShape.lineTo(0, ARROW_HEAD_LENGTH);
    headShape.closePath();
    const headGeometry = new THREE.ShapeGeometry(headShape);
    headGeometry.rotateX(Math.PI / 2);
    this.accessHead = new THREE.Mesh(headGeometry, this.ghostAccessMaterial);
    this.accessShaft.renderOrder = GHOST_RENDER_ORDER + 1;
    this.accessHead.renderOrder = GHOST_RENDER_ORDER + 1;
    this.ghostAccess.add(this.accessShaft, this.accessHead);
    this.ghostAccess.visible = false;
    scene.add(this.ghostAccess);
  }

  /**
   * Puts a model on every new building, updates its stock indicators and runs animations.
   * Returns true when a model was added, finished popping in, or otherwise changed the
   * static shadow map.
   */
  public sync(
    buildings: readonly Building[], timeTicks: number, nowMs = performance.now()
  ): boolean {
    let structureChanged = false;
    for (const building of buildings) {
      const factory = MODEL_FACTORIES[building.type];
      if (factory === undefined) continue; // drawn by TownHallRenderer / FalconetRenderer
      let view = this.models.get(building.id);
      if (view === undefined) {
        const model = factory();
        this.placeModel(model.root, building);
        const popIn = new PopIn(model.root);
        this.group.add(model.root);
        view = { model, popIn };
        this.models.set(building.id, view);
        popIn.start(nowMs);
        structureChanged = true;
      }
      view.model.sync(building);
      view.model.animate(timeTicks, isBuildingWorking(building));
      if (view.popIn.update(nowMs)) structureChanged = true;
    }
    return structureChanged;
  }

  /** Drives a worker hut's door so it opens before the worker exits and closes behind him. */
  public setDoorOpen(buildingId: number, open: boolean): void {
    const view = this.models.get(buildingId);
    if (view !== undefined && isDoorAnimatedModel(view.model)) {
      view.model.setDoorOpen(open);
    }
  }


  /**
   * Shows where the building would go: green when it can be built there, red when it cannot.
   * The entrance arrow turns with the footprint and turns red when its access is blocked.
   */
  public showGhost(
    type: BuildingType, x: number, y: number, z: number, rotation: BuildingRotation,
    ok: boolean, accessClear: boolean, accessLayout?: BuildingAccessLayout,
    boardwalkCells = 0
  ): void {
    const def = getBuildingDef(type);
    const variant = type === BuildingType.TradingPier ? boardwalkCells : 0;
    const key = `${type}:${variant}`;
    const template = this.ghostTemplate(type, variant);
    if (this.ghostKey !== key) {
      this.ghostRoot.clear();
      this.ghostRoot.add(template);
      this.ghostKey = key;
    }
    const offset = (def.size - 1) * 0.5;
    this.ghostRoot.position.set(x + offset, y - 0.5, z + offset);
    this.ghostRoot.rotation.y = buildingYaw(rotation);
    this.ghostMaterial.color.setHex(ok ? GHOST_OK : GHOST_BLOCKED);
    this.ghostRoot.visible = true;

    const layout = accessLayout ?? computeBuildingAccess(def, x, z, rotation);
    const doorX = layout.door.x / DECI_PER_CELL;
    const doorZ = layout.door.z / DECI_PER_CELL;
    const dx = layout.lantern.x / DECI_PER_CELL - doorX;
    const dz = layout.lantern.z / DECI_PER_CELL - doorZ;
    const length = Math.hypot(dx, dz) + ARROW_TIP_EXTENSION;
    const shaftLength = Math.max(0.05, length - ARROW_HEAD_LENGTH + 0.02);
    this.ghostAccess.position.set(doorX, y - 0.5 + 0.035, doorZ);
    this.ghostAccess.rotation.y = Math.atan2(dx, dz);
    this.accessShaft.scale.z = shaftLength;
    this.accessHead.position.z = length - ARROW_HEAD_LENGTH;
    this.ghostAccessMaterial.color.setHex(accessClear ? GHOST_ACCESS_CLEAR : GHOST_BLOCKED);
    this.ghostAccess.visible = true;
  }

  public hideGhost(): void {
    this.ghostRoot.visible = false;
    this.ghostAccess.visible = false;
  }

  private placeModel(root: THREE.Group, building: Building): void {
    const offset = (building.def.size - 1) * 0.5;
    root.position.set(building.x + offset, building.y - 0.5, building.z + offset);
    root.rotation.y = buildingYaw(building.rotation);
  }

  /** A silhouette of the type in the unlit ghost material; built once per type/variant and cached. */
  private ghostTemplate(type: BuildingType, boardwalkCells: number): THREE.Group {
    const key = `${type}:${boardwalkCells}`;
    let template = this.ghostTemplates.get(key);
    if (template !== undefined) return template;
    template = new THREE.Group();
    const factory = MODEL_FACTORIES[type];
    if (factory !== undefined) {
      const model = factory();
      if (boardwalkCells > 0 && model instanceof TradingPierModel) {
        model.setBoardwalkCells(boardwalkCells);
      }
      template.add(model.root);
    } else {
      const size = getBuildingDef(type).size;
      const height = GHOST_BOX_HEIGHTS[type] ?? 1.3;
      const side = size - 2 * BODY_INSET;
      const box = new THREE.Mesh(
        new RoundedBoxGeometry(side, height, side, 3, 0.12), this.ghostMaterial
      );
      box.position.y = height * 0.5;
      template.add(box);
    }
    template.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.material = this.ghostMaterial;
        object.castShadow = false;
        object.receiveShadow = false;
        object.renderOrder = GHOST_RENDER_ORDER;
      }
    });
    this.ghostTemplates.set(key, template);
    return template;
  }
}

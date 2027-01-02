import {
  Building, BuildingRotation, BuildingType, getBuildingDef
} from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { buildingYaw } from "../utils/buildingRotation";
import { WorldSampler } from "./world/WorldSampler";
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

const GHOST_BOX_HEIGHTS: Partial<Record<BuildingType, number>> = {
  [BuildingType.TownHall]: 1.5,
  [BuildingType.FalconetTurret]: 3.2
};

const GHOST_OPACITY = 0.55;
const GHOST_RENDER_ORDER = 10;
const GHOST_OK = 0x22c55e;
const GHOST_BLOCKED = 0xff2f2f;
const BODY_INSET = 0.06;
const FOUNDATION_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x74695c, roughness: 0.95 });

/** Visual base height of a whole building on the rendered heightmap. */
export function buildingBaseY(
  type: BuildingType, x: number, z: number, rotation: BuildingRotation,
  sampler: WorldSampler, seaLevel: number
): number {
  const def = getBuildingDef(type);
  void rotation;
  if (def.waterFootprint) {
    return seaLevel + (type === BuildingType.TradingPier ? 0.14 : 0);
  }
  return sampler.maxGroundInCells(x, z, def.size, def.size) + 0.025;
}

interface ModelView {
  readonly model: BuildingModel;
  readonly popIn: PopIn;
}

/**
 * Draws the placed building models on the heightmap with a foundation skirt, and
 * shows the placement silhouette colored by the core placement verdict.
 */
export class BuildingRenderer {
  private readonly group = new THREE.Group();
  private readonly models = new Map<number, ModelView>();
  private readonly ghostRoot = new THREE.Group();
  private readonly ghostMaterial: THREE.MeshBasicMaterial;
  private readonly ghostTemplates = new Map<string, THREE.Group>();
  private ghostKey: string | null = null;
  private readonly foundationGeometryCache = new Map<string, THREE.BufferGeometry>();

  public constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.ghostMaterial = new THREE.MeshBasicMaterial({
      transparent: true, opacity: GHOST_OPACITY, depthWrite: false, depthTest: false
    });
    this.ghostRoot.visible = false;
    scene.add(this.ghostRoot);
  }

  public sync(
    buildings: readonly Building[], sampler: WorldSampler, seaLevel: number,
    timeTicks: number, nowMs = performance.now()
  ): boolean {
    let structureChanged = false;
    const active = new Set<number>();
    for (let i = 0; i < buildings.length; i++) {
      const building = buildings[i];
      active.add(building.id);
      const factory = MODEL_FACTORIES[building.type];
      if (factory === undefined) continue;
      let view = this.models.get(building.id);
      if (view === undefined) {
        const model = factory();
        const root = model.root;
        const baseY = buildingBaseY(
          building.type, building.x, building.z, building.rotation, sampler, seaLevel
        );
        const offset = (building.def.size - 1) * 0.5;
        root.position.set(building.x + offset, baseY, building.z + offset);
        root.rotation.y = buildingYaw(building.rotation);
        if (!building.def.waterFootprint) {
          const minY = sampler.minGroundInCells(
            building.x, building.z, building.def.size, building.def.size
          );
          root.add(this.createFoundation(
            building.def.size, Math.max(0.35, baseY - minY + 0.55)
          ));
        }
        const popIn = new PopIn(root);
        this.group.add(root);
        view = { model, popIn };
        this.models.set(building.id, view);
        popIn.start(nowMs);
        structureChanged = true;
      }
      view.model.sync(building);
      view.model.animate(timeTicks, isBuildingWorking(building));
      if (view.popIn.update(nowMs)) structureChanged = true;
    }
    for (const [id, view] of this.models) {
      if (active.has(id)) continue;
      this.group.remove(view.model.root);
      this.models.delete(id);
      structureChanged = true;
    }
    return structureChanged;
  }

  private createFoundation(size: number, depth: number): THREE.Mesh {
    const width = Math.max(0.4, size - 0.16);
    const key = `${width.toFixed(2)}:${depth.toFixed(2)}`;
    let geometry = this.foundationGeometryCache.get(key);
    if (geometry === undefined) {
      geometry = new RoundedBoxGeometry(width, depth, width, 2, 0.06);
      geometry.translate(0, -depth * 0.5, 0);
      this.foundationGeometryCache.set(key, geometry);
    }
    const mesh = new THREE.Mesh(geometry, FOUNDATION_MATERIAL);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  public setDoorOpen(buildingId: number, open: boolean): void {
    const view = this.models.get(buildingId);
    if (view !== undefined && isDoorAnimatedModel(view.model)) {
      view.model.setDoorOpen(open);
    }
  }

  public showGhost(
    type: BuildingType, x: number, z: number, rotation: BuildingRotation,
    baseY: number, ok: boolean, boardwalkCells = 0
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
    this.ghostRoot.position.set(x + offset, baseY, z + offset);
    this.ghostRoot.rotation.y = buildingYaw(rotation);
    this.ghostMaterial.color.setHex(ok ? GHOST_OK : GHOST_BLOCKED);
    this.ghostRoot.visible = true;
  }

  public hideGhost(): void {
    this.ghostRoot.visible = false;
  }

  public dispose(): void {
    for (const view of this.models.values()) this.group.remove(view.model.root);
    this.models.clear();
    this.group.removeFromParent();
    this.ghostRoot.removeFromParent();
    for (const geometry of this.foundationGeometryCache.values()) geometry.dispose();
    this.foundationGeometryCache.clear();
    this.ghostMaterial.dispose();
    FOUNDATION_MATERIAL.dispose();
  }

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

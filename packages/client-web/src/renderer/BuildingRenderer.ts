import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel, isBuildingWorking } from "./buildings/BuildingModel";
import { createDistilleryModel } from "./buildings/DistilleryModel";
import { createQuarryModel } from "./buildings/QuarryModel";
import { createSawmillModel } from "./buildings/SawmillModel";
import { createWarehouseModel } from "./buildings/WarehouseModel";

/** Procedural model factories for the buildings this renderer draws. */
const MODEL_FACTORIES: Partial<Record<BuildingType, () => BuildingModel>> = {
  [BuildingType.Warehouse]: createWarehouseModel,
  [BuildingType.Sawmill]: createSawmillModel,
  [BuildingType.Distillery]: createDistilleryModel,
  [BuildingType.Quarry]: createQuarryModel
};

/** Bounding-box heights of the buildings drawn by their own renderers, for their ghost only. */
const GHOST_BOX_HEIGHTS: Partial<Record<BuildingType, number>> = {
  [BuildingType.TownHall]: 1.5,
  [BuildingType.FalconetTurret]: 2.6
};

const GHOST_OPACITY = 0.55;
const GHOST_RENDER_ORDER = 10; // after the water, which is transparent as well
const GHOST_OK = 0x22c55e;
const GHOST_BLOCKED = 0xff2f2f;
const BODY_INSET = 0.06;

/**
 * Draws the island's workshops and warehouse with their own procedural models
 * (sawmill, distillery, quarry, warehouse) and shows the placement ghost: the
 * building's silhouette tinted green where it can go, red where it cannot.
 * The Town Hall and the Falconet have their own renderers.
 */
export class BuildingRenderer {
  private readonly group = new THREE.Group();
  private readonly models = new Map<number, BuildingModel>();
  private readonly ghostRoot = new THREE.Group();
  private readonly ghostMaterial: THREE.MeshBasicMaterial;
  private readonly ghostTemplates = new Map<BuildingType, THREE.Group>();
  private ghostType: BuildingType | null = null;

  public constructor(scene: THREE.Scene) {
    scene.add(this.group);
    // Unlit, so green and red stay green and red; drawn over whatever hides its spot
    // (water, a building), so the player always sees the verdict.
    this.ghostMaterial = new THREE.MeshBasicMaterial({
      transparent: true, opacity: GHOST_OPACITY, depthWrite: false, depthTest: false
    });
    this.ghostRoot.visible = false;
    scene.add(this.ghostRoot);
  }

  /**
   * Puts a model on every new building, updates its stock indicators and runs animations.
   * Returns true when a new model was added and the cached shadow map needs an update.
   */
  public sync(buildings: readonly Building[], timeTicks: number): boolean {
    let structureChanged = false;
    for (const building of buildings) {
      const factory = MODEL_FACTORIES[building.type];
      if (factory === undefined) continue; // drawn by TownHallRenderer / FalconetRenderer
      let model = this.models.get(building.id);
      if (model === undefined) {
        model = factory();
        this.placeModel(model.root, building);
        this.group.add(model.root);
        this.models.set(building.id, model);
        structureChanged = true;
      }
      model.sync(building);
      model.animate(timeTicks, isBuildingWorking(building));
    }
    return structureChanged;
  }

  /** Shows where the building would go: green when it can be built there, red when it cannot. */
  public showGhost(type: BuildingType, x: number, y: number, z: number, ok: boolean): void {
    const template = this.ghostTemplate(type);
    if (this.ghostType !== type) {
      this.ghostRoot.clear();
      this.ghostRoot.add(template);
      this.ghostType = type;
    }
    const size = getBuildingDef(type).size;
    const offset = (size - 1) * 0.5;
    this.ghostRoot.position.set(x + offset, y - 0.5, z + offset);
    this.ghostMaterial.color.setHex(ok ? GHOST_OK : GHOST_BLOCKED);
    this.ghostRoot.visible = true;
  }

  public hideGhost(): void {
    this.ghostRoot.visible = false;
  }

  private placeModel(root: THREE.Group, building: Building): void {
    const offset = (building.def.size - 1) * 0.5;
    root.position.set(building.x + offset, building.y - 0.5, building.z + offset);
  }

  /** A silhouette of the type in the unlit ghost material; built once per type and cached. */
  private ghostTemplate(type: BuildingType): THREE.Group {
    let template = this.ghostTemplates.get(type);
    if (template !== undefined) return template;
    template = new THREE.Group();
    const factory = MODEL_FACTORIES[type];
    if (factory !== undefined) {
      const model = factory();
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
    this.ghostTemplates.set(type, template);
    return template;
  }
}

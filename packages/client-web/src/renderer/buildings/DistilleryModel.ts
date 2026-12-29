import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  COPPER,
  COPPER_DARK,
  EMBER,
  IRON,
  SMOKE,
  STONE,
  STONE_DARK,
  WOOD_DARK,
  disableShadows,
  enableShadows,
  makeBarrel,
  part,
  standardMaterial
} from "./BuildingParts";
import { CanePile } from "./ResourceProps";

const INPUT_MAX = getBuildingDef(BuildingType.Distillery).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.Distillery).outputBufferMax;
const BASE_HEIGHT = 0.12;
const STILL_X = -0.45;
const STILL_Z = -0.3;
const POT_TOP_Y = 0.57 + 0.62;
const NECK_TOP_Y = 1.42;
const CONDENSER_X = STILL_X + 0.44;
const CHIMNEY_X = -0.7;
const CHIMNEY_Z = -0.54;
const CHIMNEY_TOP = 1.36;
const PUFFS = 3;

const PURPLE = standardMaterial(0x7e22ce, 0.72);
const PURPLE_DARK = standardMaterial(0x581c87, 0.78);

const BASE_GEO = new RoundedBoxGeometry(1.9, BASE_HEIGHT, 1.9, 3, 0.05);
const FURNACE_GEO = new RoundedBoxGeometry(0.64, 0.45, 0.64, 2, 0.06);
const STILL_GEO = new THREE.LatheGeometry(
  [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(0.29, 0),
    new THREE.Vector2(0.32, 0.09),
    new THREE.Vector2(0.33, 0.22),
    new THREE.Vector2(0.29, 0.35),
    new THREE.Vector2(0.2, 0.46),
    new THREE.Vector2(0.125, 0.54),
    new THREE.Vector2(0.105, 0.62),
    new THREE.Vector2(0.001, 0.62)
  ],
  16
);
const NECK_GEO = new THREE.CylinderGeometry(0.07, 0.08, 0.23, 10);
const SWAN_GEO = new THREE.TorusGeometry(0.22, 0.055, 8, 18, Math.PI);
const PIPE_GEO = new THREE.CylinderGeometry(0.05, 0.05, 0.42, 10);
const TUB_STAND_GEO = new RoundedBoxGeometry(0.42, 0.43, 0.42, 2, 0.04);
const TUB_GEO = new THREE.CylinderGeometry(0.2, 0.17, 0.48, 14);
const TUB_HOOP_GEO = new THREE.TorusGeometry(0.19, 0.018, 6, 14);
const SPOUT_GEO = new THREE.CylinderGeometry(0.03, 0.03, 0.14, 8);
const DOOR_FRAME_GEO = new THREE.BoxGeometry(0.26, 0.22, 0.03);
const DOOR_GLOW_GEO = new THREE.BoxGeometry(0.16, 0.12, 0.035);
const CHIMNEY_GEO = new THREE.CylinderGeometry(0.055, 0.075, 0.86, 10);
const SMOKE_GEO = new THREE.SphereGeometry(0.075, 10, 8);

/**
 * The distillery: a glowing stone furnace carrying a copper pot still whose swan
 * neck arcs into a purple condenser tub, with a chimney puffing when a batch runs.
 * Bundles of sugar cane out front show the input buffer; rum barrels at the right
 * show the output buffer.
 */
class DistilleryModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly cane = new CanePile(INPUT_MAX);
  private readonly barrels: THREE.Group[] = [];
  private readonly puffs: THREE.Mesh[] = [];

  public constructor() {
    part(this.root, BASE_GEO, STONE, 0, BASE_HEIGHT * 0.5, 0);

    // Furnace with a glowing firebox door facing the camera.
    part(this.root, FURNACE_GEO, STONE_DARK, STILL_X, BASE_HEIGHT + 0.225, STILL_Z);
    part(this.root, DOOR_FRAME_GEO, IRON, STILL_X, 0.33, 0.035);
    part(this.root, DOOR_GLOW_GEO, EMBER, STILL_X, 0.32, 0.05);
    part(this.root, CHIMNEY_GEO, COPPER_DARK, CHIMNEY_X, 0.93, CHIMNEY_Z);

    // Copper pot still, its neck and swan pipe leading into the condenser tub.
    part(this.root, STILL_GEO, COPPER, STILL_X, 0.57, STILL_Z);
    part(this.root, NECK_GEO, COPPER, STILL_X, POT_TOP_Y + 0.115, STILL_Z);
    part(this.root, SWAN_GEO, COPPER, STILL_X + 0.22, NECK_TOP_Y, STILL_Z);
    part(this.root, PIPE_GEO, COPPER, CONDENSER_X, 1.22, STILL_Z);
    part(this.root, TUB_STAND_GEO, WOOD_DARK, CONDENSER_X, 0.335, STILL_Z);
    part(this.root, TUB_GEO, PURPLE, CONDENSER_X, 0.79, STILL_Z);
    part(this.root, TUB_HOOP_GEO, PURPLE_DARK, CONDENSER_X, 0.68, STILL_Z, Math.PI / 2);
    part(this.root, TUB_HOOP_GEO, PURPLE_DARK, CONDENSER_X, 0.9, STILL_Z, Math.PI / 2);
    part(this.root, SPOUT_GEO, COPPER_DARK, CONDENSER_X, 0.7, -0.07, Math.PI / 2);

    // Input buffer: sugar cane bundles at the front right.
    this.cane.root.position.set(0.58, BASE_HEIGHT, 0.6);
    this.root.add(this.cane.root);

    // Output buffer: six rum barrels in two columns at the right, revealed back to front.
    for (let i = 0; i < OUTPUT_MAX; i++) {
      const barrel = makeBarrel(true);
      const column = i % 2;
      const row = Math.floor(i / 2);
      barrel.position.set(0.43 + column * 0.33, BASE_HEIGHT, -0.76 + row * 0.35);
      barrel.visible = false;
      this.root.add(barrel);
      this.barrels.push(barrel);
    }

    enableShadows(this.root);
    // Stock indicators appear and disappear as buffers change; keep them out of shadows.
    disableShadows(this.cane.root);
    for (const barrel of this.barrels) disableShadows(barrel);

    // Smoke puffs are hidden until a batch is running; they never cast shadows.
    for (let i = 0; i < PUFFS; i++) {
      const puff = new THREE.Mesh(SMOKE_GEO, SMOKE);
      puff.visible = false;
      puff.castShadow = false;
      puff.receiveShadow = false;
      this.root.add(puff);
      this.puffs.push(puff);
    }
  }

  public sync(building: Building): void {
    const inputs = Math.round(building.getInputFill() * INPUT_MAX);
    this.cane.setCount(inputs);
    const outputs = Math.round(building.getOutputFill() * OUTPUT_MAX);
    for (let i = 0; i < this.barrels.length; i++) {
      this.barrels[i].visible = i < outputs;
    }
  }

  public animate(timeTicks: number, working: boolean): void {
    for (let i = 0; i < this.puffs.length; i++) {
      const puff = this.puffs[i];
      puff.visible = working;
      if (!working) continue;
      const phase = (timeTicks * 0.05 + i / PUFFS) % 1;
      puff.position.set(
        CHIMNEY_X - 0.02 + Math.sin(phase * 5 + i * 2.1) * 0.05,
        CHIMNEY_TOP + phase * 0.45,
        CHIMNEY_Z + Math.cos(phase * 4 + i) * 0.04
      );
      puff.scale.setScalar(0.5 + phase * 0.9);
    }
  }
}

export function createDistilleryModel(): BuildingModel {
  return new DistilleryModel();
}

import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  BARK,
  IRON,
  IRON_LIGHT,
  LOG_END,
  PlankStack,
  STEEL,
  WOOD,
  WOOD_DARK,
  WOOD_PALE,
  disableShadows,
  enableShadows,
  makeGableRoof,
  part,
  standardMaterial
} from "./BuildingParts";
import { LogPile } from "./ResourceProps";

const INPUT_MAX = getBuildingDef(BuildingType.Sawmill).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.Sawmill).outputBufferMax;
const TABLE_X = -0.45;
const TABLE_Z = 0.22;
const BLADE_Y = 0.88;
const BLADE_Z = 0.44;
const SPIN_PER_TICK = 0.7; // radians per 10 Hz tick while the saw is running

const ROOF_GREEN = standardMaterial(0x15803d, 0.78);
const ROOF_TRIM = standardMaterial(0x14532d, 0.82);
const GABLE_GREEN = standardMaterial(0x166534, 0.85, 0.05, true);

const YARD_GEO = new RoundedBoxGeometry(1.9, 0.1, 1.9, 3, 0.05);
const POST_GEO = new THREE.BoxGeometry(0.1, 0.95, 0.1);
const EAVE_BEAM_GEO = new THREE.BoxGeometry(1.14, 0.08, 0.08);
const TABLE_TOP_GEO = new RoundedBoxGeometry(0.64, 0.1, 0.66, 2, 0.03);
const TABLE_LEG_GEO = new THREE.BoxGeometry(0.075, 0.62, 0.075);
const BLADE_GEO = new THREE.CylinderGeometry(0.24, 0.24, 0.035, 20);
const TOOTH_GEO = new THREE.BoxGeometry(0.06, 0.045, 0.04);
const HUB_GEO = new THREE.CylinderGeometry(0.06, 0.06, 0.07, 12);
const GUARD_GEO = new THREE.TorusGeometry(0.29, 0.032, 6, 14, Math.PI);
const STUMP_GEO = new THREE.CylinderGeometry(0.16, 0.17, 0.24, 10);
const AXE_HANDLE_GEO = new THREE.BoxGeometry(0.045, 0.5, 0.045);
const AXE_HEAD_GEO = new THREE.BoxGeometry(0.16, 0.085, 0.05);

/**
 * The sawmill: an open timber shed with a green gable roof, a circular saw bench
 * protruding from under the roof, stacked logs on the right and a chopping stump with
 * an axe. The pile of planks out front grows with the output buffer; the blade spins
 * while the mill is working.
 */
class SawmillModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly blade = new THREE.Group();
  private readonly planks = new PlankStack(OUTPUT_MAX);
  private readonly logs = new LogPile(INPUT_MAX);
  private spin = 0;
  private lastTime: number | null = null;

  public constructor() {
    part(this.root, YARD_GEO, WOOD, 0, 0.05, 0);

    // Open shed on four posts under a green gable roof.
    for (const x of [-0.86, 0.14]) {
      for (const z of [-0.86, 0.04]) {
        part(this.root, POST_GEO, WOOD_DARK, x, 0.575, z);
      }
    }
    part(this.root, EAVE_BEAM_GEO, WOOD_DARK, -0.36, 0.99, -0.86);
    part(this.root, EAVE_BEAM_GEO, WOOD_DARK, -0.36, 0.99, 0.04);
    const roof = makeGableRoof(1.34, 1.18, 0.36, 0.075, ROOF_GREEN, GABLE_GREEN, ROOF_TRIM);
    roof.position.set(-0.36, 1.05, -0.42);
    this.root.add(roof);

    // Saw bench with the circular blade poking out past the roof eave.
    part(this.root, TABLE_TOP_GEO, WOOD_PALE, TABLE_X, 0.77, TABLE_Z);
    for (const dx of [-0.24, 0.24]) {
      for (const dz of [-0.25, 0.25]) {
        part(this.root, TABLE_LEG_GEO, WOOD_DARK, TABLE_X + dx, 0.41, TABLE_Z + dz);
      }
    }
    this.buildBlade();

    // Input buffer: logs waiting to be sawn at the back right.
    this.logs.root.position.set(0.68, 0.1, -0.48);
    this.logs.root.rotation.y = 0.12;
    this.root.add(this.logs.root);

    // Chopping stump with an axe at the front left.
    part(this.root, STUMP_GEO, [BARK, LOG_END, LOG_END], -0.68, 0.22, 0.72);
    const axe = new THREE.Group();
    axe.position.set(-0.68, 0.33, 0.72);
    axe.rotation.set(0, 0.35, -0.45);
    this.root.add(axe);
    part(axe, AXE_HANDLE_GEO, WOOD_PALE, 0, 0.23, 0);
    part(axe, AXE_HEAD_GEO, IRON_LIGHT, 0.06, 0.42, 0);

    // The output buffer: planks stacked at the front right.
    this.planks.root.position.set(0.62, 0.1, 0.56);
    this.root.add(this.planks.root);

    enableShadows(this.root);
    // The spinning blade and the stock indicators do not update the cached shadow map.
    disableShadows(this.blade);
    disableShadows(this.planks.root);
    disableShadows(this.logs.root);
  }

  private buildBlade(): void {
    // A vertical disc facing +Z, guarded by a green arch over its top half.
    this.blade.position.set(TABLE_X, BLADE_Y, BLADE_Z);
    this.root.add(this.blade);
    part(this.blade, BLADE_GEO, STEEL, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI * 2) / 12;
      part(
        this.blade, TOOTH_GEO, IRON_LIGHT,
        Math.cos(angle) * 0.25, Math.sin(angle) * 0.25, 0, 0, 0, angle
      );
    }
    part(this.blade, HUB_GEO, IRON, 0, 0, 0, Math.PI / 2);
    part(this.root, GUARD_GEO, ROOF_TRIM, TABLE_X, BLADE_Y, BLADE_Z);
  }

  public sync(building: Building): void {
    this.logs.setCount(building.getInputFill() * INPUT_MAX);
    this.planks.setCount(building.getOutputFill() * OUTPUT_MAX);
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) this.spin += elapsed * SPIN_PER_TICK;
    this.blade.rotation.z = -this.spin;
  }
}

export function createSawmillModel(): BuildingModel {
  return new SawmillModel();
}

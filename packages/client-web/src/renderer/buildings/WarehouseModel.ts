import {
  Building, BuildingType, RESOURCE_ORDER, ResourceType, getBuildingDef
} from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  BALL,
  IRON,
  WOOD,
  WOOD_DARK,
  enableShadows,
  makeBarrel,
  makeCrate,
  makeGableRoof,
  part,
  standardMaterial
} from "./BuildingParts";

const FREE_CAPACITY = getBuildingDef(BuildingType.Warehouse).outputBufferMax;
const DECK_Y = 0.18;
const EAVE_Y = 1.18;
const ROOF_Z = -0.27;
const ROOF_LENGTH = 2.02;
const ROOF_WIDTH = 1.5;
const ROOF_RISE = 0.4;
const ROOF_THICKNESS = 0.08;
const ROOF_ANGLE = Math.atan2(ROOF_RISE, ROOF_WIDTH * 0.5);
const GAUGE_GAP = 0.24;
const GAUGE_SPAN = 1.4;
const GAUGE_LENGTH = 0.58;
const GAUGE_WIDTH = 0.22;
const GAUGE_THICKNESS = 0.03;
const GAUGE_WALL = 0.04;
const GAUGE_FILL_WIDTH = 0.14;
const GAUGE_FILL_HEIGHT = 0.04;
const GAUGE_FILL_LENGTH = GAUGE_LENGTH - 2 * GAUGE_WALL;
const GAUGE_MIN_SCALE = 0.001;
const GAUGE_COLORS: ReadonlyMap<ResourceType, number> = new Map<ResourceType, number>([
  [ResourceType.Planks, 0xfde68a],
  [ResourceType.Rum, 0xfb923c],
  [ResourceType.Cannonballs, 0xe2e8f0],
  [ResourceType.Fish, 0x38bdf8],
  [ResourceType.Bread, 0xd6a35c],
  [ResourceType.CrabMeat, 0xfb7185]
]);
const RESOURCES = RESOURCE_ORDER;

const TEAL = standardMaterial(0x0f766e, 0.74);
const TEAL_DARK = standardMaterial(0x115e59, 0.8);
const TEAL_END = standardMaterial(0x134e4a, 0.85, 0.05, true);
const GAUGE_PLATE = standardMaterial(0x1e293b, 0.6, 0.05);

const DECK_GEO = new RoundedBoxGeometry(1.94, 0.14, 1.94, 3, 0.05);
const DECK_TOP_GEO = new RoundedBoxGeometry(1.86, 0.04, 1.86, 2, 0.02);
const POST_GEO = new THREE.BoxGeometry(0.11, 1.0, 0.11);
const BEAM_X_GEO = new THREE.BoxGeometry(1.72, 0.09, 0.09);
const BEAM_Z_GEO = new THREE.BoxGeometry(0.09, 0.09, 1.33);
const BACK_WALL_GEO = new THREE.BoxGeometry(1.64, 0.5, 0.08);
const GAUGE_PLATE_GEO = new THREE.BoxGeometry(GAUGE_WIDTH, GAUGE_THICKNESS, GAUGE_LENGTH);
const GAUGE_FILL_GEO = new THREE.BoxGeometry(GAUGE_FILL_WIDTH, GAUGE_FILL_HEIGHT, 1);
const MAST_GEO = new THREE.CylinderGeometry(0.05, 0.06, 1.45, 8);
const JIB_GEO = new THREE.BoxGeometry(0.48, 0.07, 0.07);
const BRACE_GEO = new THREE.BoxGeometry(0.36, 0.045, 0.045);
const ROPE_GEO = new THREE.CylinderGeometry(0.012, 0.012, 0.46, 6);
const HOOK_GEO = new THREE.TorusGeometry(0.05, 0.016, 6, 10, Math.PI * 1.5);
const TRAY_GEO = new RoundedBoxGeometry(0.34, 0.05, 0.28, 2, 0.02);
const LOOSE_BALL_GEO = new THREE.SphereGeometry(0.065, 12, 8);

/** One of the three stock bars on the front roof slope, filled from the ridge down. */
class RoofGauge {
  public readonly group = new THREE.Group();
  private readonly fill: THREE.Mesh;

  public constructor(material: THREE.Material) {
    this.group.add(new THREE.Mesh(GAUGE_PLATE_GEO, GAUGE_PLATE));
    this.fill = new THREE.Mesh(GAUGE_FILL_GEO, material);
    this.fill.position.y = GAUGE_THICKNESS * 0.5 + GAUGE_FILL_HEIGHT * 0.5;
    this.group.add(this.fill);
    this.setFill(0);
  }

  public setFill(ratio: number): void {
    const fill = Math.min(Math.max(ratio, 0), 1);
    this.fill.visible = fill > 0;
    this.fill.scale.z = Math.max(fill, GAUGE_MIN_SCALE) * GAUGE_FILL_LENGTH;
    this.fill.position.z = (fill - 1) * GAUGE_FILL_LENGTH * 0.5;
  }
}

/**
 * The warehouse: a timber deck under a teal gabled canopy, with cargo (crates, rum
 * barrels and a tray of cannonballs) on the open front deck and a small hoist mast on
 * the right. A row of bars on the front roof slope shows how much of each configured
 * resource the warehouse holds.
 */
class WarehouseModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly gauges: RoofGauge[] = [];

  public constructor() {
    part(this.root, DECK_GEO, WOOD_DARK, 0, 0.07, 0);
    part(this.root, DECK_TOP_GEO, WOOD, 0, 0.16, 0);

    // Canopy posts, eave beams and a back wall.
    for (const x of [-0.82, 0.82]) {
      for (const z of [-0.86, 0.38]) {
        part(this.root, POST_GEO, WOOD_DARK, x, 0.68, z);
      }
    }
    for (const z of [-0.86, 0.38]) {
      part(this.root, BEAM_X_GEO, WOOD_DARK, 0, 1.12, z);
    }
    for (const x of [-0.82, 0.82]) {
      part(this.root, BEAM_Z_GEO, WOOD_DARK, x, 1.12, -0.24);
    }
    part(this.root, BACK_WALL_GEO, WOOD_DARK, 0, DECK_Y + 0.25, -0.86);

    const roof = makeGableRoof(
      ROOF_LENGTH, ROOF_WIDTH, ROOF_RISE, ROOF_THICKNESS, TEAL, TEAL_END, TEAL_DARK
    );
    roof.position.set(0, EAVE_Y, ROOF_Z);
    this.root.add(roof);
    this.addGauges(roof);

    // Cargo on the open front deck.
    this.addCargo();
    this.addHoist();

    enableShadows(this.root);
    // The fill bars are indicators, not part of the building: no shadows from them.
    for (const gauge of this.gauges) {
      gauge.group.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.castShadow = false;
          object.receiveShadow = false;
        }
      });
    }
  }

  private addGauges(roof: THREE.Group): void {
    const slopeMidY = ROOF_RISE * 0.5;
    const slopeMidZ = ROOF_WIDTH * 0.5 * 0.5;
    const lift = ROOF_THICKNESS * 0.5 + GAUGE_THICKNESS * 0.5 + 0.003;
    const y = slopeMidY + lift * Math.cos(ROOF_ANGLE);
    const z = slopeMidZ + lift * Math.sin(ROOF_ANGLE);
    const spacing = RESOURCES.length > 1
      ? Math.min(GAUGE_GAP, GAUGE_SPAN / (RESOURCES.length - 1))
      : 0;
    for (let i = 0; i < RESOURCES.length; i++) {
      const color = GAUGE_COLORS.get(RESOURCES[i]) ?? 0xffffff;
      const gaugeX = (i - (RESOURCES.length - 1) / 2) * spacing;
      const material = new THREE.MeshStandardMaterial({
        color, emissive: color, emissiveIntensity: 0.2, roughness: 0.5
      });
      const gauge = new RoofGauge(material);
      gauge.group.position.set(gaugeX, y, z);
      gauge.group.rotation.x = ROOF_ANGLE;
      roof.add(gauge.group);
      this.gauges.push(gauge);
    }
  }

  private addCargo(): void {
    const crateLeft = makeCrate();
    crateLeft.position.set(-0.72, DECK_Y, 0.7);
    const crateRight = makeCrate();
    crateRight.position.set(-0.38, DECK_Y, 0.7);
    const crateTop = makeCrate();
    crateTop.position.set(-0.55, DECK_Y + 0.34, 0.7);
    crateTop.rotation.y = 0.15;
    this.root.add(crateLeft, crateRight, crateTop);

    for (const x of [-0.02, 0.33]) {
      const barrel = makeBarrel(true);
      barrel.position.set(x, DECK_Y, 0.72);
      this.root.add(barrel);
    }

    part(this.root, TRAY_GEO, WOOD_DARK, 0.68, DECK_Y + 0.025, 0.79);
    const ballY = DECK_Y + 0.05 + 0.065;
    part(this.root, LOOSE_BALL_GEO, BALL, 0.61, ballY, 0.77);
    part(this.root, LOOSE_BALL_GEO, BALL, 0.75, ballY, 0.77);
    part(this.root, LOOSE_BALL_GEO, BALL, 0.68, ballY, 0.84);
  }

  private addHoist(): void {
    // A mast at the right front corner with its jib reaching left over the cargo.
    const x = 0.86;
    const z = 0.55;
    part(this.root, MAST_GEO, WOOD_DARK, x, DECK_Y + 0.725, z);
    part(this.root, JIB_GEO, WOOD_DARK, x - 0.24, 1.49, z);
    part(this.root, BRACE_GEO, WOOD_DARK, x - 0.14, 1.35, z, 0, 0, 0.8);
    part(this.root, ROPE_GEO, IRON, x - 0.44, 1.225, z);
    part(this.root, HOOK_GEO, IRON, x - 0.44, 0.985, z);
  }

  public sync(building: Building): void {
    for (let i = 0; i < this.gauges.length; i++) {
      const count = building.getGoodsCount(RESOURCES[i]);
      this.gauges[i].setFill(count / FREE_CAPACITY);
    }
  }

  public animate(): void {
    // The warehouse is static.
  }
}

export function createWarehouseModel(): BuildingModel {
  return new WarehouseModel();
}

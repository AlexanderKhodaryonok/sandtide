import { Building } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  COPPER, IRON, WOOD, WOOD_DARK, WOOD_PALE, disableShadows, enableShadows, part,
  standardMaterial
} from "./BuildingParts";

const BASE_GEO = new RoundedBoxGeometry(1.9, 0.12, 1.9, 3, 0.06);
const WALL_GEO = new THREE.BoxGeometry(0.92, 0.58, 0.72);
const WALL_SIDE_GEO = new THREE.BoxGeometry(0.08, 0.52, 0.68);
const ROOF_A = new THREE.BoxGeometry(1.12, 0.075, 0.62);
const ROOF_B = new THREE.BoxGeometry(1.04, 0.07, 0.56);
const BEAM_GEO = new THREE.BoxGeometry(1.18, 0.09, 0.09);
const BED_GEO = new RoundedBoxGeometry(0.72, 0.12, 0.48, 2, 0.03);
const SOIL_GEO = new RoundedBoxGeometry(0.64, 0.06, 0.4, 2, 0.02);
const SPRIG_GEO = new THREE.ConeGeometry(0.075, 0.24, 5);
const CAN_BODY_GEO = new THREE.CylinderGeometry(0.25, 0.3, 0.42, 12);
const CAN_SPOUT_GEO = new THREE.CylinderGeometry(0.045, 0.09, 0.46, 10);
const CAN_HANDLE_GEO = new THREE.TorusGeometry(0.19, 0.035, 6, 12, Math.PI * 1.35);
const CAN_LID_GEO = new THREE.TorusGeometry(0.24, 0.025, 6, 12);
const DROP_GEO = new THREE.SphereGeometry(0.035, 8, 6);
const LEAF = standardMaterial(0x4ade80, 0.8);
const SOIL = standardMaterial(0x6b4423, 0.95);
const ROOF_MOSS = standardMaterial(0x3f7d3a, 0.82);
const ROOF_PATCH = standardMaterial(0x7c5a2c, 0.86);
const WATER = standardMaterial(0x38bdf8, 0.25, 0.1);

/** Crooked forester nursery with a giant tipping watering can and seedbed. */
class ForesterHutModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly can = new THREE.Group();
  private readonly drops: THREE.Mesh[] = [];
  private phase = 0;
  private lastTime: number | null = null;

  public constructor() {
    part(this.root, BASE_GEO, WOOD, 0, 0.06, 0);

    // Lopsided timber shack at the back left.
    part(this.root, WALL_GEO, WOOD_PALE, -0.4, 0.44, -0.38, 0.04, 0.1, -0.05);
    part(this.root, WALL_SIDE_GEO, WOOD_DARK, 0.07, 0.4, -0.38, 0, 0.1, 0.08);
    part(this.root, WALL_SIDE_GEO, WOOD_DARK, -0.87, 0.42, -0.5, 0.04, 0.1, -0.1);
    part(this.root, BEAM_GEO, WOOD_DARK, -0.4, 0.76, -0.38, 0, 0.1, -0.07);
    part(this.root, ROOF_A, ROOF_MOSS, -0.42, 0.98, -0.62, -0.36, 0.08, 0.13);
    part(this.root, ROOF_B, ROOF_PATCH, -0.36, 0.9, -0.13, 0.5, 0.12, -0.16);
    part(this.root, new THREE.BoxGeometry(0.3, 0.44, 0.06), WOOD_DARK, -0.42, 0.36, 0.02, 0, 0.1, -0.05);

    // Seedbed with sprouts at the front right.
    part(this.root, BED_GEO, WOOD, 0.48, 0.17, 0.5, 0, -0.06, 0.02);
    part(this.root, SOIL_GEO, SOIL, 0.48, 0.25, 0.5, 0, -0.06, 0.02);
    for (let i = 0; i < 4; i++) {
      const x = 0.24 + (i % 2) * 0.46;
      const z = 0.4 + Math.floor(i / 2) * 0.2;
      part(this.root, SPRIG_GEO, LEAF, x, 0.39 + (i % 2) * 0.04, z, 0.1, i, 0.12);
    }

    // Oversized watering can on a crooked crane arm above the bed.
    part(this.root, BEAM_GEO, WOOD_DARK, 0.62, 1.18, 0.18, 0, 0.35, 0.15);
    this.can.position.set(0.52, 1.25, 0.3);
    this.can.rotation.set(0.1, 0.3, -0.2);
    this.root.add(this.can);
    part(this.can, CAN_BODY_GEO, COPPER, 0, 0, 0);
    part(this.can, CAN_LID_GEO, IRON, 0, 0.21, 0, Math.PI / 2);
    part(this.can, CAN_HANDLE_GEO, IRON, -0.26, 0.02, 0, 0.2, 0, Math.PI * 0.45);
    const spout = part(this.can, CAN_SPOUT_GEO, COPPER, 0.38, -0.02, 0, 0, 0, -Math.PI / 2.35);
    spout.position.set(0.36, -0.07, 0);

    for (let i = 0; i < 5; i++) {
      const drop = new THREE.Mesh(DROP_GEO, WATER);
      drop.visible = false;
      this.root.add(drop);
      this.drops.push(drop);
    }

    enableShadows(this.root);
    disableShadows(this.can);
    for (let i = 0; i < this.drops.length; i++) disableShadows(this.drops[i]);
  }

  public sync(_building: Building): void {
    // The nursery has no goods buffer; the saplings around it are decorative.
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) this.phase += elapsed * 0.09;
    this.can.rotation.z = -0.2 + Math.sin(this.phase * 1.7) * 0.35;
    this.can.rotation.x = 0.1 + Math.cos(this.phase * 1.3) * 0.12;
    for (let i = 0; i < this.drops.length; i++) {
      const drop = this.drops[i];
      drop.visible = working;
      if (!working) continue;
      const t = (this.phase * 0.55 + i / this.drops.length) % 1;
      drop.position.set(
        0.86 + Math.sin(t * 3 + i) * 0.04,
        1.02 - t * 0.68,
        0.34 + t * 0.16
      );
      const s = 0.6 + Math.sin(t * Math.PI) * 0.7;
      drop.scale.setScalar(s);
    }
  }
}

export function createForesterHutModel(): BuildingModel {
  return new ForesterHutModel();
}

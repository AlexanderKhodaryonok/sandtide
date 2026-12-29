import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  IRON_LIGHT, WOOD, WOOD_DARK, WOOD_PALE, disableShadows, enableShadows, part,
  standardMaterial
} from "./BuildingParts";
import { FishRack } from "./ResourceProps";

const OUTPUT_MAX = getBuildingDef(BuildingType.FishermanHut).outputBufferMax;
const BASE_GEO = new RoundedBoxGeometry(1.94, 0.13, 1.94, 3, 0.05);
const PLANK_GEO = new THREE.BoxGeometry(0.3, 0.06, 0.44);
const POST_GEO = new THREE.BoxGeometry(0.1, 1.05, 0.1);
const STILT_GEO = new THREE.CylinderGeometry(0.06, 0.075, 0.78, 8);
const WALL_GEO = new THREE.BoxGeometry(0.84, 0.55, 0.66);
const WALL_SIDE_GEO = new THREE.BoxGeometry(0.07, 0.52, 0.62);
const ROOF_A = new THREE.BoxGeometry(1.05, 0.075, 0.6);
const ROOF_B = new THREE.BoxGeometry(0.98, 0.07, 0.54);
const ROD_BASE_GEO = new THREE.CylinderGeometry(0.04, 0.05, 0.42, 8);
const ROD_SHAFT_GEO = new THREE.CylinderGeometry(0.018, 0.038, 0.92, 8);
const ROD_TIP_GEO = new THREE.CylinderGeometry(0.012, 0.018, 0.62, 7);
const LINE_GEO = new THREE.CylinderGeometry(0.009, 0.009, 0.5, 5);
const BOBBER_GEO = new THREE.SphereGeometry(0.07, 10, 8);
const BIG_FISH_BODY = new THREE.SphereGeometry(0.14, 12, 9);
const BIG_FISH_TAIL = new THREE.ConeGeometry(0.1, 0.2, 6);
const WAVE_ROOF = standardMaterial(0x187b8b, 0.78);
const ROOF_PATCH = standardMaterial(0x8f5b2b, 0.88);
const FISH_BLUE = standardMaterial(0x38bdf8, 0.5, 0.15);
const FISH_BELLY = standardMaterial(0xe2e8f0, 0.55, 0.1);
const LINE_MAT = standardMaterial(0xd6d3c4, 0.8);

/** A crooked stilt fishing shack with a giant bobbing rod and drying rack. */
class FishermanHutModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly rod = new THREE.Group();
  private readonly bigFish = new THREE.Group();
  private readonly rack = new FishRack(OUTPUT_MAX);
  private phase = 0;
  private lastTime: number | null = null;

  public constructor() {
    part(this.root, BASE_GEO, WOOD_DARK, 0, 0.065, 0);
    for (let i = 0; i < 4; i++) {
      const x = -0.62 + i * 0.42;
      part(this.root, PLANK_GEO, i % 2 === 0 ? WOOD : WOOD_PALE, x, 0.14, 0.58, 0, 0.04 * (i - 1), 0.03);
    }

    // Stilt shack on the back left, roofed with tarred sailcloth patches.
    for (const x of [-0.78, -0.18]) {
      for (const z of [-0.72, -0.26]) {
        part(this.root, STILT_GEO, WOOD_DARK, x, 0.4, z, 0.03, 0, 0.04);
      }
    }
    part(this.root, WALL_GEO, WOOD, -0.5, 0.89, -0.5, 0.04, 0.1, -0.06);
    part(this.root, WALL_SIDE_GEO, WOOD_DARK, -0.05, 0.86, -0.52, 0, 0.1, 0.07);
    part(this.root, ROOF_A, WAVE_ROOF, -0.53, 1.27, -0.76, -0.4, 0.1, 0.15);
    part(this.root, ROOF_B, ROOF_PATCH, -0.44, 1.18, -0.28, 0.5, 0.08, -0.16);
    part(this.root, POST_GEO, WOOD_DARK, -0.88, 0.7, 0.02, 0, 0.1, 0.05);
    part(this.root, new THREE.BoxGeometry(0.32, 0.42, 0.06), WOOD_PALE, -0.48, 0.66, -0.14, 0, 0.1, -0.07);

    // Giant fishing rod anchored at the pier corner, line hanging over the front.
    part(this.root, ROD_BASE_GEO, WOOD_DARK, 0.66, 0.32, 0.12, 0.15, 0, -0.18);
    this.rod.position.set(0.66, 0.52, 0.14);
    this.root.add(this.rod);
    part(this.rod, ROD_SHAFT_GEO, WOOD_PALE, 0.12, 0.42, 0.08, 0.18, 0, -0.38);
    part(this.rod, ROD_TIP_GEO, WOOD_PALE, 0.44, 0.84, 0.17, 0.28, 0, -0.68);
    part(this.rod, LINE_GEO, LINE_MAT, 0.75, 0.55, 0.30, 0.1, 0, 0.12);
    part(this.rod, BOBBER_GEO, IRON_LIGHT, 0.74, 0.31, 0.33);

    this.bigFish.position.set(0.75, 0.02, 0.32);
    this.root.add(this.bigFish);
    const body = part(this.bigFish, BIG_FISH_BODY, FISH_BLUE, 0, 0, 0, 0, 0, 0.15);
    body.scale.set(1.6, 0.9, 0.55);
    part(this.bigFish, BIG_FISH_TAIL, FISH_BELLY, 0.02, 0.21, 0, Math.PI / 2, 0, 0.2);

    // Output buffer: fish drying on a rack at the right.
    this.rack.root.position.set(0.55, 0.13, -0.48);
    this.rack.root.rotation.y = -0.16;
    this.rack.root.scale.setScalar(0.82);
    this.root.add(this.rack.root);

    enableShadows(this.root);
    disableShadows(this.rod);
    disableShadows(this.bigFish);
    disableShadows(this.rack.root);
  }

  public sync(building: Building): void {
    const count = Math.round(building.getOutputFill() * OUTPUT_MAX);
    this.rack.setCount(count);
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) this.phase += elapsed * 0.08;
    this.rod.rotation.z = Math.sin(this.phase * 1.8) * 0.07;
    this.rod.rotation.x = Math.cos(this.phase * 1.3) * 0.05;
    this.bigFish.rotation.z = Math.sin(this.phase * 2.2 + 0.6) * 0.22;
    this.bigFish.position.y = 0.02 + Math.sin(this.phase * 1.6) * 0.04;
  }
}

export function createFishermanHutModel(): BuildingModel {
  return new FishermanHutModel();
}

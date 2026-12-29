import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  BallPile, CHARCOAL, CHARCOAL_LIGHT, FUSE_RED, IRON, STONE_DARK, WOOD_DARK, WOOD_PALE,
  addCrookedDeck, disableShadows, enableShadows, makeBarrel, makeCrate, part
} from "./BuildingParts";

const INPUT_MAX = getBuildingDef(BuildingType.PowderMill).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.PowderMill).outputBufferMax;
const SPARKS = 7;
const FUSE_TIPS: readonly [number, number, number][] = [
  [0.6, 1.67, -0.48],
  [0.15, 0.9, 0.0]
];

const SHACK_GEO = new RoundedBoxGeometry(0.78, 0.72, 0.68, 2, 0.05);
const ROOF_GEO = new RoundedBoxGeometry(0.96, 0.09, 0.82, 2, 0.025);
const WHEEL_STONE_GEO = new THREE.CylinderGeometry(0.34, 0.34, 0.12, 16);
const WHEEL_HUB_GEO = new THREE.CylinderGeometry(0.06, 0.06, 0.16, 10);
const FRAME_POST_GEO = new THREE.BoxGeometry(0.08, 0.7, 0.08);
const FRAME_BEAM_GEO = new THREE.BoxGeometry(0.68, 0.07, 0.08);
const FUSE_GEO = new THREE.CylinderGeometry(0.016, 0.016, 0.38, 6);
const FUSE_TIP_GEO = new THREE.SphereGeometry(0.032, 7, 5);
const SPARK_GEO = new THREE.SphereGeometry(0.024, 6, 4);
const BAND_GEO = new THREE.TorusGeometry(0.148, 0.014, 6, 14);

/**
 * Powder mill: a lopsided charred shed crowded with gunpowder barrels and tall
 * red fuses, beside a giant spinning grinding wheel. Fuses spark and the wheel
 * turns while a batch runs; crates and a cannonball pile show the buffers.
 */
class PowderMillModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly crates: THREE.Group[] = [];
  private readonly balls = new BallPile(OUTPUT_MAX);
  private readonly wheel = new THREE.Group();
  private readonly sparks: THREE.Mesh[] = [];
  private phase = 0;
  private lastTime: number | null = null;

  public constructor() {
    addCrookedDeck(this.root, 5, WOOD_DARK, CHARCOAL_LIGHT);

    // Crooked charred shed with a sagging roof.
    part(this.root, SHACK_GEO, CHARCOAL, -0.14, 0.46, -0.48, 0.03, 0.12, -0.05);
    part(this.root, ROOF_GEO, CHARCOAL_LIGHT, -0.17, 0.88, -0.48, 0.14, 0.1, -0.12);
    part(this.root, new THREE.BoxGeometry(0.1, 0.62, 0.1), WOOD_DARK, -0.62, 0.6, -0.24, 0, 0, 0.08);
    part(this.root, new THREE.BoxGeometry(0.1, 0.62, 0.1), WOOD_DARK, 0.28, 0.58, -0.24, 0, 0, -0.06);

    // Giant powder keg as the landmark in front of the shed.
    this.addPowderKeg(0.42, 0.09, -0.3, 2.25, true);
    this.addPowderKeg(0.02, 0.09, -0.02, 1.15, true);
    this.addPowderKeg(0.72, 0.09, 0.18, 1.1, false);

    // Big stone grinding wheel on a crooked timber frame at the left.
    part(this.root, FRAME_POST_GEO, WOOD_DARK, -0.72, 0.42, 0.04, 0, 0, 0.08);
    part(this.root, FRAME_POST_GEO, WOOD_DARK, -0.28, 0.4, 0.04, 0, 0, -0.06);
    part(this.root, FRAME_BEAM_GEO, WOOD_PALE, -0.5, 0.75, 0.04, 0, 0, 0.04);
    this.wheel.position.set(-0.5, 0.5, 0.1);
    this.root.add(this.wheel);
    part(this.wheel, WHEEL_STONE_GEO, STONE_DARK, 0, 0, 0, Math.PI / 2, 0, 0.1);
    part(this.wheel, WHEEL_HUB_GEO, IRON, 0, 0, 0, Math.PI / 2);
    part(this.wheel, new THREE.BoxGeometry(0.05, 0.54, 0.06), WOOD_PALE, 0, 0, 0, 0, 0, 0.2);

    // Input crates on the front left.
    for (let i = 0; i < INPUT_MAX; i++) {
      const crate = makeCrate();
      crate.scale.setScalar(0.5);
      const column = i % 2;
      const row = Math.floor(i / 2);
      crate.position.set(-0.62 + column * 0.22, 0.09, 0.55 + row * 0.2);
      crate.rotation.y = (i - 1) * 0.08;
      crate.visible = false;
      this.root.add(crate);
      this.crates.push(crate);
    }

    // Output cannonballs on the front right.
    this.balls.root.position.set(0.55, 0.09, 0.57);
    this.balls.root.scale.setScalar(0.68);
    this.balls.root.rotation.y = -0.08;
    this.root.add(this.balls.root);

    // Spark points around the keg fuses.
    for (let i = 0; i < SPARKS; i++) {
      const spark = new THREE.Mesh(SPARK_GEO, FUSE_RED);
      const tip = FUSE_TIPS[i % FUSE_TIPS.length];
      spark.position.set(tip[0], tip[1], tip[2]);
      spark.visible = false;
      this.root.add(spark);
      this.sparks.push(spark);
    }

    enableShadows(this.root);
    for (const crate of this.crates) disableShadows(crate);
    disableShadows(this.balls.root);
    disableShadows(this.wheel);
    for (const spark of this.sparks) disableShadows(spark);
  }

  private addPowderKeg(x: number, y: number, z: number, scale: number, fuse: boolean): void {
    const keg = new THREE.Group();
    keg.position.set(x, y, z);
    keg.scale.setScalar(scale);
    keg.rotation.y = x * 2.3;
    const barrel = makeBarrel(false);
    keg.add(barrel);
    const band = part(keg, BAND_GEO, FUSE_RED, 0, 0.18, 0, Math.PI / 2);
    band.scale.set(1.02, 1.02, 1);
    if (fuse) {
      part(keg, FUSE_GEO, FUSE_RED, 0.06, 0.52, 0.02, 0.25, 0, -0.3);
      part(keg, FUSE_TIP_GEO, FUSE_RED, 0.11, 0.7, 0.02);
    }
    this.root.add(keg);
  }

  public sync(building: Building): void {
    const inputs = Math.round(building.getInputFill() * INPUT_MAX);
    for (let i = 0; i < this.crates.length; i++) this.crates[i].visible = i < inputs;
    this.balls.setCount(building.getOutputFill() * OUTPUT_MAX);
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) this.phase += elapsed * 0.26;
    this.wheel.rotation.z = -this.phase;
    for (let i = 0; i < this.sparks.length; i++) {
      const spark = this.sparks[i];
      spark.visible = working;
      if (!working) continue;
      const angle = this.phase * 2.2 + i * 1.7;
      const tip = FUSE_TIPS[i % FUSE_TIPS.length];
      const spread = 0.04 + (i % 3) * 0.018;
      spark.position.set(
        tip[0] + Math.cos(angle) * spread,
        tip[1] + Math.abs(Math.sin(angle * 1.6)) * 0.08,
        tip[2] + Math.sin(angle) * spread
      );
      spark.scale.setScalar(0.65 + Math.abs(Math.sin(angle * 2)) * 0.7);
    }
  }
}

export function createPowderMillModel(): BuildingModel {
  return new PowderMillModel();
}

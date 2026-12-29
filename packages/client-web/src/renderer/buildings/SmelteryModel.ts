import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  IRON, IRON_LIGHT, SMOKE, STONE, STONE_DARK, WOOD, WOOD_DARK,
  addCrookedDeck, disableShadows, enableShadows, makeCrate, part, standardMaterial
} from "./BuildingParts";
import { IronPile } from "./ResourceProps";

const INPUT_MAX = getBuildingDef(BuildingType.Smeltery).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.Smeltery).outputBufferMax;
const PUFFS = 4;

const FURNACE_GEO = new RoundedBoxGeometry(1.02, 0.82, 0.84, 3, 0.08);
const FURNACE_CAP_GEO = new RoundedBoxGeometry(0.84, 0.2, 0.68, 2, 0.06);
const DOOR_FRAME_GEO = new THREE.BoxGeometry(0.36, 0.32, 0.04);
const DOOR_GLOW_GEO = new THREE.BoxGeometry(0.24, 0.2, 0.05);
const INTAKE_GEO = new THREE.BoxGeometry(0.42, 0.22, 0.05);
const CHIMNEY_LOW_GEO = new THREE.CylinderGeometry(0.12, 0.17, 0.62, 10);
const CHIMNEY_MID_GEO = new THREE.CylinderGeometry(0.095, 0.125, 0.55, 10);
const CHIMNEY_TOP_GEO = new THREE.CylinderGeometry(0.11, 0.095, 0.24, 10);
const LADLE_BODY_GEO = new THREE.CylinderGeometry(0.22, 0.15, 0.26, 14);
const LADLE_RIM_GEO = new THREE.TorusGeometry(0.22, 0.025, 6, 16);
const MOLTEN_GEO = new THREE.CylinderGeometry(0.18, 0.18, 0.025, 14);
const BEAM_POST_GEO = new THREE.BoxGeometry(0.09, 1.25, 0.09);
const BEAM_ARM_GEO = new THREE.BoxGeometry(0.68, 0.075, 0.075);
const CHAIN_GEO = new THREE.CylinderGeometry(0.014, 0.014, 0.34, 6);
const SMOKE_GEO = new THREE.SphereGeometry(0.09, 10, 8);

/**
 * Smeltery: a squat crooked stone furnace with a glowing firebox, a tall kinked
 * smoking chimney and a hanging iron ladle rocking over the moulds. Smoke, fire
 * and ladle move while a batch runs; crates and iron ingots show the buffers.
 */
class SmelteryModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly crates: THREE.Group[] = [];
  private readonly iron = new IronPile(OUTPUT_MAX);
  private readonly puffs: THREE.Mesh[] = [];
  private readonly ladle = new THREE.Group();
  private readonly emberMaterial = standardMaterial(0xfb923c, 0.5);
  private readonly moltenMaterial = standardMaterial(0xfb923c, 0.4);
  private phase = 0;
  private lastTime: number | null = null;

  public constructor() {
    this.emberMaterial.emissive.setHex(0xea580c);
    this.moltenMaterial.emissive.setHex(0xf97316);
    addCrookedDeck(this.root, 5, WOOD_DARK, WOOD);

    // Stone furnace body with a glowing mouth and intake slot.
    part(this.root, FURNACE_GEO, STONE, -0.28, 0.52, -0.35, 0.02, 0.08, -0.03);
    part(this.root, FURNACE_CAP_GEO, STONE_DARK, -0.26, 0.99, -0.36, 0, 0.1, 0.04);
    part(this.root, DOOR_FRAME_GEO, IRON, -0.28, 0.36, 0.075, 0, 0.08, 0);
    part(this.root, DOOR_GLOW_GEO, this.emberMaterial, -0.28, 0.35, 0.095, 0, 0.08, 0);
    part(this.root, INTAKE_GEO, IRON, -0.28, 0.71, 0.08, 0, 0.08, 0.02);

    // Kinked chimney leaning off the furnace.
    part(this.root, CHIMNEY_LOW_GEO, STONE_DARK, 0.26, 1.25, -0.56, 0.06, 0, -0.12);
    part(this.root, CHIMNEY_MID_GEO, STONE, 0.32, 1.74, -0.61, -0.05, 0, 0.1);
    part(this.root, CHIMNEY_TOP_GEO, STONE_DARK, 0.29, 2.08, -0.62, 0.12, 0, -0.22);

    // Crooked crane and hanging ladle on the right.
    part(this.root, BEAM_POST_GEO, WOOD_DARK, 0.76, 0.72, -0.24, 0.04, 0, -0.07);
    part(this.root, BEAM_ARM_GEO, WOOD_DARK, 0.47, 1.32, -0.24, 0, 0.1, 0.09);
    part(this.root, CHAIN_GEO, IRON, 0.34, 1.16, -0.22, 0, 0, 0.13);
    this.ladle.position.set(0.34, 0.96, -0.2);
    this.root.add(this.ladle);
    part(this.ladle, LADLE_BODY_GEO, IRON, 0, 0, 0);
    part(this.ladle, LADLE_RIM_GEO, IRON_LIGHT, 0, 0.13, 0, Math.PI / 2);
    part(this.ladle, MOLTEN_GEO, this.moltenMaterial, 0, 0.125, 0);
    part(this.ladle, new THREE.BoxGeometry(0.46, 0.045, 0.045), IRON, 0.2, 0.22, 0, 0, 0, 0.35);

    // Input crates on the front left and iron output pile on the front right.
    for (let i = 0; i < INPUT_MAX; i++) {
      const crate = makeCrate();
      crate.scale.setScalar(0.55);
      const column = i % 2;
      const row = Math.floor(i / 2);
      crate.position.set(-0.58 + column * 0.24, 0.09, 0.48 + row * 0.22);
      crate.rotation.y = (i - 1) * 0.08;
      crate.visible = false;
      this.root.add(crate);
      this.crates.push(crate);
    }
    this.iron.root.position.set(0.57, 0.09, 0.52);
    this.iron.root.scale.setScalar(0.85);
    this.root.add(this.iron.root);

    for (let i = 0; i < PUFFS; i++) {
      const puff = new THREE.Mesh(SMOKE_GEO, SMOKE);
      puff.visible = false;
      this.root.add(puff);
      this.puffs.push(puff);
    }

    enableShadows(this.root);
    for (const crate of this.crates) disableShadows(crate);
    disableShadows(this.iron.root);
    disableShadows(this.ladle);
    for (const puff of this.puffs) disableShadows(puff);
  }

  public sync(building: Building): void {
    const inputs = Math.round(building.getInputFill() * INPUT_MAX);
    for (let i = 0; i < this.crates.length; i++) this.crates[i].visible = i < inputs;
    this.iron.setCount(building.getOutputFill() * OUTPUT_MAX);
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) this.phase += elapsed * 0.14;
    const pulse = working ? (Math.sin(this.phase * 2.7) + 1) * 0.5 : 0;
    this.emberMaterial.emissiveIntensity = 0.8 + pulse * 1.2;
    this.moltenMaterial.emissiveIntensity = 0.65 + pulse * 0.9;
    this.ladle.rotation.z = (working ? Math.sin(this.phase * 2.1) * 0.2 : 0) - 0.06;
    this.ladle.position.y = 0.96 + (working ? Math.sin(this.phase * 2.1 + 0.8) * 0.025 : 0);
    for (let i = 0; i < this.puffs.length; i++) {
      const puff = this.puffs[i];
      puff.visible = working;
      if (!working) continue;
      const t = (this.phase * 0.34 + i / PUFFS) % 1;
      puff.position.set(
        0.29 - 0.24 * t + Math.sin(t * 4 + i) * 0.045,
        2.2 + t * 0.7,
        -0.62 + Math.cos(t * 5 + i) * 0.04
      );
      puff.scale.setScalar(0.45 + t * 1.15);
    }
  }
}

export function createSmelteryModel(): BuildingModel {
  return new SmelteryModel();
}

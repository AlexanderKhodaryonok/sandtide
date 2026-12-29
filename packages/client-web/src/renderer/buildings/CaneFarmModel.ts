import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  SUGAR_GREEN, SUGAR_LIGHT, WOOD, WOOD_DARK, WOOD_PALE,
  addCrookedDeck, disableShadows, enableShadows, part, standardMaterial
} from "./BuildingParts";
import { CanePile } from "./ResourceProps";

const OUTPUT_MAX = getBuildingDef(BuildingType.CaneFarm).outputBufferMax;
const SOIL = standardMaterial(0x4a3222, 0.95);
const BED_GEO = new RoundedBoxGeometry(0.38, 0.14, 1.28, 2, 0.025);
const SOIL_GEO = new RoundedBoxGeometry(0.30, 0.035, 1.18, 2, 0.015);
const STALK_GEO = new THREE.CylinderGeometry(0.022, 0.032, 1, 6);
const LEAF_GEO = new THREE.ConeGeometry(0.07, 0.32, 4);

interface Swayer {
  readonly node: THREE.Group;
  readonly offset: number;
  readonly amplitude: number;
}

function makeStalkCluster(height: number, index: number): THREE.Group {
  const group = new THREE.Group();
  for (let s = 0; s < 3; s++) {
    const angle = (s / 3) * Math.PI * 2 + index * 0.4;
    const h = height * (0.82 + s * 0.12);
    const stalk = part(
      group, STALK_GEO, s % 2 === 0 ? SUGAR_GREEN : SUGAR_LIGHT,
      Math.cos(angle) * 0.04, h * 0.5, Math.sin(angle) * 0.04,
      0, 0, Math.cos(angle) * 0.08
    );
    stalk.scale.y = h;
    const leaf = part(
      group, LEAF_GEO, SUGAR_LIGHT,
      Math.cos(angle) * 0.09, h * 0.95, Math.sin(angle) * 0.09,
      Math.sin(angle) * 0.5, angle, -Math.cos(angle) * 0.5
    );
    leaf.scale.set(1, 1.15, 0.55);
  }
  return group;
}

/**
 * Cane farm: crooked wooden beds of sugar cane on a patched plank deck, with
 * one towering cluster of stalks as the landmark. Stalks sway while a crop grows;
 * the tied bundles at the front show the output buffer.
 */
class CaneFarmModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly swayers: Swayer[] = [];
  private readonly output = new CanePile(OUTPUT_MAX);
  private phase = 0;
  private lastTime: number | null = null;

  public constructor() {
    addCrookedDeck(this.root, 5, WOOD, WOOD_PALE);

    // Three crooked raised beds with soil and rows of cane.
    for (let bed = 0; bed < 3; bed++) {
      const x = -0.68 + bed * 0.43;
      const z = -0.22 + (bed % 2 === 0 ? 0.03 : -0.03);
      part(this.root, BED_GEO, bed % 2 === 0 ? WOOD_DARK : WOOD, x, 0.125, z, 0, 0.03 * (bed - 1), 0.025);
      part(this.root, SOIL_GEO, SOIL, x, 0.185, z, 0, 0.03 * (bed - 1), 0.025);
      for (let row = 0; row < 3; row++) {
        const cluster = makeStalkCluster(0.55 + ((bed + row) % 3) * 0.11, bed * 3 + row);
        cluster.position.set(x + ((row % 2) * 2 - 1) * 0.06, 0.19, -0.62 + row * 0.42);
        this.root.add(cluster);
        this.swayers.push({
          node: cluster, offset: (bed * 3 + row) * 0.9, amplitude: 0.075
        });
      }
    }

    // Giant landmark stalks at the back right of the field.
    const giant = makeStalkCluster(1.85, 11);
    giant.position.set(0.53, 0.16, -0.58);
    this.root.add(giant);
    this.swayers.push({ node: giant, offset: 2.4, amplitude: 0.12 });

    this.output.root.position.set(0.6, 0.09, 0.62);
    this.output.root.scale.setScalar(0.78);
    this.root.add(this.output.root);

    enableShadows(this.root);
    for (const swayer of this.swayers) disableShadows(swayer.node);
    disableShadows(this.output.root);
  }

  public sync(building: Building): void {
    this.output.setCount(Math.round(building.getOutputFill() * OUTPUT_MAX));
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) this.phase += elapsed * 0.11;
    for (const swayer of this.swayers) {
      const angle = Math.sin(this.phase * 1.9 + swayer.offset) * swayer.amplitude;
      swayer.node.rotation.z = angle;
      swayer.node.rotation.x = Math.cos(this.phase * 1.4 + swayer.offset) * swayer.amplitude * 0.45;
    }
  }
}

export function createCaneFarmModel(): BuildingModel {
  return new CaneFarmModel();
}

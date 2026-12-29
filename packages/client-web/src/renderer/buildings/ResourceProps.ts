import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  BARK, LOG_END, SLATE, SLATE_LIGHT, SUGAR_GREEN, SUGAR_LIGHT, WOOD_DARK, part, standardMaterial
} from "./BuildingParts";

const LOG_GEO = new THREE.CylinderGeometry(0.075, 0.075, 0.56, 10);
const LOG_MATS = [BARK, LOG_END, LOG_END];

/** Stacked logs revealed bottom-up; one Logs unit per piece. */
export class LogPile {
  public readonly root = new THREE.Group();
  private readonly pieces: THREE.Mesh[] = [];

  public constructor(maxCount: number) {
    for (let i = 0; i < maxCount; i++) {
      const layer = Math.floor(i / 2);
      const row = i % 2;
      const log = new THREE.Mesh(LOG_GEO, LOG_MATS);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = layer % 2 === 0 ? 0.08 : -0.07;
      log.position.set(row === 0 ? -0.04 : 0.06, 0.085 + layer * 0.145, row === 0 ? -0.1 : 0.1);
      log.visible = false;
      this.root.add(log);
      this.pieces.push(log);
    }
  }

  public setCount(count: number): void {
    const n = Math.min(Math.max(Math.round(count), 0), this.pieces.length);
    for (let i = 0; i < this.pieces.length; i++) this.pieces[i].visible = i < n;
  }
}

const BLOCK_GEO = new RoundedBoxGeometry(0.27, 0.19, 0.24, 2, 0.045);

/** Generic bottom-up pile of chunky resource pieces, one piece per unit. */
export class BlockPile {
  public readonly root = new THREE.Group();
  private readonly pieces: THREE.Mesh[] = [];

  public constructor(
    maxCount: number,
    materials: readonly THREE.Material[],
    geometry: THREE.BufferGeometry = BLOCK_GEO,
    spacing = 0.14,
    rise = 0.18
  ) {
    for (let i = 0; i < maxCount; i++) {
      const layer = Math.floor(i / 2);
      const column = i % 2;
      const piece = new THREE.Mesh(geometry, materials[i % materials.length]);
      piece.position.set(column === 0 ? -spacing : spacing, 0.1 + layer * rise, (layer % 2) * 0.03);
      piece.rotation.y = 0.12 * ((i % 3) - 1);
      piece.visible = false;
      this.root.add(piece);
      this.pieces.push(piece);
    }
  }

  public setCount(count: number): void {
    const n = Math.min(Math.max(Math.round(count), 0), this.pieces.length);
    for (let i = 0; i < this.pieces.length; i++) this.pieces[i].visible = i < n;
  }
}

/** Rough-hewn granite blocks revealed bottom-up; one Granite unit per piece. */
export class GranitePile extends BlockPile {
  public constructor(maxCount: number) {
    super(maxCount, [SLATE_LIGHT, SLATE]);
  }
}

const COAL_GEO = new RoundedBoxGeometry(0.23, 0.17, 0.21, 2, 0.065);
const COAL_DARK = standardMaterial(0x232528, 0.95, 0.04);
const COAL_LIGHT = standardMaterial(0x3f3f46, 0.88, 0.08);

/** Lumpy coal chunks revealed bottom-up; one Coal unit per piece. */
export class CoalPile extends BlockPile {
  public constructor(maxCount: number) {
    super(maxCount, [COAL_DARK, COAL_LIGHT], COAL_GEO, 0.12, 0.15);
  }
}

const INGOT_GEO = new RoundedBoxGeometry(0.26, 0.10, 0.16, 2, 0.025);
const IRON_INGOT = standardMaterial(0xcbd5e1, 0.34, 0.65);
const IRON_INGOT_DARK = standardMaterial(0x64748b, 0.4, 0.55);

/** Stacked iron ingots revealed bottom-up; one Iron unit per piece. */
export class IronPile extends BlockPile {
  public constructor(maxCount: number) {
    super(maxCount, [IRON_INGOT, IRON_INGOT_DARK], INGOT_GEO, 0.15, 0.105);
  }
}

const CANE_ROW_GEO = new THREE.CylinderGeometry(0.018, 0.024, 0.46, 6);
const CANE_TIE_GEO = new THREE.TorusGeometry(0.055, 0.012, 5, 10);
const CANE_LEAF_GEO = new THREE.ConeGeometry(0.035, 0.2, 4);
const CANE_BUNDLE_MATS = [SUGAR_GREEN, SUGAR_LIGHT];

/** Tied bundles of sugar cane revealed bottom-up; one SugarCane unit per bundle. */
export class CanePile {
  public readonly root = new THREE.Group();
  private readonly bundles: THREE.Group[] = [];

  public constructor(maxCount: number) {
    for (let i = 0; i < maxCount; i++) {
      const bundle = new THREE.Group();
      for (let s = 0; s < 3; s++) {
        const angle = (s / 3) * Math.PI * 2 + i * 0.2;
        const stalk = new THREE.Mesh(CANE_ROW_GEO, CANE_BUNDLE_MATS[(i + s) % 2]);
        stalk.position.set(Math.cos(angle) * 0.035, 0.21, Math.sin(angle) * 0.035);
        stalk.rotation.z = Math.cos(angle) * 0.13;
        stalk.rotation.x = Math.sin(angle) * 0.13;
        bundle.add(stalk);
      }
      const tie = new THREE.Mesh(CANE_TIE_GEO, SUGAR_LIGHT);
      tie.position.y = 0.19;
      tie.rotation.x = Math.PI / 2;
      bundle.add(tie);
      const leaf = new THREE.Mesh(CANE_LEAF_GEO, SUGAR_GREEN);
      leaf.position.set(0.04, 0.47, 0.02);
      leaf.rotation.z = -0.45;
      bundle.add(leaf);
      const column = i % 2;
      const row = Math.floor(i / 2);
      bundle.position.set(column === 0 ? -0.11 : 0.11, 0, -0.28 + row * 0.2);
      bundle.rotation.y = 0.25 * ((i % 3) - 1);
      bundle.visible = false;
      this.root.add(bundle);
      this.bundles.push(bundle);
    }
  }

  public setCount(count: number): void {
    const n = Math.min(Math.max(Math.round(count), 0), this.bundles.length);
    for (let i = 0; i < this.bundles.length; i++) this.bundles[i].visible = i < n;
  }
}

const FISH_BODY_GEO = new THREE.SphereGeometry(0.085, 10, 8);
const FISH_TAIL_GEO = new THREE.ConeGeometry(0.055, 0.11, 6);
const FISH_EYE_GEO = new THREE.SphereGeometry(0.012, 6, 5);
const FISH_BLUE = standardMaterial(0x38bdf8, 0.55, 0.1);
const FISH_SILVER = standardMaterial(0xcbd5e1, 0.5, 0.25);
const FISH_EYE = standardMaterial(0x0f172a, 0.4, 0.1);
const POST_GEO = new THREE.BoxGeometry(0.075, 0.92, 0.075);
const BEAM_GEO = new THREE.BoxGeometry(1.25, 0.07, 0.07);

function makeFish(index: number): THREE.Group {
  const fish = new THREE.Group();
  const body = new THREE.Mesh(FISH_BODY_GEO, index % 2 === 0 ? FISH_BLUE : FISH_SILVER);
  body.scale.set(1.75, 0.85, 0.55);
  fish.add(body);
  const tail = new THREE.Mesh(FISH_TAIL_GEO, index % 2 === 0 ? FISH_BLUE : FISH_SILVER);
  tail.rotation.z = Math.PI / 2;
  tail.position.x = -0.17;
  fish.add(tail);
  const eye = new THREE.Mesh(FISH_EYE_GEO, FISH_EYE);
  eye.position.set(0.1, 0.02, 0.045);
  fish.add(eye);
  return fish;
}

/** Drying rack with one hanging fish per output unit. */
export class FishRack {
  public readonly root = new THREE.Group();
  private readonly fish: THREE.Group[] = [];

  public constructor(maxCount: number) {
    part(this.root, POST_GEO, WOOD_DARK, -0.55, 0.46, 0, 0.04, 0, -0.05);
    part(this.root, POST_GEO, WOOD_DARK, 0.55, 0.46, 0, -0.03, 0, 0.06);
    part(this.root, BEAM_GEO, WOOD_DARK, 0, 0.9, 0, 0, 0, 0.03);
    const count = Math.max(maxCount, 1);
    const span = Math.min(1.0, 0.16 * count);
    for (let i = 0; i < maxCount; i++) {
      const fish = makeFish(i);
      const x = count === 1 ? 0 : -span * 0.5 + (span * i) / (count - 1);
      fish.position.set(x, 0.76 - (i % 2) * 0.05, 0.03);
      fish.rotation.z = -Math.PI / 2 + (i % 2 === 0 ? 0.12 : -0.1);
      fish.visible = false;
      this.root.add(fish);
      this.fish.push(fish);
    }
  }

  public setCount(count: number): void {
    const n = Math.min(Math.max(Math.round(count), 0), this.fish.length);
    for (let i = 0; i < this.fish.length; i++) this.fish[i].visible = i < n;
  }
}

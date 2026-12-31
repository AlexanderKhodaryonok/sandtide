import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  BARK, FISH_BLUE, FISH_EYE, FISH_SILVER, GOLD, GOLD_DARK, LOG_END, SLATE, SLATE_LIGHT,
  WOOD_DARK, makeCaneSheaf, makeWheatSheaf, part, standardMaterial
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

const ORE_GEO = new RoundedBoxGeometry(0.25, 0.19, 0.23, 2, 0.055);
const ORE_RUST = standardMaterial(0xb45309, 0.9, 0.12);
const ORE_DARK = standardMaterial(0x7c2d12, 0.94, 0.08);

/** Rusty iron-ore chunks revealed bottom-up; one IronOre unit per piece. */
export class IronOrePile extends BlockPile {
  public constructor(maxCount: number) {
    super(maxCount, [ORE_RUST, ORE_DARK], ORE_GEO, 0.13, 0.155);
  }
}

const NUGGET_GEO = new RoundedBoxGeometry(0.23, 0.15, 0.19, 2, 0.065);
const NUGGET_LIGHT = standardMaterial(0xfde047, 0.36, 0.55, false, true);
NUGGET_LIGHT.emissive.setHex(0xfacc15);
NUGGET_LIGHT.emissiveIntensity = 0.22;
const NUGGET_DARK = standardMaterial(0xd97706, 0.4, 0.5, false, true);
NUGGET_DARK.emissive.setHex(0xb45309);
NUGGET_DARK.emissiveIntensity = 0.14;

/** Chunky gold nuggets revealed bottom-up; one Gold unit per piece. */
export class GoldNuggetPile extends BlockPile {
  public constructor(maxCount: number) {
    super(maxCount, [NUGGET_LIGHT, NUGGET_DARK, GOLD], NUGGET_GEO, 0.13, 0.13);
  }
}

const DOUBLOON_GEO = new THREE.CylinderGeometry(0.066, 0.066, 0.021, 12);
const DOUBLOON_LIGHT = standardMaterial(0xfbbf24, 0.34, 0.62, false, true);
DOUBLOON_LIGHT.emissive.setHex(0xd97706);
DOUBLOON_LIGHT.emissiveIntensity = 0.26;
const DOUBLOON_DARK = standardMaterial(0xd97706, 0.38, 0.56, false, true);
DOUBLOON_DARK.emissive.setHex(0xb45309);
DOUBLOON_DARK.emissiveIntensity = 0.18;

/** Stacks of gold piastres revealed bottom-up; one Doubloons unit per coin. */
export class DoubloonPile {
  public readonly root = new THREE.Group();
  private readonly pieces: THREE.Mesh[] = [];

  public constructor(maxCount: number) {
    for (let i = 0; i < maxCount; i++) {
      const column = i % 3;
      const layer = Math.floor(i / 3);
      const coin = new THREE.Mesh(
        DOUBLOON_GEO, (i + layer) % 2 === 0 ? DOUBLOON_LIGHT : DOUBLOON_DARK
      );
      coin.position.set(
        (column - 1) * 0.135 + (layer % 2) * 0.008,
        0.014 + layer * 0.024,
        (layer % 2 === 0 ? 0.012 : -0.014)
      );
      coin.rotation.y = i * 0.47;
      coin.rotation.z = ((i % 3) - 1) * 0.035;
      coin.visible = false;
      this.root.add(coin);
      this.pieces.push(coin);
    }
  }

  public setCount(count: number): void {
    const n = Math.min(Math.max(Math.round(count), 0), this.pieces.length);
    for (let i = 0; i < this.pieces.length; i++) this.pieces[i].visible = i < n;
  }
}

const CANE_SHEAF_HEIGHT = 0.46;

/** Tied bundles of sugar cane revealed bottom-up; one SugarCane unit per bundle. */
export class CanePile {
  public readonly root = new THREE.Group();
  private readonly bundles: THREE.Group[] = [];

  public constructor(maxCount: number) {
    for (let i = 0; i < maxCount; i++) {
      const bundle = makeCaneSheaf(CANE_SHEAF_HEIGHT, i);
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

const GRAIN_SHEAF_HEIGHT = 0.42;

/** Tied golden wheat sheaves revealed bottom-up; one Grain unit per sheaf. */
export class GrainPile {
  public readonly root = new THREE.Group();
  private readonly sheaves: THREE.Group[] = [];

  public constructor(maxCount: number) {
    for (let i = 0; i < maxCount; i++) {
      const group = makeWheatSheaf(GRAIN_SHEAF_HEIGHT, i + 3);
      const column = i % 2;
      const row = Math.floor(i / 2);
      group.position.set(column === 0 ? -0.105 : 0.105, 0, -0.28 + row * 0.19);
      group.rotation.y = 0.3 * ((i % 3) - 1);
      group.rotation.z = 0.08 * ((i % 2) * 2 - 1);
      group.visible = false;
      this.root.add(group);
      this.sheaves.push(group);
    }
  }

  public setCount(count: number): void {
    const n = Math.min(Math.max(Math.round(count), 0), this.sheaves.length);
    for (let i = 0; i < this.sheaves.length; i++) this.sheaves[i].visible = i < n;
  }
}

const FISH_BODY_GEO = new THREE.SphereGeometry(0.085, 10, 8);
const FISH_TAIL_GEO = new THREE.ConeGeometry(0.055, 0.11, 6);
const FISH_EYE_GEO = new THREE.SphereGeometry(0.012, 6, 5);
const POST_GEO = new THREE.BoxGeometry(0.075, 0.92, 0.075);
const BEAM_GEO = new THREE.BoxGeometry(1.25, 0.07, 0.07);

export function makeFish(index: number): THREE.Group {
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

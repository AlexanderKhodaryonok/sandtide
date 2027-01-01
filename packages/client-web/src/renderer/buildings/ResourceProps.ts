import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  BARK, FISH_BLUE, FISH_EYE, FISH_SILVER, GOLD, GOLD_DARK, LOG_END, ROPE, SLATE, SLATE_LIGHT,
  WOOD_DARK, makeCaneSheaf, makeWheatSheaf, part, standardMaterial
} from "./BuildingParts";
import { PIG_MATERIAL, PIG_PINK, pigStaticGeometry } from "./PigFigure";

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

const PIG_PILE_GEO = pigStaticGeometry(PIG_PINK);

/** Tidy pigpen stack revealed bottom-up; one Pig unit per bandana pig. */
export class PigPile {
  public readonly root = new THREE.Group();
  private readonly pigs: THREE.Mesh[] = [];

  public constructor(maxCount: number) {
    for (let i = 0; i < maxCount; i++) {
      const layer = Math.floor(i / 2);
      const column = i % 2;
      const pig = new THREE.Mesh(PIG_PILE_GEO, PIG_MATERIAL);
      pig.scale.setScalar(0.46);
      pig.position.set(
        column === 0 ? -0.085 : 0.085,
        layer * 0.155,
        (layer % 2 === 0 ? 0.02 : -0.02) + (column === 0 ? 0.01 : -0.012)
      );
      pig.rotation.y = (column === 0 ? 1 : -1) * (Math.PI * 0.5) + (i % 3 - 1) * 0.12;
      pig.visible = false;
      this.root.add(pig);
      this.pigs.push(pig);
    }
  }

  public setCount(count: number): void {
    const n = Math.min(Math.max(Math.round(count), 0), this.pigs.length);
    for (let i = 0; i < this.pigs.length; i++) this.pigs[i].visible = i < n;
  }
}

const FLOUR_SACK_GEO = new THREE.LatheGeometry([
  new THREE.Vector2(0.001, 0), new THREE.Vector2(0.074, 0), new THREE.Vector2(0.108, 0.038),
  new THREE.Vector2(0.118, 0.095), new THREE.Vector2(0.102, 0.15), new THREE.Vector2(0.062, 0.195),
  new THREE.Vector2(0.038, 0.21)
], 8);
const FLOUR_RUFFLE_GEO = new THREE.CylinderGeometry(0.055, 0.035, 0.034, 7);
const FLOUR_TIE_GEO = new THREE.TorusGeometry(0.041, 0.011, 5, 9);
const FLOUR_PATCH_GEO = new THREE.BoxGeometry(0.07, 0.055, 0.012);
const FLOUR_LABEL_GEO = new THREE.BoxGeometry(0.042, 0.024, 0.014);
export const FLOUR_SACK = standardMaterial(0xe7d5b3, 0.94, 0.01, false, true);
const FLOUR_SACK_SHADE = standardMaterial(0xd0bb95, 0.95, 0.01, false, true);
const FLOUR_TIE = standardMaterial(0x9c6b3c, 0.92, 0.01, false, true);
const FLOUR_LABEL = standardMaterial(0xb45309, 0.9, 0.02, false, true);

/** A plump tied, patched flour sack standing on y = 0, centred on its origin. */
export function makeFlourSack(variant = 0): THREE.Group {
  const sack = new THREE.Group();
  const body = part(
    sack, FLOUR_SACK_GEO, (variant & 1) === 0 ? FLOUR_SACK : FLOUR_SACK_SHADE,
    0, 0, 0, 0, 0.2 * variant, 0.03 * ((variant % 3) - 1)
  );
  body.scale.set(1.02, 1, 0.84);
  const ruffle = part(sack, FLOUR_RUFFLE_GEO, FLOUR_SACK_SHADE,
    0.004, 0.222, 0, 0.04, 0, 0.1 * ((variant % 2) * 2 - 1));
  ruffle.scale.set(1.1, 1, 0.9);
  part(sack, FLOUR_TIE_GEO, FLOUR_TIE, 0.003, 0.202, 0, Math.PI / 2, 0, 0.07);
  const patch = part(
    sack, FLOUR_PATCH_GEO, FLOUR_SACK_SHADE,
    0.004, 0.108, 0.095 * (variant % 2 === 0 ? 1 : -1), 0, 0.2 * variant, 0.15 * (variant % 2 === 0 ? 1 : -1)
  );
  patch.scale.setScalar(0.85);
  const label = part(sack, FLOUR_LABEL_GEO, FLOUR_LABEL, 0.004, 0.093, 0.095);
  label.rotation.z = 0.08;
  return sack;
}

/** Two-column stack of flour sacks revealed bottom-up; one Flour unit per sack. */
export class FlourSackPile {
  public readonly root = new THREE.Group();
  private readonly sacks: THREE.Group[] = [];

  public constructor(maxCount: number, spacing = 0.12, rise = 0.115) {
    for (let i = 0; i < maxCount; i++) {
      const layer = Math.floor(i / 2);
      const column = i % 2;
      const sack = makeFlourSack(i);
      sack.scale.setScalar(0.68);
      sack.position.set(
        column === 0 ? -spacing : spacing,
        layer * rise,
        (layer % 2 === 0 ? 0.015 : -0.015)
      );
      sack.rotation.y = 0.18 * ((i % 3) - 1);
      sack.visible = false;
      this.root.add(sack);
      this.sacks.push(sack);
    }
  }

  public setCount(count: number): void {
    const n = Math.min(Math.max(Math.round(count), 0), this.sacks.length);
    for (let i = 0; i < this.sacks.length; i++) this.sacks[i].visible = i < n;
  }
}

const HARDTACK_TOP = standardMaterial(0xe3b563, 0.9, 0.01, false, true);
const HARDTACK_RIM = standardMaterial(0xb97732, 0.94, 0.01, false, true);
const HARDTACK_DOCK = standardMaterial(0x8a5424, 0.96, 0.01, false, true);
const HARDTACK_GEO = new THREE.CylinderGeometry(0.098, 0.108, 0.042, 12);
const HARDTACK_DOCK_GEO = new THREE.CylinderGeometry(0.012, 0.014, 0.008, 6);
const HARDTACK_MATS = [HARDTACK_RIM, HARDTACK_TOP, HARDTACK_RIM];
const HARDTACK_DOCKS: readonly (readonly [number, number])[] = [
  [-0.042, -0.02], [0.042, -0.02], [0, 0.044], [-0.026, 0.025], [0.026, 0.025]
];

/** One thick, round, docked ship's biscuit; origin at the bottom face. */
export function makeHardtack(index = 0): THREE.Group {
  const biscuit = new THREE.Group();
  const body = new THREE.Mesh(HARDTACK_GEO, HARDTACK_MATS);
  body.position.y = 0.021;
  body.rotation.y = index * 0.63;
  body.castShadow = true;
  biscuit.add(body);
  for (let i = 0; i < HARDTACK_DOCKS.length; i++) {
    const [x, z] = HARDTACK_DOCKS[i];
    const angle = index * 0.63;
    const dock = new THREE.Mesh(HARDTACK_DOCK_GEO, HARDTACK_DOCK);
    dock.position.set(
      x * Math.cos(angle) + z * Math.sin(angle),
      0.044,
      -x * Math.sin(angle) + z * Math.cos(angle)
    );
    biscuit.add(dock);
  }
  return biscuit;
}

/** Shallow stack of round hardtacks revealed bottom-up; two biscuits per unit pair. */
export class HardtackPile {
  public readonly root = new THREE.Group();
  private readonly biscuits: THREE.Group[] = [];

  public constructor(maxCount: number) {
    for (let i = 0; i < maxCount; i++) {
      const layer = Math.floor(i / 2);
      const column = i % 2;
      const biscuit = makeHardtack(i);
      biscuit.position.set(
        column === 0 ? -0.108 : 0.108,
        0.004 + layer * 0.041,
        (column === 0 ? -0.026 : 0.032) + (layer % 2) * 0.018
      );
      biscuit.rotation.z = (column === 0 ? 1 : -1) * 0.025;
      biscuit.visible = false;
      this.root.add(biscuit);
      this.biscuits.push(biscuit);
    }
  }

  public setCount(count: number): void {
    const n = Math.min(Math.max(Math.round(count), 0), this.biscuits.length);
    for (let i = 0; i < this.biscuits.length; i++) this.biscuits[i].visible = i < n;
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

const SALT_PORK_MEAT = standardMaterial(0xa8433a, 0.86, 0.02, false, true);
const SALT_PORK_FAT = standardMaterial(0xe8cfae, 0.9, 0.01, false, true);
const SALT_PORK_RIND = standardMaterial(0x7a2f2a, 0.88, 0.03, false, true);
const SALT_PORK_BONE = standardMaterial(0xf1e4c9, 0.82, 0.01, false, true);
const SALT_PORK_GEO = new THREE.SphereGeometry(0.105, 10, 7);
const SALT_PORK_BONE_GEO = new THREE.CylinderGeometry(0.018, 0.026, 0.11, 6);
const SALT_PORK_TWINE_GEO = new THREE.TorusGeometry(0.076, 0.012, 5, 10);

/** One bone-in cured ham, rind-side out and tied with butcher's twine. */
export function makeSaltPork(index = 0): THREE.Group {
  const ham = new THREE.Group();
  const meat = part(ham, SALT_PORK_GEO, SALT_PORK_MEAT, 0, 0.078, 0, 0, 0, 0);
  meat.scale.set(1.22, 0.82, 0.85);
  const rind = part(ham, SALT_PORK_GEO, SALT_PORK_RIND, 0.012, 0.112, -0.018, 0, 0, 0.1);
  rind.scale.set(0.92, 0.42, 0.7);
  const fat = part(ham, SALT_PORK_GEO, SALT_PORK_FAT, -0.018, 0.066, 0.055 * (index % 2 === 0 ? 1 : -1), 0, 0, 0);
  fat.scale.set(0.62, 0.36, 0.25);
  const bone = part(ham, SALT_PORK_BONE_GEO, SALT_PORK_BONE, 0.145, 0.083, 0, 0, 0, -0.42);
  bone.scale.set(0.62, 0.85, 0.62);
  part(ham, SALT_PORK_TWINE_GEO, ROPE, 0.01, 0.078, 0, 0, 0.3, Math.PI / 2);
  return ham;
}

/** Crooked stack of cured hams revealed bottom-up; one SaltPork unit per ham. */
export class SaltPorkPile {
  public readonly root = new THREE.Group();
  private readonly hams: THREE.Group[] = [];

  public constructor(maxCount: number) {
    for (let i = 0; i < maxCount; i++) {
      const layer = Math.floor(i / 2);
      const column = i % 2;
      const ham = makeSaltPork(i);
      ham.position.set(
        column === 0 ? -0.115 : 0.115,
        0.006 + layer * 0.105,
        (column === 0 ? 0.02 : -0.018) + (layer % 2) * 0.015
      );
      ham.rotation.y = (column === 0 ? 0.12 : -0.1) + (i % 3 - 1) * 0.08;
      ham.scale.setScalar(0.78);
      ham.visible = false;
      this.root.add(ham);
      this.hams.push(ham);
    }
  }

  public setCount(count: number): void {
    const n = Math.min(Math.max(Math.round(count), 0), this.hams.length);
    for (let i = 0; i < this.hams.length; i++) this.hams[i].visible = i < n;
  }
}

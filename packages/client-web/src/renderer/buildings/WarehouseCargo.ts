import {
  BuildingType, RESOURCE_ORDER, ResourceType, getBuildingDef
} from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  BallPile, CANVAS, CANVAS_DARK, CHARCOAL, PLANK, PlankStack, UNIT_BOX_GEO,
  WOOD, WOOD_DARK, WOOD_PALE, makeBarrel, makeCrate, part
} from "./BuildingParts";
import {
  CanePile, CoalPile, DoubloonPile, FishRack, FlourSackPile, GoldNuggetPile, GrainPile,
  GranitePile, HardtackPile, IronOrePile, IronPile, LogPile, PigPile, SaltPorkPile
} from "./ResourceProps";

const CAPACITY = getBuildingDef(BuildingType.Warehouse).outputBufferMax;
const BAY_CAPACITY = CAPACITY / Math.max(1, RESOURCE_ORDER.length);

const BAY_BASE_GEO = new RoundedBoxGeometry(0.52, 0.045, 0.38, 2, 0.018);
const FLAG_POLE_GEO = new THREE.CylinderGeometry(0.02, 0.028, 1, 6);
const FLAG_GEO = new THREE.BoxGeometry(0.19, 0.12, 0.022);
const GAUGE_PLATE_GEO = new THREE.BoxGeometry(0.09, 0.42, 0.045);
const GAUGE_FILL_GEO = new THREE.BoxGeometry(0.06, 1, 0.03);
const BARREL_BAND_GEO = new THREE.TorusGeometry(0.15, 0.022, 5, 14);

const CARGO_BARRELS: readonly THREE.Material[] = [
  WOOD, WOOD_PALE, CANVAS_DARK, WOOD_DARK, WOOD_PALE
];
const CARGO_CRATES: readonly THREE.Material[] = [
  WOOD_PALE, PLANK, CANVAS, CANVAS_DARK, WOOD_PALE
];

export interface StockPile {
  readonly root: THREE.Group;
  readonly maxCount: number;
  setCount(count: number): void;
}

interface TogglePile {
  readonly root: THREE.Group;
  setCount(count: number): void;
}

function makePiecePile(pieces: THREE.Object3D[]): StockPile {
  const root = new THREE.Group();
  for (const piece of pieces) {
    piece.visible = false;
    root.add(piece);
  }
  return {
    root, maxCount: pieces.length,
    setCount(count: number): void {
      const n = Math.min(Math.max(Math.round(count), 0), pieces.length);
      for (let i = 0; i < pieces.length; i++) pieces[i].visible = i < n;
    }
  };
}

function makePyramidPile(
  rows: readonly number[], spacing: number, step: number,
  build: (index: number) => THREE.Object3D
): StockPile {
  const pieces: THREE.Object3D[] = [];
  let index = 0;
  for (let layer = 0; layer < rows.length; layer++) {
    const row = rows[layer];
    for (let col = 0; col < row; col++) {
      const piece = build(index);
      piece.position.set(
        (col - (row - 1) * 0.5) * spacing, layer * step, ((index % 2) * 2 - 1) * 0.012
      );
      piece.rotation.y = (((index * 37) % 9) - 4) * 0.07;
      pieces.push(piece);
      index++;
    }
  }
  return makePiecePile(pieces);
}

function makeBarrelPile(accent: THREE.Material): StockPile {
  return makePyramidPile([3, 2, 1], 0.17, 0.17, (index) => {
    const barrel = makeBarrel(true, index % 2 === 0 ? WOOD : WOOD_PALE);
    barrel.scale.setScalar(0.56);
    const band = part(barrel, BARREL_BAND_GEO, accent, 0, 0.18, 0, Math.PI / 2);
    band.scale.set(1.02, 1.02, 1);
    return barrel;
  });
}

function makeCratePile(body: THREE.Material, trim: THREE.Material): StockPile {
  return makePyramidPile([3, 2, 1], 0.17, 0.16, (index) => {
    const crate = makeCrate(body, trim);
    crate.scale.setScalar(0.54);
    return crate;
  });
}

function pileOf(target: TogglePile, maxCount: number, scale: number, zOffset = 0): StockPile {
  target.root.scale.setScalar(scale);
  target.root.position.z = zOffset;
  return {
    root: target.root, maxCount,
    setCount(count: number): void { target.setCount(count); }
  };
}

function makeResourcePile(type: ResourceType, accent: THREE.Material): StockPile {
  switch (type) {
    case ResourceType.Planks: return pileOf(new PlankStack(8), 8, 0.6);
    case ResourceType.Logs: return pileOf(new LogPile(6), 6, 0.68);
    case ResourceType.SugarCane: return pileOf(new CanePile(6), 6, 0.7, 0.04);
    case ResourceType.Rum: return makeBarrelPile(accent);
    case ResourceType.Coal: return pileOf(new CoalPile(6), 6, 0.84);
    case ResourceType.IronOre: return pileOf(new IronOrePile(6), 6, 0.74);
    case ResourceType.Iron: return pileOf(new IronPile(6), 6, 0.7);
    case ResourceType.Cannonballs: return pileOf(new BallPile(10), 10, 0.56);
    case ResourceType.Granite: return pileOf(new GranitePile(6), 6, 0.72);
    case ResourceType.Fish: return pileOf(new FishRack(6), 6, 0.4);
    case ResourceType.Bread: return makeCratePile(CANVAS, accent);
    case ResourceType.CrabMeat: return makeCratePile(CANVAS_DARK, accent);
    case ResourceType.Gold: return pileOf(new GoldNuggetPile(6), 6, 0.74, 0.03);
    case ResourceType.Doubloons: return pileOf(new DoubloonPile(6), 6, 0.92, 0.03);
    case ResourceType.Grain: return pileOf(new GrainPile(6), 6, 0.72, 0.04);
    case ResourceType.Pig: return pileOf(new PigPile(6), 6, 0.86, 0.02);
    case ResourceType.Flour: return pileOf(new FlourSackPile(6), 6, 0.72);
    case ResourceType.Hardtack: return pileOf(new HardtackPile(6), 6, 0.78);
    case ResourceType.SaltPork: return pileOf(new SaltPorkPile(6), 6, 0.74);
    default: return makeCratePile(WOOD_PALE, accent);
  }
}

/** One colour-coded resource pallet with its own flag and fill gauge. */
export class ResourceBay {
  public readonly root = new THREE.Group();
  private readonly pile: StockPile;
  private readonly fill: THREE.Mesh;

  public constructor(type: ResourceType, accent: THREE.Material, flip: boolean) {
    const side = flip ? 1 : -1;
    part(this.root, BAY_BASE_GEO, WOOD, 0, 0.025, 0, 0.01, 0, 0.012);
    const stripe = part(this.root, UNIT_BOX_GEO, accent, 0, 0.032, 0.18, 0, 0, 0.015);
    stripe.scale.set(0.46, 0.045, 0.03);

    const pole = part(
      this.root, FLAG_POLE_GEO, WOOD_DARK, 0.24 * side, 0.44, 0.15, 0.03, 0, 0.03 * side
    );
    pole.scale.y = 0.88;
    part(this.root, FLAG_GEO, accent, 0.15 * side, 0.77, 0.15, 0, 0.15, 0.04 * side);
    part(this.root, GAUGE_PLATE_GEO, CHARCOAL, 0.24 * side, 0.36, 0.17, 0, 0, 0.02);
    this.fill = part(this.root, GAUGE_FILL_GEO, accent, 0.24 * side, 0.18, 0.2, 0, 0, 0.02);
    this.fill.visible = false;

    this.pile = makeResourcePile(type, accent);
    this.pile.root.position.y = 0.048;
    this.pile.root.position.z -= 0.02;
    this.root.add(this.pile.root);
  }

  public setStock(count: number): void {
    const ratio = Math.min(Math.max(count / BAY_CAPACITY, 0), 1);
    const height = ratio * 0.34;
    this.fill.visible = ratio > 0;
    this.fill.scale.y = Math.max(height, 0.0001);
    this.fill.position.y = 0.18 + height * 0.5;
    const shown = count > 0 ? Math.max(1, Math.ceil(ratio * this.pile.maxCount)) : 0;
    this.pile.setCount(Math.min(shown, this.pile.maxCount));
  }
}

/** One piece of the multicolour loading pile under the crane hook. */
export function makeCargoPiece(index: number, accent: THREE.Material): THREE.Group {
  const barrel = index % 2 === 0;
  const piece = barrel
    ? makeBarrel(index % 3 === 0, CARGO_BARRELS[index % CARGO_BARRELS.length])
    : makeCrate(CARGO_CRATES[index % CARGO_CRATES.length], accent);
  if (barrel) {
    const band = part(piece, BARREL_BAND_GEO, accent, 0, 0.18, 0, Math.PI / 2);
    band.scale.set(1.02, 1.02, 1);
  }
  piece.scale.setScalar(barrel ? 0.58 : 0.55);
  return piece;
}

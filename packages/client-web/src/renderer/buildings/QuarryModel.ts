import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  CANVAS, CANVAS_DARK, IRON, IRON_LIGHT, ROPE, RUST, SCARLET, SLATE, SLATE_DARK,
  SLATE_LIGHT, TUNNEL_DARK, UNIT_BOX_GEO, WOOD, WOOD_DARK, WOOD_PALE,
  addBeam, addChain, addCrookedDeck, addRope, disableShadows, enableShadows,
  makeBarrel, makeCrate, part
} from "./BuildingParts";
import { GranitePile } from "./ResourceProps";

const INPUT_MAX = getBuildingDef(BuildingType.Quarry).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.Quarry).outputBufferMax;

const DECK_TOP = 0.09;
/** Linear scale that doubles the model's footprint area (hammock and awning included). */
export const QUARRY_MODEL_SCALE = Math.SQRT2;

/** Local anchors shared with the quarryman renderer, already scaled to building-root cells. */
export const QUARRY_DECK_TOP = DECK_TOP * QUARRY_MODEL_SCALE;
export const QUARRY_HAMMOCK = {
  x: -0.82 * QUARRY_MODEL_SCALE,
  y: (DECK_TOP + 0.52) * QUARRY_MODEL_SCALE,
  z: 0.20 * QUARRY_MODEL_SCALE,
  yaw: -Math.PI / 2
} as const;
export const QUARRY_PICKUP = {
  x: 0.32 * QUARRY_MODEL_SCALE, z: 0.56 * QUARRY_MODEL_SCALE
} as const;
export const QUARRY_OUTPUT = {
  x: 0.68 * QUARRY_MODEL_SCALE, z: 0.60 * QUARRY_MODEL_SCALE
} as const;
export const QUARRY_GATE = {
  x: 0.02 * QUARRY_MODEL_SCALE, z: 0.92 * QUARRY_MODEL_SCALE
} as const;

// Shed shell and roof pieces.
const SHED_BASE_GEO = new RoundedBoxGeometry(1.04, 0.18, 0.70, 2, 0.035);
const SHED_CORE_GEO = new RoundedBoxGeometry(0.92, 0.62, 0.58, 2, 0.04);
const WALL_PLANK_GEO = new RoundedBoxGeometry(0.135, 0.64, 0.045, 2, 0.012);
const POST_GEO = new RoundedBoxGeometry(0.085, 0.70, 0.085, 2, 0.02);
const LINTEL_GEO = new RoundedBoxGeometry(1.10, 0.085, 0.095, 2, 0.02);
const ROOF_FRONT_GEO = new RoundedBoxGeometry(1.12, 0.075, 0.56, 2, 0.025);
const ROOF_BACK_GEO = new RoundedBoxGeometry(1.04, 0.075, 0.52, 2, 0.025);
const ROOF_RIDGE_GEO = new RoundedBoxGeometry(1.18, 0.07, 0.10, 2, 0.02);
const ROOF_PATCH_GEO = new RoundedBoxGeometry(0.34, 0.028, 0.26, 1, 0.012);
const AWNING_GEO = new RoundedBoxGeometry(0.64, 0.035, 0.50, 2, 0.015);
const AWNING_PATCH_GEO = new RoundedBoxGeometry(0.22, 0.024, 0.20, 1, 0.01);
const BENCH_GEO = new RoundedBoxGeometry(0.44, 0.055, 0.20, 2, 0.015);

// Quarry yard pieces.
const BLOCK_BIG_GEO = new RoundedBoxGeometry(0.44, 0.36, 0.40, 2, 0.055);
const BLOCK_MED_GEO = new RoundedBoxGeometry(0.28, 0.24, 0.26, 2, 0.04);
const BLOCK_SMALL_GEO = new RoundedBoxGeometry(0.19, 0.16, 0.18, 2, 0.035);
const RUBBLE_GEO = new RoundedBoxGeometry(0.12, 0.09, 0.10, 1, 0.025);
const HOIST_PULLEY_GEO = new THREE.CylinderGeometry(0.065, 0.065, 0.05, 10);
const HOIST_HOOK_GEO = new THREE.TorusGeometry(0.05, 0.016, 5, 10, Math.PI * 1.4);

// Hammock.
const HAMMOCK_SEGMENT_GEO = new RoundedBoxGeometry(0.12, 0.022, 0.20, 2, 0.012);
const HAMMOCK_BAR_GEO = new THREE.CylinderGeometry(0.018, 0.018, 0.23, 7);

// Hanging sign with crossed pickaxes.
const SIGN_BOARD_GEO = new RoundedBoxGeometry(0.36, 0.20, 0.04, 2, 0.02);
const SIGN_HANDLE_GEO = new THREE.CylinderGeometry(0.012, 0.015, 0.24, 6);
const SIGN_HEAD_GEO = new RoundedBoxGeometry(0.13, 0.04, 0.03, 1, 0.012);
const SIGN_TIP_GEO = new THREE.ConeGeometry(0.028, 0.075, 4);
const SIGN_NAIL_GEO = new THREE.SphereGeometry(0.016, 6, 4);

// Spare pickaxe leaning on the shed wall.
const SPARE_PICK_HEAD_GEO = new RoundedBoxGeometry(0.32, 0.07, 0.07, 1, 0.022);
const SPARE_PICK_TIP_GEO = new THREE.ConeGeometry(0.042, 0.14, 4);

/**
 * Surface quarry: a crooked timber stonecutter's shed on a granite plinth with a
 * patched roof, sail awning and hammock in the shade, a tripod hoist over split
 * granite blocks, a hanging crossed-pickaxes sign and food/granite buffers.
 */
class QuarryModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly crates: THREE.Group[] = [];
  private readonly granite = new GranitePile(OUTPUT_MAX);
  private readonly signPivot = new THREE.Group();

  public constructor() {
    this.root.scale.setScalar(QUARRY_MODEL_SCALE);
    addCrookedDeck(this.root, 6, WOOD_DARK, WOOD);
    this.addShed();
    this.addYard();
    this.addHammock();
    this.addSign();
    this.addSparePick();
    this.addBuffers();

    enableShadows(this.root);
    for (const crate of this.crates) disableShadows(crate);
    disableShadows(this.granite.root);
    disableShadows(this.signPivot);
  }

  private addShed(): void {
    // Dark interior core on a rough granite plinth.
    part(this.root, SHED_BASE_GEO, SLATE_DARK, -0.27, DECK_TOP + 0.09, -0.43, 0, 0.015, 0.012);
    part(this.root, SHED_CORE_GEO, TUNNEL_DARK, -0.27, DECK_TOP + 0.49, -0.43, 0, 0.01, -0.008);

    // Crooked front wall planks split around the wide open work bay.
    for (let i = 0; i < 3; i++) {
      part(
        this.root, WALL_PLANK_GEO, i === 1 ? WOOD : i === 0 ? WOOD_DARK : WOOD_PALE,
        -0.69 + i * 0.08, DECK_TOP + 0.49 + (i % 2) * 0.012, -0.14,
        0.01 * ((i % 2) * 2 - 1), 0.02, ((i % 3) - 1) * 0.02
      );
      part(
        this.root, WALL_PLANK_GEO, i === 1 ? WOOD_DARK : i === 0 ? WOOD_PALE : WOOD,
        -0.01 + i * 0.08, DECK_TOP + 0.49 - (i % 2) * 0.01, -0.14,
        0.012 * ((i % 2) * 2 - 1), -0.015, (1 - i) * 0.018
      );
    }
    // Side cladding on the visible right wall and a couple of left boards.
    for (let i = 0; i < 4; i++) {
      part(
        this.root, WALL_PLANK_GEO, i % 3 === 0 ? WOOD_PALE : i % 2 === 0 ? WOOD : WOOD_DARK,
        0.20, DECK_TOP + 0.49 + (i % 2) * 0.008, -0.64 + i * 0.13,
        -0.01, Math.PI / 2 + 0.015 * ((i % 2) * 2 - 1), 0.018 * ((i % 3) - 1)
      );
    }
    part(this.root, WALL_PLANK_GEO, WOOD_DARK, -0.74, DECK_TOP + 0.49, -0.62, 0, Math.PI / 2, 0.025);
    part(this.root, WALL_PLANK_GEO, WOOD, -0.74, DECK_TOP + 0.48, -0.49, 0, Math.PI / 2, -0.02);

    // Corner posts and a sagging lintel over the open bay.
    part(this.root, POST_GEO, WOOD_DARK, -0.75, DECK_TOP + 0.50, -0.13, 0.02, 0.03, 0.035);
    part(this.root, POST_GEO, WOOD_DARK, 0.21, DECK_TOP + 0.49, -0.13, -0.02, -0.03, -0.03);
    part(this.root, LINTEL_GEO, WOOD_DARK, -0.27, DECK_TOP + 0.80, -0.12, 0, 0.01, 0.025);

    // Crooked gable roof with mismatched patches and a ridge beam.
    part(this.root, ROOF_FRONT_GEO, WOOD_DARK, -0.27, DECK_TOP + 0.93, -0.16, 0.68, 0.015, 0.018);
    part(this.root, ROOF_BACK_GEO, WOOD, -0.27, DECK_TOP + 0.93, -0.69, -0.68, -0.01, -0.02);
    part(this.root, ROOF_RIDGE_GEO, WOOD_DARK, -0.27, DECK_TOP + 1.11, -0.43, 0, 0.012, 0.03);
    part(this.root, ROOF_PATCH_GEO, CANVAS_DARK, -0.05, DECK_TOP + 0.985, -0.09, 0.68, 0.06, 0.08);
    part(this.root, ROOF_PATCH_GEO, WOOD_PALE, -0.52, DECK_TOP + 0.965, -0.66, -0.68, -0.05, -0.1)
      .scale.set(0.8, 1, 0.8);

    // Sail awning over the hammock, stretched from the shed to two crooked posts.
    addBeam(
      this.root, new THREE.Vector3(-0.88, DECK_TOP, 0.26),
      new THREE.Vector3(-0.84, DECK_TOP + 0.61, 0.24), 0.055, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(-0.26, DECK_TOP, 0.26),
      new THREE.Vector3(-0.30, DECK_TOP + 0.59, 0.24), 0.055, WOOD_DARK
    );
    part(this.root, AWNING_GEO, CANVAS_DARK, -0.57, DECK_TOP + 0.69, 0.04, 0.42, 0.02, -0.015);
    part(this.root, AWNING_PATCH_GEO, SCARLET, -0.60, DECK_TOP + 0.705, 0.04, 0.42, 0.02, -0.015);
    part(this.root, AWNING_PATCH_GEO, CANVAS, -0.42, DECK_TOP + 0.675, 0.10, 0.42, -0.08, 0.06)
      .scale.set(0.72, 1, 0.78);
    part(this.root, UNIT_BOX_GEO, RUST, -0.84, DECK_TOP + 0.615, 0.24)
      .scale.set(0.07, 0.045, 0.07);
    part(this.root, UNIT_BOX_GEO, RUST, -0.30, DECK_TOP + 0.595, 0.24)
      .scale.set(0.07, 0.045, 0.07);

    // Workbench, chisels and a partly dressed block visible through the bay.
    part(this.root, BENCH_GEO, WOOD_PALE, -0.27, DECK_TOP + 0.36, -0.05, 0, 0.04, 0.02);
    part(this.root, UNIT_BOX_GEO, WOOD_DARK, -0.43, DECK_TOP + 0.28, -0.03)
      .scale.set(0.055, 0.22, 0.055);
    part(this.root, UNIT_BOX_GEO, WOOD_DARK, -0.11, DECK_TOP + 0.28, -0.03)
      .scale.set(0.055, 0.22, 0.055);
    const benchBlock = part(
      this.root, BLOCK_SMALL_GEO, SLATE_LIGHT, -0.32, DECK_TOP + 0.47, -0.05, 0, 0.3, 0.06
    );
    benchBlock.scale.set(0.72, 0.72, 0.72);
    part(this.root, UNIT_BOX_GEO, RUST, -0.16, DECK_TOP + 0.405, 0.02, 0, 0.3, 0.4)
      .scale.set(0.022, 0.14, 0.022);
    part(this.root, UNIT_BOX_GEO, IRON_LIGHT, -0.19, DECK_TOP + 0.41, -0.01, 0, 0.2, -0.2)
      .scale.set(0.018, 0.15, 0.018);
  }

  private addYard(): void {
    // Big split granite block with rusty wedges driven into the crack.
    part(this.root, BLOCK_BIG_GEO, SLATE_LIGHT, 0.42, DECK_TOP + 0.19, -0.43, 0.03, 0.18, 0.05);
    part(this.root, BLOCK_MED_GEO, SLATE, 0.66, DECK_TOP + 0.13, -0.34, -0.04, -0.32, -0.12);
    const chip = part(this.root, BLOCK_SMALL_GEO, SLATE_LIGHT, 0.27, DECK_TOP + 0.085, -0.31, 0.08, 0.45, -0.1);
    chip.scale.set(0.8, 0.75, 0.8);
    part(this.root, UNIT_BOX_GEO, TUNNEL_DARK, 0.49, DECK_TOP + 0.36, -0.39, 0.02, 0.18, 0.04)
      .scale.set(0.022, 0.05, 0.22);
    part(this.root, UNIT_BOX_GEO, RUST, 0.46, DECK_TOP + 0.39, -0.39, 0, 0.18, 0.16)
      .scale.set(0.045, 0.11, 0.045);
    part(this.root, UNIT_BOX_GEO, RUST, 0.53, DECK_TOP + 0.39, -0.36, 0, 0.18, -0.12)
      .scale.set(0.045, 0.11, 0.045);

    // Stacked cut blocks at the back right.
    part(this.root, BLOCK_MED_GEO, SLATE_LIGHT, 0.80, DECK_TOP + 0.13, -0.64, 0, 0.12, 0.02);
    part(this.root, BLOCK_SMALL_GEO, SLATE, 0.73, DECK_TOP + 0.30, -0.66, 0.04, -0.22, -0.06);
    part(this.root, BLOCK_SMALL_GEO, SLATE_LIGHT, 0.86, DECK_TOP + 0.09, -0.45, 0, 0.35, 0.08)
      .scale.set(0.85, 0.85, 0.85);

    // Crooked tripod hoist lifting a dressed block on a short chain.
    const apex = new THREE.Vector3(0.53, 1.30, -0.40);
    addBeam(this.root, new THREE.Vector3(0.22, DECK_TOP, -0.52), apex, 0.06, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(0.84, DECK_TOP, -0.55), apex, 0.06, WOOD);
    addBeam(this.root, new THREE.Vector3(0.53, DECK_TOP, -0.10), apex, 0.06, WOOD_DARK);
    part(this.root, UNIT_BOX_GEO, RUST, apex.x, apex.y - 0.02, apex.z, 0, 0.2, 0.08)
      .scale.set(0.095, 0.08, 0.095);
    part(this.root, HOIST_PULLEY_GEO, IRON_LIGHT, 0.53, 1.23, -0.40, Math.PI / 2, 0, 0.1);
    addChain(
      this.root, new THREE.Vector3(0.53, 1.20, -0.40), new THREE.Vector3(0.53, 0.84, -0.40),
      0.02, 0, IRON
    );
    part(this.root, HOIST_HOOK_GEO, IRON, 0.53, 0.80, -0.40, 0, 0, 0.35);
    const hangingBlock = part(
      this.root, BLOCK_SMALL_GEO, SLATE_LIGHT, 0.53, 0.62, -0.40, 0.03, 0.3, 0.08
    );
    hangingBlock.scale.set(1.15, 1.15, 1.15);
    addRope(
      this.root, new THREE.Vector3(0.53, 0.76, -0.40), new THREE.Vector3(0.49, 0.70, -0.40), 0.012
    );
    addRope(
      this.root, new THREE.Vector3(0.53, 0.76, -0.40), new THREE.Vector3(0.57, 0.70, -0.40), 0.012
    );

    // Rubble chips scattered around the cutting floor.
    const rubble: readonly (readonly [number, number, number, number, number])[] = [
      [0.84, 0.10, 0.035, 0.4, 0.06], [0.30, -0.04, 0.03, -0.3, 0.08],
      [-0.03, -0.01, 0.04, 0.2, 0.05], [0.86, 0.33, 0.04, -0.5, 0.09],
      [0.12, -0.70, 0.035, 0.7, 0.05], [0.34, 0.38, 0.03, 0.1, 0.06]
    ];
    for (let i = 0; i < rubble.length; i++) {
      const r = rubble[i];
      const piece = part(
        this.root, RUBBLE_GEO, i % 2 === 0 ? SLATE : SLATE_LIGHT,
        r[0], DECK_TOP + r[2], r[1], 0.1 * (i - 2), r[3], 0.15 * ((i % 3) - 1)
      );
      piece.scale.setScalar(r[4] / 0.09);
    }

    // A small rum barrel tucked beside the shed.
    const barrel = makeBarrel(false);
    barrel.position.set(0.12, DECK_TOP, -0.04);
    barrel.rotation.y = 0.4;
    barrel.scale.setScalar(0.36);
    this.root.add(barrel);
  }

  private addHammock(): void {
    // Sagging striped cloth slung between the awning posts.
    const segments = 5;
    for (let i = 0; i < segments; i++) {
      const t = i / (segments - 1);
      const x = -0.80 + i * 0.11;
      const y = DECK_TOP + 0.47 - Math.sin(t * Math.PI) * 0.07;
      const slope = -Math.PI * 0.07 / 0.44 * Math.cos(t * Math.PI);
      const material = i === 1 || i === 3 ? SCARLET : CANVAS;
      part(this.root, HAMMOCK_SEGMENT_GEO, material, x, y, 0.20, 0.02 * (i - 2), 0, Math.atan(slope));
    }
    part(this.root, HAMMOCK_BAR_GEO, WOOD_PALE, -0.82, DECK_TOP + 0.47, 0.20, Math.PI / 2, 0, 0);
    part(this.root, HAMMOCK_BAR_GEO, WOOD_PALE, -0.34, DECK_TOP + 0.47, 0.20, Math.PI / 2, 0, 0);
    addRope(
      this.root, new THREE.Vector3(-0.82, DECK_TOP + 0.47, 0.20),
      new THREE.Vector3(-0.84, DECK_TOP + 0.585, 0.24), 0.014
    );
    addRope(
      this.root, new THREE.Vector3(-0.34, DECK_TOP + 0.47, 0.20),
      new THREE.Vector3(-0.30, DECK_TOP + 0.57, 0.24), 0.014
    );
    addRope(
      this.root, new THREE.Vector3(-0.82, DECK_TOP + 0.47, 0.20),
      new THREE.Vector3(-0.86, DECK_TOP + 0.56, 0.24), 0.014
    );
    addRope(
      this.root, new THREE.Vector3(-0.34, DECK_TOP + 0.47, 0.20),
      new THREE.Vector3(-0.28, DECK_TOP + 0.55, 0.24), 0.014
    );
  }

  private addSign(): void {
    this.signPivot.position.set(-0.27, DECK_TOP + 0.755, -0.055);
    this.root.add(this.signPivot);
    part(this.signPivot, SIGN_BOARD_GEO, WOOD_PALE, 0, -0.12, 0, 0.03, 0, 0.02);
    part(this.signPivot, ROOF_PATCH_GEO, WOOD_DARK, 0.0, -0.205, 0.021, 0.03, 0, 0.02)
      .scale.set(0.95, 0.45, 0.06);

    // Two crossed pickaxes painted as iron silhouettes on the board.
    for (const side of [-1, 1]) {
      const pick = new THREE.Group();
      pick.position.set(0, -0.12, 0.036);
      pick.rotation.z = side * 0.68;
      this.signPivot.add(pick);
      part(pick, SIGN_HANDLE_GEO, WOOD, 0, 0, 0);
      part(pick, SIGN_HEAD_GEO, IRON, 0, 0.105, 0.004, 0, 0, 0.08);
      part(pick, SIGN_TIP_GEO, IRON, 0.092, 0.108, 0.004, 0, 0, -Math.PI / 2);
      part(pick, SIGN_TIP_GEO, IRON, -0.092, 0.108, 0.004, 0, 0, Math.PI / 2);
    }
    for (const x of [-0.13, 0.13]) {
      for (const y of [-0.055, -0.185]) {
        part(this.signPivot, SIGN_NAIL_GEO, RUST, x, y, 0.026);
      }
    }
  }

  private addSparePick(): void {
    // A spare pickaxe leans against the shed's right corner post.
    addBeam(
      this.root, new THREE.Vector3(0.27, DECK_TOP, -0.06),
      new THREE.Vector3(0.20, DECK_TOP + 0.62, -0.09), 0.042, WOOD_PALE
    );
    part(this.root, SPARE_PICK_HEAD_GEO, IRON, 0.20, DECK_TOP + 0.62, -0.09, 0, 0, -0.11);
    part(this.root, SPARE_PICK_TIP_GEO, IRON_LIGHT, 0.37, DECK_TOP + 0.64, -0.09, 0, 0, -Math.PI / 2);
    part(this.root, SPARE_PICK_TIP_GEO, IRON_LIGHT, 0.03, DECK_TOP + 0.60, -0.09, 0, 0, Math.PI / 2);
    part(this.root, UNIT_BOX_GEO, RUST, 0.20, DECK_TOP + 0.62, -0.09, 0, 0, -0.11)
      .scale.set(0.075, 0.045, 0.085);
  }

  private addBuffers(): void {
    // Input buffer: food crates at the front left, two columns by two rows.
    for (let i = 0; i < INPUT_MAX; i++) {
      const crate = makeCrate();
      crate.scale.setScalar(0.7);
      const column = i % 2;
      const row = Math.floor(i / 2);
      crate.position.set(-0.80 + column * 0.255, DECK_TOP, 0.58 + row * 0.235);
      crate.rotation.y = (i - 1) * 0.08;
      crate.visible = false;
      this.root.add(crate);
      this.crates.push(crate);
    }

    // Output buffer / pickup point: granite pile at the front right.
    this.granite.root.position.set(QUARRY_OUTPUT.x, DECK_TOP, QUARRY_OUTPUT.z);
    this.granite.root.rotation.y = 0.08;
    this.granite.root.scale.setScalar(0.72);
    this.root.add(this.granite.root);
  }

  public sync(building: Building): void {
    const inputs = Math.round(building.getInputFill() * INPUT_MAX);
    for (let i = 0; i < this.crates.length; i++) {
      this.crates[i].visible = i < inputs;
    }
    this.granite.setCount(building.getOutputFill() * OUTPUT_MAX);
  }

  public animate(timeTicks: number, working: boolean): void {
    const amplitude = working ? 0.085 : 0.045;
    this.signPivot.rotation.z = Math.sin(timeTicks * 0.055) * amplitude;
    this.signPivot.rotation.x = Math.sin(timeTicks * 0.037 + 1.1) * 0.025;
  }
}

export function createQuarryModel(): BuildingModel {
  return new QuarryModel();
}

import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  IRON, SLATE, SLATE_DARK, SLATE_LIGHT, TUNNEL_DARK, WOOD_DARK, WOOD_PALE,
  disableShadows, enableShadows, makeCrate, part
} from "./BuildingParts";
import { GranitePile } from "./ResourceProps";

const INPUT_MAX = getBuildingDef(BuildingType.Quarry).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.Quarry).outputBufferMax;
const BASE_HEIGHT = 0.14;
const PORTAL_X = -0.34;
const CART_Z = 0.12;

const BASE_GEO = new RoundedBoxGeometry(1.9, BASE_HEIGHT, 1.9, 3, 0.05);
const CLIFF_GEO = new RoundedBoxGeometry(1.18, 0.85, 0.62, 3, 0.07);
const CLIFF_TOP_GEO = new RoundedBoxGeometry(0.6, 0.32, 0.48, 2, 0.05);
const CLIFF_TOP2_GEO = new RoundedBoxGeometry(0.4, 0.26, 0.42, 2, 0.05);
const TUNNEL_GEO = new THREE.BoxGeometry(0.44, 0.62, 0.05);
const PORTAL_POST_GEO = new THREE.BoxGeometry(0.09, 0.62, 0.1);
const PORTAL_LINTEL_GEO = new THREE.BoxGeometry(0.68, 0.11, 0.12);
const RAIL_GEO = new THREE.BoxGeometry(0.035, 0.025, 0.92);
const SLEEPER_GEO = new THREE.BoxGeometry(0.36, 0.03, 0.08);
const WHEEL_GEO = new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12);
const CART_FLOOR_GEO = new THREE.BoxGeometry(0.3, 0.04, 0.34);
const CART_WALL_X_GEO = new THREE.BoxGeometry(0.035, 0.2, 0.34);
const CART_WALL_Z_GEO = new THREE.BoxGeometry(0.32, 0.2, 0.035);
const CART_ROCK_GEO = new RoundedBoxGeometry(0.13, 0.09, 0.12, 1, 0.02);
const CUT_BLOCK_GEO = new RoundedBoxGeometry(0.44, 0.3, 0.4, 2, 0.04);
const CUT_BLOCK_TOP_GEO = new RoundedBoxGeometry(0.34, 0.24, 0.32, 2, 0.04);
const PICK_HANDLE_GEO = new THREE.BoxGeometry(0.07, 0.95, 0.07);
const PICK_HEAD_GEO = new THREE.BoxGeometry(0.62, 0.12, 0.12);
const PICK_TIP_GEO = new THREE.ConeGeometry(0.08, 0.2, 5);

/**
 * The quarry: a slate rock face with a timber-framed tunnel, rails and a
 * minecart, cut granite blocks, food crates for the input buffer and a granite
 * pile for the output buffer. A giant pickaxe swings while a cycle runs.
 */
class QuarryModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly crates: THREE.Group[] = [];
  private readonly granite = new GranitePile(OUTPUT_MAX);
  private readonly pick = new THREE.Group();
  private phase = 0;
  private lastTime: number | null = null;

  public constructor() {
    part(this.root, BASE_GEO, SLATE_DARK, 0, BASE_HEIGHT * 0.5, 0);

    part(this.root, CLIFF_GEO, SLATE, -0.24, BASE_HEIGHT + 0.425, -0.6);
    part(this.root, CLIFF_TOP_GEO, SLATE_LIGHT, -0.48, BASE_HEIGHT + 0.97, -0.6, 0, 0.3, 0);
    part(this.root, CLIFF_TOP2_GEO, SLATE, 0.1, BASE_HEIGHT + 0.94, -0.62, 0, -0.25, 0);
    part(this.root, TUNNEL_GEO, TUNNEL_DARK, PORTAL_X, 0.45, -0.295);
    for (const dx of [-0.26, 0.26]) {
      part(this.root, PORTAL_POST_GEO, WOOD_DARK, PORTAL_X + dx, 0.45, -0.255);
    }
    part(this.root, PORTAL_LINTEL_GEO, WOOD_DARK, PORTAL_X, 0.815, -0.255);

    for (const z of [-0.22, 0, 0.22, 0.44]) {
      part(this.root, SLEEPER_GEO, WOOD_DARK, PORTAL_X, BASE_HEIGHT + 0.015, z);
    }
    for (const dx of [-0.11, 0.11]) {
      part(this.root, RAIL_GEO, SLATE_LIGHT, PORTAL_X + dx, BASE_HEIGHT + 0.03 + 0.0125, 0.14);
    }
    this.addMinecart();

    part(this.root, CUT_BLOCK_GEO, SLATE_LIGHT, 0.64, BASE_HEIGHT + 0.15, -0.58, 0, 0.15, 0);
    part(
      this.root, CUT_BLOCK_TOP_GEO, SLATE, 0.62, BASE_HEIGHT + 0.3 + 0.1, -0.56, 0, -0.2, 0
    );

    // Giant pickaxe on a pivot at the rock face.
    this.pick.position.set(0.5, 0.9, -0.27);
    this.root.add(this.pick);
    part(this.pick, PICK_HANDLE_GEO, WOOD_PALE, 0.23, 0.15, 0.05, 0, 0, -0.55);
    part(this.pick, PICK_HEAD_GEO, IRON, 0.52, 0.47, 0.05, 0, 0, -0.55);
    part(this.pick, PICK_TIP_GEO, IRON, 0.82, 0.25, 0.05, 0, 0, -0.55 - Math.PI / 2);
    part(this.pick, PICK_TIP_GEO, IRON, 0.22, 0.69, 0.05, 0, 0, -0.55 + Math.PI / 2);

    // Input buffer: food crates at the front left.
    for (let i = 0; i < INPUT_MAX; i++) {
      const crate = makeCrate();
      crate.scale.setScalar(0.7);
      const column = i % 2;
      const row = Math.floor(i / 2);
      crate.position.set(-0.78 + column * 0.26, BASE_HEIGHT, 0.58 + row * 0.25);
      crate.rotation.y = (i - 1) * 0.08;
      crate.visible = false;
      this.root.add(crate);
      this.crates.push(crate);
    }

    // Output buffer: rough granite blocks at the front right.
    this.granite.root.position.set(0.56, BASE_HEIGHT, 0.43);
    this.granite.root.scale.setScalar(0.72);
    this.root.add(this.granite.root);

    enableShadows(this.root);
    for (const crate of this.crates) disableShadows(crate);
    disableShadows(this.granite.root);
    disableShadows(this.pick);
  }

  private addMinecart(): void {
    const cart = new THREE.Group();
    cart.position.set(PORTAL_X, BASE_HEIGHT, CART_Z);
    this.root.add(cart);
    for (const dx of [-0.17, 0.17]) {
      for (const dz of [-0.11, 0.11]) {
        part(cart, WHEEL_GEO, IRON, dx, 0.115, dz, 0, 0, Math.PI / 2);
      }
    }
    part(cart, CART_FLOOR_GEO, WOOD_DARK, 0, 0.19, 0);
    for (const dx of [-0.145, 0.145]) {
      part(cart, CART_WALL_X_GEO, WOOD_DARK, dx, 0.3, 0);
    }
    for (const dz of [-0.155, 0.155]) {
      part(cart, CART_WALL_Z_GEO, WOOD_DARK, 0, 0.3, dz);
    }
    part(cart, CART_ROCK_GEO, SLATE_LIGHT, -0.07, 0.26, -0.04, 0, 0.3, 0);
    part(cart, CART_ROCK_GEO, SLATE, 0.07, 0.26, 0.04, 0, -0.2, 0.1);
  }

  public sync(building: Building): void {
    const inputs = Math.round(building.getInputFill() * INPUT_MAX);
    for (let i = 0; i < this.crates.length; i++) {
      this.crates[i].visible = i < inputs;
    }
    this.granite.setCount(building.getOutputFill() * OUTPUT_MAX);
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) this.phase += elapsed * 0.16;
    this.pick.rotation.x = working ? Math.sin(this.phase * 2.8) * 0.42 - 0.1 : -0.1;
  }
}

export function createQuarryModel(): BuildingModel {
  return new QuarryModel();
}

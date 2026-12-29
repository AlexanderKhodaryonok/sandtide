import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  BALL,
  BallPile,
  IRON,
  SLATE,
  SLATE_DARK,
  SLATE_LIGHT,
  TUNNEL_DARK,
  WOOD_DARK,
  WOOD_PALE,
  disableShadows,
  enableShadows,
  makeBarrel,
  part
} from "./BuildingParts";

const INPUT_MAX = getBuildingDef(BuildingType.Quarry).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.Quarry).outputBufferMax;
const BASE_HEIGHT = 0.14;
const BARREL_SCALE = 0.75;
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
const CART_BALL_GEO = new THREE.SphereGeometry(0.06, 12, 8);
const CUT_BLOCK_GEO = new RoundedBoxGeometry(0.44, 0.3, 0.4, 2, 0.04);
const CUT_BLOCK_TOP_GEO = new RoundedBoxGeometry(0.34, 0.24, 0.32, 2, 0.04);
const PICK_HANDLE_GEO = new THREE.BoxGeometry(0.04, 0.5, 0.04);
const PICK_HEAD_GEO = new THREE.BoxGeometry(0.22, 0.055, 0.055);

/**
 * The quarry: a slate rock face with a timber-framed tunnel mouth, rails and a
 * minecart run out to the front, cut stone blocks on the right and a pickaxe leaning
 * by them. Rum barrels by the tunnel show the input buffer; the pile of cannonballs
 * out front grows with the output buffer.
 */
class QuarryModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly barrels: THREE.Group[] = [];
  private readonly balls = new BallPile();

  public constructor() {
    part(this.root, BASE_GEO, SLATE_DARK, 0, BASE_HEIGHT * 0.5, 0);

    // Rock face with the dark tunnel mouth and its timber portal.
    part(this.root, CLIFF_GEO, SLATE, -0.24, BASE_HEIGHT + 0.425, -0.6);
    part(this.root, CLIFF_TOP_GEO, SLATE_LIGHT, -0.48, BASE_HEIGHT + 0.97, -0.6, 0, 0.3, 0);
    part(this.root, CLIFF_TOP2_GEO, SLATE, 0.1, BASE_HEIGHT + 0.94, -0.62, 0, -0.25, 0);
    part(this.root, TUNNEL_GEO, TUNNEL_DARK, PORTAL_X, 0.45, -0.295);
    for (const dx of [-0.26, 0.26]) {
      part(this.root, PORTAL_POST_GEO, WOOD_DARK, PORTAL_X + dx, 0.45, -0.255);
    }
    part(this.root, PORTAL_LINTEL_GEO, WOOD_DARK, PORTAL_X, 0.815, -0.255);

    // Sleepers and rails running out of the tunnel.
    for (const z of [-0.22, 0, 0.22, 0.44]) {
      part(this.root, SLEEPER_GEO, WOOD_DARK, PORTAL_X, BASE_HEIGHT + 0.015, z);
    }
    for (const dx of [-0.11, 0.11]) {
      part(this.root, RAIL_GEO, SLATE_LIGHT, PORTAL_X + dx, BASE_HEIGHT + 0.03 + 0.0125, 0.14);
    }
    this.addMinecart();

    // Cut stone blocks at the back right, with a pickaxe leaning beside them.
    part(this.root, CUT_BLOCK_GEO, SLATE_LIGHT, 0.64, BASE_HEIGHT + 0.15, -0.58, 0, 0.15, 0);
    part(
      this.root, CUT_BLOCK_TOP_GEO, SLATE, 0.62, BASE_HEIGHT + 0.3 + 0.1, -0.56, 0, -0.2, 0
    );
    const pick = new THREE.Group();
    pick.position.set(0.84, BASE_HEIGHT, -0.3);
    pick.rotation.set(0, 0.2, 0.3);
    this.root.add(pick);
    part(pick, PICK_HANDLE_GEO, WOOD_PALE, 0, 0.25, 0);
    part(pick, PICK_HEAD_GEO, IRON, 0, 0.46, 0);

    // Input buffer: four rum barrels at the front left.
    for (let i = 0; i < INPUT_MAX; i++) {
      const barrel = makeBarrel(true);
      barrel.scale.setScalar(BARREL_SCALE);
      const column = i % 2;
      const row = Math.floor(i / 2);
      barrel.position.set(-0.83 + column * 0.24, BASE_HEIGHT, 0.58 + row * 0.23);
      barrel.visible = false;
      this.root.add(barrel);
      this.barrels.push(barrel);
    }

    // Output buffer: the cannonball pile at the front right.
    this.balls.root.position.set(0.53, BASE_HEIGHT, 0.5);
    this.root.add(this.balls.root);

    enableShadows(this.root);
    // Stock indicators appear and disappear as buffers change; keep them out of shadows.
    for (const barrel of this.barrels) disableShadows(barrel);
    disableShadows(this.balls.root);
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
    part(cart, CART_BALL_GEO, BALL, -0.07, 0.27, -0.04);
    part(cart, CART_BALL_GEO, BALL, 0.07, 0.27, -0.04);
    part(cart, CART_BALL_GEO, BALL, 0, 0.27, 0.07);
  }

  public sync(building: Building): void {
    const inputs = Math.round(building.getInputFill() * INPUT_MAX);
    for (let i = 0; i < this.barrels.length; i++) {
      this.barrels[i].visible = i < inputs;
    }
    this.balls.setCount(building.getOutputFill() * OUTPUT_MAX);
  }

  public animate(): void {
    // The quarry is static.
  }
}

export function createQuarryModel(): BuildingModel {
  return new QuarryModel();
}

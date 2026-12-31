import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  IRON, IRON_LIGHT, ROPE, RUST, SCARLET, SLATE, SLATE_DARK, TUNNEL_DARK, WOOD, WOOD_DARK,
  WOOD_PALE, addBeam, addCrookedDeck, makeCrate, part, standardMaterial
} from "./BuildingParts";
import { IronOrePile } from "./ResourceProps";

const INPUT_MAX = getBuildingDef(BuildingType.IronMine).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.IronMine).outputBufferMax;
const DECK_Y = 0.09;
const TAU = Math.PI * 2;

// Local palette for the rusty ore body; shared materials stay immutable.
const ORE = standardMaterial(0xb45309, 0.88, 0.14);
const ORE_DARK = standardMaterial(0x7c2d12, 0.94, 0.08);
const ROCK_WARM = standardMaterial(0x7a6052, 0.94, 0.02);
const ROCK_SHADE = standardMaterial(0x4f3f36, 0.95, 0.02);

// Winding wheel and shuttling cart.
const WHEEL_X = 0.50;
const WHEEL_Y = 0.82;
const WHEEL_Z = -0.44;
const WHEEL_RADIUS = 0.36;
const WHEEL_SPEED = 0.20;
const CART_BACK_Z = -0.16;
const CART_FRONT_Z = 0.44;
const CART_REST_Z = 0.12;
const CART_TRAVEL = 0.5;
const BUCKET_X = 0.50;
const BUCKET_Z = 0.10;
const BUCKET_HIGH = 0.56;
const BUCKET_LOW = 0.30;
const JIB_Y = 1.16;

const ROCK_BIG_GEO = new RoundedBoxGeometry(0.54, 1.0, 0.52, 2, 0.10);
const ROCK_MID_GEO = new RoundedBoxGeometry(0.44, 0.82, 0.44, 2, 0.09);
const ROCK_SMALL_GEO = new RoundedBoxGeometry(0.28, 0.48, 0.32, 2, 0.07);
const ROCK_CHIP_GEO = new RoundedBoxGeometry(0.22, 0.20, 0.20, 2, 0.05);
const TUNNEL_HOLE_GEO = new THREE.BoxGeometry(0.36, 0.48, 0.10);
const TUNNEL_POST_GEO = new THREE.BoxGeometry(0.075, 0.56, 0.085);
const TUNNEL_LINTEL_GEO = new THREE.BoxGeometry(0.54, 0.085, 0.10);

const SLEEPER_GEO = new THREE.BoxGeometry(0.28, 0.026, 0.065);
const RAIL_GEO = new THREE.BoxGeometry(0.03, 0.03, 0.94);
const RAIL_JOINT_GEO = new THREE.BoxGeometry(0.042, 0.034, 0.06);
const CART_FLOOR_GEO = new THREE.BoxGeometry(0.24, 0.03, 0.27);
const CART_SIDE_GEO = new THREE.BoxGeometry(0.03, 0.09, 0.27);
const CART_END_GEO = new THREE.BoxGeometry(0.25, 0.09, 0.03);
const CART_WHEEL_GEO = new THREE.CylinderGeometry(0.045, 0.045, 0.03, 8);
const ORE_CHUNK_GEO = new RoundedBoxGeometry(0.10, 0.075, 0.095, 2, 0.03);
const RIM_GEO = new THREE.TorusGeometry(WHEEL_RADIUS, 0.042, 6, 18);
const SPOKE_GEO = new THREE.BoxGeometry(0.038, WHEEL_RADIUS * 1.7, 0.04);
const HUB_GEO = new THREE.CylinderGeometry(0.065, 0.065, 0.10, 10);
const CRANK_GEO = new THREE.CylinderGeometry(0.022, 0.022, 0.14, 6);
const BUCKET_GEO = new THREE.CylinderGeometry(0.11, 0.09, 0.16, 8);
const BUCKET_BAND_GEO = new THREE.TorusGeometry(0.105, 0.015, 5, 10);
const ROPE_GEO = new THREE.CylinderGeometry(0.012, 0.012, 1, 5);

/**
 * Iron mine: a rust-veined rock outcrop with a timber-framed tunnel, skewed rails
 * and a shuttling ore cart, dominated by a giant spinning winding wheel and a
 * swinging hoist bucket. Input crates and an ore pile show the buffers.
 */
class IronMineModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly crates: THREE.Group[] = [];
  private readonly ore = new IronOrePile(OUTPUT_MAX);
  private readonly wheel = new THREE.Group();
  private readonly wheelCrank = new THREE.Group();
  private readonly cart = new THREE.Group();
  private readonly cartWheels: THREE.Mesh[] = [];
  private readonly bucket = new THREE.Group();
  private readonly rope = new THREE.Mesh(ROPE_GEO, ROPE);
  private readonly sign = new THREE.Group();
  private phase = 0;
  private lastTime: number | null = null;

  public constructor() {
    addCrookedDeck(this.root, 5, WOOD_DARK, WOOD);
    this.addRockAndTunnel();
    this.addRailsAndCart();
    this.addWinch();
    this.addBucket();
    this.addSign();
    this.addBuffers();
    this.root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    for (const crate of this.crates) this.clearShadows(crate);
    this.clearShadows(this.ore.root);
    this.clearShadows(this.wheel);
    this.clearShadows(this.cart);
    this.clearShadows(this.bucket);
    this.clearShadows(this.rope);
    this.clearShadows(this.sign);
  }

  private clearShadows(root: THREE.Object3D): void {
    root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = false;
        object.receiveShadow = false;
      }
    });
  }

  private addRockAndTunnel(): void {
    // Rust-streaked outcrop built from tilted slabs.
    part(this.root, ROCK_BIG_GEO, SLATE_DARK, -0.50, 0.56, -0.52, 0.05, 0.18, -0.06);
    part(this.root, ROCK_MID_GEO, ROCK_WARM, -0.84, 0.46, -0.40, -0.05, -0.22, 0.10);
    part(this.root, ROCK_MID_GEO, SLATE, -0.22, 0.42, -0.56, 0.06, 0.28, 0.08);
    part(this.root, ROCK_SMALL_GEO, ROCK_SHADE, -0.70, 0.88, -0.52, 0.10, 0.35, 0.12);
    part(this.root, ROCK_CHIP_GEO, ORE_DARK, -0.64, 0.34, -0.18, 0.15, 0.5, 0.1);
    part(this.root, ROCK_CHIP_GEO, ORE, -0.86, 0.64, -0.30, -0.1, 0.8, 0.2);
    part(this.root, ROCK_CHIP_GEO, ORE, -0.18, 0.52, -0.38, 0.2, 0.25, -0.14);

    // Tunnel mouth framed with leaning timber.
    part(this.root, TUNNEL_HOLE_GEO, TUNNEL_DARK, -0.50, 0.38, -0.26);
    part(this.root, TUNNEL_POST_GEO, WOOD_DARK, -0.70, 0.38, -0.21, 0, 0, 0.06);
    part(this.root, TUNNEL_POST_GEO, WOOD, -0.30, 0.38, -0.21, 0, 0, -0.05);
    part(this.root, TUNNEL_LINTEL_GEO, WOOD_DARK, -0.50, 0.67, -0.20, 0, 0.02, -0.04);
    addBeam(
      this.root, new THREE.Vector3(-0.74, 0.58, -0.22),
      new THREE.Vector3(-0.86, 0.80, -0.40), 0.05, WOOD_DARK
    );
    // A warning lantern and a rusty ore sign beside the mouth.
    part(this.root, ROCK_CHIP_GEO, ORE, -0.22, 0.22, -0.18, 0.05, 0.6, 0.2).scale.setScalar(0.8);
  }

  private addRailsAndCart(): void {
    const rails = new THREE.Group();
    rails.position.set(-0.50, DECK_Y, -0.02);
    rails.rotation.y = 0.10;
    this.root.add(rails);
    for (let i = 0; i < 7; i++) {
      part(
        rails, SLEEPER_GEO, WOOD_DARK, 0, 0.013, -0.36 + i * 0.12,
        0, 0.05 * ((i % 3) - 1), 0.02 * ((i % 2) * 2 - 1)
      );
    }
    for (const dx of [-0.09, 0.09]) {
      part(rails, RAIL_GEO, IRON, dx, 0.04, 0, 0, 0.02, 0);
      part(rails, RAIL_JOINT_GEO, RUST, dx, 0.042, -0.18, 0, 0, 0.03);
      part(rails, RAIL_JOINT_GEO, RUST, dx, 0.042, 0.18, 0, 0, -0.03);
    }

    this.cart.position.set(0, 0, CART_REST_Z);
    rails.add(this.cart);
    part(this.cart, CART_FLOOR_GEO, WOOD_DARK, 0, 0.16, 0, 0, 0, 0.02);
    for (const side of [-1, 1]) {
      part(this.cart, CART_SIDE_GEO, side < 0 ? WOOD : WOOD_PALE, side * 0.12, 0.22, 0);
      part(this.cart, CART_END_GEO, WOOD_DARK, 0, 0.22, side * 0.135);
      for (const dz of [-0.09, 0.09]) {
        const wheel = part(
          this.cart, CART_WHEEL_GEO, IRON_LIGHT, side * 0.135, 0.10, dz, 0, 0, Math.PI / 2
        );
        this.cartWheels.push(wheel);
      }
    }
    // Heap of rusty ore chunks in the cart.
    part(this.cart, ORE_CHUNK_GEO, ORE, -0.05, 0.255, 0.02, 0.1, 0.4, -0.08);
    part(this.cart, ORE_CHUNK_GEO, ORE_DARK, 0.045, 0.265, -0.03, -0.1, -0.5, 0.12);
    part(this.cart, ORE_CHUNK_GEO, ORE, 0.01, 0.325, 0.03, 0.15, 0.9, 0.1).scale.setScalar(0.9);
  }

  private addWinch(): void {
    // Two crooked posts and an axle beam carry the giant winding wheel.
    addBeam(
      this.root, new THREE.Vector3(0.18, DECK_Y, -0.46),
      new THREE.Vector3(0.22, WHEEL_Y + 0.08, -0.46), 0.065, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.86, DECK_Y, -0.44),
      new THREE.Vector3(0.82, WHEEL_Y + 0.06, -0.44), 0.065, WOOD
    );
    addBeam(
      this.root, new THREE.Vector3(0.16, WHEEL_Y, -0.46),
      new THREE.Vector3(0.88, WHEEL_Y, -0.44), 0.055, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.20, DECK_Y + 0.32, -0.46),
      new THREE.Vector3(0.78, DECK_Y + 0.32, -0.44), 0.045, WOOD_DARK
    );
    // Diagonal braces.
    addBeam(
      this.root, new THREE.Vector3(0.22, DECK_Y + 0.28, -0.46),
      new THREE.Vector3(0.80, WHEEL_Y - 0.10, -0.44), 0.04, WOOD_DARK
    );

    this.wheel.position.set(WHEEL_X, WHEEL_Y, WHEEL_Z);
    this.root.add(this.wheel);
    part(this.wheel, RIM_GEO, WOOD_DARK, 0, 0, 0);
    part(this.wheel, RIM_GEO, RUST, 0, 0, 0.02).scale.setScalar(0.93);
    for (let i = 0; i < 6; i++) {
      part(this.wheel, SPOKE_GEO, i % 2 === 0 ? WOOD : WOOD_PALE, 0, 0, 0, 0, 0, (i / 6) * Math.PI);
    }
    part(this.wheel, HUB_GEO, IRON, 0, 0, 0, Math.PI / 2, 0, 0);
    part(this.wheel, HUB_GEO, RUST, 0, 0, 0.035, Math.PI / 2, 0, 0).scale.setScalar(0.7);
    this.wheelCrank.position.set(WHEEL_RADIUS * 0.72, 0, 0.06);
    this.wheel.add(this.wheelCrank);
    part(this.wheelCrank, CRANK_GEO, RUST, 0, 0, 0, Math.PI / 2, 0, 0);
    part(this.wheelCrank, HUB_GEO, IRON_LIGHT, 0, 0, 0.08, Math.PI / 2, 0, 0).scale.setScalar(0.5);

    // Jib arm reaching forward over the shaft-bucket drop point.
    addBeam(
      this.root, new THREE.Vector3(0.50, WHEEL_Y + 0.30, -0.42),
      new THREE.Vector3(BUCKET_X, JIB_Y, BUCKET_Z - 0.02), 0.05, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.50, WHEEL_Y + 0.10, -0.42),
      new THREE.Vector3(0.50, WHEEL_Y + 0.30, -0.36), 0.042, WOOD_DARK
    );
    part(this.root, new THREE.BoxGeometry(0.08, 0.08, 0.08), IRON, BUCKET_X, JIB_Y, BUCKET_Z);
  }

  private addBucket(): void {
    this.bucket.position.set(BUCKET_X, BUCKET_LOW, BUCKET_Z);
    this.root.add(this.bucket);
    part(this.bucket, BUCKET_GEO, WOOD_DARK, 0, 0, 0);
    part(this.bucket, BUCKET_BAND_GEO, RUST, 0, 0.05, 0, Math.PI / 2, 0, 0);
    part(this.bucket, BUCKET_BAND_GEO, IRON, 0, -0.045, 0, Math.PI / 2, 0, 0);
    part(this.bucket, ORE_CHUNK_GEO, ORE, -0.02, 0.105, 0.01, 0.1, 0.3, 0.1).scale.setScalar(0.62);
    part(this.bucket, ORE_CHUNK_GEO, ORE_DARK, 0.035, 0.115, -0.02, -0.1, 0.8, 0.05)
      .scale.setScalar(0.52);
    this.rope.position.set(BUCKET_X, (JIB_Y + BUCKET_LOW + 0.16) * 0.5, BUCKET_Z);
    this.rope.scale.y = JIB_Y - BUCKET_LOW - 0.16;
    this.root.add(this.rope);
  }

  private addSign(): void {
    // Hanging crossed-pickaxes board on a crooked post at the deck edge.
    part(this.root, new THREE.BoxGeometry(0.075, 1.0, 0.075), WOOD_DARK, -0.82, 0.58, 0.68, 0, 0, 0.04);
    part(this.root, new THREE.BoxGeometry(0.44, 0.09, 0.06), WOOD_DARK, -0.66, 1.07, 0.68, 0, 0, 0.03);
    this.sign.position.set(-0.78, 0.94, 0.70);
    this.root.add(this.sign);
    for (const rr of [-0.6, 0.6]) {
      part(this.sign, new THREE.CylinderGeometry(0.014, 0.016, 0.28, 6), WOOD, 0, 0, 0, 0, 0, rr);
      part(
        this.sign, new THREE.BoxGeometry(0.15, 0.05, 0.035), IRON_LIGHT,
        Math.sin(rr) * -0.12, Math.cos(rr) * 0.12, 0.01, 0, 0, rr
      );
    }
    part(this.sign, new THREE.BoxGeometry(0.15, 0.13, 0.04), ORE, 0, 0, 0.035, 0, 0, 0.15)
      .scale.setScalar(0.6);
    addBeam(
      this.root, new THREE.Vector3(-0.62, 1.03, 0.68),
      new THREE.Vector3(-0.76, 1.02, 0.70), 0.025, ROPE
    );
    addBeam(
      this.root, new THREE.Vector3(-0.58, 1.03, 0.68),
      new THREE.Vector3(-0.72, 1.02, 0.70), 0.025, ROPE
    );
  }

  private addBuffers(): void {
    for (let i = 0; i < INPUT_MAX; i++) {
      const crate = makeCrate(WOOD_PALE, WOOD_DARK);
      crate.scale.setScalar(0.54);
      const column = i % 2;
      const row = Math.floor(i / 2);
      crate.position.set(-0.78 + column * 0.19, DECK_Y, 0.34 + row * 0.19);
      crate.rotation.y = (i - 1.5) * 0.07;
      crate.visible = false;
      this.root.add(crate);
      this.crates.push(crate);
    }
    this.ore.root.position.set(0.66, DECK_Y, 0.56);
    this.ore.root.scale.setScalar(0.64);
    this.root.add(this.ore.root);
  }

  public sync(building: Building): void {
    const inputs = Math.round(building.getInputFill() * INPUT_MAX);
    for (let i = 0; i < this.crates.length; i++) this.crates[i].visible = i < inputs;
    this.ore.setCount(building.getOutputFill() * OUTPUT_MAX);
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) this.phase += elapsed * WHEEL_SPEED;

    const spin = working ? this.phase * 4 : 0;
    this.wheel.rotation.z = -spin;
    this.wheelCrank.rotation.z = spin;

    const travel = working ? (Math.sin(this.phase * 3) + 1) * 0.5 : 0;
    const cartZ = CART_BACK_Z + (CART_FRONT_Z - CART_BACK_Z) * travel;
    this.cart.position.set(0, 0, working ? cartZ : CART_REST_Z);
    const wheelSpin = (cartZ - CART_REST_Z) / 0.045;
    for (let i = 0; i < this.cartWheels.length; i++) {
      this.cartWheels[i].rotation.x = wheelSpin;
    }

    const lift = working ? (Math.sin(this.phase * 2.2) + 1) * 0.5 : 0;
    const bucketY = BUCKET_LOW + (BUCKET_HIGH - BUCKET_LOW) * lift;
    this.bucket.position.y = bucketY;
    this.bucket.rotation.z = working ? Math.sin(this.phase * 2.2) * 0.04 : 0;
    this.rope.position.y = (JIB_Y + bucketY + 0.16) * 0.5;
    this.rope.scale.y = Math.max(0.05, JIB_Y - bucketY - 0.16);

    const sway = working ? 0.07 : 0.03;
    this.sign.rotation.z = Math.sin(timeTicks * 0.06) * sway;
    this.sign.rotation.x = Math.sin(timeTicks * 0.04 + 1.2) * 0.02;
  }
}

export function createIronMineModel(): BuildingModel {
  return new IronMineModel();
}

import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  CHARCOAL, CHARCOAL_LIGHT, IRON, LEATHER, SLATE_DARK, SMOKE_DARK, TUNNEL_DARK, WOOD,
  WOOD_DARK, WOOD_PALE, addCrookedDeck, disableShadows, enableShadows, makeCrate, part,
  standardMaterial
} from "./BuildingParts";
import { CoalPile } from "./ResourceProps";

const INPUT_MAX = getBuildingDef(BuildingType.CoalMine).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.CoalMine).outputBufferMax;
const PUFFS = 4;
const BELLOWS_TOP_Y = 0.44;

const DECK_SHACK_GEO = new RoundedBoxGeometry(0.72, 0.74, 0.7, 2, 0.05);
const ROOF_GEO = new RoundedBoxGeometry(0.9, 0.09, 0.82, 2, 0.025);
const CLIFF_GEO = new RoundedBoxGeometry(0.8, 0.95, 0.62, 3, 0.12);
const CLIFF_TOP_GEO = new RoundedBoxGeometry(0.54, 0.34, 0.46, 2, 0.08);
const TUNNEL_GEO = new THREE.BoxGeometry(0.46, 0.52, 0.05);
const POST_GEO = new THREE.BoxGeometry(0.075, 0.56, 0.09);
const LINTEL_GEO = new THREE.BoxGeometry(0.62, 0.09, 0.11);
const RAIL_GEO = new THREE.BoxGeometry(0.035, 0.025, 0.86);
const SLEEPER_GEO = new THREE.BoxGeometry(0.34, 0.028, 0.075);
const WHEEL_GEO = new THREE.CylinderGeometry(0.055, 0.055, 0.035, 10);
const CART_FLOOR_GEO = new THREE.BoxGeometry(0.28, 0.04, 0.3);
const CART_WALL_X_GEO = new THREE.BoxGeometry(0.03, 0.18, 0.3);
const CART_WALL_Z_GEO = new THREE.BoxGeometry(0.3, 0.18, 0.03);
const COAL_CHUNK_GEO = new RoundedBoxGeometry(0.11, 0.08, 0.1, 2, 0.035);
const CHIMNEY_GEO = new THREE.CylinderGeometry(0.055, 0.075, 0.58, 8);
const BELLOWS_BAG_GEO = new RoundedBoxGeometry(0.56, 0.34, 0.34, 2, 0.08);
const BELLOWS_BOARD_GEO = new THREE.BoxGeometry(0.74, 0.07, 0.44);
const BELLOWS_HINGE_GEO = new THREE.CylinderGeometry(0.035, 0.035, 0.42, 8);
const BELLOWS_NOZZLE_GEO = new THREE.CylinderGeometry(0.03, 0.045, 0.24, 8);
const SMOKE_GEO = new THREE.SphereGeometry(0.08, 10, 8);

/**
 * Coal mine: a charred crooked shack beside a black rock tunnel with rails and a
 * cart, topped by giant leather bellows and a kinked smoking pipe. Bellows pump,
 * dark smoke rises and the forge glows while a cycle runs; input crates and a coal
 * pile show the buffers.
 */
class CoalMineModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly crates: THREE.Group[] = [];
  private readonly coal = new CoalPile(OUTPUT_MAX);
  private readonly puffs: THREE.Mesh[] = [];
  private readonly cart = new THREE.Group();
  private readonly bellowsBag: THREE.Mesh;
  private readonly bellowsTop: THREE.Group;
  private readonly emberMaterial = standardMaterial(0xf97316, 0.55);
  private phase = 0;
  private lastTime: number | null = null;

  public constructor() {
    this.emberMaterial.emissive.setHex(0xea580c);
    addCrookedDeck(this.root, 5, WOOD_DARK, CHARCOAL_LIGHT);

    // Black rock face and timber-framed tunnel on the back left.
    part(this.root, CLIFF_GEO, SLATE_DARK, -0.5, 0.54, -0.5, 0.04, -0.08, 0.03);
    part(this.root, CLIFF_TOP_GEO, CHARCOAL_LIGHT, -0.58, 1.03, -0.52, 0, 0.24, 0.1);
    part(this.root, TUNNEL_GEO, TUNNEL_DARK, -0.5, 0.39, -0.185);
    for (const dx of [-0.27, 0.27]) {
      part(this.root, POST_GEO, CHARCOAL, -0.5 + dx, 0.38, -0.15, 0, 0, 0.06 * Math.sign(dx));
    }
    part(this.root, LINTEL_GEO, CHARCOAL, -0.5, 0.68, -0.15, 0, 0.05, -0.04);
    for (const z of [-0.08, 0.12, 0.32, 0.52, 0.72]) {
      part(this.root, SLEEPER_GEO, WOOD_DARK, -0.5, 0.1, z, 0, 0.03 * z, 0);
    }
    for (const dx of [-0.1, 0.1]) {
      part(this.root, RAIL_GEO, IRON, -0.5 + dx, 0.13, 0.3);
    }
    this.addCart();

    // Charred shack and its skewed roof on the back right.
    part(this.root, DECK_SHACK_GEO, CHARCOAL, 0.43, 0.46, -0.47, 0.03, 0.12, -0.05);
    part(this.root, ROOF_GEO, CHARCOAL_LIGHT, 0.43, 0.88, -0.5, 0.12, 0.12, -0.11);
    part(this.root, new THREE.BoxGeometry(0.26, 0.3, 0.05), this.emberMaterial, 0.4, 0.32, -0.085, 0, 0.1, 0);
    part(this.root, CHIMNEY_GEO, CHARCOAL_LIGHT, 0.68, 1.17, -0.67, 0.16, 0, -0.2);

    // Giant leather bellows on the roof, pulsing while working.
    const bellows = new THREE.Group();
    bellows.position.set(-0.04, 1.1, -0.43);
    bellows.rotation.y = -0.18;
    this.root.add(bellows);
    part(bellows, BELLOWS_BOARD_GEO, WOOD_DARK, 0, 0.02, 0);
    this.bellowsBag = part(bellows, BELLOWS_BAG_GEO, LEATHER, 0.02, 0.24, 0);
    part(bellows, BELLOWS_HINGE_GEO, IRON, -0.36, 0.1, 0, Math.PI / 2);
    part(bellows, BELLOWS_NOZZLE_GEO, IRON, 0.38, 0.16, 0.08, 0, 0, Math.PI / 2);
    this.bellowsTop = new THREE.Group();
    bellows.add(this.bellowsTop);
    part(this.bellowsTop, BELLOWS_BOARD_GEO, WOOD_PALE, 0, BELLOWS_TOP_Y, 0);
    part(this.bellowsTop, new THREE.BoxGeometry(0.42, 0.05, 0.08), WOOD_DARK, 0.16, BELLOWS_TOP_Y + 0.05, 0);

    // Input crates and coal output pile out front.
    for (let i = 0; i < INPUT_MAX; i++) {
      const crate = makeCrate();
      crate.scale.setScalar(0.55);
      const column = i % 2;
      const row = Math.floor(i / 2);
      crate.position.set(-0.02 + column * 0.24, 0.09, 0.45 + row * 0.22);
      crate.rotation.y = (i - 1) * 0.09;
      crate.visible = false;
      this.root.add(crate);
      this.crates.push(crate);
    }
    this.coal.root.position.set(0.58, 0.09, 0.48);
    this.coal.root.scale.setScalar(0.62);
    this.root.add(this.coal.root);

    for (let i = 0; i < PUFFS; i++) {
      const puff = new THREE.Mesh(SMOKE_GEO, SMOKE_DARK);
      puff.visible = false;
      this.root.add(puff);
      this.puffs.push(puff);
    }

    enableShadows(this.root);
    for (const crate of this.crates) disableShadows(crate);
    disableShadows(this.coal.root);
    disableShadows(this.bellowsBag);
    disableShadows(this.bellowsTop);
    disableShadows(this.cart);
    for (const puff of this.puffs) disableShadows(puff);
  }

  private addCart(): void {
    this.cart.position.set(-0.5, 0.17, 0.42);
    this.root.add(this.cart);
    for (const dx of [-0.15, 0.15]) {
      for (const dz of [-0.1, 0.1]) {
        part(this.cart, WHEEL_GEO, IRON, dx, 0.04, dz, 0, 0, Math.PI / 2);
      }
    }
    part(this.cart, CART_FLOOR_GEO, WOOD_DARK, 0, 0.1, 0);
    for (const dx of [-0.135, 0.135]) {
      part(this.cart, CART_WALL_X_GEO, WOOD_DARK, dx, 0.2, 0);
    }
    for (const dz of [-0.145, 0.145]) {
      part(this.cart, CART_WALL_Z_GEO, WOOD_DARK, 0, 0.2, dz);
    }
    part(this.cart, COAL_CHUNK_GEO, CHARCOAL, -0.06, 0.18, -0.03, 0, 0.4, 0);
    part(this.cart, COAL_CHUNK_GEO, CHARCOAL_LIGHT, 0.06, 0.17, 0.04, 0, -0.3, 0.1);
  }

  public sync(building: Building): void {
    const inputs = Math.round(building.getInputFill() * INPUT_MAX);
    for (let i = 0; i < this.crates.length; i++) this.crates[i].visible = i < inputs;
    this.coal.setCount(building.getOutputFill() * OUTPUT_MAX);
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) this.phase += elapsed * 0.16;
    const pulse = working ? (Math.sin(this.phase * 3.1) + 1) * 0.5 : 0;
    this.bellowsBag.scale.y = 0.72 + pulse * 0.55;
    this.bellowsTop.position.y = pulse * 0.13;
    this.emberMaterial.emissiveIntensity = working ? 0.7 + pulse * 1.1 : 0.35;
    this.cart.position.x = -0.5 + (working ? Math.sin(this.phase * 4.2) * 0.012 : 0);
    for (let i = 0; i < this.puffs.length; i++) {
      const puff = this.puffs[i];
      puff.visible = working;
      if (!working) continue;
      const t = (this.phase * 0.36 + i / PUFFS) % 1;
      puff.position.set(
        0.68 - 0.26 * t + Math.sin(t * 5 + i) * 0.035,
        1.42 + t * 0.65,
        -0.67 + Math.cos(t * 4 + i) * 0.03
      );
      puff.scale.setScalar(0.45 + t * 1.1);
    }
  }
}

export function createCoalMineModel(): BuildingModel {
  return new CoalMineModel();
}

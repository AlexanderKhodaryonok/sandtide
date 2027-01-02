import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  PLANK, RIBBON, STEEL_BLADE, STRAW, STRAW_DARK, TUNNEL_DARK, UNIT_BOX_GEO,
  WINDOW_LIT, WOOD, WOOD_DARK, WOOD_PALE,
  addCrookedDeck, addRope, disableShadows, enableShadows,
  makeCaneSheaf, makeOpenCrate, part
} from "./BuildingParts";

const OUTPUT_MAX = getBuildingDef(BuildingType.CaneFarm).outputBufferMax;
const WINDOW_BASE = WINDOW_LIT.emissiveIntensity;
const CRATE_SCALE = 0.85;

const BODY_GEO = new RoundedBoxGeometry(0.98, 0.78, 0.8, 3, 0.06);
const ATTIC_GEO = new RoundedBoxGeometry(0.88, 0.24, 0.72, 2, 0.04);
const POST_GEO = new THREE.BoxGeometry(0.085, 0.94, 0.085);
const DOOR_GEO = new THREE.BoxGeometry(0.32, 0.56, 0.045);
const DOOR_POST_GEO = new THREE.BoxGeometry(0.07, 0.66, 0.085);
const DOOR_LINTEL_GEO = new THREE.BoxGeometry(0.5, 0.085, 0.1);
const SHUTTER_GEO = new THREE.BoxGeometry(0.19, 0.55, 0.045);
const WINDOW_GEO = new THREE.BoxGeometry(0.17, 0.17, 0.04);
const WINDOW_FRAME_X_GEO = new THREE.BoxGeometry(0.26, 0.055, 0.065);
const WINDOW_FRAME_Z_GEO = new THREE.BoxGeometry(0.055, 0.26, 0.065);
const PORCH_BOARD_GEO = new THREE.BoxGeometry(0.94, 0.055, 0.18);
const BRIM_DISK_GEO = new THREE.CylinderGeometry(0.84, 0.89, 0.055, 18);
const BRIM_SEGMENT_GEO = new THREE.BoxGeometry(0.45, 0.045, 0.44);
const CROWN_GEO = new THREE.CylinderGeometry(0.30, 0.48, 0.55, 12);
const CROWN_TOP_GEO = new THREE.CylinderGeometry(0.24, 0.30, 0.07, 12);
const RIBBON_GEO = new THREE.CylinderGeometry(0.455, 0.485, 0.085, 12);
const FRINGE_GEO = new THREE.ConeGeometry(0.052, 0.19, 4);

interface Swayer {
  readonly node: THREE.Group;
  readonly offset: number;
  readonly amplitude: number;
}

function addBox(
  parent: THREE.Object3D, material: THREE.Material,
  x: number, y: number, z: number,
  width: number, height: number, depth: number,
  rx = 0, ry = 0, rz = 0
): THREE.Mesh {
  const mesh = part(parent, UNIT_BOX_GEO, material, x, y, z, rx, ry, rz);
  mesh.scale.set(width, height, depth);
  return mesh;
}

/**
 * Cane farm: a crooked planter's hut under a giant sagging straw hat roof,
 * with a tied giant cane sheaf landmark, hanging cane and an open harvest crate
 * by the porch. The planter, circular fields and crops are not part of this model; fields and crops are drawn by FieldFarmRenderer.
 */
class CaneFarmModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly swayers: Swayer[] = [];
  private readonly doorShutter = new THREE.Group();
  private readonly windowMaterial = WINDOW_LIT.clone();
  private readonly crate = new THREE.Group();
  private readonly crateSheaves: THREE.Group[] = [];
  private phase = 0;
  private lastTime: number | null = null;

  public constructor() {
    addCrookedDeck(this.root, 6, WOOD, WOOD_PALE);
    this.addHut();
    this.addPorch();
    this.addHatRoof();
    this.addCaneDetails();
    this.addHangingDetails();
    this.addHarvestCrate();

    enableShadows(this.root);
    for (const swayer of this.swayers) disableShadows(swayer.node);
    disableShadows(this.doorShutter);
    disableShadows(this.crate);
  }

  private addHut(): void {
    part(this.root, BODY_GEO, WOOD_DARK, -0.05, 0.48, -0.24, 0.025, 0.04, 0.035);
    part(this.root, ATTIC_GEO, WOOD_DARK, -0.05, 0.98, -0.24, 0.03, 0.02, -0.025);

    // Crooked walls: overlapping boards with uneven gaps, leans and patches.
    for (let i = 0; i < 7; i++) {
      const lean = ((i % 3) - 1) * 0.04;
      addBox(
        this.root, i % 3 === 0 ? WOOD : i % 3 === 1 ? WOOD_DARK : WOOD_PALE,
        -0.49 + i * 0.145, 0.46 + (i % 2) * 0.025, 0.175 + (i % 2) * 0.008,
        0.135, 0.68, 0.04, 0.015 * ((i % 2) * 2 - 1), lean * 0.4, lean
      );
    }
    for (let i = 0; i < 5; i++) {
      addBox(
        this.root, i % 2 === 0 ? WOOD : WOOD_DARK,
        -0.49 + i * 0.195, 0.46, -0.655 - (i % 2) * 0.008,
        0.185, 0.68, 0.04, 0.02 * ((i % 2) * 2 - 1), 0, (i - 2) * 0.025
      );
    }
    for (let i = 0; i < 5; i++) {
      addBox(
        this.root, i % 2 === 0 ? WOOD_DARK : WOOD,
        -0.565, 0.46, -0.54 + i * 0.135,
        0.04, 0.68, 0.145, (i - 2) * 0.015, 0, 0.04 * ((i % 2) * 2 - 1)
      );
      addBox(
        this.root, i % 2 === 0 ? WOOD : WOOD_PALE,
        0.475, 0.45, -0.54 + i * 0.135,
        0.04, 0.67, 0.145, (i - 2) * 0.012, 0, -0.045 * ((i % 2) * 2 - 1)
      );
    }
    for (const [x, z, tilt] of [[-0.59, 0.16, 0.06], [0.47, 0.15, -0.05], [-0.58, -0.63, -0.04], [0.48, -0.64, 0.07]]) {
      part(this.root, POST_GEO, WOOD_DARK, x, 0.55, z, 0.03, 0, tilt);
    }

    // Nailed-on plank patches.
    addBox(this.root, WOOD_PALE, -0.34, 0.68, 0.2, 0.32, 0.12, 0.04, 0, 0.05, -0.13);
    addBox(this.root, WOOD_DARK, 0.34, 0.26, 0.2, 0.21, 0.19, 0.04, 0.02, -0.05, 0.07);
    addBox(this.root, PLANK, 0.505, 0.34, -0.36, 0.035, 0.23, 0.2, 0, 0, 0.08);

    // Dark doorway, warped frame and a loose shutter on a pivot.
    part(this.root, DOOR_GEO, TUNNEL_DARK, 0.0, 0.39, 0.205, 0, 0.015, 0);
    part(this.root, DOOR_POST_GEO, WOOD_PALE, -0.21, 0.4, 0.23, 0, 0, 0.045);
    part(this.root, DOOR_POST_GEO, WOOD_DARK, 0.21, 0.4, 0.23, 0, 0, -0.035);
    part(this.root, DOOR_LINTEL_GEO, WOOD_PALE, 0.0, 0.73, 0.235, 0, 0, 0.04);
    this.doorShutter.position.set(0.22, 0.49, 0.255);
    this.doorShutter.rotation.set(0, -1.05, -0.04);
    this.root.add(this.doorShutter);
    part(this.doorShutter, SHUTTER_GEO, WOOD, 0.095, -0.1, 0, 0, 0, 0.04);
    addBox(this.doorShutter, WOOD_DARK, 0.095, 0.13, 0.005, 0.18, 0.035, 0.03, 0, 0, 0.04);
    addBox(this.doorShutter, WOOD_DARK, 0.095, -0.33, 0.005, 0.18, 0.035, 0.03, 0, 0, 0.04);

    // Small warm window with a skewed frame; its material is local to this model.
    part(this.root, WINDOW_GEO, this.windowMaterial, 0.35, 0.55, 0.212, 0, 0.02, 0);
    part(this.root, WINDOW_FRAME_X_GEO, WOOD_DARK, 0.35, 0.67, 0.23, 0, 0, 0.05);
    part(this.root, WINDOW_FRAME_X_GEO, WOOD_DARK, 0.35, 0.43, 0.23, 0, 0, -0.03);
    part(this.root, WINDOW_FRAME_Z_GEO, WOOD_DARK, 0.23, 0.55, 0.23, 0, 0, 0.06);
    part(this.root, WINDOW_FRAME_Z_GEO, WOOD_DARK, 0.47, 0.55, 0.23, 0, 0, -0.04);

    // Machete left leaning by the doorway.
    addBox(this.root, WOOD_DARK, -0.27, 0.38, 0.255, 0.055, 0.32, 0.05, 0, 0, -0.22);
    addBox(this.root, STEEL_BLADE, -0.315, 0.57, 0.255, 0.025, 0.28, 0.11, 0, 0, -0.22);
  }

  private addPorch(): void {
    for (let i = 0; i < 4; i++) {
      part(
        this.root, PORCH_BOARD_GEO, i % 2 === 0 ? WOOD_DARK : WOOD,
        (i - 1) * 0.035, 0.14, 0.3 + i * 0.16, 0.02 * (i - 1), 0.02,
        0.035 * ((i % 2) * 2 - 1)
      );
    }
    part(this.root, POST_GEO, WOOD_DARK, -0.52, 0.55, 0.72, 0.04, 0, 0.08);
    part(this.root, POST_GEO, WOOD, 0.52, 0.53, 0.7, -0.03, 0, -0.06);
    addBox(this.root, WOOD_DARK, 0.0, 0.99, 0.73, 1.12, 0.08, 0.08, 0.02, 0.04, 0.03);
  }

  private addHatRoof(): void {
    const roof = new THREE.Group();
    roof.position.set(-0.03, 1.15, -0.04);
    roof.rotation.set(-0.06, 0.04, 0.08);
    this.root.add(roof);

    // Wide, drooping brim: a central disk and overlapping tilted straw panels.
    part(roof, BRIM_DISK_GEO, STRAW_DARK, 0, 0, 0, 0.02, 0.05, -0.03);
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2;
      const sag = 0.13 + 0.055 * Math.sin(angle * 2 + 0.7);
      const segment = part(
        roof, BRIM_SEGMENT_GEO, i % 5 === 0 ? STRAW_DARK : STRAW,
        Math.cos(angle) * 0.8, 0.015 - sag * 0.07, Math.sin(angle) * 0.8,
        sag, Math.PI / 2 - angle, Math.sin(angle * 3) * 0.035
      );
      segment.scale.z = 0.92 + (i % 3) * 0.05;
    }

    // Tall crown with a scarlet band and loose ribbon tails.
    part(roof, CROWN_GEO, STRAW, 0.03, 0.34, -0.02, 0.02, 0.1, 0.06);
    part(roof, CROWN_TOP_GEO, STRAW_DARK, 0.05, 0.645, -0.03, 0.02, 0.1, 0.06);
    part(roof, RIBBON_GEO, RIBBON, 0.025, 0.125, -0.015, 0.02, 0.1, 0.06);
    addBox(roof, RIBBON, 0.35, -0.04, -0.12, 0.075, 0.2, 0.025, 0.15, 0.4, 0.2);
    addBox(roof, RIBBON, 0.22, -0.07, -0.34, 0.07, 0.24, 0.025, -0.2, -0.3, -0.12);

    // Brim fringe and a stitched straw patch.
    for (let i = 0; i < 14; i++) {
      if (i === 6) continue;
      const angle = (i / 14) * Math.PI * 2;
      part(
        roof, FRINGE_GEO, i % 2 === 0 ? STRAW_DARK : STRAW,
        Math.cos(angle) * 1.02, -0.11, Math.sin(angle) * 1.02,
        Math.PI + Math.sin(angle) * 0.25, angle, Math.cos(angle) * 0.25
      );
    }
    addBox(roof, PLANK, -0.48, 0.045, 0.33, 0.29, 0.035, 0.21, 0.04, 0.42, 0.12);
    addBox(roof, WOOD_DARK, -0.56, 0.07, 0.3, 0.16, 0.025, 0.02, 0.04, 0.42, 0.12);
    addBox(roof, WOOD_DARK, -0.4, 0.07, 0.37, 0.16, 0.025, 0.02, 0.04, 0.42, 0.12);
  }

  private addCaneDetails(): void {
    // Static tied sheaves tucked against the walls under the wide brim.
    const staticA = makeCaneSheaf(0.74, 3);
    staticA.position.set(0.6, 0.09, -0.42);
    staticA.rotation.set(0.04, 0.7, -0.09);
    this.root.add(staticA);
    const staticB = makeCaneSheaf(0.58, 6);
    staticB.position.set(0.59, 0.09, -0.15);
    staticB.rotation.set(-0.05, 1.3, -0.13);
    this.root.add(staticB);
    const staticC = makeCaneSheaf(0.52, 8);
    staticC.position.set(-0.14, 0.09, -0.72);
    staticC.rotation.set(-0.14, 0.2, 0.09);
    this.root.add(staticC);

    // Giant swaying landmark sheaf and its smaller companion.
    const giant = makeCaneSheaf(1.95, 11);
    giant.position.set(-0.82, 0.09, -0.76);
    giant.rotation.y = 0.35;
    this.root.add(giant);
    this.swayers.push({ node: giant, offset: 2.4, amplitude: 0.11 });
    const second = makeCaneSheaf(1.35, 17);
    second.position.set(0.74, 0.09, -0.78);
    second.rotation.y = -0.55;
    this.root.add(second);
    this.swayers.push({ node: second, offset: 4.1, amplitude: 0.08 });
  }

  private addHangingDetails(): void {
    const hanging = new THREE.Group();
    hanging.position.set(-0.48, 0.96, 0.43);
    this.root.add(hanging);
    addRope(hanging, new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(0, 0, 0), 0.014);
    const sheaf = makeCaneSheaf(0.36, 4);
    sheaf.rotation.z = Math.PI;
    hanging.add(sheaf);
    this.swayers.push({ node: hanging, offset: 1.2, amplitude: 0.13 });
    addBox(this.root, WOOD_DARK, -0.48, 0.99, 0.43, 0.28, 0.055, 0.06, 0, 0, 0.04);
  }

  private addHarvestCrate(): void {
    // Open crate on the left of the +Z entrance passage; it turns with the model root.
    this.crate.position.set(-0.69, 0.09, 0.47);
    this.crate.rotation.y = Math.PI;
    this.crate.scale.setScalar(CRATE_SCALE);
    this.root.add(this.crate);
    this.crate.add(makeOpenCrate());

    for (let i = 0; i < OUTPUT_MAX; i++) {
      const sheaf = makeCaneSheaf(0.34, i + 21);
      const column = i % 3;
      const row = Math.floor(i / 3);
      sheaf.position.set((column - 1) * 0.082, 0.042, (row - 1) * 0.082);
      sheaf.rotation.y = (i % 3 - 1) * 0.24;
      sheaf.scale.setScalar(0.9);
      sheaf.visible = false;
      this.crate.add(sheaf);
      this.crateSheaves.push(sheaf);
    }
  }

  public sync(building: Building): void {
    const count = Math.min(OUTPUT_MAX, Math.max(0, Math.round(building.getOutputFill() * OUTPUT_MAX)));
    for (let i = 0; i < this.crateSheaves.length; i++) {
      this.crateSheaves[i].visible = i < count;
    }
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) this.phase += elapsed * 0.11;
    for (const swayer of this.swayers) {
      swayer.node.rotation.z = Math.sin(this.phase * 1.9 + swayer.offset) * swayer.amplitude;
      swayer.node.rotation.x = Math.cos(this.phase * 1.4 + swayer.offset) * swayer.amplitude * 0.45;
    }
    this.doorShutter.rotation.y = -1.05 + Math.sin(this.phase * 2.3) * 0.06;
    this.windowMaterial.emissiveIntensity = WINDOW_BASE + Math.sin(this.phase * 2.4) * 0.18;
  }
}

export function createCaneFarmModel(): BuildingModel {
  return new CaneFarmModel();
}

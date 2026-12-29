import { Building } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  SUGAR_GREEN, SUGAR_LIGHT, WOOD, WOOD_DARK, WOOD_PALE,
  addCrookedDeck, disableShadows, enableShadows, part, standardMaterial
} from "./BuildingParts";

const STRAW = standardMaterial(0xd9b45c, 0.9);
const STRAW_DARK = standardMaterial(0xb98b2e, 0.92);
const RIBBON = standardMaterial(0xc93b2b, 0.82);
const DOOR_DARK = standardMaterial(0x140f0c, 0.98);
const WINDOW_GLOW = standardMaterial(0xffd27a, 0.45);
WINDOW_GLOW.emissive.setHex(0xd97706);
WINDOW_GLOW.emissiveIntensity = 0.55;

const BODY_GEO = new RoundedBoxGeometry(1.04, 0.84, 0.82, 3, 0.065);
const ATTIC_GEO = new RoundedBoxGeometry(0.96, 0.26, 0.76, 2, 0.045);
const POST_GEO = new THREE.BoxGeometry(0.085, 0.96, 0.085);
const DOOR_GEO = new THREE.BoxGeometry(0.34, 0.58, 0.045);
const DOOR_POST_GEO = new THREE.BoxGeometry(0.07, 0.66, 0.085);
const DOOR_LINTEL_GEO = new THREE.BoxGeometry(0.5, 0.085, 0.1);
const SHUTTER_GEO = new THREE.BoxGeometry(0.19, 0.55, 0.045);
const WINDOW_GEO = new THREE.BoxGeometry(0.17, 0.17, 0.04);
const WINDOW_FRAME_X_GEO = new THREE.BoxGeometry(0.26, 0.055, 0.065);
const WINDOW_FRAME_Z_GEO = new THREE.BoxGeometry(0.055, 0.26, 0.065);
const PORCH_BOARD_GEO = new THREE.BoxGeometry(0.94, 0.055, 0.18);
const BRIM_GEO = new THREE.CylinderGeometry(0.86, 0.92, 0.075, 18);
const CROWN_GEO = new THREE.CylinderGeometry(0.36, 0.52, 0.43, 12);
const RIBBON_GEO = new THREE.CylinderGeometry(0.535, 0.555, 0.075, 12);
const FRINGE_GEO = new THREE.ConeGeometry(0.055, 0.2, 4);
const STALK_GEO = new THREE.CylinderGeometry(0.022, 0.034, 1, 6);
const LEAF_GEO = new THREE.ConeGeometry(0.075, 0.34, 4);
const ROPE_GEO = new THREE.TorusGeometry(0.12, 0.026, 6, 12);
const HANGING_CANE_GEO = new THREE.CylinderGeometry(0.022, 0.028, 0.46, 6);
const TOOL_HANDLE_GEO = new THREE.BoxGeometry(0.05, 0.42, 0.055);
const TOOL_BLADE_GEO = new THREE.BoxGeometry(0.02, 0.32, 0.12);

interface Swayer {
  readonly node: THREE.Group;
  readonly offset: number;
  readonly amplitude: number;
}

function makeStalkCluster(height: number, index: number): THREE.Group {
  const group = new THREE.Group();
  for (let s = 0; s < 4; s++) {
    const angle = (s / 4) * Math.PI * 2 + index * 0.4;
    const h = height * (0.82 + (s % 2) * 0.14);
    const stalk = part(
      group, STALK_GEO, s % 2 === 0 ? SUGAR_GREEN : SUGAR_LIGHT,
      Math.cos(angle) * 0.055, h * 0.5, Math.sin(angle) * 0.055,
      0, 0, Math.cos(angle) * 0.07
    );
    stalk.scale.y = h;
    const leaf = part(
      group, LEAF_GEO, SUGAR_LIGHT,
      Math.cos(angle) * 0.11, h * 0.93, Math.sin(angle) * 0.11,
      Math.sin(angle) * 0.5, angle, -Math.cos(angle) * 0.5
    );
    leaf.scale.set(1, 1.15, 0.55);
  }
  return group;
}

/**
 * Cane farm: a crooked planter's hut with a giant straw-hat roof, dark doorway,
 * porch and a towering tied sheaf of cane as its swaying landmark. The real
 * circular fields, planter and harvest crate are drawn around it.
 */
class CaneFarmModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly swayers: Swayer[] = [];
  private readonly doorShutter = new THREE.Group();
  private phase = 0;
  private lastTime: number | null = null;

  public constructor() {
    addCrookedDeck(this.root, 6, WOOD, WOOD_PALE);
    this.addHut();
    this.addPorch();
    this.addHatRoof();
    this.addGiantCane();
    this.addHangingDetails();

    enableShadows(this.root);
    for (const swayer of this.swayers) disableShadows(swayer.node);
    disableShadows(this.doorShutter);
  }

  private addHut(): void {
    part(this.root, BODY_GEO, WOOD, -0.05, 0.5, -0.22, 0.025, 0.04, 0.035);
    part(this.root, ATTIC_GEO, WOOD_DARK, -0.05, 1.0, -0.22, 0.03, 0.02, -0.025);
    for (const [x, z, tilt] of [[-0.59, 0.18, 0.06], [0.48, 0.17, -0.05], [-0.58, -0.62, -0.04], [0.5, -0.63, 0.07]]) {
      part(this.root, POST_GEO, WOOD_DARK, x, 0.55, z, 0.03, 0, tilt);
    }
    // Plank patches nailed over the crooked walls.
    part(this.root, new THREE.BoxGeometry(0.34, 0.13, 0.04), WOOD_PALE, -0.34, 0.64, 0.195, 0, 0.04, -0.13);
    part(this.root, new THREE.BoxGeometry(0.2, 0.22, 0.04), WOOD_DARK, 0.36, 0.34, 0.2, 0.02, -0.05, 0.06);

    // Dark doorway aligned with the southern entrance, with a loose shutter.
    part(this.root, DOOR_GEO, DOOR_DARK, 0.0, 0.39, 0.21, 0, 0.015, 0);
    part(this.root, DOOR_POST_GEO, WOOD_PALE, -0.21, 0.4, 0.22, 0, 0, 0.045);
    part(this.root, DOOR_POST_GEO, WOOD_DARK, 0.21, 0.4, 0.22, 0, 0, -0.035);
    part(this.root, DOOR_LINTEL_GEO, WOOD_PALE, 0.0, 0.75, 0.225, 0, 0, 0.04);
    this.doorShutter.position.set(0.22, 0.48, 0.25);
    this.doorShutter.rotation.set(0, -1.05, -0.04);
    this.root.add(this.doorShutter);
    part(this.doorShutter, SHUTTER_GEO, WOOD, 0.095, -0.11, 0, 0, 0, 0.04);

    // Small warm window with a skewed frame.
    part(this.root, WINDOW_GEO, WINDOW_GLOW, 0.35, 0.55, 0.215, 0, 0.02, 0);
    part(this.root, WINDOW_FRAME_X_GEO, WOOD_DARK, 0.35, 0.67, 0.23, 0, 0, 0.05);
    part(this.root, WINDOW_FRAME_X_GEO, WOOD_DARK, 0.35, 0.43, 0.23, 0, 0, -0.03);
    part(this.root, WINDOW_FRAME_Z_GEO, WOOD_DARK, 0.23, 0.55, 0.23, 0, 0, 0.06);
    part(this.root, WINDOW_FRAME_Z_GEO, WOOD_DARK, 0.47, 0.55, 0.23, 0, 0, -0.04);

    // A machete left to lean by the door.
    part(this.root, TOOL_HANDLE_GEO, WOOD_DARK, 0.31, 0.39, 0.26, 0, 0, -0.25);
    part(this.root, TOOL_BLADE_GEO, standardMaterial(0x9aa3ab, 0.45, 0.65), 0.37, 0.62, 0.26, 0, 0, -0.25);
  }

  private addPorch(): void {
    for (let i = 0; i < 3; i++) {
      part(
        this.root, PORCH_BOARD_GEO, i % 2 === 0 ? WOOD_DARK : WOOD,
        (i - 1) * 0.035, 0.135, 0.33 + i * 0.19, 0.02 * (i - 1), 0.02, 0.03 * ((i % 2) * 2 - 1)
      );
    }
    part(this.root, new THREE.BoxGeometry(0.1, 0.92, 0.1), WOOD_DARK, -0.5, 0.6, 0.72, 0.04, 0, 0.08);
    part(this.root, new THREE.BoxGeometry(0.09, 0.9, 0.09), WOOD, 0.5, 0.58, 0.7, -0.03, 0, -0.06);
    part(this.root, new THREE.BoxGeometry(1.12, 0.08, 0.08), WOOD_DARK, 0.0, 1.05, 0.73, 0.02, 0.04, 0.03);
  }

  private addHatRoof(): void {
    const roof = new THREE.Group();
    roof.position.set(-0.03, 1.15, -0.04);
    roof.rotation.set(-0.06, 0.04, 0.08);
    this.root.add(roof);
    part(roof, BRIM_GEO, STRAW, 0, 0, 0, 0.02, 0.05, -0.03);
    part(roof, CROWN_GEO, STRAW_DARK, 0.03, 0.25, -0.02, 0.02, 0.1, 0.06);
    part(roof, RIBBON_GEO, RIBBON, 0.025, 0.1, -0.015, 0.02, 0.1, 0.06);
    part(roof, new THREE.BoxGeometry(0.28, 0.045, 0.2), WOOD, -0.46, 0.045, 0.3, 0.04, 0.4, 0.12);
    for (let i = 0; i < 9; i++) {
      if (i === 3) continue;
      const angle = (i / 9) * Math.PI * 2;
      part(
        roof, FRINGE_GEO, i % 2 === 0 ? STRAW_DARK : STRAW,
        Math.cos(angle) * 0.85, -0.1, Math.sin(angle) * 0.85,
        Math.PI + Math.sin(angle) * 0.25, angle, Math.cos(angle) * 0.25
      );
    }
  }

  private addGiantCane(): void {
    const giant = makeStalkCluster(1.95, 11);
    giant.position.set(-0.82, 0.09, -0.76);
    part(giant, ROPE_GEO, WOOD_PALE, 0, 0.95, 0, Math.PI / 2);
    this.root.add(giant);
    this.swayers.push({ node: giant, offset: 2.4, amplitude: 0.11 });
    const second = makeStalkCluster(1.35, 17);
    second.position.set(0.74, 0.09, -0.78);
    this.root.add(second);
    this.swayers.push({ node: second, offset: 4.1, amplitude: 0.08 });
  }

  private addHangingDetails(): void {
    const hanging = new THREE.Group();
    hanging.position.set(-0.44, 0.93, 0.47);
    this.root.add(hanging);
    for (let s = 0; s < 3; s++) {
      part(
        hanging, HANGING_CANE_GEO, s % 2 === 0 ? SUGAR_GREEN : SUGAR_LIGHT,
        (s - 1) * 0.04, -0.2, (s % 2) * 0.03, 0.08 * (s - 1), 0, 0.1
      );
    }
    this.swayers.push({ node: hanging, offset: 1.2, amplitude: 0.13 });
    part(this.root, new THREE.BoxGeometry(0.26, 0.06, 0.06), WOOD_DARK, -0.44, 0.96, 0.47, 0, 0, 0.04);
  }

  public sync(_building: Building): void {}

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) this.phase += elapsed * 0.11;
    for (const swayer of this.swayers) {
      const angle = Math.sin(this.phase * 1.9 + swayer.offset) * swayer.amplitude;
      swayer.node.rotation.z = angle;
      swayer.node.rotation.x = Math.cos(this.phase * 1.4 + swayer.offset) * swayer.amplitude * 0.45;
    }
    const shutter = working ? Math.sin(this.phase * 2.3) * 0.06 : 0;
    this.doorShutter.rotation.y = -1.05 + shutter;
    WINDOW_GLOW.emissiveIntensity = working ? 0.75 + Math.sin(this.phase * 2.4) * 0.18 : 0.55;
  }
}

export function createCaneFarmModel(): BuildingModel {
  return new CaneFarmModel();
}

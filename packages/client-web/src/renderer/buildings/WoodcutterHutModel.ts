import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel, DoorAnimatedModel } from "./BuildingModel";
import {
  BARK, CANVAS_DARK, IRON, IRON_LIGHT, LOG_END, STEEL, STEEL_BLADE, TUNNEL_DARK,
  UNIT_BOX_GEO, WINDOW_LIT, WOOD, WOOD_DARK, WOOD_PALE,
  addBeam, addCrookedDeck, disableShadows, enableShadows, part
} from "./BuildingParts";
import { LogPile } from "./ResourceProps";

const OUTPUT_MAX = getBuildingDef(BuildingType.WoodcutterHut).outputBufferMax;
const DECK_TOP = 0.1;
const HX = -0.22;
const HZ = -0.28;
const DOOR_X = HX - 0.14;
const DOOR_Z = 0.108;

/** Deck walking height and doorway anchor shared with the woodcutter worker renderer. */
export const WOODCUTTER_HUT_DECK_TOP = DECK_TOP;
export const WOODCUTTER_HUT_DOOR = { x: DOOR_X, z: DOOR_Z } as const;

const UP = new THREE.Vector3(0, 1, 0);
const LOG_GEO = new THREE.CylinderGeometry(1, 1, 1, 8);
const LOG_MATS = [BARK, LOG_END, LOG_END];
const DOOR_DARK_GEO = new THREE.BoxGeometry(0.25, 0.47, 0.03);
const DOOR_LEAF_GEO = new RoundedBoxGeometry(0.23, 0.44, 0.035, 2, 0.015);
const DOOR_PLANK_GEO = new THREE.BoxGeometry(0.045, 0.4, 0.045);
const DOOR_FRAME_GEO = new THREE.BoxGeometry(0.06, 0.55, 0.075);
const DOOR_LINTEL_GEO = new THREE.BoxGeometry(0.4, 0.07, 0.085);
const DOOR_STRAP_GEO = new THREE.BoxGeometry(0.17, 0.035, 0.05);
const WINDOW_GEO = new THREE.BoxGeometry(0.14, 0.14, 0.03);
const WINDOW_FRAME_X_GEO = new THREE.BoxGeometry(0.22, 0.045, 0.06);
const WINDOW_FRAME_Z_GEO = new THREE.BoxGeometry(0.045, 0.22, 0.06);
const WALL_CORE_GEO = new RoundedBoxGeometry(0.72, 0.5, 0.58, 2, 0.04);
const ROOF_FRONT_GEO = new RoundedBoxGeometry(1.1, 0.075, 0.54, 2, 0.025);
const ROOF_BACK_GEO = new RoundedBoxGeometry(1.02, 0.075, 0.5, 2, 0.025);
const ROOF_PATCH_GEO = new THREE.BoxGeometry(0.28, 0.03, 0.22);
const ROOF_PATCH_SMALL_GEO = new THREE.BoxGeometry(0.22, 0.026, 0.15);
const RIDGE_GEO = new THREE.BoxGeometry(1.16, 0.075, 0.095);
const PATCH_GEO = new THREE.BoxGeometry(0.26, 0.13, 0.035);
const PATCH_TALL_GEO = new THREE.BoxGeometry(0.14, 0.24, 0.035);
const CHIMNEY_CAP_GEO = new THREE.CylinderGeometry(0.075, 0.065, 0.055, 8);
const STUMP_GEO = new THREE.CylinderGeometry(0.14, 0.18, 0.3, 10);
const STUMP_ROOT_GEO = new THREE.CylinderGeometry(0.035, 0.07, 0.14, 5);
const CRACK_GEO = new THREE.BoxGeometry(0.02, 0.012, 0.18);
const AXE_HANDLE_GEO = new THREE.CylinderGeometry(0.024, 0.038, 1.0, 7);
const AXE_BAND_GEO = new THREE.CylinderGeometry(0.045, 0.047, 0.04, 8);
const AXE_KNOB_GEO = new THREE.SphereGeometry(0.043, 7, 5);
const AXE_EYE_GEO = new THREE.BoxGeometry(0.1, 0.15, 0.098);
const AXE_WEDGE_GEO = new THREE.BoxGeometry(0.04, 0.085, 0.105);
const CHIP_GEO = new THREE.BoxGeometry(0.065, 0.022, 0.042);
const STAKE_GEO_H = new THREE.BoxGeometry(0.055, 1, 0.055);
const AXE_SCALE = 0.48;
const AXE_BASE = { rx: 0.06, ry: -0.12, rz: -0.48 } as const;

function addLog(
  parent: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3,
  radius: number, material: THREE.Material | THREE.Material[] = LOG_MATS
): THREE.Mesh {
  const direction = to.clone().sub(from);
  const length = direction.length();
  const log = new THREE.Mesh(LOG_GEO, material);
  log.position.copy(from).addScaledVector(direction, 0.5);
  log.quaternion.setFromUnitVectors(UP, direction.normalize());
  log.scale.set(radius, length, radius);
  parent.add(log);
  return log;
}

function createAxeBladeGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.055, 0.12);
  shape.lineTo(0.055, 0.14);
  shape.quadraticCurveTo(0.26, 0.22, 0.35, 0.16);
  shape.quadraticCurveTo(0.44, 0.01, 0.34, -0.18);
  shape.quadraticCurveTo(0.19, -0.24, 0.06, -0.12);
  shape.lineTo(-0.055, -0.1);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.075, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006,
    bevelSegments: 1, curveSegments: 8
  });
  geometry.translate(0, 0, -0.0375);
  return geometry;
}

/**
 * Crooked woodcutter's log cabin dominated by a giant axe buried in a chopping
 * stump, with a neat log rack along its right wall that reflects the output buffer.
 */
class WoodcutterHutModel implements BuildingModel, DoorAnimatedModel {
  public readonly root = new THREE.Group();
  private readonly logs = new LogPile(OUTPUT_MAX);
  private readonly doorLeaf = new THREE.Group();
  private readonly axePivot = new THREE.Group();
  private readonly axeBladeGeometry = createAxeBladeGeometry();
  private doorOpen = 0;
  private doorOpenTarget = 0;
  private lastTime: number | null = null;

  public constructor() {
    addCrookedDeck(this.root, 8, WOOD, WOOD_PALE);
    this.addHut();
    this.addRoof();
    this.addDoorAndWindow();
    this.addAxeLandmark();
    this.addLogRack();

    enableShadows(this.root);
    disableShadows(this.doorLeaf);
    disableShadows(this.logs.root);
  }

  private addHut(): void {
    part(this.root, WALL_CORE_GEO, TUNNEL_DARK, HX, 0.36, HZ, 0.02, 0.04, -0.03);

    for (let k = 0; k < 4; k++) {
      const y = 0.18 + k * 0.135;
      const splay = (k / 3) * 0.05;
      const halfW = 0.36 + splay;
      const halfD = 0.285 + splay;
      const jitterA = Math.sin(k * 2.1 + 0.4) * 0.012;
      const jitterB = Math.cos(k * 1.7 + 1.1) * 0.012;
      const lean = Math.sin(k * 1.3) * 0.01;

      // Back wall.
      addLog(
        this.root,
        new THREE.Vector3(HX - halfW - 0.035, y + jitterA, HZ - halfD + jitterB),
        new THREE.Vector3(HX + halfW + 0.03, y + jitterB, HZ - halfD - 0.006), 0.067
      );
      // Left and right side walls.
      addLog(
        this.root,
        new THREE.Vector3(HX - halfW - 0.004, y + jitterB, HZ - halfD - 0.025),
        new THREE.Vector3(HX - halfW + 0.008, y + jitterA, HZ + halfD + 0.03), 0.063
      );
      addLog(
        this.root,
        new THREE.Vector3(HX + halfW + 0.005, y + jitterA, HZ - halfD - 0.03),
        new THREE.Vector3(HX + halfW - 0.008, y + jitterB, HZ + halfD + 0.022), 0.063
      );
      // Front wall split around the dark doorway.
      const frontZ = HZ + halfD + lean;
      addLog(
        this.root,
        new THREE.Vector3(HX - halfW - 0.03, y + jitterA, frontZ),
        new THREE.Vector3(DOOR_X - 0.14, y + jitterB, frontZ + 0.006), 0.065
      );
      addLog(
        this.root,
        new THREE.Vector3(DOOR_X + 0.14, y + jitterB, frontZ + 0.004),
        new THREE.Vector3(HX + halfW + 0.035, y + jitterA, frontZ - 0.005), 0.065
      );
    }

    // Splayed corner posts and crooked top plates.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBeam(
          this.root,
          new THREE.Vector3(HX + sx * 0.37, DECK_TOP, HZ + sz * 0.3),
          new THREE.Vector3(HX + sx * 0.43, 0.68, HZ + sz * 0.36),
          0.07, sx === sz ? WOOD_DARK : WOOD
        );
      }
    }
    addBeam(
      this.root, new THREE.Vector3(HX - 0.46, 0.64, HZ + 0.34),
      new THREE.Vector3(HX + 0.44, 0.7, HZ + 0.37), 0.055, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(HX - 0.44, 0.68, HZ - 0.35),
      new THREE.Vector3(HX + 0.46, 0.63, HZ - 0.32), 0.055, WOOD
    );

    // Gable infill boards on both ends.
    for (const side of [-1, 1]) {
      for (let p = -1; p <= 1; p++) {
        const height = 0.32 - Math.abs(p) * 0.075;
        const board = part(
          this.root, UNIT_BOX_GEO, p === 0 ? WOOD_DARK : WOOD,
          HX + side * 0.425, 0.64 + height * 0.5, HZ + p * 0.14,
          0, side * 0.04, side * 0.035
        );
        board.scale.set(0.045, height, 0.145);
      }
    }

    // Overlay boards and patches nailed askew to the walls.
    part(this.root, PATCH_GEO, WOOD_PALE, -0.04, 0.22, 0.105, 0, 0.03, -0.16);
    part(this.root, PATCH_GEO, CANVAS_DARK, 0.235, 0.3, HZ - 0.05, 0, Math.PI / 2, 0.2);
    part(this.root, PATCH_TALL_GEO, WOOD_PALE, 0.25, 0.48, HZ + 0.1, 0, Math.PI / 2, -0.12);
    part(this.root, PATCH_GEO, WOOD, -0.655, 0.33, HZ - 0.02, 0, Math.PI / 2, -0.15);
    part(this.root, PATCH_GEO, WOOD, HX - 0.07, 0.3, -0.665, 0, 0, 0.11);
    part(this.root, PATCH_TALL_GEO, WOOD_PALE, HX + 0.1, 0.46, -0.685, 0, 0, -0.08);
  }

  private addRoof(): void {
    part(this.root, ROOF_FRONT_GEO, WOOD_DARK, HX + 0.02, 0.8, -0.045, 0.5, 0.06, 0.08);
    part(this.root, ROOF_BACK_GEO, BARK, HX - 0.01, 0.83, -0.51, -0.42, -0.05, -0.09);
    part(this.root, RIDGE_GEO, WOOD, HX + 0.01, 0.955, -0.28, 0.04, 0.07, 0.12);
    part(this.root, ROOF_PATCH_GEO, CANVAS_DARK, HX + 0.2, 0.862, -0.085, 0.5, 0.08, 0.16);
    part(this.root, ROOF_PATCH_SMALL_GEO, WOOD_PALE, HX - 0.18, 0.842, -0.58, -0.42, -0.05, -0.12);

    // Short crooked chimney on the back slope.
    const base = new THREE.Vector3(HX - 0.21, 0.84, HZ - 0.17);
    const mid = new THREE.Vector3(HX - 0.17, 1.07, HZ - 0.2);
    const top = new THREE.Vector3(HX - 0.08, 1.21, HZ - 0.16);
    addLog(this.root, base, mid, 0.067, BARK);
    addLog(this.root, mid, top, 0.058, BARK);
    const cap = part(this.root, CHIMNEY_CAP_GEO, TUNNEL_DARK, top.x, top.y + 0.015, top.z, 0.25, 0, 0.42);
    cap.scale.set(1.15, 1, 1.15);
  }

  private addDoorAndWindow(): void {
    part(this.root, DOOR_DARK_GEO, TUNNEL_DARK, DOOR_X, 0.34, 0.102, 0, 0.02, -0.02);
    part(this.root, DOOR_FRAME_GEO, WOOD_PALE, DOOR_X - 0.155, 0.37, 0.113, 0.03, 0, 0.055);
    part(this.root, DOOR_FRAME_GEO, WOOD_DARK, DOOR_X + 0.15, 0.36, 0.113, -0.02, 0, -0.045);
    part(this.root, DOOR_LINTEL_GEO, WOOD_PALE, DOOR_X - 0.005, 0.61, 0.115, 0, 0.015, 0.045);

    this.doorLeaf.position.set(DOOR_X - 0.115, 0.115, 0.121);
    this.root.add(this.doorLeaf);
    part(this.doorLeaf, DOOR_LEAF_GEO, WOOD, 0.115, 0.22, 0);
    for (let i = 0; i < 3; i++) {
      part(this.doorLeaf, DOOR_PLANK_GEO, i === 1 ? WOOD_DARK : WOOD_PALE, 0.045 + i * 0.07, 0.22, 0.02, 0, 0, (i - 1) * 0.05);
    }
    part(this.doorLeaf, DOOR_STRAP_GEO, IRON_LIGHT, 0.16, 0.34, 0.03, 0, 0, 0.04);
    part(this.doorLeaf, DOOR_STRAP_GEO, IRON, 0.16, 0.13, 0.03, 0, 0, -0.05);
    part(this.doorLeaf, new THREE.SphereGeometry(0.022, 6, 5), IRON_LIGHT, 0.205, 0.23, 0.045);

    // Small warm window with a skewed frame to the right of the door.
    const wx = HX + 0.21;
    part(this.root, WINDOW_GEO, WINDOW_LIT, wx, 0.42, 0.108, 0, 0.03, 0.03);
    part(this.root, WINDOW_FRAME_X_GEO, WOOD_DARK, wx, 0.535, 0.125, 0, 0, 0.055);
    part(this.root, WINDOW_FRAME_X_GEO, WOOD_PALE, wx, 0.305, 0.125, 0, 0, -0.045);
    part(this.root, WINDOW_FRAME_Z_GEO, WOOD_PALE, wx - 0.115, 0.42, 0.125, 0, 0, 0.05);
    part(this.root, WINDOW_FRAME_Z_GEO, WOOD_DARK, wx + 0.115, 0.42, 0.125, 0, 0, -0.06);
    part(this.root, new THREE.BoxGeometry(0.18, 0.025, 0.04), WOOD_DARK, wx, 0.42, 0.127, 0, 0, 0.03);
  }

  private addAxeLandmark(): void {
    const stumpX = 0.4;
    const stumpZ = 0.4;
    const stumpTop = DECK_TOP + 0.3;
    part(this.root, STUMP_GEO, LOG_MATS, stumpX, DECK_TOP + 0.15, stumpZ, 0.03, 0.25, -0.035);
    for (let i = 0; i < 3; i++) {
      const angle = i * 2.2 + 0.4;
      part(
        this.root, STUMP_ROOT_GEO, BARK,
        stumpX + Math.cos(angle) * 0.15, DECK_TOP + 0.055, stumpZ + Math.sin(angle) * 0.15,
        Math.sin(angle) * 0.55, angle, -Math.cos(angle) * 0.55
      );
    }
    part(this.root, CRACK_GEO, TUNNEL_DARK, stumpX - 0.02, stumpTop + 0.006, stumpZ, 0, 0.45, 0);

    // Ordinary-sized axe stuck into the top of the stump, with its blade buried in the wood.
    this.axePivot.position.set(0.33, stumpTop + 0.015, stumpZ);
    this.axePivot.rotation.set(AXE_BASE.rx, AXE_BASE.ry, AXE_BASE.rz);
    this.axePivot.scale.setScalar(AXE_SCALE);
    this.root.add(this.axePivot);
    part(this.axePivot, AXE_HANDLE_GEO, WOOD_PALE, 0, 0.42, 0);
    part(this.axePivot, AXE_KNOB_GEO, WOOD_PALE, 0, 0.93, 0);
    part(this.axePivot, AXE_BAND_GEO, IRON_LIGHT, 0, 0.11, 0, 0, 0, 0.03);
    part(this.axePivot, AXE_BAND_GEO, IRON, 0, 0.2, 0, 0.04, 0, -0.02);
    part(this.axePivot, new THREE.CylinderGeometry(0.04, 0.043, 0.12, 7), WOOD_DARK, 0, 0.83, 0, 0, 0, 0.02);
    part(this.axePivot, AXE_EYE_GEO, IRON, 0, 0.02, 0);
    part(this.axePivot, AXE_WEDGE_GEO, IRON_LIGHT, 0, 0.095, 0.004, 0.05, 0, 0.04);
    part(this.axePivot, this.axeBladeGeometry, STEEL_BLADE, 0, 0, 0);
    const edge = part(this.axePivot, new THREE.BoxGeometry(0.03, 0.29, 0.06), STEEL, 0.375, -0.005, 0, 0, 0, 0.11);
    edge.scale.set(1, 1.02, 1);

    // Split log beside the stump and scattered pale chips.
    addLog(
      this.root, new THREE.Vector3(0.59, DECK_TOP + 0.105, 0.74),
      new THREE.Vector3(0.81, DECK_TOP + 0.12, 0.61), 0.105
    );
    part(this.root, new THREE.BoxGeometry(0.18, 0.035, 0.075), WOOD_PALE, 0.7, DECK_TOP + 0.2, 0.675, 0, 0.45, 0.08);
    for (let i = 0; i < 5; i++) {
      part(
        this.root, CHIP_GEO, i % 2 === 0 ? WOOD_PALE : LOG_END,
        0.56 + Math.cos(i * 1.9) * 0.15, DECK_TOP + 0.03, 0.3 + Math.sin(i * 2.3) * 0.17,
        i * 0.3, i * 1.1, i * 0.2
      );
    }
  }

  private addLogRack(): void {
    this.logs.root.position.set(0.67, DECK_TOP, -0.15);
    this.logs.root.rotation.y = Math.PI / 2;
    this.logs.root.scale.setScalar(0.9);
    this.root.add(this.logs.root);

    // Four crooked stakes and two base skids frame the neat log stack.
    const stakes: readonly [number, number, number, number][] = [
      [0.495, -0.43, 0.58, 0.05],
      [0.495, 0.145, 0.5, 0.04],
      [0.845, -0.42, 0.54, 0.04],
      [0.845, 0.14, 0.6, 0.05]
    ];
    for (let i = 0; i < stakes.length; i++) {
      const [x, z, height, lean] = stakes[i];
      const stake = part(
        this.root, STAKE_GEO_H, i % 2 === 0 ? WOOD_DARK : WOOD,
        x + Math.sign(x - 0.67) * 0.02, DECK_TOP + height * 0.5, z + (i < 2 ? -0.01 : 0.01),
        lean * 0.5, 0, -Math.sign(x - 0.67) * (0.08 + lean)
      );
      stake.scale.set(1, height, 1);
    }
    addBeam(
      this.root, new THREE.Vector3(0.53, DECK_TOP + 0.025, -0.44),
      new THREE.Vector3(0.54, DECK_TOP + 0.025, 0.16), 0.055, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.81, DECK_TOP + 0.03, -0.43),
      new THREE.Vector3(0.8, DECK_TOP + 0.03, 0.17), 0.055, WOOD
    );
  }

  /** Worker renderer hook: swings the hinged door open or closed. */
  public setDoorOpen(open: boolean): void {
    this.doorOpenTarget = open ? 1 : 0;
  }

  private updateDoor(elapsed: number): void {
    const step = elapsed * 0.34;
    if (this.doorOpen < this.doorOpenTarget) {
      this.doorOpen = Math.min(this.doorOpenTarget, this.doorOpen + step);
    } else if (this.doorOpen > this.doorOpenTarget) {
      this.doorOpen = Math.max(this.doorOpenTarget, this.doorOpen - step);
    }
    const eased = this.doorOpen * this.doorOpen * (3 - 2 * this.doorOpen);
    this.doorLeaf.rotation.set(0, 1.28 * eased, 0.018 * (1 - eased));
  }

  public sync(building: Building): void {
    this.logs.setCount(building.getOutputFill() * OUTPUT_MAX);
  }

  public animate(timeTicks: number, _working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    this.updateDoor(elapsed);
  }
}

export function createWoodcutterHutModel(): BuildingModel {
  return new WoodcutterHutModel();
}

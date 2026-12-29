import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  BARK, IRON_LIGHT, LOG_END, STEEL, WOOD, WOOD_DARK, WOOD_PALE,
  disableShadows, enableShadows, part, standardMaterial
} from "./BuildingParts";
import { LogPile } from "./ResourceProps";

const OUTPUT_MAX = getBuildingDef(BuildingType.WoodcutterHut).outputBufferMax;
const BASE_GEO = new RoundedBoxGeometry(1.9, 0.11, 1.9, 3, 0.055);
const WALL_GEO = new THREE.BoxGeometry(1.02, 0.62, 0.72);
const WALL_LOG_GEO = new THREE.CylinderGeometry(0.075, 0.075, 0.92, 8);
const WALL_SIDE_GEO = new THREE.BoxGeometry(0.08, 0.58, 0.76);
const ROOF_A = new THREE.BoxGeometry(1.28, 0.08, 0.62);
const ROOF_B = new THREE.BoxGeometry(1.18, 0.07, 0.56);
const CHIMNEY_GEO = new THREE.CylinderGeometry(0.1, 0.14, 0.55, 8);
const STUMP_GEO = new THREE.CylinderGeometry(0.19, 0.24, 0.34, 10);
const AXE_HANDLE_GEO = new THREE.CylinderGeometry(0.045, 0.055, 0.92, 8);
const AXE_BLADE_GEO = new THREE.BoxGeometry(0.34, 0.28, 0.08);
const AXE_EDGE_GEO = new THREE.BoxGeometry(0.1, 0.3, 0.06);
const ROPE_GEO = new THREE.TorusGeometry(0.11, 0.025, 5, 10);
const CHOP_BLOCK_GEO = new THREE.CylinderGeometry(0.14, 0.15, 0.24, 9);
const ROOF_SHINGLE = standardMaterial(0x8c4a2f, 0.84);
const ROOF_PATCH = standardMaterial(0x5d6b3b, 0.88);
const LOG_MATS = [BARK, LOG_END, LOG_END];

/** Lopsided log cabin dominated by a giant swinging axe over a chopping stump. */
class WoodcutterHutModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly axe = new THREE.Group();
  private readonly logs = new LogPile(OUTPUT_MAX);
  private phase = 0;
  private lastTime: number | null = null;

  public constructor() {
    part(this.root, BASE_GEO, WOOD, 0, 0.055, 0);

    // Crooked log walls and an off-centre patched roof.
    part(this.root, WALL_GEO, WOOD_DARK, -0.42, 0.42, -0.38, 0.03, 0.12, -0.07);
    for (let i = 0; i < 3; i++) {
      part(this.root, WALL_LOG_GEO, LOG_MATS, -0.42, 0.24 + i * 0.17, -0.01, 0, 0.1, Math.PI / 2);
    }
    part(this.root, WALL_SIDE_GEO, WOOD_PALE, -0.88, 0.4, -0.42, 0.04, 0.12, 0.08);
    part(this.root, ROOF_A, ROOF_SHINGLE, -0.46, 0.92, -0.6, -0.34, 0.1, 0.14);
    part(this.root, ROOF_B, ROOF_PATCH, -0.36, 0.83, -0.14, 0.48, 0.14, -0.18);
    part(this.root, CHIMNEY_GEO, BARK, -0.68, 1.12, -0.62, 0.08, 0, 0.12);
    part(this.root, new THREE.BoxGeometry(0.3, 0.46, 0.06), WOOD_DARK, -0.4, 0.35, 0.02, 0, 0.12, -0.08);
    part(this.root, ROPE_GEO, WOOD_PALE, -0.4, 0.55, 0.06);

    // Giant axe on a crooked pivot arm; its blade hangs over the chopping stump.
    this.axe.position.set(0.16, 0.94, 0.46);
    this.root.add(this.axe);
    const handle = part(this.axe, AXE_HANDLE_GEO, WOOD_PALE, 0, 0.28, 0, 0, 0, 0.2);
    handle.castShadow = true;
    const blade = part(this.axe, AXE_BLADE_GEO, STEEL, 0.28, 0.58, 0, 0, 0, 0.2);
    blade.castShadow = true;
    part(this.axe, AXE_EDGE_GEO, IRON_LIGHT, 0.43, 0.61, 0, 0, 0, 0.2);
    part(this.root, STUMP_GEO, LOG_MATS, 0.46, 0.26, 0.58);
    part(this.root, CHOP_BLOCK_GEO, LOG_MATS, 0.44, 0.47, 0.58, 0, 0.4, 0.06);

    // Output buffer: a pile of felled logs at the front left.
    this.logs.root.position.set(0.5, 0.11, -0.18);
    this.logs.root.rotation.y = 0.08;
    this.root.add(this.logs.root);

    enableShadows(this.root);
    disableShadows(this.axe);
    disableShadows(this.logs.root);
  }

  public sync(building: Building): void {
    const def = getBuildingDef(BuildingType.WoodcutterHut);
    this.logs.setCount(Math.round(building.getOutputFill() * def.outputBufferMax));
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) this.phase += elapsed * 0.16;
    const swing = working ? (Math.sin(this.phase * 2.4) * 0.5 - 0.15) : -0.12;
    this.axe.rotation.x = swing;
  }
}

export function createWoodcutterHutModel(): BuildingModel {
  return new WoodcutterHutModel();
}

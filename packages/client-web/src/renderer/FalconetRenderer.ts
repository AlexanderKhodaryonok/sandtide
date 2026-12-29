import { Building, BuildingType } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { buildingYaw } from "../utils/buildingRotation";

// A falconet on a stone bastion tower: a tapering shaft with a flared corbel,
// a battlemented top deck and the gun peeking through the embrasure facing +Z.
// The tower is modelled on a 1×1 base and scaled to fill its 2×2 (four-cell)
// footprint at twice the height; the gun itself keeps its original size.
// The floor of the footprint is y = 0, so it rests on the block under the tower.
const ELEVATION = 0.17; // barrel tilt up, radians
const GUN_SCALE = 0.8;
const TOWER_SCALE = 2; // 2×2-cell base and double height
const TOWER_DECK_Y = 1.16; // top of the unscaled tower platform
const DECK_Y = TOWER_DECK_Y * TOWER_SCALE; // top of the enlarged platform, where the gun stands
const GUN_Z = 0.44; // gun stands at the front embrasure of the wider deck
const CHARGE_SPHERES = 5;

const STONE = new THREE.MeshStandardMaterial({ color: 0xb7a683, roughness: 0.9 });
const STONE_DARK = new THREE.MeshStandardMaterial({ color: 0x8a7b5e, roughness: 0.9 });
const WOOD = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.8 });
const WOOD_DARK = new THREE.MeshStandardMaterial({ color: 0x5c3618, roughness: 0.85 });
const IRON = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.65 });
const IRON_DARK = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.6 });
const BALL = new THREE.MeshStandardMaterial({ color: 0x020617, roughness: 0.3, metalness: 0.35 });
const SLIT = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.7 });

// Tower
const PLINTH_GEO = new THREE.CylinderGeometry(0.45, 0.48, 0.16, 12);
const SHAFT_GEO = new THREE.CylinderGeometry(0.35, 0.41, 0.78, 12);
const BAND_GEO = new THREE.CylinderGeometry(0.395, 0.405, 0.06, 12);
const CORBEL_GEO = new THREE.CylinderGeometry(0.47, 0.38, 0.16, 12);
const PLATFORM_GEO = new THREE.CylinderGeometry(0.43, 0.43, 0.06, 12);
const MERLON_GEO = new RoundedBoxGeometry(0.20, 0.17, 0.10, 2, 0.025);
const SLIT_GEO = new THREE.BoxGeometry(0.07, 0.2, 0.03);
const RACK_GEO = new THREE.BoxGeometry(0.03, 0.52, 0.12);
const BALL_GEO = new THREE.SphereGeometry(0.04, 14, 10);

// Gun
const BED_GEO = new RoundedBoxGeometry(0.56, 0.13, 0.62, 2, 0.035);
const CHEEK_GEO = new RoundedBoxGeometry(0.09, 0.26, 0.66, 2, 0.03);
const WHEEL_GEO = new THREE.CylinderGeometry(0.115, 0.115, 0.065, 18);
const HUB_GEO = new THREE.CylinderGeometry(0.04, 0.04, 0.075, 12);
const BARREL_GEO = new THREE.CylinderGeometry(0.088, 0.118, 0.62, 18);
const BREECH_BAND_GEO = new THREE.CylinderGeometry(0.121, 0.124, 0.055, 18);
const MID_BAND_GEO = new THREE.CylinderGeometry(0.106, 0.106, 0.045, 18);
const MUZZLE_BAND_GEO = new THREE.CylinderGeometry(0.104, 0.098, 0.07, 18);
const BREECH_KNOB_GEO = new THREE.SphereGeometry(0.092, 16, 12);
const TRUNNION_GEO = new THREE.CylinderGeometry(0.055, 0.055, 0.74, 12);

interface FalconetView {
  readonly balls: THREE.Mesh[];
}

/** Draws the island's falconets and the stacks of cannonballs showing how loaded they are. */
export class FalconetRenderer {
  private readonly group = new THREE.Group();
  private readonly views = new Map<number, FalconetView>();

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  /** Returns true when a new tower was added and the cached shadow map needs an update. */
  public sync(buildings: readonly Building[]): boolean {
    let structureChanged = false;
    for (let i = 0; i < buildings.length; i++) {
      const building = buildings[i];
      if (building.type !== BuildingType.FalconetTurret) continue;

      let view = this.views.get(building.id);
      if (view === undefined) {
        view = this.add(building);
        this.views.set(building.id, view);
        structureChanged = true;
      }
      const charge = Math.round(building.getInputFill() * building.def.inputBufferMax);
      for (let ball = 0; ball < view.balls.length; ball++) {
        view.balls[ball].visible = ball < charge;
      }
    }
    return structureChanged;
  }

  private add(building: Building): FalconetView {
    const root = new THREE.Group();
    const size = building.def.size;
    // Terrain cells are centred on integer grid coordinates.
    root.position.set(
      building.x + (size - 1) * 0.5,
      building.y - 0.5,
      building.z + (size - 1) * 0.5
    );
    root.rotation.y = buildingYaw(building.rotation);

    // The tower structure is built at 1× scale and doubled as a whole to fill the
    // 2×2 footprint and stand twice as tall; the gun below is added unscaled.
    const tower = new THREE.Group();
    tower.scale.setScalar(TOWER_SCALE);
    root.add(tower);

    // Stone tower: plinth, tapering shaft with a dark band, flared corbel, platform.
    this.part(tower, PLINTH_GEO, STONE_DARK, 0, 0.08, 0);
    this.part(tower, SHAFT_GEO, STONE, 0, 0.55, 0);
    this.part(tower, BAND_GEO, STONE_DARK, 0, 0.55, 0);
    this.part(tower, CORBEL_GEO, STONE_DARK, 0, 1.02, 0);
    this.part(tower, PLATFORM_GEO, STONE, 0, 1.13, 0);

    // Battlements around the platform; the +Z slot is left open as an embrasure.
    for (let i = 1; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      this.part(
        tower, MERLON_GEO, STONE,
        Math.sin(angle) * 0.38, TOWER_DECK_Y + 0.085, Math.cos(angle) * 0.38,
        0, angle, 0
      );
    }

    // Arrow slit on the front face of the shaft.
    this.part(tower, SLIT_GEO, SLIT, 0, 0.58, 0.382);

    // Gun on the platform, aimed out through the embrasure, in its original size.
    const gun = new THREE.Group();
    gun.position.set(0, DECK_Y, GUN_Z);
    gun.scale.setScalar(GUN_SCALE);
    root.add(gun);
    this.part(gun, BED_GEO, WOOD, 0, 0.225, 0);
    this.part(gun, CHEEK_GEO, WOOD_DARK, -0.27, 0.3, -0.02);
    this.part(gun, CHEEK_GEO, WOOD_DARK, 0.27, 0.3, -0.02);
    for (const x of [-0.35, 0.35]) {
      for (const z of [-0.19, 0.19]) {
        this.part(gun, WHEEL_GEO, WOOD_DARK, x, 0.115, z, 0, 0, Math.PI / 2);
        this.part(gun, HUB_GEO, IRON, x, 0.115, z, 0, 0, Math.PI / 2);
      }
    }
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.45, -0.06);
    pivot.rotation.x = Math.PI / 2 - ELEVATION;
    gun.add(pivot);
    this.part(pivot, BARREL_GEO, IRON, 0, 0.1, 0);
    this.part(pivot, BREECH_BAND_GEO, IRON_DARK, 0, -0.16, 0);
    this.part(pivot, MID_BAND_GEO, IRON_DARK, 0, 0.15, 0);
    this.part(pivot, MUZZLE_BAND_GEO, IRON_DARK, 0, 0.41, 0);
    this.part(pivot, BREECH_KNOB_GEO, IRON_DARK, 0, -0.235, 0);
    this.part(gun, TRUNNION_GEO, IRON_DARK, 0, 0.45, -0.06, 0, 0, Math.PI / 2);

    // Charge indicator: black balls in a rack on the tower's right side, bottom up.
    this.part(tower, RACK_GEO, WOOD_DARK, 0.415, 0.58, 0);
    const balls: THREE.Mesh[] = [];
    for (let i = 0; i < CHARGE_SPHERES; i++) {
      const ball = this.part(tower, BALL_GEO, BALL, 0.452, 0.37 + i * 0.092, 0);
      ball.visible = false;
      balls.push(ball);
    }

    root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    // Charge pips toggle with every shot/resupply; keep them out of the cached shadow map.
    for (const ball of balls) {
      ball.castShadow = false;
      ball.receiveShadow = false;
    }
    this.group.add(root);
    return { balls };
  }

  private part(
    parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material,
    x: number, y: number, z: number, rx = 0, ry = 0, rz = 0
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    parent.add(mesh);
    return mesh;
  }
}

import { TownHall } from "@sandtide/core-sim";
import * as THREE from "three";
import { buildingYaw } from "../utils/buildingRotation";

const BANNER_WIDTH = 0.62;
const BANNER_HEIGHT = 0.38;
const BANNER_HP_COLOR = 0xf59e0b;
const BANNER_HURT_COLOR = 0xef4444;
const BANNER_DEAD_COLOR = 0x64748b;

const STONE = new THREE.MeshStandardMaterial({ color: 0x9c8c6e, roughness: 0.92 });
const WALL = new THREE.MeshStandardMaterial({ color: 0xe8d5a8, roughness: 0.85 });
const TIMBER = new THREE.MeshStandardMaterial({ color: 0x5c3618, roughness: 0.8 });
const ROOF = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.78 });
const ROOF_DARK = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.82 });
const WINDOW = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 });
const POLE = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
const IRON = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.5 });

// The hall is modelled for a 3×3 footprint on the block top (local y = 0 is the floor).
const PLINTH_HEIGHT = 0.16;
const WALL_HEIGHT = 1.0;
const WALL_TOP = PLINTH_HEIGHT + WALL_HEIGHT;
const WALL_HALF = 1.36;
const ROOF_HALF = 1.56;
const ROOF_HEIGHT = 0.82;
const ROOF_PEAK = WALL_TOP + ROOF_HEIGHT;
const CUPOLA_BOTTOM = ROOF_PEAK - 0.18;
const CUPOLA_HEIGHT = 0.32;
const CUPOLA_TOP = CUPOLA_BOTTOM + CUPOLA_HEIGHT;
const CUPOLA_ROOF_HEIGHT = 0.36;
const CUPOLA_ROOF_PEAK = CUPOLA_TOP + CUPOLA_ROOF_HEIGHT;
const POLE_BOTTOM = CUPOLA_ROOF_PEAK - 0.06;
const POLE_HEIGHT = 1.25;
const POLE_TOP = POLE_BOTTOM + POLE_HEIGHT;

/** Draws the Town Hall: a timbered hall with a pyramid roof and the flag on top. */
export class TownHallRenderer {
  private readonly group = new THREE.Group();
  private readonly banner: THREE.Mesh;
  private readonly bannerMaterial: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene) {
    this.bannerMaterial = new THREE.MeshStandardMaterial({
      color: BANNER_HP_COLOR,
      roughness: 0.65,
      emissive: 0x3b1d05,
      side: THREE.DoubleSide
    });

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.02, PLINTH_HEIGHT, 3.02), STONE);
    plinth.position.y = PLINTH_HEIGHT * 0.5;
    const walls = new THREE.Mesh(new THREE.BoxGeometry(2.72, WALL_HEIGHT, 2.72), WALL);
    walls.position.y = PLINTH_HEIGHT + WALL_HEIGHT * 0.5;
    this.group.add(plinth, walls);

    // Timber posts at the corners and a dark beam under the eaves.
    for (const x of [-WALL_HALF, WALL_HALF]) {
      for (const z of [-WALL_HALF, WALL_HALF]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, WALL_HEIGHT, 0.16), TIMBER);
        post.position.set(x, PLINTH_HEIGHT + WALL_HEIGHT * 0.5, z);
        this.group.add(post);
      }
    }
    const eave = new THREE.Mesh(new THREE.BoxGeometry(2.82, 0.1, 2.82), TIMBER);
    eave.position.y = WALL_TOP - 0.05;
    this.group.add(eave);

    // Door and windows.
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.72, 0.06), TIMBER);
    doorFrame.position.set(0, PLINTH_HEIGHT + 0.36, 1.37);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.62, 0.05), ROOF_DARK);
    door.position.set(0, PLINTH_HEIGHT + 0.31, 1.4);
    this.group.add(doorFrame, door);
    for (const x of [-0.86, 0.86]) {
      const window = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.05), WINDOW);
      window.position.set(x, PLINTH_HEIGHT + 0.64, 1.37);
      this.group.add(window);
    }
    for (const x of [-1.37, 1.37]) {
      for (const z of [-0.55, 0.55]) {
        const window = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28, 0.24), WINDOW);
        window.position.set(x, PLINTH_HEIGHT + 0.64, z);
        this.group.add(window);
      }
    }

    // Pyramid roof and a small cupola carrying the flagpole.
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(ROOF_HALF * Math.SQRT2, ROOF_HEIGHT, 4), ROOF
    );
    roof.position.y = WALL_TOP + ROOF_HEIGHT * 0.5;
    roof.rotation.y = Math.PI / 4;
    this.group.add(roof);

    const cupola = new THREE.Mesh(new THREE.BoxGeometry(0.56, CUPOLA_HEIGHT, 0.56), WALL);
    cupola.position.y = CUPOLA_BOTTOM + CUPOLA_HEIGHT * 0.5;
    const cupolaRoof = new THREE.Mesh(
      new THREE.ConeGeometry(0.62, CUPOLA_ROOF_HEIGHT, 4), ROOF_DARK
    );
    cupolaRoof.position.y = CUPOLA_TOP + CUPOLA_ROOF_HEIGHT * 0.5;
    cupolaRoof.rotation.y = Math.PI / 4;
    this.group.add(cupola, cupolaRoof);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.045, POLE_HEIGHT, 8), POLE
    );
    pole.position.y = POLE_BOTTOM + POLE_HEIGHT * 0.5;
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), IRON);
    finial.position.y = POLE_TOP + 0.04;
    this.banner = new THREE.Mesh(
      new THREE.BoxGeometry(BANNER_WIDTH, BANNER_HEIGHT, 0.035), this.bannerMaterial
    );
    this.banner.position.set(BANNER_WIDTH * 0.5 + 0.03, POLE_TOP - 0.3, 0);
    this.group.add(pole, finial, this.banner);

    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    // The banner toggles visibility/colour with town hall health; it stays out of shadows.
    this.banner.castShadow = false;
    this.banner.receiveShadow = false;
    this.group.visible = false;
    scene.add(this.group);
  }

  /** Returns true when the visible hall appeared/moved and the cached shadow map needs an update. */
  public sync(townHall: TownHall | null): boolean {
    if (townHall === null) {
      const changed = this.group.visible;
      this.group.visible = false;
      return changed;
    }
    const size = townHall.def.size;
    const x = townHall.x + (size - 1) * 0.5;
    const y = townHall.y - 0.5;
    const z = townHall.z + (size - 1) * 0.5;
    const yaw = buildingYaw(townHall.rotation);
    const changed = !this.group.visible ||
      this.group.position.x !== x ||
      this.group.position.y !== y ||
      this.group.position.z !== z ||
      this.group.rotation.y !== yaw;
    this.group.visible = true;
    if (changed) {
      this.group.position.set(x, y, z);
      this.group.rotation.y = yaw;
    }
    this.banner.visible = townHall.isAlive;
    if (!townHall.isAlive) {
      this.bannerMaterial.color.setHex(BANNER_DEAD_COLOR);
    } else if (townHall.hp <= townHall.maxHp * 0.35) {
      this.bannerMaterial.color.setHex(BANNER_HURT_COLOR);
    } else {
      this.bannerMaterial.color.setHex(BANNER_HP_COLOR);
    }
    return changed;
  }
}

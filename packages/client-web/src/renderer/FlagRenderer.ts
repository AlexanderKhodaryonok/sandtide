import { FlagStandard } from "@sandtide/core-sim";
import * as THREE from "three";

const POLE_HEIGHT = 1.45;
const BANNER_WIDTH = 0.62;
const BANNER_HEIGHT = 0.38;
const BANNER_HP_COLOR = 0xf59e0b;
const BANNER_HURT_COLOR = 0xef4444;
const BANNER_DEAD_COLOR = 0x64748b;

/** Draws the Pirate Flag Standard on its raised plateau and dims it as it takes damage. */
export class FlagRenderer {
  private readonly group = new THREE.Group();
  private readonly banner: THREE.Mesh;
  private readonly bannerMaterial: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene) {
    const poleMaterial = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
    const ironMaterial = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.5 });
    const stoneMaterial = new THREE.MeshStandardMaterial({ color: 0x8a7b5e, roughness: 0.95 });
    this.bannerMaterial = new THREE.MeshStandardMaterial({
      color: BANNER_HP_COLOR,
      roughness: 0.65,
      emissive: 0x3b1d05,
      side: THREE.DoubleSide
    });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.1, 12), stoneMaterial);
    base.position.y = 0.05;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, POLE_HEIGHT, 8), poleMaterial);
    pole.position.y = POLE_HEIGHT * 0.5;
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), ironMaterial);
    finial.position.y = POLE_HEIGHT + 0.04;
    this.banner = new THREE.Mesh(new THREE.BoxGeometry(BANNER_WIDTH, BANNER_HEIGHT, 0.035), this.bannerMaterial);
    this.banner.position.set(BANNER_WIDTH * 0.5 + 0.03, POLE_HEIGHT - 0.3, 0);

    this.group.add(base, pole, finial, this.banner);
    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    scene.add(this.group);
  }

  public sync(flag: FlagStandard): void {
    this.group.position.set(flag.x, flag.y - 0.5, flag.z);
    this.banner.visible = flag.isAlive;
    if (!flag.isAlive) {
      this.bannerMaterial.color.setHex(BANNER_DEAD_COLOR);
    } else if (flag.hp <= flag.maxHp * 0.35) {
      this.bannerMaterial.color.setHex(BANNER_HURT_COLOR);
    } else {
      this.bannerMaterial.color.setHex(BANNER_HP_COLOR);
    }
  }
}

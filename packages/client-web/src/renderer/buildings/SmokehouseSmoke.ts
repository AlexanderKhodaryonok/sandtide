import * as THREE from "three";

const PUFF_COUNT = 16;
const RING_COUNT = 3;
const SPARK_COUNT = 6;

/**
 * The smokehouse's oversized anchor: a thick column of rolling smoke that always
 * breathes, becomes a dense billow while the smoker works and throws smoke rings
 * and sparks when the fire is being stoked.
 */
export class SmokehouseSmoke {
  public readonly root = new THREE.Group();
  private readonly puffs: THREE.Mesh[] = [];
  private readonly puffMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly rings: THREE.Mesh[] = [];
  private readonly ringMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly sparks: THREE.Mesh[] = [];
  private phase = 0;

  public constructor(origin: THREE.Vector3) {
    this.root.position.copy(origin);
    const puffGeo = new THREE.IcosahedronGeometry(0.18, 1);
    for (let i = 0; i < PUFF_COUNT; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0x6b7280 : i % 3 === 1 ? 0x9ca3af : 0x4b5563,
        transparent: true,
        opacity: 0.3,
        depthWrite: false
      });
      const puff = new THREE.Mesh(puffGeo, material);
      puff.renderOrder = 2;
      this.root.add(puff);
      this.puffs.push(puff);
      this.puffMaterials.push(material);
    }
    const ringGeo = new THREE.TorusGeometry(0.14, 0.028, 6, 14);
    ringGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < RING_COUNT; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xcbd5e1, transparent: true, opacity: 0, depthWrite: false
      });
      const ring = new THREE.Mesh(ringGeo, material);
      ring.visible = false;
      this.root.add(ring);
      this.rings.push(ring);
      this.ringMaterials.push(material);
    }
    const sparkGeo = new THREE.OctahedronGeometry(0.032, 0);
    for (let i = 0; i < SPARK_COUNT; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xfbbf24 : 0xf97316, transparent: true, opacity: 0, depthWrite: false
      });
      const spark = new THREE.Mesh(sparkGeo, material);
      spark.visible = false;
      this.root.add(spark);
      this.sparks.push(spark);
      this.ringMaterials.push(material);
    }
  }

  public update(dt: number, working: boolean, tending: boolean): void {
    const speed = working ? (tending ? 0.62 : 0.38) : 0.07;
    this.phase += dt * speed;
    const strength = working ? (tending ? 1.15 : 0.9) : 0.42;
    const rise = working ? 1.9 : 0.98;
    for (let i = 0; i < PUFF_COUNT; i++) {
      const phase = (this.phase * (0.8 + (i % 4) * 0.11) + i / PUFF_COUNT) % 1;
      const puff = this.puffs[i];
      const drift = Math.sin(i * 2.7 + phase * 5.4) * (0.08 + phase * 0.24);
      puff.position.set(
        drift - phase * 0.2,
        0.1 + phase * rise,
        Math.cos(i * 1.9 + phase * 4.1) * (0.07 + phase * 0.2)
      );
      const scale = (0.5 + phase * 1.45) * strength * (0.78 + (i % 3) * 0.13);
      puff.scale.setScalar(scale);
      puff.rotation.set(phase * 1.2 + i, phase * 0.9, i * 0.7);
      this.puffMaterials[i].opacity = Math.sin(Math.PI * phase) * (working ? 0.68 : 0.28);
    }
    for (let i = 0; i < RING_COUNT; i++) {
      const phase = (this.phase * 0.7 + i / RING_COUNT) % 1;
      const ring = this.rings[i];
      ring.visible = working;
      if (!working) continue;
      ring.position.set(
        Math.sin(i * 3.1 + phase * 2.2) * 0.12,
        0.24 + phase * 1.4,
        Math.cos(i * 2.3 + phase * 2.7) * 0.1
      );
      const scale = 0.75 + phase * 2.3;
      ring.scale.set(scale, 1, scale);
      ring.rotation.y = phase * 2.4 + i;
      this.ringMaterials[i].opacity = Math.sin(Math.PI * phase) * 0.35;
    }
    for (let i = 0; i < SPARK_COUNT; i++) {
      const phase = (this.phase * 1.9 + i / SPARK_COUNT) % 1;
      const spark = this.sparks[i];
      spark.visible = working;
      if (!working) continue;
      spark.position.set(
        Math.sin(i * 4.2 + phase * 8) * 0.14 * phase,
        0.06 + phase * 1.15,
        Math.cos(i * 3.6 + phase * 6) * 0.12 * phase
      );
      spark.scale.setScalar(0.5 + Math.sin(Math.PI * phase) * 0.7);
      spark.rotation.set(phase * 5 + i, phase * 7, i);
      this.ringMaterials[RING_COUNT + i].opacity = Math.sin(Math.PI * phase) * 0.9;
    }
  }
}

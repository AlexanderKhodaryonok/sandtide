import {
  FORESTRY, integerHash2, NaturalObject, NaturalObjectManager, NaturalObjectType
} from "@sandtide/core-sim";
import * as THREE from "three";
import { WorldSampler } from "./WorldSampler";

interface Part {
  mesh: THREE.InstancedMesh;
  tinted: boolean;
}

interface TypeBatch {
  parts: Part[];
  count: number;
}

const BASE_COLORS: Record<number, number> = {
  [NaturalObjectType.PalmTree]: 0x6d4c2e,
  [NaturalObjectType.ForestTree]: 0x5c4026,
  [NaturalObjectType.Boulder]: 0x858079,
  [NaturalObjectType.OreVein]: 0x52616b,
  [NaturalObjectType.GraniteDeposit]: 0x9b958c
};

/**
 * Whole natural objects as instanced models. Placement, growth and damage come
 * from NaturalObjectManager; nothing is derived from per-cell prop arrays.
 */
export class NaturalObjectRenderer {
  private readonly group = new THREE.Group();
  private readonly batches = new Map<NaturalObjectType, TypeBatch>();
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private capacity = 0;
  private readonly geometries: Record<string, THREE.BufferGeometry> = {
    trunk: new THREE.CylinderGeometry(0.12, 0.18, 1, 7).translate(0, 0.5, 0),
    palmCrown: new THREE.IcosahedronGeometry(0.9, 1).scale(1.25, 0.42, 1.25).translate(0, 0.2, 0),
    canopy: new THREE.ConeGeometry(0.85, 2.0, 7).translate(0, 1.0, 0),
    boulder: new THREE.DodecahedronGeometry(0.62, 0).translate(0, 0.42, 0),
    ore: new THREE.OctahedronGeometry(0.46, 0).scale(0.85, 1.45, 0.85).translate(0, 0.5, 0),
    granite: new THREE.DodecahedronGeometry(0.62, 1).scale(1.1, 0.62, 1.1).translate(0, 0.28, 0)
  };
  private readonly materials: Record<string, THREE.MeshStandardMaterial> = {
    trunk: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }),
    palmCrown: new THREE.MeshStandardMaterial({ color: 0x4f8f3e, roughness: 0.88, flatShading: true }),
    canopy: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }),
    boulder: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }),
    ore: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.35, flatShading: true }),
    granite: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true })
  };

  public constructor(scene: THREE.Scene) {
    this.group.name = "natural-objects";
    scene.add(this.group);
  }

  public sync(manager: NaturalObjectManager, sampler: WorldSampler): void {
    const objects = manager.all();
    const counts = new Map<NaturalObjectType, number>();
    for (let i = 0; i < objects.length; i++) {
      const type = objects[i].type;
      counts.set(type, (counts.get(type) ?? 0) + 1);
    }
    let required = 0;
    for (const count of counts.values()) required = Math.max(required, count);
    if (required > this.capacity) this.grow(Math.max(16, required));
    for (const [type, batch] of this.batches) batch.count = 0;
    for (let i = 0; i < objects.length; i++) {
      const object = objects[i];
      const batch = this.batches.get(object.type);
      if (batch === undefined) continue;
      const slot = batch.count++;
      this.writeObject(object, slot, batch, sampler);
    }
    for (const batch of this.batches.values()) {
      for (let p = 0; p < batch.parts.length; p++) {
        const part = batch.parts[p];
        part.mesh.count = batch.count;
        part.mesh.instanceMatrix.needsUpdate = true;
        if (part.tinted && part.mesh.instanceColor !== null) part.mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private grow(capacity: number): void {
    for (const batch of this.batches.values()) {
      for (const part of batch.parts) {
        this.group.remove(part.mesh);
        part.mesh.dispose();
      }
    }
    this.batches.clear();
    this.capacity = capacity;
    this.createBatch(NaturalObjectType.PalmTree, capacity, ["trunk", "palmCrown"]);
    this.createBatch(NaturalObjectType.ForestTree, capacity, ["trunk", "canopy"]);
    this.createBatch(NaturalObjectType.Boulder, capacity, ["boulder"]);
    this.createBatch(NaturalObjectType.OreVein, capacity, ["ore"]);
    this.createBatch(NaturalObjectType.GraniteDeposit, capacity, ["granite"]);
  }

  private createBatch(type: NaturalObjectType, capacity: number, parts: string[]): void {
    const batch: TypeBatch = { parts: [], count: 0 };
    for (let i = 0; i < parts.length; i++) {
      const key = parts[i];
      const mesh = new THREE.InstancedMesh(this.geometries[key], this.materials[key], capacity);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      this.group.add(mesh);
      batch.parts.push({ mesh, tinted: true });
    }
    this.batches.set(type, batch);
  }

  private writeObject(
    object: NaturalObject, slot: number, batch: TypeBatch, sampler: WorldSampler
  ): void {
    const cx = object.anchorX + (object.footprintWidth - 1) * 0.5;
    const cz = object.anchorZ + (object.footprintDepth - 1) * 0.5;
    const ground = sampler.groundAt(cx, cz);
    const hash = integerHash2(object.id, object.type, 5);
    const rot = hash * Math.PI * 2;
    const hpRatio = object.maxHp > 0 ? Math.max(0.25, object.hp / object.maxHp) : 1;
    const growth = object.type === NaturalObjectType.PalmTree ||
      object.type === NaturalObjectType.ForestTree
      ? Math.max(0.08, Math.min(1, object.growth / FORESTRY.matureGrowth))
      : 1;
    const vivid = 0.88 + hash * 0.24;
    this.color.setHex(BASE_COLORS[object.type] ?? 0xffffff);
    this.color.lerp(new THREE.Color(0x393632), 1 - hpRatio);
    if (object.type === NaturalObjectType.OreVein) {
      this.color.lerp(new THREE.Color(0xc79a3d), (1 - hpRatio) * 0.35);
    }

    if (object.type === NaturalObjectType.PalmTree) {
      const height = (1.9 + hash * 0.7) * growth;
      this.setPart(batch.parts[0], slot, cx, ground, cz, rot, 0.8 * growth, height, 0.8 * growth, this.color);
      const crownColor = this.color.clone().lerp(new THREE.Color(0x5a9c43), 0.75).multiplyScalar(vivid);
      this.setPart(batch.parts[1], slot, cx, ground + height * 0.94, cz, rot, 1.05 * growth, 1.0 * growth, 1.05 * growth, crownColor);
    } else if (object.type === NaturalObjectType.ForestTree) {
      const height = (0.9 + hash * 0.45) * growth;
      const trunk = this.color.clone();
      this.setPart(batch.parts[0], slot, cx, ground, cz, rot, 0.7 * growth, height, 0.7 * growth, trunk);
      const canopyColor = this.color.clone().setHex(0x3f7a37).lerp(new THREE.Color(0x5f9c43), hash).multiplyScalar(vivid);
      const canopyHeight = (1.5 + hash * 0.8) * growth;
      this.setPart(batch.parts[1], slot, cx, ground + height * 0.82, cz, rot, (0.95 + hash * 0.25) * growth, canopyHeight, (0.95 + hash * 0.25) * growth, canopyColor);
    } else if (object.type === NaturalObjectType.Boulder) {
      const scale = (0.65 + hash * 0.45) * (0.75 + 0.25 * hpRatio);
      this.setPart(batch.parts[0], slot, cx, ground, cz, rot, scale, scale * (0.8 + hash * 0.3), scale, this.color.clone().multiplyScalar(vivid));
    } else if (object.type === NaturalObjectType.OreVein) {
      const scale = 0.75 + hash * 0.45;
      this.setPart(batch.parts[0], slot, cx, ground, cz, rot, scale * (0.7 + 0.3 * hpRatio), scale * (0.65 + 0.35 * hpRatio), scale, this.color.clone().multiplyScalar(vivid));
    } else {
      const scale = (0.75 + hash * 0.5) * (0.7 + 0.3 * hpRatio);
      this.setPart(batch.parts[0], slot, cx, ground, cz, rot, scale * 1.25, scale, scale * 1.25, this.color.clone().multiplyScalar(vivid));
    }
  }

  private setPart(
    part: Part, slot: number, x: number, y: number, z: number,
    rotY: number, sx: number, sy: number, sz: number, color: THREE.Color
  ): void {
    this.dummy.position.set(x, y, z);
    this.dummy.rotation.set(0, rotY, 0);
    this.dummy.scale.set(sx, sy, sz);
    this.dummy.updateMatrix();
    part.mesh.setMatrixAt(slot, this.dummy.matrix);
    part.mesh.setColorAt(slot, color);
  }

  public dispose(): void {
    for (const batch of this.batches.values()) {
      for (const part of batch.parts) {
        this.group.remove(part.mesh);
        part.mesh.dispose();
      }
    }
    for (const key of Object.keys(this.geometries)) this.geometries[key].dispose();
    for (const key of Object.keys(this.materials)) this.materials[key].dispose();
    this.group.removeFromParent();
  }
}

import {
  FORESTRY, integerHash2, NaturalObject, NaturalObjectManager, NaturalObjectType
} from "@sandtide/core-sim";
import * as THREE from "three";
import {
  createNaturalObjectModels, disposeNaturalObjectModels, NaturalObjectModel
} from "./NaturalObjectModels";
import { WorldSampler } from "./WorldSampler";

const SCALE_MIN = 0.85;
const SCALE_SPAN = 0.4;
const SAPLING_MIN_SCALE = 0.3;
const GROWTH_SCALE_SPAN = 0.7;
const DAMAGE_MIN_SCALE = 0.85;
const ROOT_SINK = 0.04;
const FULL_TURN = Math.PI * 2;
const YAW_SEED = 307;
const SCALE_SEED = 401;

interface TypeBatch {
  readonly model: NaturalObjectModel;
  meshes: THREE.InstancedMesh[];
  capacity: number;
  count: number;
}

/**
 * Whole natural objects as instanced models. Placement, growth and damage come
 * from NaturalObjectManager; nothing is derived from per-cell prop arrays.
 */
export class NaturalObjectRenderer {
  private readonly group = new THREE.Group();
  private readonly models = createNaturalObjectModels();
  private readonly batches = new Map<NaturalObjectType, TypeBatch>();
  private readonly dummy = new THREE.Object3D();

  public constructor(scene: THREE.Scene) {
    this.group.name = "natural-objects";
    scene.add(this.group);
  }

  public sync(manager: NaturalObjectManager, sampler: WorldSampler): void {
    const objects = manager.all();
    const counts = new Map<NaturalObjectType, number>();
    for (let i = 0; i < objects.length; i++) {
      const object = objects[i];
      if (!object.alive || object.hp <= 0) continue;
      counts.set(object.type, (counts.get(object.type) ?? 0) + 1);
    }
    for (const [type, count] of counts) {
      this.ensureBatch(type, count);
    }
    for (const batch of this.batches.values()) batch.count = 0;
    for (let i = 0; i < objects.length; i++) {
      const object = objects[i];
      if (!object.alive || object.hp <= 0) continue;
      const batch = this.batches.get(object.type);
      if (batch === undefined) continue;
      const slot = batch.count++;
      this.writeObject(object, slot, batch, sampler);
    }
    for (const batch of this.batches.values()) {
      const visible = batch.count > 0;
      for (let i = 0; i < batch.meshes.length; i++) {
        const mesh = batch.meshes[i];
        mesh.count = batch.count;
        mesh.visible = visible;
        if (visible) mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  private ensureBatch(type: NaturalObjectType, required: number): void {
    let batch = this.batches.get(type);
    if (batch === undefined) {
      const model = this.models.get(type);
      if (model === undefined) return;
      batch = { model, meshes: [], capacity: 0, count: 0 };
      this.batches.set(type, batch);
    }
    if (required <= batch.capacity) return;
    let capacity = Math.max(16, required);
    if (batch.capacity > 0) capacity = Math.max(capacity, batch.capacity * 2);
    for (let i = 0; i < batch.meshes.length; i++) {
      const mesh = batch.meshes[i];
      this.group.remove(mesh);
      mesh.dispose();
    }
    const meshes: THREE.InstancedMesh[] = [];
    for (let i = 0; i < batch.model.parts.length; i++) {
      const part = batch.model.parts[i];
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, capacity);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.visible = false;
      this.group.add(mesh);
      meshes.push(mesh);
    }
    batch.meshes = meshes;
    batch.capacity = capacity;
  }

  private writeObject(
    object: NaturalObject, slot: number, batch: TypeBatch, sampler: WorldSampler
  ): void {
    const cx = object.anchorX + (object.footprintWidth - 1) * 0.5;
    const cz = object.anchorZ + (object.footprintDepth - 1) * 0.5;
    const ground = sampler.groundAt(cx, cz) - ROOT_SINK;
    const yaw = integerHash2(object.anchorX, object.anchorZ, YAW_SEED) * FULL_TURN;
    const size = SCALE_MIN +
      integerHash2(object.anchorX, object.anchorZ, SCALE_SEED) * SCALE_SPAN;
    const hpRatio = object.maxHp > 0
      ? Math.max(0, Math.min(1, object.hp / object.maxHp))
      : 1;
    const damageScale = DAMAGE_MIN_SCALE + (1 - DAMAGE_MIN_SCALE) * hpRatio;
    const growthScale = object.type === NaturalObjectType.PalmTree ||
      object.type === NaturalObjectType.ForestTree
      ? SAPLING_MIN_SCALE + GROWTH_SCALE_SPAN *
        Math.max(0, Math.min(1, object.growth / FORESTRY.matureGrowth))
      : 1;
    const scale = size * growthScale * damageScale;

    this.dummy.position.set(cx, ground, cz);
    this.dummy.rotation.set(0, yaw, 0);
    this.dummy.scale.set(
      scale * object.footprintWidth,
      scale,
      scale * object.footprintDepth
    );
    this.dummy.updateMatrix();
    for (let i = 0; i < batch.meshes.length; i++) {
      batch.meshes[i].setMatrixAt(slot, this.dummy.matrix);
    }
  }

  public dispose(): void {
    for (const batch of this.batches.values()) {
      for (let i = 0; i < batch.meshes.length; i++) {
        const mesh = batch.meshes[i];
        this.group.remove(mesh);
        mesh.dispose();
      }
    }
    this.batches.clear();
    disposeNaturalObjectModels(this.models);
    this.group.removeFromParent();
  }
}

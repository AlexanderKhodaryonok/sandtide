import {
  Building, BuildingType, FieldFarm, integerHash2, WorldState
} from "@sandtide/core-sim";
import * as THREE from "three";
import { WorldSampler } from "./WorldSampler";

interface CropBatch {
  mesh: THREE.InstancedMesh | null;
  capacity: number;
}

const SOIL = new THREE.MeshStandardMaterial({ color: 0x5b3c24, roughness: 0.98 });
const SOIL_RIM = new THREE.MeshStandardMaterial({ color: 0x8a6038, roughness: 0.95 });
const CROP_GEO = new THREE.ConeGeometry(0.1, 0.45, 5).translate(0, 0.225, 0);
const CANE_MAT = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true });
const WHEAT_MAT = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, flatShading: true });

/** Soil and crop overlays for living field farms, rooted in WorldState + farm state. */
export class FieldFarmRenderer {
  private readonly soilGroup = new THREE.Group();
  private readonly cropGroup = new THREE.Group();
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private soilSignature = "";
  private cane: CropBatch = { mesh: null, capacity: 0 };
  private wheat: CropBatch = { mesh: null, capacity: 0 };

  public constructor(scene: THREE.Scene) {
    this.soilGroup.name = "farm-fields";
    this.cropGroup.name = "farm-crops";
    scene.add(this.soilGroup, this.cropGroup);
  }

  public sync(
    buildings: readonly Building[], sampler: WorldSampler, world: WorldState
  ): void {
    const farms: FieldFarm[] = [];
    for (let i = 0; i < buildings.length; i++) {
      const building = buildings[i];
      if (building instanceof FieldFarm) farms.push(building);
    }
    let signature = "";
    for (let i = 0; i < farms.length; i++) {
      const farm = farms[i];
      signature += `${farm.id}:${farm.type}:`;
      for (let f = 0; f < farm.fields.length; f++) {
        const field = farm.fields[f];
        signature += `${field.x},${field.z},${field.radius};`;
      }
      signature += "|";
    }
    if (signature !== this.soilSignature) {
      this.soilSignature = signature;
      this.rebuildSoil(farms, sampler, world);
    }
    this.syncCrops(farms, sampler, world);
  }

  private rebuildSoil(farms: readonly FieldFarm[], sampler: WorldSampler, world: WorldState): void {
    for (const child of [...this.soilGroup.children]) {
      this.soilGroup.remove(child);
      if (child instanceof THREE.Mesh) child.geometry.dispose();
    }
    for (let i = 0; i < farms.length; i++) {
      const farm = farms[i];
      for (let f = 0; f < farm.fields.length; f++) {
        const field = farm.fields[f];
        let ownedCells = 0;
        for (let c = 0; c < field.cells.length; c++) {
          const flat = field.cells[c];
          if (world.fieldMask[flat] !== 0 && world.fieldOwner[flat] === farm.id) ownedCells++;
        }
        if (ownedCells === 0) continue;
        const y = sampler.groundAt(field.x, field.z) + 0.055;
        const soilGeo = new THREE.CircleGeometry(field.radius + 0.02, 28).rotateX(-Math.PI / 2);
        const soil = new THREE.Mesh(soilGeo, SOIL);
        soil.position.set(field.x, y, field.z);
        soil.receiveShadow = true;
        this.soilGroup.add(soil);
        const rimGeo = new THREE.RingGeometry(field.radius + 0.02, field.radius + 0.16, 28).rotateX(-Math.PI / 2);
        const rim = new THREE.Mesh(rimGeo, SOIL_RIM);
        rim.position.set(field.x, y + 0.008, field.z);
        this.soilGroup.add(rim);
      }
    }
  }

  private ensureBatch(batch: CropBatch, material: THREE.Material, type: BuildingType, needed: number): THREE.InstancedMesh {
    if (batch.mesh !== null && batch.capacity >= needed) return batch.mesh;
    if (batch.mesh !== null) {
      this.cropGroup.remove(batch.mesh);
      batch.mesh.dispose();
    }
    let capacity = Math.max(64, batch.capacity);
    while (capacity < needed) capacity *= 2;
    const mesh = new THREE.InstancedMesh(CROP_GEO, material, capacity);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.name = type === BuildingType.CaneFarm ? "cane-crops" : "wheat-crops";
    mesh.userData.cropType = type;
    this.cropGroup.add(mesh);
    batch.mesh = mesh;
    batch.capacity = capacity;
    return mesh;
  }

  private syncCrops(farms: readonly FieldFarm[], sampler: WorldSampler, world: WorldState): void {
    let caneCount = 0;
    let wheatCount = 0;
    for (let i = 0; i < farms.length; i++) {
      const farm = farms[i];
      for (let f = 0; f < farm.fields.length; f++) {
        const cells = farm.fields[f].cells;
        for (let c = 0; c < cells.length; c++) {
          const flat = cells[c];
          if (world.fieldMask[flat] === 0 || world.fieldOwner[flat] !== farm.id) continue;
          if (farm.getCropGrowth(flat) <= 0) continue;
          if (farm.type === BuildingType.CaneFarm) caneCount++;
          else if (farm.type === BuildingType.WheatFarm) wheatCount++;
        }
      }
    }
    const caneMesh = caneCount > 0 || this.cane.mesh !== null
      ? this.ensureBatch(this.cane, CANE_MAT, BuildingType.CaneFarm, caneCount)
      : null;
    const wheatMesh = wheatCount > 0 || this.wheat.mesh !== null
      ? this.ensureBatch(this.wheat, WHEAT_MAT, BuildingType.WheatFarm, wheatCount)
      : null;
    let ci = 0;
    let wi = 0;
    for (let i = 0; i < farms.length; i++) {
      const farm = farms[i];
      const mesh = farm.type === BuildingType.CaneFarm ? caneMesh
        : farm.type === BuildingType.WheatFarm ? wheatMesh : null;
      if (mesh === null) continue;
      for (let f = 0; f < farm.fields.length; f++) {
        const cells = farm.fields[f].cells;
        for (let c = 0; c < cells.length; c++) {
          const flat = cells[c];
          if (world.fieldMask[flat] === 0 || world.fieldOwner[flat] !== farm.id) continue;
          const growth = farm.getCropGrowth(flat);
          if (growth <= 0) continue;
          const flatX = flat % sampler.width;
          const flatZ = (flat / sampler.width) | 0;
          const slot = farm.type === BuildingType.CaneFarm ? ci++ : wi++;
          const size = 0.45 + 0.55 * Math.min(1, growth / 100);
          const hash = integerHash2(flat, 17, farm.id);
          this.dummy.position.set(flatX + (hash - 0.5) * 0.18, sampler.groundAt(flatX, flatZ) + 0.06, flatZ + (hash - 0.5) * 0.18);
          this.dummy.rotation.set(0, hash * Math.PI * 2, 0);
          this.dummy.scale.set(0.8 + hash * 0.35, size, 0.8 + hash * 0.35);
          this.dummy.updateMatrix();
          mesh.setMatrixAt(slot, this.dummy.matrix);
          if (farm.type === BuildingType.CaneFarm) {
            this.color.setHex(0x4f9a3c).lerp(new THREE.Color(0x9ac85d), Math.min(1, growth / 100) * 0.45);
          } else {
            this.color.setHex(0x889a45).lerp(new THREE.Color(0xe6c65a), Math.min(1, growth / 100));
          }
          mesh.setColorAt(slot, this.color);
        }
      }
    }
    if (caneMesh !== null) {
      caneMesh.count = ci;
      caneMesh.instanceMatrix.needsUpdate = true;
      if (caneMesh.instanceColor !== null) caneMesh.instanceColor.needsUpdate = true;
    }
    if (wheatMesh !== null) {
      wheatMesh.count = wi;
      wheatMesh.instanceMatrix.needsUpdate = true;
      if (wheatMesh.instanceColor !== null) wheatMesh.instanceColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.soilGroup.removeFromParent();
    this.cropGroup.removeFromParent();
    for (const child of this.soilGroup.children) {
      if (child instanceof THREE.Mesh) child.geometry.dispose();
    }
    if (this.cane.mesh !== null) this.cane.mesh.dispose();
    if (this.wheat.mesh !== null) this.wheat.mesh.dispose();
    SOIL.dispose();
    SOIL_RIM.dispose();
    CANE_MAT.dispose();
    WHEAT_MAT.dispose();
    CROP_GEO.dispose();
  }
}

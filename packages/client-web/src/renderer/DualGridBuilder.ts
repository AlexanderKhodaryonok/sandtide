import { BlockType, isSolidBlock, VoxelGrid } from "@sandtide/core-sim";
import * as THREE from "three";

const COLORS: Record<number, number> = {
  [BlockType.DriftwoodPlank]: 0x92400e,
  [BlockType.SluiceClosed]: 0xdc2626,
  [BlockType.Doubloon]: 0xfbbf24
};

// A doubloon plate is a low flat tile on the floor of its cell, not a full block.
const DOUBLOON_PLATE_HEIGHT = 0.18;
const DOUBLOON_BEVEL = 0.26;

interface TileBucket {
  geo: THREE.BufferGeometry;
  color: number;
  flat: boolean;
  items: { x: number; y: number; z: number }[];
}

function createRoundedTileGeometry(
  tl: boolean, tr: boolean, br: boolean, bl: boolean,
  height: number, bevel: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const h = 0.5;
  const r = bevel;

  if (tl) {
    shape.moveTo(-h, h);
  } else {
    shape.moveTo(-h, h - r);
    shape.quadraticCurveTo(-h, h, -h + r, h);
  }
  if (tr) {
    shape.lineTo(h, h);
  } else {
    shape.lineTo(h - r, h);
    shape.quadraticCurveTo(h, h, h, h - r);
  }
  if (br) {
    shape.lineTo(h, -h);
  } else {
    shape.lineTo(h, -h + r);
    shape.quadraticCurveTo(h, -h, h - r, -h);
  }
  if (bl) {
    shape.lineTo(-h, -h);
  } else {
    shape.lineTo(-h + r, -h);
    shape.quadraticCurveTo(-h, -h, -h, -h + r);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height - 0.08,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.04,
    bevelThickness: 0.04
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, height * 0.5 - 0.04, 0);
  return geo;
}

export class DualGridBuilder {
  private readonly geoCache = new Map<number, THREE.BufferGeometry>();
  private readonly materialCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly pickGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly pickMaterial = new THREE.MeshBasicMaterial();
  private doubloonGeometry: THREE.BufferGeometry | null = null;

  private getDoubloonGeometry(): THREE.BufferGeometry {
    if (this.doubloonGeometry === null) {
      const geo = createRoundedTileGeometry(
        false, false, false, false, DOUBLOON_PLATE_HEIGHT, DOUBLOON_BEVEL
      );
      geo.translate(0, -0.5 + DOUBLOON_PLATE_HEIGHT * 0.5, 0);
      this.doubloonGeometry = geo;
    }
    return this.doubloonGeometry;
  }

  private getGeometry(mask: number): THREE.BufferGeometry {
    let geo = this.geoCache.get(mask);
    if (!geo) {
      const n = (mask & 1) !== 0;
      const e = (mask & 2) !== 0;
      const s = (mask & 4) !== 0;
      const w = (mask & 8) !== 0;
      geo = createRoundedTileGeometry(n || w, n || e, s || e, s || w, 1.0, 0.14);
      this.geoCache.set(mask, geo);
    }
    return geo;
  }

  private getMaterial(color: number, flat: boolean): THREE.MeshStandardMaterial {
    const key = `${color}_${flat ? 1 : 0}`;
    let mat = this.materialCache.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color,
        roughness: flat ? 0.94 : 0.78,
        metalness: flat ? 0.01 : 0.05,
        flatShading: flat
      });
      this.materialCache.set(key, mat);
    }
    return mat;
  }

  public rebuildMesh(grid: VoxelGrid, targetGroup: THREE.Group, hitTargets: THREE.Object3D[]): void {
    for (const child of targetGroup.children) {
      if ((child as THREE.InstancedMesh).isInstancedMesh) {
        (child as THREE.InstancedMesh).dispose();
      }
    }
    while (targetGroup.children.length > 0) {
      targetGroup.remove(targetGroup.children[0]);
    }
    hitTargets.length = 0;

    const buckets = new Map<string, TileBucket>();
    let pickCount = 0;

    for (let y = 0; y < grid.height; y++) {
      for (let z = 0; z < grid.depth; z++) {
        for (let x = 0; x < grid.width; x++) {
          const idx = grid.getIndex(x, y, z);
          const type = grid.blockType[idx] as BlockType;
          if (type === BlockType.Air || type === BlockType.SluiceOpen) continue;
          pickCount++;
          if (
            type === BlockType.DrySand || type === BlockType.WetSand ||
            type === BlockType.GrassSoil ||
            type === BlockType.SlopeRock || type === BlockType.CliffRock
          ) continue;

          if (type === BlockType.Doubloon) {
            let plate = buckets.get("doubloon");
            if (!plate) {
              plate = {
                geo: this.getDoubloonGeometry(), color: COLORS[type], flat: false, items: []
              };
              buckets.set("doubloon", plate);
            }
            plate.items.push({ x, y, z });
            continue;
          }

          const hasN = this.isSameGroup(grid, x, y, z - 1, type);
          const hasE = this.isSameGroup(grid, x + 1, y, z, type);
          const hasS = this.isSameGroup(grid, x, y, z + 1, type);
          const hasW = this.isSameGroup(grid, x - 1, y, z, type);

          const mask = (hasN ? 1 : 0) | (hasE ? 2 : 0) | (hasS ? 4 : 0) | (hasW ? 8 : 0);
          const bKey = `${type}_${mask}`;

          let bucket = buckets.get(bKey);
          if (!bucket) {
            bucket = {
              geo: this.getGeometry(mask),
              color: COLORS[type] ?? 0xffffff,
              flat: false,
              items: []
            };
            buckets.set(bKey, bucket);
          }
          bucket.items.push({ x, y, z });
        }
      }
    }

    const dummy = new THREE.Object3D();
    for (const bucket of buckets.values()) {
      const inst = new THREE.InstancedMesh(
        bucket.geo,
        this.getMaterial(bucket.color, bucket.flat),
        bucket.items.length
      );
      inst.castShadow = true;
      inst.receiveShadow = true;
      for (let i = 0; i < bucket.items.length; i++) {
        const it = bucket.items[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      targetGroup.add(inst);
      hitTargets.push(inst);
    }

    // Invisible exact grid boxes for raycasting: visuals can be organic, picking stays cell-accurate.
    if (pickCount > 0) {
      const pick = new THREE.InstancedMesh(this.pickGeometry, this.pickMaterial, pickCount);
      pick.visible = false;
      let p = 0;
      for (let y = 0; y < grid.height; y++) {
        for (let z = 0; z < grid.depth; z++) {
          for (let x = 0; x < grid.width; x++) {
            const type = grid.blockType[grid.getIndex(x, y, z)] as BlockType;
            if (type === BlockType.Air || type === BlockType.SluiceOpen) continue;
            dummy.position.set(x, y, z);
            dummy.updateMatrix();
            pick.setMatrixAt(p++, dummy.matrix);
          }
        }
      }
      pick.instanceMatrix.needsUpdate = true;
      pick.computeBoundingSphere();
      targetGroup.add(pick);
      hitTargets.push(pick);
    }
  }

  private isSameGroup(grid: VoxelGrid, x: number, y: number, z: number, type: BlockType): boolean {
    if (!grid.isInBounds(x, y, z)) return false;
    const neighbor = grid.blockType[grid.getIndex(x, y, z)] as BlockType;
    return isSolidBlock(neighbor) && neighbor === type;
  }
}

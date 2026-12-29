import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export interface PartTransform {
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
  readonly rx?: number;
  readonly ry?: number;
  readonly rz?: number;
  readonly sx?: number;
  readonly sy?: number;
  readonly sz?: number;
}

const placement = new THREE.Object3D();
const tint = new THREE.Color();

/**
 * Collects small primitives into one flat vertex-coloured geometry. Every input geometry is
 * consumed (disposed), and the merged output only keeps position, normal and color so all
 * unit parts can share a single material and be batched with InstancedMesh.
 */
export class UnitPartBuilder {
  private readonly parts: THREE.BufferGeometry[] = [];

  public add(source: THREE.BufferGeometry, color: number, transform?: PartTransform): this {
    const part = source.index === null ? source.clone() : source.toNonIndexed();
    source.dispose();
    for (const name of Object.keys(part.attributes)) {
      if (name !== "position" && name !== "normal") part.deleteAttribute(name);
    }
    if (transform !== undefined) {
      placement.position.set(transform.x ?? 0, transform.y ?? 0, transform.z ?? 0);
      placement.rotation.set(transform.rx ?? 0, transform.ry ?? 0, transform.rz ?? 0);
      placement.scale.set(transform.sx ?? 1, transform.sy ?? 1, transform.sz ?? 1);
      placement.updateMatrix();
      part.applyMatrix4(placement.matrix);
    }
    const count = part.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    tint.setHex(color);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = tint.r;
      colors[i * 3 + 1] = tint.g;
      colors[i * 3 + 2] = tint.b;
    }
    part.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.parts.push(part);
    return this;
  }

  public build(): THREE.BufferGeometry {
    const merged = mergeGeometries(this.parts, false);
    this.dispose();
    if (merged === null) throw new Error("Could not merge unit part geometry");
    merged.computeBoundingSphere();
    return merged;
  }

  public dispose(): void {
    for (let i = 0; i < this.parts.length; i++) this.parts[i].dispose();
    this.parts.length = 0;
  }
}

import {
  Building, HeightmapRoadGraph, integerHash2, SimEvent, SimulationEngine
} from "@sandtide/core-sim";
import * as THREE from "three";
import { WorldSampler } from "./WorldSampler";

interface RoadData {
  cells: number[];
  broken: boolean;
}

interface Buffers {
  positions: number[];
  colors: number[];
  indices: number[];
}

const ROAD_HALF = 0.32;
const ACCESS_HALF = 0.2;
const ROAD_LIFT = 0.045;
const ACCESS_LIFT = 0.035;
const ROAD_COLOR = new THREE.Color(0xb2976a);
const ROAD_BROKEN = new THREE.Color(0x8c6a5a);
const ACCESS_COLOR = new THREE.Color(0x9d8662);
const PREVIEW_COLOR = new THREE.Color(0x4ade80);

function createBuffers(): Buffers {
  return { positions: [], colors: [], indices: [] };
}

/** Cell-based roads from the heightmap graph and WorldState masks. */
export class RoadRenderer {
  private readonly group = new THREE.Group();
  private readonly material = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.98, metalness: 0, side: THREE.DoubleSide
  });
  private readonly previewMaterial = new THREE.MeshBasicMaterial({
    color: 0x4ade80, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide
  });
  private readonly roads = new Map<number, RoadData>();
  private readonly cellToRoad = new Map<number, number>();
  private mesh: THREE.Mesh | null = null;
  private preview: THREE.Mesh | null = null;
  private dirty = true;

  public constructor(scene: THREE.Scene) {
    this.group.name = "heightmap-roads";
    scene.add(this.group);
  }

  public handleEvents(events: readonly SimEvent[], roads: HeightmapRoadGraph, sim: SimulationEngine): void {
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      if (event.type === "ROAD_ADDED") {
        this.roads.set(event.roadId, { cells: [...event.cells], broken: false });
        this.dirty = true;
      } else if (event.type === "ROAD_REMOVED") {
        this.roads.delete(event.roadId);
        this.dirty = true;
      } else if (event.type === "ROAD_STATE_CHANGED") {
        const data = this.roads.get(event.roadId);
        if (data !== undefined) data.broken = event.broken;
        else {
          const road = roads.getRoad(event.roadId);
          if (road !== null) this.roads.set(event.roadId, { cells: Array.from(road.cells), broken: event.broken });
        }
        this.dirty = true;
      } else if (event.type === "BUILDING_PLACED" || event.type === "BUILDING_REMOVED" || event.type === "BUILDING_DESTROYED") {
        this.dirty = true;
      }
    }
    if (this.roads.size === 0 && this.dirty) {
      // Seed from the graph when the scene attaches to a world that already has roads.
      const max = 100000;
      for (let id = 1; id < max; id++) {
        const road = roads.getRoad(id);
        if (road !== null) this.roads.set(id, { cells: Array.from(road.cells), broken: road.broken });
      }
    }
    void sim;
  }

  public sync(sim: SimulationEngine, sampler: WorldSampler): void {
    if (!this.dirty) return;
    this.dirty = false;
    this.rebuild(sim, sampler);
  }

  private rebuild(sim: SimulationEngine, sampler: WorldSampler): void {
    if (this.mesh !== null) {
      this.group.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh = null;
    }
    this.cellToRoad.clear();
    const broken = new Set<number>();
    for (const [id, road] of this.roads) {
      for (let i = 0; i < road.cells.length; i++) {
        const flat = road.cells[i];
        this.cellToRoad.set(flat, id);
        if (road.broken) broken.add(flat);
      }
    }
    const buffers = createBuffers();
    const world = sim.world;
    for (let flat = 0; flat < world.totalCells; flat++) {
      if (world.roadMask[flat] !== 0) {
        this.appendCell(
          buffers, world.xOf(flat), world.zOf(flat), ROAD_HALF, ROAD_LIFT,
          broken.has(flat) ? ROAD_BROKEN : ROAD_COLOR, flat, sampler
        );
      } else if (world.accessOwner[flat] !== -1) {
        this.appendCell(
          buffers, world.xOf(flat), world.zOf(flat), ACCESS_HALF, ACCESS_LIFT,
          ACCESS_COLOR, flat, sampler
        );
      }
    }
    if (buffers.indices.length === 0) return;
    this.mesh = this.createMesh(buffers, this.material);
    this.mesh.receiveShadow = true;
    this.group.add(this.mesh);
  }

  private appendCell(
    buffers: Buffers, cx: number, cz: number, half: number, lift: number,
    baseColor: THREE.Color, flat: number, sampler: WorldSampler
  ): void {
    const start = buffers.positions.length / 3;
    const variation = 0.88 + 0.24 * integerHash2(flat % 4096, (flat / 4096) | 0, 11);
    const corners: readonly [number, number][] = [
      [cx - half, cz - half], [cx + half, cz - half],
      [cx - half, cz + half], [cx + half, cz + half]
    ];
    for (let i = 0; i < corners.length; i++) {
      const x = corners[i][0];
      const z = corners[i][1];
      buffers.positions.push(x, sampler.groundAt(x, z) + lift, z);
      buffers.colors.push(baseColor.r * variation, baseColor.g * variation, baseColor.b * variation);
    }
    buffers.indices.push(start, start + 2, start + 1, start + 1, start + 2, start + 3);
  }

  private createMesh(buffers: Buffers, material: THREE.Material): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(buffers.positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(buffers.colors, 3));
    geometry.setIndex(buffers.indices);
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, material);
  }

  public setPreview(cells: Int32Array | null, width: number, sampler: WorldSampler): void {
    if (this.preview !== null) {
      this.group.remove(this.preview);
      this.preview.geometry.dispose();
      this.preview = null;
    }
    if (cells === null || cells.length === 0) return;
    const buffers = createBuffers();
    for (let i = 0; i < cells.length; i++) {
      const flat = cells[i];
      this.appendCell(buffers, flat % width, (flat / width) | 0, ROAD_HALF * 0.9, ROAD_LIFT + 0.02, PREVIEW_COLOR, flat, sampler);
    }
    this.preview = this.createMesh(buffers, this.previewMaterial);
    this.preview.renderOrder = 3;
    this.group.add(this.preview);
  }

  public roadIdAtCell(flat: number): number | null {
    return this.cellToRoad.get(flat) ?? null;
  }

  public dispose(): void {
    if (this.mesh !== null) {
      this.group.remove(this.mesh);
      this.mesh.geometry.dispose();
    }
    if (this.preview !== null) {
      this.group.remove(this.preview);
      this.preview.geometry.dispose();
    }
    this.material.dispose();
    this.previewMaterial.dispose();
    this.group.removeFromParent();
  }
}

import { RoadGraph, RoadNodeKind } from "@sandtide/core-sim";
import * as THREE from "three";
import type { RoadHeightSampler } from "./RoadRibbonMesher";

const POST_HEIGHT = 0.52;
const POST_RADIUS = 0.045;
const HEAD_SIZE = 0.15;

/** Minimal lantern at every building's fixed access lantern node. */
export class LanternRenderer {
  private readonly group = new THREE.Group();
  private readonly postGeometry = new THREE.CylinderGeometry(POST_RADIUS, POST_RADIUS * 1.25, POST_HEIGHT, 6);
  private readonly headGeometry = new THREE.BoxGeometry(HEAD_SIZE, HEAD_SIZE * 1.15, HEAD_SIZE);
  private readonly postMaterial = new THREE.MeshStandardMaterial({ color: 0x33251a, roughness: 0.85 });
  private readonly litMaterial = new THREE.MeshStandardMaterial({
    color: 0xffc857, emissive: 0xff9d1a, emissiveIntensity: 1.1, roughness: 0.45
  });
  private readonly unlitMaterial = new THREE.MeshStandardMaterial({
    color: 0x7c6a4d, emissive: 0x2a1d0b, emissiveIntensity: 0.25, roughness: 0.7
  });
  private lastVersion = -1;
  private lastTerrainVersion = -1;

  constructor(private readonly scene: THREE.Scene) {
    this.scene.add(this.group);
  }

  /** Returns true when lanterns were rebuilt and the cached shadow map needs an update. */
  public sync(roads: RoadGraph, heightAt: RoadHeightSampler, terrainVersion: number): boolean {
    if (roads.version === this.lastVersion && terrainVersion === this.lastTerrainVersion) return false;
    this.lastVersion = roads.version;
    this.lastTerrainVersion = terrainVersion;
    this.group.clear();
    const edges = roads.getEdges();
    const nodes = roads.getNodes();
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (node.kind !== RoadNodeKind.BuildingLantern) continue;
      const wx = node.x / 10;
      const wz = node.z / 10;
      const ground = heightAt(wx, wz);
      if (!Number.isFinite(ground)) continue;
      const connected = edges.some((e) =>
        e.ownerBuildingId === -1 && !e.broken && e.isValid &&
        (e.fromId === node.id || e.toId === node.id)
      );
      const post = new THREE.Mesh(this.postGeometry, this.postMaterial);
      post.position.set(wx, ground + POST_HEIGHT * 0.5, wz);
      post.castShadow = true;
      const head = new THREE.Mesh(this.headGeometry, connected ? this.litMaterial : this.unlitMaterial);
      head.position.set(wx, ground + POST_HEIGHT + HEAD_SIZE * 0.35, wz);
      head.castShadow = true;
      head.rotation.y = Math.PI * 0.25;
      this.group.add(post, head);
    }
    return true;
  }

  public dispose(): void {
    this.group.clear();
    this.scene.remove(this.group);
    this.postGeometry.dispose();
    this.headGeometry.dispose();
    this.postMaterial.dispose();
    this.litMaterial.dispose();
    this.unlitMaterial.dispose();
  }
}

import { DoubloonState, DoubloonTrap, VoxelGrid } from "@sandtide/core-sim";
import * as THREE from "three";

// Offsets from the cell centre: coin and ring sit on the floor, links lift off the plate.
const COIN_Y = -0.5 + 0.2;
const RING_Y = -0.5 + 0.24;
const LINK_START_Y = -0.5 + 0.3;
const SLUICE_END_Y = 0.15;

export interface DraftLink {
  readonly anchorX: number;
  readonly anchorY: number;
  readonly anchorZ: number;
  readonly end: THREE.Vector3 | null;
}

interface LinkFrame {
  readonly line: THREE.Line;
  readonly positions: Float32Array;
  targetSluice: number;
}

/**
 * Draws doubloon plates' dynamic state (armed / pressed / cooldown), the dashed lines
 * between linked plates and their sluices, and the draft line that follows the cursor
 * while the player picks a sluice in trigger-link mode.
 */
export class TrapRenderer {
  private readonly group = new THREE.Group();
  private readonly coinGeometry = new THREE.CylinderGeometry(0.24, 0.24, 0.07, 20);
  private readonly ringGeometry: THREE.TorusGeometry;
  private readonly armedMaterial: THREE.MeshStandardMaterial;
  private readonly pressedMaterial: THREE.MeshStandardMaterial;
  private readonly cooldownMaterial: THREE.MeshStandardMaterial;
  private readonly linkMaterial: THREE.LineDashedMaterial;
  private readonly draftMaterial: THREE.LineDashedMaterial;
  private readonly coins = new Map<number, THREE.Mesh>();
  private readonly rings = new Map<number, THREE.Mesh>();
  private readonly links = new Map<number, LinkFrame>();
  private readonly draftPositions = new Float32Array(6);
  private readonly draftLine: THREE.Line;

  constructor(private readonly scene: THREE.Scene) {
    this.ringGeometry = new THREE.TorusGeometry(0.36, 0.045, 8, 28);
    this.ringGeometry.rotateX(Math.PI / 2);

    this.armedMaterial = new THREE.MeshStandardMaterial({
      color: 0xfbbf24, emissive: 0x78350f, emissiveIntensity: 0.5, roughness: 0.35, metalness: 0.6
    });
    this.pressedMaterial = new THREE.MeshStandardMaterial({
      color: 0xfef9c3, emissive: 0xf59e0b, emissiveIntensity: 1.4, roughness: 0.2, metalness: 0.4
    });
    this.cooldownMaterial = new THREE.MeshStandardMaterial({
      color: 0x57534e, roughness: 0.9, metalness: 0.1
    });
    this.linkMaterial = new THREE.LineDashedMaterial({
      color: 0xf97316, dashSize: 0.32, gapSize: 0.18, transparent: true, opacity: 0.95
    });
    this.draftMaterial = new THREE.LineDashedMaterial({
      color: 0xff6b00, dashSize: 0.28, gapSize: 0.16, depthTest: false, transparent: true, opacity: 1
    });

    const draftGeometry = new THREE.BufferGeometry();
    draftGeometry.setAttribute("position", new THREE.BufferAttribute(this.draftPositions, 3));
    this.draftLine = new THREE.Line(draftGeometry, this.draftMaterial);
    this.draftLine.frustumCulled = false;
    this.draftLine.renderOrder = 10;
    this.draftLine.visible = false;
    this.group.add(this.draftLine);
    this.scene.add(this.group);
  }

  public sync(
    grid: VoxelGrid,
    traps: readonly DoubloonTrap[],
    draft: DraftLink | null,
    combatTick: number
  ): void {
    const seen = new Set<number>();
    const linkedSeen = new Set<number>();
    const pulse = 0.5 + 0.5 * Math.sin(combatTick * 0.9);

    for (let i = 0; i < traps.length; i++) {
      const trap = traps[i];
      seen.add(trap.cellIndex);
      this.syncTrap(trap, pulse);
      if (trap.isLinked) {
        linkedSeen.add(trap.cellIndex);
        this.syncLink(grid, trap);
      }
    }

    this.pruneMeshes(this.coins, seen);
    this.pruneMeshes(this.rings, seen);
    this.pruneLinks(linkedSeen);
    this.syncDraft(draft);
  }

  private syncTrap(trap: DoubloonTrap, pulse: number): void {
    let coin = this.coins.get(trap.cellIndex);
    if (coin === undefined) {
      coin = new THREE.Mesh(this.coinGeometry, this.armedMaterial);
      // Coins pulse/change state; the doubloon plate block already supplies the static shadow.
      coin.castShadow = false;
      this.coins.set(trap.cellIndex, coin);
      this.group.add(coin);
    }
    coin.position.set(trap.x, trap.y + COIN_Y, trap.z);
    const pressed = trap.state === DoubloonState.Pressed;
    const cooling = trap.state === DoubloonState.Cooldown;
    coin.material = pressed ? this.pressedMaterial : cooling ? this.cooldownMaterial : this.armedMaterial;
    const scale = pressed ? 1 + 0.14 * pulse : 1;
    coin.scale.set(scale, 1, scale);

    let ring = this.rings.get(trap.cellIndex);
    if (ring === undefined) {
      ring = new THREE.Mesh(this.ringGeometry, this.pressedMaterial);
      this.rings.set(trap.cellIndex, ring);
      this.group.add(ring);
    }
    ring.position.set(trap.x, trap.y + RING_Y, trap.z);
    ring.visible = pressed;
    ring.scale.setScalar(0.9 + 0.35 * pulse);
  }

  private syncLink(grid: VoxelGrid, trap: DoubloonTrap): void {
    let frame = this.links.get(trap.cellIndex);
    if (frame === undefined) {
      const positions = new Float32Array(6);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      const line = new THREE.Line(geometry, this.linkMaterial);
      line.frustumCulled = false;
      line.renderOrder = 6;
      this.group.add(line);
      frame = { line, positions, targetSluice: -2 };
      this.links.set(trap.cellIndex, frame);
    }
    if (frame.targetSluice === trap.sluiceIndex) return;
    frame.targetSluice = trap.sluiceIndex;
    const sluice = trap.sluiceIndex;
    this.writeLine(
      frame.line, frame.positions,
      trap.x, trap.y + LINK_START_Y, trap.z,
      grid.getX(sluice), grid.getY(sluice) + SLUICE_END_Y, grid.getZ(sluice)
    );
  }

  private syncDraft(draft: DraftLink | null): void {
    if (draft === null || draft.end === null) {
      this.draftLine.visible = false;
      return;
    }
    this.draftLine.visible = true;
    this.writeLine(
      this.draftLine, this.draftPositions,
      draft.anchorX, draft.anchorY + LINK_START_Y, draft.anchorZ,
      draft.end.x, draft.end.y, draft.end.z
    );
  }

  private writeLine(
    line: THREE.Line, positions: Float32Array,
    x1: number, y1: number, z1: number, x2: number, y2: number, z2: number
  ): void {
    positions[0] = x1;
    positions[1] = y1;
    positions[2] = z1;
    positions[3] = x2;
    positions[4] = y2;
    positions[5] = z2;
    const geometry = line.geometry;
    const attribute = geometry.getAttribute("position") as THREE.BufferAttribute;
    attribute.needsUpdate = true;
    geometry.computeBoundingSphere();
    line.computeLineDistances();
  }

  private pruneMeshes(map: Map<number, THREE.Mesh>, seen: Set<number>): void {
    for (const [key, mesh] of map) {
      if (seen.has(key)) continue;
      this.group.remove(mesh);
      map.delete(key);
    }
  }

  private pruneLinks(seen: Set<number>): void {
    for (const [key, frame] of this.links) {
      if (seen.has(key)) continue;
      this.group.remove(frame.line);
      frame.line.geometry.dispose();
      this.links.delete(key);
    }
  }

  public dispose(): void {
    this.scene.remove(this.group);
    this.coinGeometry.dispose();
    this.ringGeometry.dispose();
    this.armedMaterial.dispose();
    this.pressedMaterial.dispose();
    this.cooldownMaterial.dispose();
    this.linkMaterial.dispose();
    this.draftMaterial.dispose();
    this.draftLine.geometry.dispose();
    for (const frame of this.links.values()) frame.line.geometry.dispose();
    this.links.clear();
    this.coins.clear();
    this.rings.clear();
  }
}

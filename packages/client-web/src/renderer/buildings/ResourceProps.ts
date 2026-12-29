import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  BARK, LOG_END, SLATE, SLATE_LIGHT, WOOD_DARK, part, standardMaterial
} from "./BuildingParts";

const LOG_GEO = new THREE.CylinderGeometry(0.075, 0.075, 0.56, 10);
const LOG_MATS = [BARK, LOG_END, LOG_END];

/** Stacked logs revealed bottom-up; one Logs unit per piece. */
export class LogPile {
  public readonly root = new THREE.Group();
  private readonly pieces: THREE.Mesh[] = [];

  public constructor(maxCount: number) {
    for (let i = 0; i < maxCount; i++) {
      const layer = Math.floor(i / 2);
      const row = i % 2;
      const log = new THREE.Mesh(LOG_GEO, LOG_MATS);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = layer % 2 === 0 ? 0.08 : -0.07;
      log.position.set(row === 0 ? -0.04 : 0.06, 0.085 + layer * 0.145, row === 0 ? -0.1 : 0.1);
      log.visible = false;
      this.root.add(log);
      this.pieces.push(log);
    }
  }

  public setCount(count: number): void {
    const n = Math.min(Math.max(Math.round(count), 0), this.pieces.length);
    for (let i = 0; i < this.pieces.length; i++) this.pieces[i].visible = i < n;
  }
}

const BLOCK_GEO = new RoundedBoxGeometry(0.27, 0.19, 0.24, 2, 0.045);

/** Rough-hewn granite blocks revealed bottom-up; one Granite unit per piece. */
export class GranitePile {
  public readonly root = new THREE.Group();
  private readonly pieces: THREE.Mesh[] = [];

  public constructor(maxCount: number) {
    for (let i = 0; i < maxCount; i++) {
      const layer = Math.floor(i / 2);
      const column = i % 2;
      const block = new THREE.Mesh(BLOCK_GEO, (layer + column) % 2 === 0 ? SLATE_LIGHT : SLATE);
      block.position.set(column === 0 ? -0.14 : 0.14, 0.1 + layer * 0.18, (layer % 2) * 0.03);
      block.rotation.y = 0.12 * ((i % 3) - 1);
      block.visible = false;
      this.root.add(block);
      this.pieces.push(block);
    }
  }

  public setCount(count: number): void {
    const n = Math.min(Math.max(Math.round(count), 0), this.pieces.length);
    for (let i = 0; i < this.pieces.length; i++) this.pieces[i].visible = i < n;
  }
}

const FISH_BODY_GEO = new THREE.SphereGeometry(0.085, 10, 8);
const FISH_TAIL_GEO = new THREE.ConeGeometry(0.055, 0.11, 6);
const FISH_EYE_GEO = new THREE.SphereGeometry(0.012, 6, 5);
const FISH_BLUE = standardMaterial(0x38bdf8, 0.55, 0.1);
const FISH_SILVER = standardMaterial(0xcbd5e1, 0.5, 0.25);
const FISH_EYE = standardMaterial(0x0f172a, 0.4, 0.1);
const POST_GEO = new THREE.BoxGeometry(0.075, 0.92, 0.075);
const BEAM_GEO = new THREE.BoxGeometry(1.25, 0.07, 0.07);

function makeFish(index: number): THREE.Group {
  const fish = new THREE.Group();
  const body = new THREE.Mesh(FISH_BODY_GEO, index % 2 === 0 ? FISH_BLUE : FISH_SILVER);
  body.scale.set(1.75, 0.85, 0.55);
  fish.add(body);
  const tail = new THREE.Mesh(FISH_TAIL_GEO, index % 2 === 0 ? FISH_BLUE : FISH_SILVER);
  tail.rotation.z = Math.PI / 2;
  tail.position.x = -0.17;
  fish.add(tail);
  const eye = new THREE.Mesh(FISH_EYE_GEO, FISH_EYE);
  eye.position.set(0.1, 0.02, 0.045);
  fish.add(eye);
  return fish;
}

/** Drying rack with one hanging fish per output unit. */
export class FishRack {
  public readonly root = new THREE.Group();
  private readonly fish: THREE.Group[] = [];

  public constructor(maxCount: number) {
    part(this.root, POST_GEO, WOOD_DARK, -0.55, 0.46, 0, 0.04, 0, -0.05);
    part(this.root, POST_GEO, WOOD_DARK, 0.55, 0.46, 0, -0.03, 0, 0.06);
    part(this.root, BEAM_GEO, WOOD_DARK, 0, 0.9, 0, 0, 0, 0.03);
    const count = Math.max(maxCount, 1);
    const span = Math.min(1.0, 0.16 * count);
    for (let i = 0; i < maxCount; i++) {
      const fish = makeFish(i);
      const x = count === 1 ? 0 : -span * 0.5 + (span * i) / (count - 1);
      fish.position.set(x, 0.76 - (i % 2) * 0.05, 0.03);
      fish.rotation.z = -Math.PI / 2 + (i % 2 === 0 ? 0.12 : -0.1);
      fish.visible = false;
      this.root.add(fish);
      this.fish.push(fish);
    }
  }

  public setCount(count: number): void {
    const n = Math.min(Math.max(Math.round(count), 0), this.fish.length);
    for (let i = 0; i < this.fish.length; i++) this.fish[i].visible = i < n;
  }
}

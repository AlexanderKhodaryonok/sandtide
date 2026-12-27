import { Building, BuildingType, ResourceType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/** Body colour and height (in cells) per building type; the footprint comes from the economy config. */
const STYLES: Record<number, { color: number; height: number }> = {
  [BuildingType.Warehouse]: { color: 0x0f766e, height: 1.5 },
  [BuildingType.TownHall]: { color: 0xe8d5a8, height: 1.5 },
  [BuildingType.Sawmill]: { color: 0x15803d, height: 1.25 },
  [BuildingType.Distillery]: { color: 0x9333ea, height: 1.7 },
  [BuildingType.Quarry]: { color: 0x475569, height: 1.1 },
  // Used only for the placement ghost; FalconetRenderer draws the real tower.
  [BuildingType.FalconetTurret]: { color: 0x9c8c6e, height: 1.3 }
};

/** What a gauge is filled with: the resource its buffer holds. */
const FILL_COLORS: Record<number, number> = {
  [ResourceType.Planks]: 0xfde68a,
  [ResourceType.Rum]: 0xfb923c,
  [ResourceType.Cannonballs]: 0xe2e8f0
};
// A warehouse's one gauge adds up everything in its storage.
const STOCK_COLOR = 0xf8fafc;

const EDGE_RADIUS = 0.12; // rounds the body's edges, like the sand tiles
const BODY_INSET = 0.06; // keeps the body just inside its footprint
const PLATE_HEIGHT = 0.04; // gauge: the dark plate on the roof
const FILL_HEIGHT = 0.1; // gauge: the coloured fill standing on the plate
const GAUGE_LENGTH = 1.2; // gauge: along z
const GAUGE_WALL = 0.06; // gauge: plate margin around the fill
const GAUGE_WIDTH = 0.56; // one of a pair (input / output)
const GAUGE_PAIR_GAP = 0.24;
const GAUGE_WIDE_WIDTH = 1.0; // a lone gauge
const MIN_SCALE = 0.001; // keeps the fill's matrix invertible when near empty
const GHOST_OPACITY = 0.55;
const GHOST_RENDER_ORDER = 10; // after the water, which is transparent as well
const GHOST_OK = 0x22c55e;
const GHOST_BLOCKED = 0xff2f2f;

const PLATE_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
const fillMaterials = new Map<number, THREE.MeshStandardMaterial>();

function fillMaterial(color: number): THREE.MeshStandardMaterial {
  let material = fillMaterials.get(color);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.2, roughness: 0.5 });
    fillMaterials.set(color, material);
  }
  return material;
}

/** A gauge on a roof: a dark plate with a coloured fill that grows from the far end as the buffer fills. */
class Gauge {
  private readonly fill: THREE.Mesh;
  private readonly fillLength: number;

  constructor(parent: THREE.Object3D, color: number, width: number, y: number, x: number) {
    this.fillLength = GAUGE_LENGTH - 2 * GAUGE_WALL;

    const plate = new THREE.Mesh(new THREE.BoxGeometry(width, PLATE_HEIGHT, GAUGE_LENGTH), PLATE_MATERIAL);
    plate.position.set(x, y + PLATE_HEIGHT * 0.5, 0);
    parent.add(plate);

    this.fill = new THREE.Mesh(new THREE.BoxGeometry(width - 2 * GAUGE_WALL, FILL_HEIGHT, 1), fillMaterial(color));
    this.fill.position.set(x, y + PLATE_HEIGHT + FILL_HEIGHT * 0.5, 0);
    parent.add(this.fill);
    this.setFill(0);
  }

  /** ratio is the fill of the buffer, 0..1. */
  public setFill(ratio: number): void {
    const fill = Math.min(Math.max(ratio, 0), 1);
    this.fill.visible = fill > 0;
    this.fill.scale.z = Math.max(fill, MIN_SCALE) * this.fillLength;
    this.fill.position.z = -(1 - fill) * this.fillLength * 0.5;
  }
}

/**
 * Draws the island's buildings: a rounded, coloured block over each footprint, with
 * gauges on the roof for how full its buffers are (what it takes in, what it gives out).
 * Also owns the ghost that shows where a building the player is about to place would go.
 */
export class BuildingRenderer {
  private readonly group = new THREE.Group();
  private readonly gauges = new Map<number, Gauge[]>();
  private readonly bodyGeometries = new Map<number, THREE.BufferGeometry>();
  private readonly bodyMaterials = new Map<number, THREE.MeshStandardMaterial>();
  private readonly ghost: THREE.Mesh;
  private readonly ghostMaterial: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    // Unlit, so green and red stay green and red; drawn over whatever hides its spot
    // (water, a building), so the player always sees the verdict.
    this.ghostMaterial = new THREE.MeshBasicMaterial({
      transparent: true, opacity: GHOST_OPACITY, depthWrite: false, depthTest: false
    });
    this.ghost = new THREE.Mesh(new THREE.BufferGeometry(), this.ghostMaterial);
    this.ghost.renderOrder = GHOST_RENDER_ORDER;
    this.ghost.visible = false;
    scene.add(this.ghost);
  }

  /** Puts a block on every new building and sets the gauges to how full the buffers are now. */
  public sync(buildings: readonly Building[]): void {
    for (const building of buildings) {
      if (building.type === BuildingType.FalconetTurret || building.type === BuildingType.TownHall) continue;
      let gauges = this.gauges.get(building.id);
      if (!gauges) {
        gauges = this.add(building);
        this.gauges.set(building.id, gauges);
      }
      const def = building.def;
      if (def.inputStorage > 0) gauges[0].setFill(building.getInputFill());
      if (def.outputStorage > 0) gauges[gauges.length - 1].setFill(building.getOutputFill());
    }
  }

  /** Shows where the building would go: green when it can be built there, red when it cannot. */
  public showGhost(type: BuildingType, x: number, y: number, z: number, ok: boolean): void {
    const size = getBuildingDef(type).size;
    const offset = (size - 1) * 0.5;
    this.ghost.geometry = this.bodyGeometry(type);
    this.ghost.position.set(x + offset, y - 0.5 + STYLES[type].height * 0.5, z + offset);
    this.ghostMaterial.color.setHex(ok ? GHOST_OK : GHOST_BLOCKED);
    this.ghost.visible = true;
  }

  public hideGhost(): void {
    this.ghost.visible = false;
  }

  private add(building: Building): Gauge[] {
    const def = building.def;
    const style = STYLES[building.type];
    const body = new THREE.Mesh(this.bodyGeometry(building.type), this.bodyMaterial(style.color));
    body.position.y = style.height * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;

    const block = new THREE.Group();
    const offset = (def.size - 1) * 0.5;
    block.position.set(building.x + offset, building.y - 0.5, building.z + offset);
    block.add(body);

    const hasInput = def.inputStorage > 0;
    const hasOutput = def.outputStorage > 0;
    const gauges: Gauge[] = [];
    if (hasInput && hasOutput) {
      // Input on the left (west), output on the right.
      const offset = (GAUGE_WIDTH + GAUGE_PAIR_GAP) * 0.5;
      gauges.push(new Gauge(block, FILL_COLORS[def.inputResource], GAUGE_WIDTH, style.height, -offset));
      gauges.push(new Gauge(block, FILL_COLORS[def.outputResource], GAUGE_WIDTH, style.height, offset));
    } else if (hasInput) {
      gauges.push(new Gauge(block, FILL_COLORS[def.inputResource], GAUGE_WIDE_WIDTH, style.height, 0));
    } else {
      const color = def.outputResource >= 0 ? FILL_COLORS[def.outputResource] : STOCK_COLOR;
      gauges.push(new Gauge(block, color, GAUGE_WIDE_WIDTH, style.height, 0));
    }

    this.group.add(block);
    return gauges;
  }

  private bodyGeometry(type: BuildingType): THREE.BufferGeometry {
    let geometry = this.bodyGeometries.get(type);
    if (!geometry) {
      const side = getBuildingDef(type).size - 2 * BODY_INSET;
      geometry = new RoundedBoxGeometry(side, STYLES[type].height, side, 3, EDGE_RADIUS);
      this.bodyGeometries.set(type, geometry);
    }
    return geometry;
  }

  private bodyMaterial(color: number): THREE.MeshStandardMaterial {
    let material = this.bodyMaterials.get(color);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.05 });
      this.bodyMaterials.set(color, material);
    }
    return material;
  }
}

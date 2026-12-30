import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { BuildingModel } from "./BuildingModel";
import {
  BARK, CANVAS, CANVAS_DARK, IRON, IRON_LIGHT, LOG_END,
  OCHRE, PLANK_LIGHT, PlankStack, ROPE, SCARLET, STEEL, STEEL_BLADE, TURQUOISE,
  UNIT_BOX_GEO, WOOD, WOOD_DARK, WOOD_PALE,
  addBeam, addCrookedDeck, addRope, disableShadows, enableShadows, part
} from "./BuildingParts";
import { LogPile } from "./ResourceProps";
import { createSawmillPirateRig, SAWMILL_PIRATE_LAYOUT } from "./SawmillPirate";

const INPUT_MAX = getBuildingDef(BuildingType.Sawmill).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.Sawmill).outputBufferMax;
const DECK_TOP = 0.1;
const BLADE_Z = 0.12;
const RAIL_Y = 1.58;
const RAIL_Z = 0.06;
const SAW_UNIT_X = -0.1;
const SAW_UNIT_Y = -0.76;
const SAW_LIFT = 0.15;
const HANGER_TOP_Y = 0.02;
const SAW_CLAMP_X = 0.1;
const SAW_CLAMP_Y = 0.115;
const CRANK_X = -0.55;
const CRANK_RADIUS = 0.15;
const CRANK_ROD_LENGTH = 0.55;
const CRANK_SPEED = 0.38; // radians per 10 Hz tick while sawing
const CRANK_IDLE_ANGLE = Math.PI / 2;
const CUT_POINT = new THREE.Vector3(0.02, 0.705, 0.14);
const LOG_START = new THREE.Vector3(0.02, 0.54, -0.42);
const LOG_FINISH = new THREE.Vector3(0.0, 0.58, 0.6);
const CAPSTAN_POS = new THREE.Vector3(-0.68, DECK_TOP, 0.66);
const PIRATE_POS = new THREE.Vector3(-0.5, DECK_TOP, 0.42);
const PIRATE_YAW = -0.64;
const PIRATE_SCALE = 0.92;
const PULLEY_POS = new THREE.Vector3(-0.7, 1.24, 0.72);
const SAWDUST_COUNT = 6;

const UP = new THREE.Vector3(0, 1, 0);
const LOG_GEO = new THREE.CylinderGeometry(1, 1, 1, 8);
const LOG_MATS = [BARK, LOG_END, LOG_END];

function carriageX(angle: number): number {
  const pinX = CRANK_X + CRANK_RADIUS * Math.cos(angle);
  const offset = CRANK_RADIUS * Math.sin(angle);
  return pinX + Math.sqrt(Math.max(0.0001, CRANK_ROD_LENGTH ** 2 - offset * offset));
}

function addLogBetween(
  parent: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3,
  radius: number, material: THREE.Material | THREE.Material[] = LOG_MATS
): THREE.Mesh {
  const direction = to.clone().sub(from);
  const length = direction.length();
  const log = new THREE.Mesh(LOG_GEO, material);
  log.position.copy(from).addScaledVector(direction, 0.5);
  log.quaternion.setFromUnitVectors(UP, direction.normalize());
  log.scale.set(radius, length, radius);
  parent.add(log);
  return log;
}

type SailPoint = (u: number, v: number) => THREE.Vector3;

function makeSailGeometry(
  point: SailPoint, cols: number, rows: number,
  u0 = 0, u1 = 1, v0 = 0, v1 = 1, lift = 0
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const v = THREE.MathUtils.lerp(v0, v1, r / rows);
    for (let c = 0; c <= cols; c++) {
      const u = THREE.MathUtils.lerp(u0, u1, c / cols);
      const p = point(u, v);
      positions.push(p.x, p.y + lift, p.z);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + cols + 1;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addSail(
  parent: THREE.Object3D, material: THREE.Material,
  bl: THREE.Vector3, br: THREE.Vector3, fr: THREE.Vector3, fl: THREE.Vector3,
  sag: number
): SailPoint {
  const point: SailPoint = (u, v) => {
    const back = new THREE.Vector3().lerpVectors(bl, br, u);
    const front = new THREE.Vector3().lerpVectors(fl, fr, u);
    const p = new THREE.Vector3().lerpVectors(back, front, v);
    p.y -= sag * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
    return p;
  };
  const cloth = new THREE.Mesh(makeSailGeometry(point, 6, 5), material);
  parent.add(cloth);
  return point;
}

function addSailPatch(
  parent: THREE.Object3D, point: SailPoint, material: THREE.Material,
  u0: number, u1: number, v0: number, v1: number
): void {
  const patch = new THREE.Mesh(
    makeSailGeometry(point, 2, 2, u0, u1, v0, v1, 0.014), material
  );
  parent.add(patch);
}

function quadPoint(p0: THREE.Vector2, p1: THREE.Vector2, p2: THREE.Vector2, t: number): THREE.Vector2 {
  const a = 1 - t;
  return new THREE.Vector2(
    a * a * p0.x + 2 * a * t * p1.x + t * t * p2.x,
    a * a * p0.y + 2 * a * t * p1.y + t * t * p2.y
  );
}

function quadTangent(p0: THREE.Vector2, p1: THREE.Vector2, p2: THREE.Vector2, t: number): THREE.Vector2 {
  return new THREE.Vector2(
    2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
    2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y)
  );
}

/**
 * The sawmill: a lopsided awning of patched sailcloth on leaning logs over a
 * palm log held by crooked sawhorses. Its landmark is a giant horizontal serrated
 * boarding sabre clamped in a hanger; a crank and pitman rod slide it back and
 * forth along its own blade axis through the log while a pirate cranks the winch.
 */
class SawmillModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly sawCarriage = new THREE.Group();
  private readonly sawHead = new THREE.Group();
  private readonly sawUnit = new THREE.Group();
  private readonly mechanism = new THREE.Group();
  private readonly capstan = new THREE.Group();
  private readonly crankWheel = new THREE.Group();
  private readonly crankRod = new THREE.Group();
  private readonly pirateRig = createSawmillPirateRig();
  private readonly sawdust = new THREE.Group();
  private readonly dust: THREE.Mesh[] = [];
  private readonly planks = new PlankStack(OUTPUT_MAX);
  private readonly logs = new LogPile(INPUT_MAX);
  private crankAngle = CRANK_IDLE_ANGLE;
  private lastTime: number | null = null;

  public constructor() {
    addCrookedDeck(this.root, 8, WOOD, WOOD_PALE, 1.88, 1.88, true);
    this.addCanopy();
    this.addLogBench();
    this.addSawFrame();
    this.addSaw();
    this.addMechanism();
    this.addPirate();
    this.addSawdust();

    this.logs.root.position.set(0.54, DECK_TOP, -0.52);
    this.logs.root.rotation.y = -0.14;
    this.logs.root.scale.setScalar(0.85);
    this.root.add(this.logs.root);

    this.planks.root.position.set(0.42, DECK_TOP, 0.54);
    this.planks.root.rotation.y = -0.08;
    this.planks.root.scale.setScalar(0.95);
    this.root.add(this.planks.root);

    enableShadows(this.root);
    // Animated mechanism, pirate, sawdust and stock indicators stay out of the
    // cached shadow map so their motion never requires shadow invalidation.
    disableShadows(this.sawCarriage);
    disableShadows(this.mechanism);
    disableShadows(this.pirateRig.root);
    disableShadows(this.sawdust);
    disableShadows(this.logs.root);
    disableShadows(this.planks.root);
    this.updateMechanism(false);
  }

  private addCanopy(): void {
    const postA0 = new THREE.Vector3(-0.82, DECK_TOP, -0.7);
    const postA1 = new THREE.Vector3(-0.9, 1.52, -0.82);
    const postB0 = new THREE.Vector3(-0.88, DECK_TOP, 0.84);
    const postB1 = new THREE.Vector3(-0.62, 1.18, 0.8);
    const postC0 = new THREE.Vector3(0.8, DECK_TOP, -0.68);
    const postC1 = new THREE.Vector3(0.88, 1.66, -0.78);
    const postD0 = new THREE.Vector3(0.84, DECK_TOP, 0.8);
    const postD1 = new THREE.Vector3(0.66, 1.3, 0.78);
    const midLeft = new THREE.Vector3(-0.84, 1.36, -0.02);
    const midRight = new THREE.Vector3(0.82, 1.5, -0.06);

    addLogBetween(this.root, postA0, postA1, 0.075);
    addLogBetween(this.root, postB0, postB1, 0.07);
    addLogBetween(this.root, postC0, postC1, 0.08);
    addLogBetween(this.root, postD0, postD1, 0.07);
    // Rope lashings bound near each post head.
    for (const [base, top, radius] of [
      [postA0, postA1, 0.075], [postB0, postB1, 0.07],
      [postC0, postC1, 0.08], [postD0, postD1, 0.07]
    ] as const) {
      addLogBetween(
        this.root,
        base.clone().lerp(top, 0.94), base.clone().lerp(top, 0.89),
        radius + 0.014, ROPE
      );
    }

    // Crooked rails and crossbars, each broken into kinked spans.
    addLogBetween(this.root, postA1, midLeft, 0.045);
    addLogBetween(this.root, midLeft, postB1, 0.045);
    addLogBetween(this.root, postC1, midRight, 0.045);
    addLogBetween(this.root, midRight, postD1, 0.045);
    const backMid = new THREE.Vector3(-0.02, 1.58, -0.88);
    addLogBetween(this.root, postA1, backMid, 0.04);
    addLogBetween(this.root, backMid, postC1, 0.04);
    addLogBetween(
      this.root, postB1, new THREE.Vector3(-0.28, 1.1, 0.78), 0.04
    );
    const crossMid = new THREE.Vector3(0.0, 1.3, -0.08);
    addLogBetween(this.root, midLeft, crossMid, 0.04);
    addLogBetween(this.root, crossMid, midRight, 0.04);

    // Patched sails: one big sagging main sheet over the back and one long
    // low left drape leave the cutting floor and raised sabre readable.
    const main = addSail(
      this.root, CANVAS,
      new THREE.Vector3(-0.9, 1.54, -0.82), new THREE.Vector3(0.88, 1.68, -0.8),
      new THREE.Vector3(0.8, 1.5, -0.04), new THREE.Vector3(-0.84, 1.36, -0.02), 0.3
    );
    addSailPatch(this.root, main, SCARLET, 0.12, 0.34, 0.2, 0.48);
    addSailPatch(this.root, main, OCHRE, 0.56, 0.8, 0.52, 0.78);
    addSailPatch(this.root, main, TURQUOISE, 0.68, 0.86, 0.14, 0.36);

    const leftDrape = addSail(
      this.root, CANVAS_DARK,
      new THREE.Vector3(-0.84, 1.36, -0.02), new THREE.Vector3(-0.34, 1.31, -0.06),
      new THREE.Vector3(-0.28, 1.1, 0.78), new THREE.Vector3(-0.6, 1.18, 0.8), 0.24
    );
    addSailPatch(this.root, leftDrape, OCHRE, 0.2, 0.56, 0.24, 0.58);
    addSailPatch(this.root, leftDrape, TURQUOISE, 0.58, 0.86, 0.48, 0.8);

    // Guy ropes run from the sails and front post to crooked deck stakes.
    const pegSpecs: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [
      [new THREE.Vector3(-0.74, DECK_TOP, -0.78), main(0, 0.14), new THREE.Vector3(-0.77, 0.28, -0.81)],
      [new THREE.Vector3(0.74, DECK_TOP, -0.78), main(1, 0.1), new THREE.Vector3(0.77, 0.28, -0.81)],
      [new THREE.Vector3(-0.74, DECK_TOP, 0.78), leftDrape(0, 1), new THREE.Vector3(-0.77, 0.28, 0.82)],
      [new THREE.Vector3(0.74, DECK_TOP, 0.7), postD1, new THREE.Vector3(0.77, 0.28, 0.73)]
    ];
    for (const [pegBase, anchor, pegTop] of pegSpecs) {
      addLogBetween(this.root, pegBase, pegTop, 0.026);
      addRope(this.root, anchor, pegTop, 0.014, ROPE);
    }
  }

  private addLogBench(): void {
    addLogBetween(this.root, LOG_START, LOG_FINISH, 0.14);

    const horses: readonly [number, number][] = [[-0.24, 0.36], [0.36, 0.39]];
    for (const [z, topY] of horses) {
      addBeam(
        this.root, new THREE.Vector3(-0.34, DECK_TOP, z - 0.025),
        new THREE.Vector3(0.1, topY, z - 0.02), 0.075, WOOD_DARK
      );
      addBeam(
        this.root, new THREE.Vector3(0.34, DECK_TOP, z + 0.025),
        new THREE.Vector3(-0.1, topY, z + 0.02), 0.075, WOOD
      );
      addLogBetween(
        this.root, new THREE.Vector3(-0.24, topY + 0.01, z),
        new THREE.Vector3(0.24, topY + 0.005, z), 0.05
      );
      for (const x of [-0.17, 0.17]) {
        addLogBetween(
          this.root, new THREE.Vector3(x - 0.016, topY + 0.01, z),
          new THREE.Vector3(x + 0.016, topY + 0.008, z), 0.057, ROPE
        );
      }
    }
  }

  private addSawFrame(): void {
    // Crooked overhead guide rail on two kinked brackets.
    const railLeft = new THREE.Vector3(-0.64, RAIL_Y, RAIL_Z);
    const railMid = new THREE.Vector3(-0.02, RAIL_Y + 0.015, RAIL_Z + 0.015);
    const railRight = new THREE.Vector3(0.62, RAIL_Y, RAIL_Z);
    addLogBetween(this.root, railLeft, railMid, 0.05);
    addLogBetween(this.root, railMid, railRight, 0.045);
    addLogBetween(
      this.root, new THREE.Vector3(-0.84, 1.36, -0.02),
      new THREE.Vector3(-0.72, 1.66, 0.02), 0.045
    );
    addLogBetween(this.root, new THREE.Vector3(-0.72, 1.66, 0.02), railLeft, 0.045);
    addLogBetween(
      this.root, new THREE.Vector3(0.82, 1.5, -0.06),
      new THREE.Vector3(0.64, 1.68, -0.01), 0.045
    );
    addLogBetween(this.root, new THREE.Vector3(0.64, 1.68, -0.01), railRight, 0.045);
    addLogBetween(
      this.root, new THREE.Vector3(CRANK_X - 0.04, RAIL_Y, RAIL_Z),
      new THREE.Vector3(CRANK_X + 0.04, RAIL_Y, RAIL_Z), 0.07, IRON_LIGHT
    );
  }

  private addSaw(): void {
    this.sawCarriage.position.set(carriageX(CRANK_IDLE_ANGLE), RAIL_Y, BLADE_Z);
    this.root.add(this.sawCarriage);

    // Sled shoes clamp the guide rail; a vertical guide frame lets the saw head lift.
    const railOffsetZ = RAIL_Z - BLADE_Z;
    for (const y of [0.055, -0.055]) {
      part(this.sawCarriage, UNIT_BOX_GEO, WOOD_DARK, 0, y, railOffsetZ)
        .scale.set(0.2, 0.045, 0.11);
    }
    for (const x of [-0.065, 0.065]) {
      part(this.sawCarriage, UNIT_BOX_GEO, IRON_LIGHT, x, 0, railOffsetZ)
        .scale.set(0.035, 0.15, 0.12);
    }
    part(this.sawCarriage, UNIT_BOX_GEO, IRON, 0, -0.02, -0.02)
      .scale.set(0.1, 0.1, 0.13);
    for (const x of [-0.075, 0.075]) {
      part(this.sawCarriage, UNIT_BOX_GEO, WOOD_DARK, x, 0, 0)
        .scale.set(0.04, 0.4, 0.075);
    }
    part(this.sawCarriage, UNIT_BOX_GEO, IRON_LIGHT, 0, 0.185, 0)
      .scale.set(0.19, 0.035, 0.09);
    part(this.sawCarriage, UNIT_BOX_GEO, IRON_LIGHT, 0, -0.185, 0)
      .scale.set(0.19, 0.035, 0.09);
    part(
      this.sawCarriage, new THREE.CylinderGeometry(0.032, 0.032, 0.085, 8),
      IRON, 0, 0, 0.085, Math.PI / 2
    );
    part(
      this.sawCarriage, new THREE.CylinderGeometry(0.048, 0.048, 0.03, 8),
      OCHRE, 0, 0, 0.118, Math.PI / 2
    );

    this.sawCarriage.add(this.sawHead);
    this.sawHead.add(this.sawUnit);
    this.sawUnit.position.set(SAW_UNIT_X, SAW_UNIT_Y, 0);

    // Crooked wooden hanger slides in the guide frame and ends in an iron clamp.
    const clampY = SAW_UNIT_Y + SAW_CLAMP_Y;
    addBeam(
      this.sawHead, new THREE.Vector3(0, HANGER_TOP_Y, 0),
      new THREE.Vector3(0.016, -0.32, 0), 0.058, WOOD_DARK
    );
    addBeam(
      this.sawHead, new THREE.Vector3(0.016, -0.32, 0),
      new THREE.Vector3(SAW_UNIT_X + SAW_CLAMP_X, clampY, 0), 0.054, WOOD_DARK
    );
    for (const y of [HANGER_TOP_Y - 0.08, -0.22]) {
      part(
        this.sawHead, new THREE.TorusGeometry(0.058, 0.014, 5, 10),
        IRON_LIGHT, 0.006, y, 0, Math.PI / 2
      );
    }

    // Horizontal sabre: ochre grip on the left, iron guard and bow, blade to the right.
    part(
      this.sawUnit, new THREE.CylinderGeometry(0.034, 0.044, 0.2, 8),
      OCHRE, -0.13, 0, 0, 0, 0, Math.PI / 2
    );
    for (const x of [-0.05, -0.21]) {
      part(
        this.sawUnit, new THREE.CylinderGeometry(0.047, 0.047, 0.028, 8),
        IRON, x, 0, 0, 0, 0, Math.PI / 2
      );
    }
    part(this.sawUnit, new THREE.SphereGeometry(0.042, 7, 5), IRON, -0.245, 0, 0);
    part(
      this.sawUnit, new THREE.BoxGeometry(0.045, 0.28, 0.085),
      IRON, -0.005, 0, 0, 0, 0, 0.05
    );
    part(
      this.sawUnit, new THREE.TorusGeometry(0.105, 0.02, 5, 10, Math.PI),
      IRON, -0.125, -0.015, 0, 0, 0, Math.PI
    );

    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0.04, 0.095);
    bladeShape.quadraticCurveTo(0.38, 0.16, 0.84, -0.04);
    bladeShape.quadraticCurveTo(0.48, -0.19, 0.04, -0.095);
    bladeShape.closePath();
    const bladeGeometry = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.05, bevelEnabled: true, bevelSegments: 1,
      bevelSize: 0.008, bevelThickness: 0.008, curveSegments: 10
    });
    bladeGeometry.translate(0, 0, -0.025);
    part(this.sawUnit, bladeGeometry, STEEL_BLADE, 0, 0, 0);

    // Iron hanger clamp and a second riveted strap binding the blade.
    part(
      this.sawUnit, UNIT_BOX_GEO, IRON,
      SAW_CLAMP_X, 0, 0
    ).scale.set(0.065, 0.26, 0.09);
    part(this.sawUnit, new THREE.SphereGeometry(0.024, 6, 5), OCHRE, SAW_CLAMP_X, 0, 0.055);
    part(
      this.sawUnit, UNIT_BOX_GEO, IRON, 0.58, -0.01, 0
    ).scale.set(0.035, 0.22, 0.078);

    // Separate chunky teeth along the downward convex cutting edge.
    const toothShape = new THREE.Shape();
    toothShape.moveTo(0, -0.034);
    toothShape.lineTo(0.095, 0);
    toothShape.lineTo(0, 0.034);
    toothShape.closePath();
    const toothGeometry = new THREE.ExtrudeGeometry(toothShape, {
      depth: 0.056, bevelEnabled: false
    });
    toothGeometry.translate(0, 0, -0.028);
    const edgeStart = new THREE.Vector2(0.04, -0.095);
    const edgeControl = new THREE.Vector2(0.48, -0.19);
    const edgeTip = new THREE.Vector2(0.84, -0.04);
    for (let i = 0; i < 10; i++) {
      const t = 0.06 + (i / 9) * 0.86;
      const p = quadPoint(edgeStart, edgeControl, edgeTip, t);
      const d = quadTangent(edgeStart, edgeControl, edgeTip, t);
      const n = new THREE.Vector2(d.y, -d.x).normalize();
      part(
        this.sawUnit, toothGeometry, STEEL,
        p.x + n.x * 0.003, p.y + n.y * 0.003, 0,
        0, 0, Math.atan2(n.y, n.x)
      );
    }
  }

  private addMechanism(): void {
    this.root.add(this.mechanism);

    // Static little deck frame under the capstan.
    part(
      this.root, new THREE.CylinderGeometry(0.15, 0.17, 0.055, 8),
      WOOD_DARK, CAPSTAN_POS.x, DECK_TOP + 0.028, CAPSTAN_POS.z
    );
    addBeam(
      this.root,
      new THREE.Vector3(CAPSTAN_POS.x - 0.16, DECK_TOP + 0.04, CAPSTAN_POS.z - 0.12),
      new THREE.Vector3(CAPSTAN_POS.x + 0.16, DECK_TOP + 0.04, CAPSTAN_POS.z + 0.12),
      0.065, WOOD_DARK
    );
    addBeam(
      this.root,
      new THREE.Vector3(CAPSTAN_POS.x - 0.16, DECK_TOP + 0.045, CAPSTAN_POS.z + 0.12),
      new THREE.Vector3(CAPSTAN_POS.x + 0.16, DECK_TOP + 0.045, CAPSTAN_POS.z - 0.12),
      0.065, WOOD
    );

    this.capstan.position.copy(CAPSTAN_POS);
    this.mechanism.add(this.capstan);
    part(this.capstan, new THREE.CylinderGeometry(0.095, 0.11, 0.24, 8), WOOD, 0, 0.15, 0);
    part(this.capstan, new THREE.CylinderGeometry(0.125, 0.115, 0.045, 8), WOOD_DARK, 0, 0.285, 0);
    for (const y of [0.075, 0.24]) {
      part(
        this.capstan, new THREE.TorusGeometry(0.108, 0.015, 5, 10),
        IRON, 0, y, 0, Math.PI / 2
      );
    }
    for (const y of [0.17, 0.205]) {
      part(
        this.capstan, new THREE.TorusGeometry(0.102, 0.017, 5, 10),
        ROPE, 0, y, 0, Math.PI / 2
      );
    }
    const barGeometry = new THREE.BoxGeometry(0.48, 0.04, 0.05);
    part(this.capstan, barGeometry, OCHRE, 0, 0.315, 0, 0, 0.18, 0);
    part(this.capstan, barGeometry, OCHRE, 0, 0.315, 0, 0, 0.18 + Math.PI / 2, 0);
    part(this.capstan, new THREE.CylinderGeometry(0.036, 0.045, 0.07, 7), WOOD_DARK, 0, 0.34, 0);

    // Rope path: capstan drum -> pulley on the front-left post -> crank drum.
    const pulleyBracket = new THREE.Vector3(-0.64, 1.15, 0.79);
    addLogBetween(this.root, pulleyBracket, PULLEY_POS, 0.032, WOOD_DARK);
    const ropeStart = new THREE.Vector3(CAPSTAN_POS.x, DECK_TOP + 0.19, CAPSTAN_POS.z);
    const drumTop = new THREE.Vector3(CRANK_X, RAIL_Y + 0.06, BLADE_Z - 0.07);
    addRope(this.mechanism, ropeStart, new THREE.Vector3(PULLEY_POS.x, PULLEY_POS.y - 0.03, PULLEY_POS.z), 0.015, ROPE);
    addRope(this.mechanism, new THREE.Vector3(PULLEY_POS.x, PULLEY_POS.y + 0.03, PULLEY_POS.z), drumTop, 0.015, ROPE);
    part(
      this.mechanism, new THREE.CylinderGeometry(0.062, 0.062, 0.035, 10),
      WOOD_DARK, PULLEY_POS.x, PULLEY_POS.y, PULLEY_POS.z, Math.PI / 2
    );
    part(
      this.mechanism, new THREE.CylinderGeometry(0.022, 0.022, 0.055, 8),
      IRON_LIGHT, PULLEY_POS.x, PULLEY_POS.y, PULLEY_POS.z, Math.PI / 2
    );

    // Spoked crank wheel with rope drum behind and an eccentric pin.
    this.crankWheel.position.set(CRANK_X, RAIL_Y, BLADE_Z);
    this.mechanism.add(this.crankWheel);
    part(this.crankWheel, new THREE.TorusGeometry(CRANK_RADIUS, 0.022, 6, 16), OCHRE, 0, 0, 0);
    part(this.crankWheel, UNIT_BOX_GEO, WOOD_DARK, 0, 0, 0)
      .scale.set(CRANK_RADIUS * 1.82, 0.036, 0.034);
    part(this.crankWheel, UNIT_BOX_GEO, WOOD_DARK, 0, 0, 0, 0, 0, Math.PI / 2)
      .scale.set(CRANK_RADIUS * 1.82, 0.036, 0.034);
    part(this.crankWheel, new THREE.CylinderGeometry(0.05, 0.05, 0.075, 10), IRON, 0, 0, 0, Math.PI / 2);
    part(
      this.crankWheel, new THREE.CylinderGeometry(0.024, 0.024, 0.1, 8),
      IRON_LIGHT, CRANK_RADIUS, 0, 0.055, Math.PI / 2
    );
    part(this.crankWheel, new THREE.SphereGeometry(0.03, 7, 5), OCHRE, CRANK_RADIUS, 0, 0.105);
    part(
      this.crankWheel, new THREE.CylinderGeometry(0.06, 0.06, 0.095, 8),
      WOOD_DARK, 0, 0, -0.07, Math.PI / 2
    );
    for (const z of [-0.09, -0.06]) {
      part(this.crankWheel, new THREE.TorusGeometry(0.062, 0.011, 5, 10), ROPE, 0, 0, z);
    }
    part(
      this.crankWheel, new THREE.CylinderGeometry(0.03, 0.03, 0.26, 8),
      IRON, 0, 0, -0.04, Math.PI / 2
    );

    // Wooden pitman rod with iron eyes links crank pin to the saw carriage.
    this.mechanism.add(this.crankRod);
    part(this.crankRod, UNIT_BOX_GEO, OCHRE, CRANK_ROD_LENGTH / 2, 0, 0)
      .scale.set(CRANK_ROD_LENGTH - 0.04, 0.046, 0.038);
    part(
      this.crankRod, new THREE.CylinderGeometry(0.04, 0.04, 0.065, 8),
      IRON, 0, 0, 0, Math.PI / 2
    );
    part(
      this.crankRod, new THREE.CylinderGeometry(0.036, 0.036, 0.06, 8),
      IRON, CRANK_ROD_LENGTH, 0, 0, Math.PI / 2
    );
  }

  private addPirate(): void {
    this.pirateRig.root.position.copy(PIRATE_POS);
    this.pirateRig.root.rotation.y = PIRATE_YAW;
    this.pirateRig.root.scale.setScalar(PIRATE_SCALE);
    this.root.add(this.pirateRig.root);
  }

  private updateMechanism(working: boolean): void {
    const angle = this.crankAngle;
    this.crankWheel.rotation.z = angle;

    const pinX = CRANK_X + CRANK_RADIUS * Math.cos(angle);
    const pinY = RAIL_Y + CRANK_RADIUS * Math.sin(angle);
    const sawX = carriageX(angle);
    this.sawCarriage.position.set(sawX, RAIL_Y, BLADE_Z);
    this.sawHead.position.y = working ? 0 : SAW_LIFT;

    this.crankRod.position.set(pinX, pinY, BLADE_Z + 0.085);
    this.crankRod.rotation.z = Math.atan2(RAIL_Y - pinY, sawX - pinX);
    this.capstan.rotation.y = angle * 0.55;
    this.posePirate(working);
  }

  private posePirate(working: boolean): void {
    const rig = this.pirateRig;
    const hipY = SAWMILL_PIRATE_LAYOUT.hipY;
    const angle = this.crankAngle;
    const effort = working ? Math.sin(angle * 2) : 0;
    const sway = working ? Math.cos(angle) : 0;

    rig.torso.position.y = hipY + (working ? Math.abs(effort) * 0.006 : 0);
    rig.torso.rotation.set(0.16 + effort * 0.06, sway * 0.1, sway * 0.03);
    rig.legLeft.rotation.set(effort * 0.06, 0, -0.05 + effort * 0.035);
    rig.legRight.rotation.set(-effort * 0.06, 0, 0.05 - effort * 0.035);
    rig.head.rotation.set(-0.06 + effort * 0.04, 0.08 + sway * 0.14, sway * 0.03);
    rig.tails.rotation.set(
      0.08 + (working ? Math.abs(effort) * 0.18 : 0), 0,
      working ? sway * 0.16 : 0
    );
    rig.armLeftUpper.rotation.set(-0.95 - effort * 0.2, 0, -0.34 - effort * 0.06);
    rig.armRightUpper.rotation.set(-0.95 + effort * 0.2, 0, 0.34 - effort * 0.06);
    rig.armLeftFore.rotation.x = -0.35 + effort * 0.16;
    rig.armRightFore.rotation.x = -0.35 - effort * 0.16;
  }

  private addSawdust(): void {
    this.root.add(this.sawdust);
    const chipGeometry = new THREE.BoxGeometry(0.058, 0.028, 0.04);
    for (let i = 0; i < SAWDUST_COUNT; i++) {
      const chip = new THREE.Mesh(chipGeometry, i % 2 === 0 ? PLANK_LIGHT : OCHRE);
      chip.visible = false;
      this.sawdust.add(chip);
      this.dust.push(chip);
    }
  }

  public sync(building: Building): void {
    this.logs.setCount(building.getInputFill() * INPUT_MAX);
    this.planks.setCount(building.getOutputFill() * OUTPUT_MAX);
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) this.crankAngle += elapsed * CRANK_SPEED;
    this.updateMechanism(working);

    for (let i = 0; i < this.dust.length; i++) {
      const chip = this.dust[i];
      if (!working) {
        chip.visible = false;
        continue;
      }
      chip.visible = true;
      const t = (this.crankAngle * 0.25 + i / SAWDUST_COUNT) % 1;
      const spread = (i - (SAWDUST_COUNT - 1) / 2) * 0.085;
      chip.position.set(
        CUT_POINT.x + spread * 0.65 + (0.26 + (i % 2) * 0.12) * t,
        CUT_POINT.y + 0.05 + 0.85 * t * (1 - t),
        CUT_POINT.z + 0.08 + ((i % 3) - 1) * 0.1 * t
      );
      const size = Math.min(1, t * 8, (1 - t) * 8) * (0.75 + (i % 3) * 0.18);
      chip.scale.setScalar(size);
      chip.rotation.set(i + t * 6, i * 1.7 + t * 9, i * 0.5 + t * 7);
    }
  }
}

export function createSawmillModel(): BuildingModel {
  return new SawmillModel();
}

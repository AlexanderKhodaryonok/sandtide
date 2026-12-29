import { CARRIER_CONFIG, CarrierState, NO_RESOURCE } from "@sandtide/core-sim";
import * as THREE from "three";
import { CARRIER_LAYOUT } from "./PirateCarrierModel";

const TAU = Math.PI * 2;
const SECONDS_PER_TICK = 0.1;
const LOAD_SECONDS = Math.max(0.1, CARRIER_CONFIG.loadTicks * SECONDS_PER_TICK);
const SNAP_DISTANCE = 1;
const MIN_MOVE = 0.0005;
const PHASE_PER_CELL = 8;
const TURN_RATE = 14;
const CARRY_ARM_Z = Math.PI + 0.2;

/** Animated part transforms; each node matches the origin of one instanced geometry batch. */
export interface CarrierRig {
  readonly root: THREE.Object3D;
  readonly torso: THREE.Object3D;
  readonly head: THREE.Object3D;
  readonly tails: THREE.Object3D;
  readonly armLeft: THREE.Object3D;
  readonly armRight: THREE.Object3D;
  readonly legLeft: THREE.Object3D;
  readonly legRight: THREE.Object3D;
  readonly cargo: THREE.Object3D;
}

export function createCarrierRig(): CarrierRig {
  const node = (): THREE.Object3D => new THREE.Object3D();
  const root = node();
  root.rotation.order = "YXZ";
  const torso = node();
  torso.position.set(0, CARRIER_LAYOUT.hipY, 0);
  const head = node();
  head.position.set(0, CARRIER_LAYOUT.headY, CARRIER_LAYOUT.headZ);
  const tails = node();
  tails.position.set(CARRIER_LAYOUT.knotX, CARRIER_LAYOUT.knotY, CARRIER_LAYOUT.knotZ);
  const armLeft = node();
  armLeft.position.set(CARRIER_LAYOUT.shoulderX, CARRIER_LAYOUT.shoulderY, 0);
  const armRight = node();
  armRight.position.set(-CARRIER_LAYOUT.shoulderX, CARRIER_LAYOUT.shoulderY, 0);
  const cargo = node();
  cargo.position.set(0, CARRIER_LAYOUT.cargoY, CARRIER_LAYOUT.cargoZ);
  const legLeft = node();
  legLeft.position.set(CARRIER_LAYOUT.legX, CARRIER_LAYOUT.hipY, 0);
  const legRight = node();
  legRight.position.set(-CARRIER_LAYOUT.legX, CARRIER_LAYOUT.hipY, 0);

  root.add(torso, legLeft, legRight);
  torso.add(head, armLeft, armRight, cargo);
  head.add(tails);
  return { root, torso, head, tails, armLeft, armRight, legLeft, legRight, cargo };
}

export interface CarrierAnimationInput {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly groundY: number;
  readonly state: CarrierState;
  readonly cargo: number;
}

interface CarrierAnimState {
  lastX: number;
  lastZ: number;
  initialized: boolean;
  heading: number;
  phase: number;
  walkBlend: number;
  carryBlend: number;
  loadBlend: number;
  unloadBlend: number;
  turnLean: number;
  state: CarrierState;
  stateTime: number;
  seed: number;
  lastSeenFrame: number;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function wrapAngle(angle: number): number {
  let wrapped = angle;
  while (wrapped > Math.PI) wrapped -= TAU;
  while (wrapped < -Math.PI) wrapped += TAU;
  return wrapped;
}

function approach(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

/**
 * Drives the skeletal-less carrier rig: derives heading and step phase from rendered
 * movement, then poses the body, limbs, bandana tails and cargo mathematically.
 */
export class PirateCarrierAnimator {
  private readonly states = new Map<number, CarrierAnimState>();
  private frame = 0;
  private lastTimeTicks = 0;
  private hasTime = false;
  private dt = 0;
  private timeSeconds = 0;

  public beginFrame(timeTicks: number): void {
    const rawDt = this.hasTime ? (timeTicks - this.lastTimeTicks) * SECONDS_PER_TICK : 0;
    this.dt = clamp(rawDt, 0, 0.1);
    this.lastTimeTicks = timeTicks;
    this.hasTime = true;
    this.timeSeconds = timeTicks * SECONDS_PER_TICK;
    this.frame++;
  }

  /** Drops state for carriers that disappeared since the previous frame. */
  public endFrame(): void {
    for (const [id, state] of this.states) {
      if (state.lastSeenFrame !== this.frame) this.states.delete(id);
    }
  }

  public update(input: CarrierAnimationInput, rig: CarrierRig): void {
    const state = this.stateFor(input);
    state.lastSeenFrame = this.frame;
    this.advance(state, input);
    this.pose(state, input, rig);
    rig.root.updateMatrixWorld(true);
  }

  private stateFor(input: CarrierAnimationInput): CarrierAnimState {
    let state = this.states.get(input.id);
    if (state === undefined) {
      state = {
        lastX: input.x, lastZ: input.z, initialized: false, heading: 0, phase: 0,
        walkBlend: 0, carryBlend: 0, loadBlend: 0, unloadBlend: 0, turnLean: 0,
        state: input.state, stateTime: 0, seed: (input.id * 2.399963) % TAU, lastSeenFrame: this.frame
      };
      this.states.set(input.id, state);
    }
    return state;
  }

  private advance(state: CarrierAnimState, input: CarrierAnimationInput): void {
    const dt = this.dt;
    let moved = 0;
    if (!state.initialized) {
      state.lastX = input.x;
      state.lastZ = input.z;
      state.initialized = true;
    } else {
      const dx = input.x - state.lastX;
      const dz = input.z - state.lastZ;
      moved = Math.hypot(dx, dz);
      if (moved > SNAP_DISTANCE) {
        moved = 0;
        state.turnLean = 0;
      } else if (moved > MIN_MOVE) {
        const target = Math.atan2(dx, dz);
        const delta = wrapAngle(target - state.heading);
        const factor = dt > 0 ? 1 - Math.exp(-TURN_RATE * dt) : 1;
        const step = delta * factor;
        state.heading = wrapAngle(state.heading + step);
        if (dt > 0) {
          state.turnLean = approach(state.turnLean, clamp(step / dt, -5, 5), 10, dt);
        }
      }
      state.lastX = input.x;
      state.lastZ = input.z;
    }
    if (moved > MIN_MOVE) state.phase = (state.phase + moved * PHASE_PER_CELL) % TAU;
    if (moved <= MIN_MOVE) state.turnLean = approach(state.turnLean, 0, 8, dt);

    const moving = moved > MIN_MOVE;
    state.walkBlend = approach(state.walkBlend, moving ? 1 : 0, moving ? 14 : 9, dt);
    const carrying = input.cargo !== NO_RESOURCE;
    state.carryBlend = approach(state.carryBlend, carrying ? 1 : 0, 12, dt);

    if (state.state !== input.state) {
      state.state = input.state;
      state.stateTime = 0;
    } else {
      state.stateTime += dt;
    }
    const loadProgress = clamp(state.stateTime / LOAD_SECONDS, 0, 1);
    const loadTarget = input.state === CarrierState.Loading
      ? Math.sin(loadProgress * Math.PI) : 0;
    state.loadBlend = approach(state.loadBlend, loadTarget, 18, dt);
    const unloadTarget = input.state === CarrierState.Unloading
      ? Math.sin((loadProgress * Math.PI) / 2) : 0;
    state.unloadBlend = approach(state.unloadBlend, unloadTarget, 14, dt);
  }

  private pose(state: CarrierAnimState, input: CarrierAnimationInput, rig: CarrierRig): void {
    const t = this.timeSeconds;
    const seed = state.seed;
    const phase = state.phase;
    const sinP = Math.sin(phase);
    const walk = clamp(state.walkBlend, 0, 1);
    const carry = clamp(state.carryBlend, 0, 1);
    const loading = clamp(state.loadBlend, 0, 1);
    const unloading = clamp(state.unloadBlend, 0, 1);
    const work = Math.max(loading, unloading);
    const idle = 1 - walk;
    const breathe = Math.sin(t * 2.1 + seed);

    // Root: waddle, hop, turn lean and yaw. The roll pivots at the feet so the whole toy tips.
    const rollAmp = lerp(0.2, 0.15, carry) * walk;
    let roll = sinP * rollAmp;
    roll += Math.sin(t * 1.5 + seed) * 0.024 * idle * (1 - work);
    roll += clamp(state.turnLean * 0.03, -0.1, 0.1) * walk;
    const bounce = Math.abs(sinP) * lerp(0.06, 0.042, carry) * walk +
      (breathe * 0.5 + 0.5) * 0.006 * idle;
    rig.root.position.set(input.x, input.groundY + bounce + work * 0.012, input.z);
    rig.root.rotation.set(0, state.heading, roll);

    // Torso: barrel-chested lean, counter-sway and deep bows for loading/unloading.
    const torsoX = (0.025 + 0.02 * carry) * walk - 0.05 * carry * (1 - work) +
      breathe * 0.012 * idle + loading * 0.58 + unloading * 0.5;
    const torsoY = sinP * 0.09 * walk;
    const torsoZ = -roll * 0.42 + Math.sin(t * 1.7 + seed + 1) * 0.018 * idle;
    rig.torso.position.set(0, CARRIER_LAYOUT.hipY, 0);
    rig.torso.rotation.set(torsoX, torsoY, torsoZ);

    // Short legs patter in opposite phase; braced slightly apart while handling cargo.
    const legSwing = sinP * 0.88 * walk * lerp(1, 0.82, carry);
    rig.legLeft.position.set(CARRIER_LAYOUT.legX, CARRIER_LAYOUT.hipY, 0);
    rig.legRight.position.set(-CARRIER_LAYOUT.legX, CARRIER_LAYOUT.hipY, 0);
    rig.legLeft.rotation.set(legSwing, 0, -work * 0.08);
    rig.legRight.rotation.set(-legSwing, 0, work * 0.08);

    // Head: stays mostly upright against the waddle, looks around at rest, dips at work.
    const lookAround = Math.sin(t * 0.55 + seed * 1.3) * 0.3 * idle * (1 - carry * 0.7) * (1 - work);
    const headX = -torsoX * 0.45 + Math.sin(phase * 2 + seed) * 0.035 * walk -
      work * 0.2 + breathe * 0.02 * idle;
    const headY = lookAround + sinP * 0.04 * walk;
    const headZ = -roll * 0.28 + Math.sin(t * 1.4 + seed) * 0.04 * idle -
      (torsoZ + roll * 0.42) * 0.5;
    rig.head.rotation.set(headX, headY, headZ);

    // Bandana tails stream back with speed and flutter in the breeze when idle.
    rig.tails.rotation.set(
      0.16 * walk + Math.sin(phase * 2 + seed) * 0.22 * walk +
        Math.sin(t * 2.4 + seed) * 0.1 * idle,
      0,
      Math.sin(phase + seed) * 0.18 * walk + Math.sin(t * 1.9 + seed) * 0.06 * idle
    );

    // Arms blend between three poses: free swinging, cargo locked overhead, and work reach.
    const emptyWeight = (1 - carry) * (1 - work);
    const carryWeight = carry * (1 - work);
    const workWeight = work;
    const carryWobble = Math.sin(phase + seed) * 0.035 * walk * carryWeight;
    const armMagnitudeZ = emptyWeight * 0.42 + carryWeight * CARRY_ARM_Z +
      workWeight * 0.07 + carryWobble;
    const swing = sinP * 0.95 * walk;
    const idleArm = Math.sin(t * 2.1 + seed) * 0.03 * idle;
    const carryX = 0.1 + Math.sin(phase * 2 + seed) * 0.025 * walk +
      Math.sin(t * 2.1 + seed) * 0.015 * idle;
    const workX = -1.06 + Math.sin(t * 20 + seed) * 0.025 * work;
    rig.armLeft.position.set(CARRIER_LAYOUT.shoulderX, CARRIER_LAYOUT.shoulderY, 0);
    rig.armRight.position.set(-CARRIER_LAYOUT.shoulderX, CARRIER_LAYOUT.shoulderY, 0);
    rig.armLeft.rotation.set(
      emptyWeight * (-swing + idleArm + 0.05) + carryWeight * carryX + workWeight * workX,
      0,
      armMagnitudeZ
    );
    rig.armRight.rotation.set(
      emptyWeight * (swing + idleArm + 0.05) + carryWeight * carryX + workWeight * workX,
      0,
      -armMagnitudeZ
    );

    // Cargo: wobbles atop the raised hands, then lowers in front while unloading.
    const cargoSway = Math.sin(phase - 0.6) * 0.075 * walk + Math.sin(t * 2.1 + seed) * 0.018 * idle;
    rig.cargo.position.set(
      lerp(Math.sin(phase - 0.5) * 0.014 * walk, 0, unloading),
      lerp(
        CARRIER_LAYOUT.cargoY + Math.sin(phase * 2 + 0.4) * 0.008 * walk +
          Math.sin(t * 2.1 + seed) * 0.005 * idle,
        0.1,
        unloading
      ),
      lerp(CARRIER_LAYOUT.cargoZ, 0.255, unloading)
    );
    rig.cargo.rotation.set(
      lerp(
        Math.sin(phase * 2 + seed) * 0.03 * walk + Math.sin(t * 2.1 + seed) * 0.007 * idle,
        -torsoX * 0.62,
        unloading
      ),
      lerp(Math.sin(phase - 0.4) * 0.02 * walk, 0, unloading),
      lerp(
        cargoSway * carryWeight,
        Math.sin(t * 20 + seed) * 0.015 * unloading,
        unloading
      )
    );
  }
}

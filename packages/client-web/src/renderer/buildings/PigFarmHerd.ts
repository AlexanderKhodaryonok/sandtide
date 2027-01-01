import * as THREE from "three";
import {
  PIG_DARK, PIG_PINK, PIG_SPOTTED, PigPalette, PigRig, createPigRig
} from "./PigFigure";

const CYCLE_SEC = 7;
const GROUND_Y = 0.14;

interface HerdMember {
  readonly rig: PigRig;
  readonly homeX: number;
  readonly homeZ: number;
  readonly troughX: number;
  readonly troughZ: number;
  readonly offset: number;
  readonly seed: number;
}

interface Pose {
  readonly yaw: number;
  readonly bodyLift: number;
  readonly bodyPitch: number;
  readonly headPitch: number;
  readonly legSwing: number;
  readonly tailWag: number;
}

function smooth01(value: number): number {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  const delta = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + delta * t;
}

function memberConfig(
  palette: PigPalette, homeX: number, homeZ: number,
  troughZ: number, offset: number, seed: number
): HerdMember {
  return {
    rig: createPigRig(palette, true),
    homeX, homeZ, troughX: -1.02, troughZ, offset, seed
  };
}

/** The three bandana pigs of the farm: they root in the wallow and rush to the trough. */
export class PigHerd {
  public readonly root = new THREE.Group();
  private readonly members: readonly HerdMember[];
  private workBlend = 0;
  private mudPhase = 0;
  private herdPhase = 0;
  private idleTime = 0;

  public constructor() {
    const sow = memberConfig(PIG_SPOTTED, -0.06, -0.86, -0.76, 0.0, 0.7);
    const pink = memberConfig(PIG_PINK, 0.62, -0.94, -0.54, 0.43, 2.1);
    const dark = memberConfig(PIG_DARK, 0.32, -0.62, -0.32, 0.7, 4.4);
    sow.rig.root.scale.setScalar(1.06);
    pink.rig.root.scale.setScalar(0.92);
    dark.rig.root.scale.setScalar(0.79);
    this.members = [sow, pink, dark];
    for (const member of this.members) {
      member.rig.root.position.y = GROUND_Y;
      this.root.add(member.rig.root);
    }
    this.applyPoses(0, true);
  }

  public update(dt: number, working: boolean, inputFill: number): void {
    const target = working ? 1 : 0;
    const step = dt * 2.8;
    this.workBlend += Math.max(-step, Math.min(step, target - this.workBlend));
    this.mudPhase += dt;
    this.idleTime += dt;
    if (working) this.herdPhase += dt / CYCLE_SEC;
    this.applyPoses(inputFill, working);
  }

  private activeSample(member: HerdMember, inputFill: number): {
    x: number; z: number; pose: Pose;
  } {
    const t = (this.herdPhase + member.offset) % 1;
    const eatBoost = 0.75 + inputFill * 0.55;
    const homeYaw = Math.sin(this.mudPhase * 0.7 + member.seed) * 0.75 + member.seed;
    const troughYaw = -Math.PI * 0.5;
    if (t < 0.2) {
      const k = smooth01(t / 0.2);
      const x = lerp(member.homeX, member.troughX, k);
      const z = lerp(member.homeZ, member.troughZ, k);
      const runPhase = (t / 0.2) * Math.PI * 2 * 2 + member.seed;
      return {
        x, z,
        pose: {
          yaw: Math.atan2(member.troughX - member.homeX, member.troughZ - member.homeZ),
          bodyLift: Math.abs(Math.sin(runPhase)) * 0.025,
          bodyPitch: Math.sin(runPhase * 2) * 0.035,
          headPitch: -0.08 + Math.sin(runPhase) * 0.1,
          legSwing: Math.sin(runPhase) * 0.62,
          tailWag: Math.sin(runPhase * 2.5) * 0.35
        }
      };
    }
    if (t < 0.38) {
      const k = (t - 0.2) / 0.18;
      const eat = Math.sin(k * Math.PI * 6 * eatBoost + member.seed);
      return {
        x: member.troughX, z: member.troughZ,
        pose: {
          yaw: troughYaw,
          bodyLift: -0.012 + eat * 0.006,
          bodyPitch: -0.03,
          headPitch: -0.62 + eat * 0.11,
          legSwing: 0,
          tailWag: Math.sin(k * Math.PI * 9 + member.seed) * 0.55
        }
      };
    }
    if (t < 0.58) {
      const k = smooth01((t - 0.38) / 0.2);
      const x = lerp(member.troughX, member.homeX, k);
      const z = lerp(member.troughZ, member.homeZ, k);
      const runPhase = ((t - 0.38) / 0.2) * Math.PI * 2 * 2 + member.seed + 1.2;
      return {
        x, z,
        pose: {
          yaw: Math.atan2(member.homeX - member.troughX, member.homeZ - member.troughZ),
          bodyLift: Math.abs(Math.sin(runPhase)) * 0.025,
          bodyPitch: Math.sin(runPhase * 2) * 0.035,
          headPitch: -0.06 + Math.sin(runPhase) * 0.08,
          legSwing: Math.sin(runPhase) * 0.6,
          tailWag: Math.sin(runPhase * 2.4) * 0.4
        }
      };
    }
    const rootT = (t - 0.58) / 0.42;
    const circle = Math.sin(rootT * Math.PI);
    const wiggle = Math.sin(rootT * Math.PI * 5 + member.seed);
    const dig = Math.sin(rootT * Math.PI * 8 + member.seed * 1.7);
    return {
      x: member.homeX + Math.cos(member.seed + rootT * 2.2) * 0.045 * circle,
      z: member.homeZ + Math.sin(member.seed + rootT * 2.2) * 0.04 * circle,
      pose: {
        yaw: homeYaw + 0.16 * wiggle,
        bodyLift: -0.018 + dig * 0.012,
        bodyPitch: -0.12 + wiggle * 0.07,
        headPitch: -0.7 + dig * 0.17,
        legSwing: 0,
        tailWag: Math.sin(rootT * Math.PI * 9 + member.seed) * 0.65
      }
    };
  }

  private idleSample(member: HerdMember): { x: number; z: number; pose: Pose } {
    const t = this.idleTime;
    const seed = member.seed;
    const snuffle = Math.sin(t * 1.35 + seed);
    const dig = Math.sin(t * 2.1 + seed * 1.8);
    return {
      x: member.homeX + Math.sin(t * 0.32 + seed) * 0.035,
      z: member.homeZ + Math.cos(t * 0.27 + seed * 1.3) * 0.03,
      pose: {
        yaw: Math.sin(t * 0.28 + seed) * 0.7 + seed,
        bodyLift: -0.01 + dig * 0.007,
        bodyPitch: -0.07 + snuffle * 0.035,
        headPitch: -0.42 + dig * 0.23 + Math.max(0, snuffle) * 0.18,
        legSwing: 0,
        tailWag: Math.sin(t * 2.4 + seed) * 0.35
      }
    };
  }

  private applyPoses(inputFill: number, working: boolean): void {
    const blend = smooth01(this.workBlend);
    for (const member of this.members) {
      const idle = this.idleSample(member);
      const active = this.activeSample(member, inputFill);
      const rig = member.rig;
      rig.root.position.x = lerp(idle.x, active.x, blend);
      rig.root.position.z = lerp(idle.z, active.z, blend);
      rig.root.position.y = GROUND_Y;
      rig.root.rotation.y = lerpAngle(idle.pose.yaw, active.pose.yaw, blend);
      rig.body.position.y = 0.245 + lerp(idle.pose.bodyLift, active.pose.bodyLift, blend);
      rig.body.rotation.x = lerp(idle.pose.bodyPitch, active.pose.bodyPitch, blend);
      rig.head.rotation.x = lerp(idle.pose.headPitch, active.pose.headPitch, blend);
      const swing = lerp(idle.pose.legSwing, active.pose.legSwing, blend);
      rig.legs[0].rotation.x = swing;
      rig.legs[1].rotation.x = -swing;
      rig.legs[2].rotation.x = -swing;
      rig.legs[3].rotation.x = swing;
      rig.tail.rotation.y = lerp(idle.pose.tailWag, active.pose.tailWag, blend);
      rig.tail.rotation.z = Math.sin(this.mudPhase * 1.9 + member.seed) * 0.18;
      rig.head.rotation.y = lerp(
        Math.sin(this.mudPhase * 0.6 + member.seed) * 0.22,
        working ? Math.sin((this.herdPhase + member.offset) * 22 + member.seed) * 0.08 : 0,
        blend
      );
    }
  }
}

import { COMBAT_CONFIG, SeededRandom } from "@sandtide/core-sim";
import * as THREE from "three";

const COMBAT_TICK_SECONDS = 0.05;
/** Flight time of a falconet shot, matching the 20 Hz combat telegraph. */
export const SHOT_FLIGHT_SECONDS =
  COMBAT_CONFIG.falconet.telegraphTicks * COMBAT_TICK_SECONDS;
/** World-space height of the impact point above the target cell's floor. */
export const SHOT_IMPACT_LIFT = 0.12;

const SMOKE_CAPACITY = 110;
const FIRE_CAPACITY = 260;
const PROJECTILE_CAPACITY = 8;
const FLASH_SECONDS = 0.18;
const FIRE_TRAIL_STEP = 0.012;
const SMOKE_TRAIL_STEP = 0.055;
const SMOKE_RENDER_ORDER = 4;
const FIRE_RENDER_ORDER = 5;
const SHELL_RENDER_ORDER = 6;
const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);
const WHITE = new THREE.Color(0xffffff);

// Warm gun smoke and bright muzzle/trail fire, matched to the scarlet fuse accent.
const SMOKE_PALE: readonly [THREE.Color, THREE.Color] = [
  new THREE.Color(0xcfc8bc), new THREE.Color(0x8c877f)
];
const SMOKE_DARK: readonly [THREE.Color, THREE.Color] = [
  new THREE.Color(0x817b73), new THREE.Color(0x4a4641)
];
const FIRE_WHITE: readonly [THREE.Color, THREE.Color] = [
  new THREE.Color(0xffe07a), new THREE.Color(0xff7a1a)
];
const FIRE_ORANGE: readonly [THREE.Color, THREE.Color] = [
  new THREE.Color(0xffb02e), new THREE.Color(0xff4d1a)
];
const FIRE_RED: readonly [THREE.Color, THREE.Color] = [
  new THREE.Color(0xff6a1a), new THREE.Color(0xb51d0d)
];

const PUFF_GEO = new THREE.SphereGeometry(1, 8, 6);
const SMOKE_MATERIAL = new THREE.MeshLambertMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.5,
  depthWrite: false,
  flatShading: true
});
const FIRE_MATERIAL = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.82,
  depthWrite: false,
  toneMapped: false
});
const SHOT_GEO = new THREE.SphereGeometry(0.09, 12, 10);
const SHELL_GEO = new THREE.IcosahedronGeometry(0.15, 1);
const HOT_IRON_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0x1b1512,
  roughness: 0.45,
  metalness: 0.35,
  emissive: 0xff4a12,
  emissiveIntensity: 1.35
});
const FIRE_SHELL_MATERIAL = new THREE.MeshBasicMaterial({
  color: 0xff7a1a,
  transparent: true,
  opacity: 0.6,
  depthWrite: false,
  toneMapped: false
});

interface Puff {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  sizeStart: number;
  sizeEnd: number;
  drag: number;
  buoyancy: number;
  rx: number;
  ry: number;
  rz: number;
  spinX: number;
  spinY: number;
  startColor: THREE.Color;
  endColor: THREE.Color;
}

/** Fixed-capacity batch of low-poly billowing puffs drawn with one InstancedMesh. */
class PuffPool {
  private readonly mesh: THREE.InstancedMesh;
  private readonly puffs: Puff[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private cursor = 0;

  public constructor(
    scene: THREE.Scene, material: THREE.Material, capacity: number, renderOrder: number
  ) {
    this.mesh = new THREE.InstancedMesh(PUFF_GEO, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = renderOrder;
    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, ZERO_MATRIX);
      this.mesh.setColorAt(i, WHITE);
      this.puffs.push({
        active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 0,
        sizeStart: 0, sizeEnd: 0, drag: 0, buoyancy: 0,
        rx: 0, ry: 0, rz: 0, spinX: 0, spinY: 0,
        startColor: WHITE, endColor: WHITE
      });
    }
    if (this.mesh.instanceColor !== null) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);
  }

  public spawn(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    life: number, sizeStart: number, sizeEnd: number,
    drag: number, buoyancy: number,
    startColor: THREE.Color, endColor: THREE.Color,
    rng: SeededRandom
  ): void {
    let index = -1;
    for (let step = 0; step < this.puffs.length; step++) {
      const candidate = (this.cursor + step) % this.puffs.length;
      if (!this.puffs[candidate].active) {
        index = candidate;
        break;
      }
    }
    if (index === -1) index = this.cursor;
    this.cursor = (index + 1) % this.puffs.length;
    const puff = this.puffs[index];
    puff.active = true;
    puff.x = x;
    puff.y = y;
    puff.z = z;
    puff.vx = vx;
    puff.vy = vy;
    puff.vz = vz;
    puff.age = 0;
    puff.life = life;
    puff.sizeStart = sizeStart;
    puff.sizeEnd = sizeEnd;
    puff.drag = drag;
    puff.buoyancy = buoyancy;
    puff.rx = rng.next() * Math.PI * 2;
    puff.ry = rng.next() * Math.PI * 2;
    puff.rz = rng.next() * Math.PI * 2;
    puff.spinX = (rng.next() - 0.5) * 3.2;
    puff.spinY = (rng.next() - 0.5) * 3.2;
    puff.startColor = startColor;
    puff.endColor = endColor;
  }

  public update(dt: number): void {
    let anyActive = false;
    for (let i = 0; i < this.puffs.length; i++) {
      const puff = this.puffs[i];
      if (!puff.active) continue;
      anyActive = true;
      puff.age += dt;
      if (puff.age >= puff.life) {
        puff.active = false;
        this.mesh.setMatrixAt(i, ZERO_MATRIX);
        continue;
      }
      const t = puff.age / puff.life;
      const drag = Math.max(0, 1 - puff.drag * dt);
      puff.vx *= drag;
      puff.vz *= drag;
      puff.vy = puff.vy * drag + puff.buoyancy * dt;
      puff.x += puff.vx * dt;
      puff.y += puff.vy * dt;
      puff.z += puff.vz * dt;
      puff.rx += puff.spinX * dt;
      puff.ry += puff.spinY * dt;

      const grow = 1 - (1 - t) * (1 - t);
      let scale = puff.sizeStart + (puff.sizeEnd - puff.sizeStart) * grow;
      if (t > 0.62) {
        const fade = 1 - (t - 0.62) / 0.38;
        scale *= Math.max(0, fade * fade);
      }
      this.dummy.position.set(puff.x, puff.y, puff.z);
      this.dummy.rotation.set(puff.rx, puff.ry, puff.rz);
      this.dummy.scale.setScalar(Math.max(scale, 0.0001));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.color.copy(puff.startColor).lerp(puff.endColor, t);
      this.mesh.setColorAt(i, this.color);
    }
    if (anyActive) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor !== null) this.mesh.instanceColor.needsUpdate = true;
    }
  }
}

interface ProjectileSlot {
  readonly group: THREE.Group;
  readonly shell: THREE.Mesh;
  active: boolean;
  turretId: number;
  readonly start: THREE.Vector3;
  readonly end: THREE.Vector3;
  elapsed: number;
  arc: number;
  fireTimer: number;
  smokeTimer: number;
}

/**
 * Muzzle smoke, fire jets, a burning cannonball on a ballistic arc and impact
 * bursts for the falconet towers. Particles are pooled InstancedMeshes in world space.
 */
export class FalconetShotEffects {
  private readonly smokePool: PuffPool;
  private readonly firePool: PuffPool;
  private readonly projectiles: ProjectileSlot[] = [];
  private readonly rng = new SeededRandom(0x51f15e);
  private readonly flashLight: THREE.PointLight;
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private flashAge = FLASH_SECONDS;
  private flashPeak = 0;

  public constructor(scene: THREE.Scene) {
    this.smokePool = new PuffPool(scene, SMOKE_MATERIAL, SMOKE_CAPACITY, SMOKE_RENDER_ORDER);
    this.firePool = new PuffPool(scene, FIRE_MATERIAL, FIRE_CAPACITY, FIRE_RENDER_ORDER);

    for (let i = 0; i < PROJECTILE_CAPACITY; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const ball = new THREE.Mesh(SHOT_GEO, HOT_IRON_MATERIAL);
      ball.castShadow = false;
      ball.receiveShadow = false;
      const shell = new THREE.Mesh(SHELL_GEO, FIRE_SHELL_MATERIAL);
      shell.renderOrder = SHELL_RENDER_ORDER;
      shell.castShadow = false;
      shell.receiveShadow = false;
      group.add(ball, shell);
      scene.add(group);
      this.projectiles.push({
        group, shell, active: false, turretId: -1,
        start: new THREE.Vector3(), end: new THREE.Vector3(),
        elapsed: 0, arc: 0, fireTimer: 0, smokeTimer: 0
      });
    }

    this.flashLight = new THREE.PointLight(0xff7a2a, 0, 6, 2);
    this.flashLight.castShadow = false;
    scene.add(this.flashLight);
  }

  /** Fires one shot: muzzle smoke/flash, recoil-stage flash light and flying burning ball. */
  public fire(
    turretId: number, muzzlePos: THREE.Vector3, direction: THREE.Vector3, target: THREE.Vector3
  ): void {
    this.emitMuzzleBlast(muzzlePos, direction);
    const slot = this.acquireProjectile(turretId);
    slot.active = true;
    slot.turretId = turretId;
    slot.start.copy(muzzlePos).addScaledVector(direction, 0.08);
    slot.end.copy(target);
    const dx = slot.end.x - slot.start.x;
    const dz = slot.end.z - slot.start.z;
    slot.arc = Math.min(2.6, Math.max(1.0, Math.hypot(dx, dz) * 0.3));
    slot.elapsed = 0;
    slot.fireTimer = 0;
    slot.smokeTimer = 0;
    slot.group.position.copy(slot.start);
    slot.group.visible = true;
  }

  /** Bursts fire and smoke where a pending shot landed. */
  public impact(turretId: number, pos: THREE.Vector3): void {
    for (let i = 0; i < this.projectiles.length; i++) {
      const slot = this.projectiles[i];
      if (slot.active && slot.turretId === turretId) {
        slot.active = false;
        slot.group.visible = false;
      }
    }
    const ox = pos.x;
    const oy = pos.y + 0.03;
    const oz = pos.z;
    for (let i = 0; i < 9; i++) {
      const dir = this.randomUnit(this.tmpA);
      const speed = 0.55 + this.rng.next() * 1.25;
      const palette = i % 3 === 0 ? FIRE_WHITE : i % 3 === 1 ? FIRE_ORANGE : FIRE_RED;
      this.firePool.spawn(
        ox + dir.x * 0.05, oy + Math.abs(dir.y) * 0.04, oz + dir.z * 0.05,
        dir.x * speed, Math.abs(dir.y) * speed * 0.9 + 0.25, dir.z * speed,
        0.22 + this.rng.next() * 0.2,
        0.06 + this.rng.next() * 0.04, 0.14 + this.rng.next() * 0.08,
        2.6, 0.3, palette[0], palette[1], this.rng
      );
    }
    for (let i = 0; i < 6; i++) {
      const dir = this.randomUnit(this.tmpB);
      const spread = 0.2 + this.rng.next() * 0.3;
      const palette = this.rng.next() < 0.35 ? SMOKE_DARK : SMOKE_PALE;
      this.smokePool.spawn(
        ox + dir.x * 0.05, oy + Math.abs(dir.y) * 0.05, oz + dir.z * 0.05,
        dir.x * spread, 0.18 + this.rng.next() * 0.3, dir.z * spread,
        0.6 + this.rng.next() * 0.35,
        0.07 + this.rng.next() * 0.04, 0.24 + this.rng.next() * 0.12,
        1.8, 0.14, palette[0], palette[1], this.rng
      );
    }
    this.flashAt(ox, oy + 0.08, oz, 6);
  }

  /** Advances projectiles, trail emission, particles and the muzzle flash light. */
  public update(dt: number): void {
    for (let i = 0; i < this.projectiles.length; i++) {
      if (this.projectiles[i].active) this.updateProjectile(this.projectiles[i], dt);
    }
    this.smokePool.update(dt);
    this.firePool.update(dt);
    if (this.flashAge < FLASH_SECONDS) {
      this.flashAge += dt;
      const k = Math.max(0, 1 - this.flashAge / FLASH_SECONDS);
      this.flashLight.intensity = this.flashPeak * k * k;
    } else if (this.flashLight.intensity !== 0) {
      this.flashLight.intensity = 0;
    }
  }

  private acquireProjectile(turretId: number): ProjectileSlot {
    let free: ProjectileSlot | null = null;
    let oldest: ProjectileSlot = this.projectiles[0];
    for (let i = 0; i < this.projectiles.length; i++) {
      const slot = this.projectiles[i];
      if (slot.active && slot.turretId === turretId) return slot;
      if (!slot.active && free === null) free = slot;
      if (slot.elapsed > oldest.elapsed) oldest = slot;
    }
    return free ?? oldest;
  }

  private randomUnit(out: THREE.Vector3): THREE.Vector3 {
    const theta = this.rng.next() * Math.PI * 2;
    const z = this.rng.next() * 2 - 1;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    return out.set(Math.cos(theta) * r, z, Math.sin(theta) * r);
  }

  private flashAt(x: number, y: number, z: number, peak: number): void {
    this.flashLight.position.set(x, y, z);
    this.flashAge = 0;
    this.flashPeak = peak;
    this.flashLight.intensity = peak;
  }

  private emitMuzzleBlast(origin: THREE.Vector3, direction: THREE.Vector3): void {
    // White-hot core and a cone of fire jets out of the mortar mouth.
    this.firePool.spawn(
      origin.x + direction.x * 0.04,
      origin.y + direction.y * 0.04,
      origin.z + direction.z * 0.04,
      direction.x * 0.8, direction.y * 0.8 + 0.1, direction.z * 0.8,
      0.1, 0.1, 0.22, 1.8, 0.25,
      FIRE_WHITE[0], FIRE_WHITE[1], this.rng
    );
    for (let i = 0; i < 6; i++) {
      const spread = this.randomUnit(this.tmpA);
      const speed = 1.1 + this.rng.next() * 1.5;
      const travel = this.rng.next() * 0.1;
      const palette = i % 3 === 0 ? FIRE_WHITE : i % 3 === 1 ? FIRE_ORANGE : FIRE_RED;
      this.firePool.spawn(
        origin.x + direction.x * travel + spread.x * 0.025,
        origin.y + direction.y * travel + spread.y * 0.025,
        origin.z + direction.z * travel + spread.z * 0.025,
        direction.x * speed + spread.x * 0.35,
        direction.y * speed + spread.y * 0.35 + 0.12,
        direction.z * speed + spread.z * 0.35,
        0.1 + this.rng.next() * 0.08,
        0.055 + this.rng.next() * 0.035, 0.12 + this.rng.next() * 0.06,
        3.0, 0.25, palette[0], palette[1], this.rng
      );
    }
    // Gun smoke rolls forward and up, lingering around the deck.
    for (let i = 0; i < 8; i++) {
      const dir = this.randomUnit(this.tmpB);
      const forward = 0.25 + this.rng.next() * 0.55;
      const travel = 0.04 + this.rng.next() * 0.08;
      const palette = this.rng.next() < 0.25 ? SMOKE_DARK : SMOKE_PALE;
      this.smokePool.spawn(
        origin.x + direction.x * travel + dir.x * 0.035,
        origin.y + direction.y * travel + dir.y * 0.035,
        origin.z + direction.z * travel + dir.z * 0.035,
        direction.x * forward + dir.x * 0.22,
        direction.y * forward + dir.y * 0.18 + 0.1 + this.rng.next() * 0.1,
        direction.z * forward + dir.z * 0.22,
        0.55 + this.rng.next() * 0.35,
        0.07 + this.rng.next() * 0.04, 0.22 + this.rng.next() * 0.1,
        2.2, 0.12, palette[0], palette[1], this.rng
      );
    }
    this.flashAt(
      origin.x + direction.x * 0.1,
      origin.y + direction.y * 0.1,
      origin.z + direction.z * 0.1,
      8
    );
  }

  private updateProjectile(slot: ProjectileSlot, dt: number): void {
    slot.elapsed += dt;
    if (slot.elapsed >= SHOT_FLIGHT_SECONDS + 0.3) {
      slot.active = false;
      slot.group.visible = false;
      return;
    }
    const tRaw = slot.elapsed / SHOT_FLIGHT_SECONDS;
    const t = Math.min(1, tRaw);
    const dx = slot.end.x - slot.start.x;
    const dy = slot.end.y - slot.start.y;
    const dz = slot.end.z - slot.start.z;
    const x = slot.start.x + dx * t;
    const z = slot.start.z + dz * t;
    const y = slot.start.y + dy * t + slot.arc * 4 * t * (1 - t);
    const vx = dx / SHOT_FLIGHT_SECONDS;
    const vz = dz / SHOT_FLIGHT_SECONDS;
    const vy = dy / SHOT_FLIGHT_SECONDS +
      (slot.arc * 4 * (1 - 2 * t)) / SHOT_FLIGHT_SECONDS;

    slot.group.position.set(x, y, z);
    slot.shell.rotation.x += dt * 9;
    slot.shell.rotation.y += dt * 13;
    slot.shell.scale.setScalar(0.92 + 0.12 * Math.sin(slot.elapsed * 36 + slot.turretId));
    if (tRaw >= 1) return;

    slot.fireTimer += dt;
    while (slot.fireTimer >= FIRE_TRAIL_STEP) {
      slot.fireTimer -= FIRE_TRAIL_STEP;
      const jitter = this.randomUnit(this.tmpA);
      const spread = this.randomUnit(this.tmpB);
      const pick = this.rng.next();
      const palette = pick < 0.3 ? FIRE_WHITE : pick < 0.75 ? FIRE_ORANGE : FIRE_RED;
      this.firePool.spawn(
        x + jitter.x * 0.035, y + jitter.y * 0.035, z + jitter.z * 0.035,
        -vx * 0.08 + spread.x * 0.15,
        -vy * 0.05 + spread.y * 0.12 + 0.1,
        -vz * 0.08 + spread.z * 0.15,
        0.16 + this.rng.next() * 0.1,
        0.035 + this.rng.next() * 0.025, 0.08 + this.rng.next() * 0.05,
        2.8, 0.28, palette[0], palette[1], this.rng
      );
    }
    slot.smokeTimer += dt;
    while (slot.smokeTimer >= SMOKE_TRAIL_STEP) {
      slot.smokeTimer -= SMOKE_TRAIL_STEP;
      const jitter = this.randomUnit(this.tmpA);
      const spread = this.randomUnit(this.tmpB);
      const palette = this.rng.next() < 0.35 ? SMOKE_DARK : SMOKE_PALE;
      this.smokePool.spawn(
        x + jitter.x * 0.025, y + jitter.y * 0.025, z + jitter.z * 0.025,
        -vx * 0.05 + spread.x * 0.1,
        spread.y * 0.08 + 0.08,
        -vz * 0.05 + spread.z * 0.1,
        0.45 + this.rng.next() * 0.25,
        0.035 + this.rng.next() * 0.025, 0.12 + this.rng.next() * 0.06,
        1.8, 0.12, palette[0], palette[1], this.rng
      );
    }
  }
}

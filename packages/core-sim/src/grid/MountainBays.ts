import terrainConfig from "../../../shared-data/terrain.json";
import { GenerationContext } from "./TerrainContext";
import {
  inMountainReach, MOUNTAIN_FACINGS, MountainBaySite, MountainDeposit, MountainFacing,
  MountainKind, MountainMassifLayout
} from "./MountainLayout";
import { planAccess } from "./MountainAccess";
import { massifCentre, MountainMassifConfig } from "./MountainField";

export interface MountainBayConfig {
  readonly facing: keyof typeof MOUNTAIN_FACINGS;
  readonly offsetCells: number;
  readonly deposit: MountainDeposit;
}

interface BayConstants {
  readonly bayWidthCells: number;
  readonly bayDepthCells: number;
  readonly bayPadTopY: number;
}

const BAYS = terrainConfig.mountain as unknown as BayConstants;

interface Point {
  readonly x: number;
  readonly z: number;
}

/** Carves flat mine yards into the cliff foot and reserves their access lanes. */
export function carveMountainBays(
  ctx: GenerationContext,
  layout: MountainMassifLayout,
  massifs: readonly MountainMassifConfig[]
): MountainBaySite[] {
  const sites: MountainBaySite[] = [];
  for (let m = 0; m < massifs.length; m++) {
    const massif = massifs[m];
    const centre = massifCentre(ctx, massif);
    const bays = massif.bays as readonly MountainBayConfig[];
    const placedHere: boolean[] = new Array(bays.length).fill(false);
    for (let b = 0; b < bays.length; b++) {
      const facing = MOUNTAIN_FACINGS[bays[b].facing];
      const keepClear: number[] = [];
      for (let later = b + 1; later < bays.length; later++) {
        if (bays[later].facing === bays[b].facing) keepClear.push(bays[later].offsetCells);
      }
      const site = carveOne(
        ctx, layout, m, centre, facing, bays[b].deposit, bays[b].offsetCells, keepClear, sites
      );
      if (site !== null) {
        layout.sites.push(site);
        sites.push(site);
        placedHere[b] = true;
      }
    }
    // A curved boundary can invalidate a preferred yard; fill every missing type
    // from another rock face so each massif keeps all of its industrial sites.
    for (let b = 0; b < bays.length; b++) {
      if (placedHere[b]) continue;
      const facings: readonly MountainFacing[] = [
        MOUNTAIN_FACINGS[bays[b].facing],
        MOUNTAIN_FACINGS.south,
        MOUNTAIN_FACINGS.east,
        MOUNTAIN_FACINGS.west,
        MOUNTAIN_FACINGS.north
      ];
      for (let f = 0; f < facings.length; f++) {
        const site = carveOne(
          ctx, layout, m, centre, facings[f], bays[b].deposit, null, [], sites
        );
        if (site !== null) {
          layout.sites.push(site);
          sites.push(site);
          placedHere[b] = true;
          break;
        }
      }
    }
  }
  return sites;
}

function carveOne(
  ctx: GenerationContext,
  layout: MountainMassifLayout,
  massif: number,
  centre: Point,
  facing: MountainFacing,
  deposit: MountainDeposit,
  offsetCells: number | null,
  keepClear: readonly number[],
  placed: readonly MountainBaySite[]
): MountainBaySite | null {
  const grid = ctx.grid;
  const width = grid.width;
  const candidates: { flat: number; score: number }[] = [];
  for (let flat = 0; flat < layout.kind.length; flat++) {
    if (layout.kind[flat] !== MountainKind.Cliff) continue;
    const x = flat % width;
    const z = (flat / width) | 0;
    const along = (x - centre.x) * facing.tx + (z - centre.z) * facing.tz;
    let blocked = false;
    for (let p = 0; p < placed.length; p++) {
      const site = placed[p];
      const ddx = x - site.anchorX;
      const ddz = z - site.anchorZ;
      if (ddx * ddx + ddz * ddz < 64) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    if (offsetCells !== null) {
      let crowded = false;
      for (let k = 0; k < keepClear.length; k++) {
        if (Math.abs(along - keepClear[k]) < 7) {
          crowded = true;
          break;
        }
      }
      if (crowded) continue;
    }
    const score = offsetCells === null
      ? (x - centre.x) * (x - centre.x) + (z - centre.z) * (z - centre.z)
      : Math.abs(along - offsetCells);
    candidates.push({ flat, score });
  }
  candidates.sort((a, b) => a.score - b.score || a.flat - b.flat);

  for (let c = 0; c < candidates.length; c++) {
    const flat = candidates[c].flat;
    const anchor: Point = { x: flat % width, z: (flat / width) | 0 };
    const plan = planBay(ctx, layout, anchor, facing, deposit);
    if (plan === null) continue;
    for (let i = 0; i < plan.cells.length; i++) {
      layout.kind[plan.cells[i]] = MountainKind.Slope;
      layout.top[plan.cells[i]] = BAYS.bayPadTopY;
    }
    for (let i = 0; i < plan.cells.length; i++) ctx.reserved[plan.cells[i]] = 1;
    for (let i = 0; i < plan.accessCells.length; i++) ctx.reserved[plan.accessCells[i]] = 1;
    return {
      massif,
      deposit,
      padTopY: BAYS.bayPadTopY,
      anchorX: anchor.x,
      anchorZ: anchor.z,
      openX: anchor.x + facing.fx,
      openZ: anchor.z + facing.fz,
      facing,
      cells: plan.cells,
      accessCells: plan.accessCells,
      depositCells: plan.depositCells
    };
  }
  return null;
}

interface BayPlan {
  readonly cells: number[];
  readonly accessCells: number[];
  readonly depositCells: number[];
}

function planBay(
  ctx: GenerationContext,
  layout: MountainMassifLayout,
  anchor: Point,
  facing: MountainFacing,
  deposit: MountainDeposit
): BayPlan | null {
  const grid = ctx.grid;
  const width = grid.width;
  const W = BAYS.bayWidthCells;
  const D = BAYS.bayDepthCells;
  const half = Math.floor(W / 2);
  const at = (w: number, d: number): Point => ({
    x: anchor.x - facing.fx * d + facing.tx * w,
    z: anchor.z - facing.fz * d + facing.tz * w
  });
  const flatAt = (p: Point): number => p.z * width + p.x;
  const isCliff = (p: Point): boolean =>
    p.x > 0 && p.z > 0 && p.x < grid.width - 1 && p.z < grid.depth - 1 &&
    layout.kind[flatAt(p)] === MountainKind.Cliff;

  const cells: number[] = [];
  for (let d = 0; d < D; d++) {
    for (let w = -half; w <= half; w++) {
      const p = at(w, d);
      if (!inMountainReach(ctx, p.x, p.z)) return null;
      const flat = flatAt(p);
      if (layout.kind[flat] === MountainKind.None || ctx.reserved[flat] !== 0) return null;
      cells.push(flat);
    }
  }

  // The yard needs a rock back and two rock sides, otherwise it is just a terrace.
  let backWall = 0;
  for (let w = -half; w <= half; w++) if (isCliff(at(w, D))) backWall++;
  if (backWall < Math.max(3, W - 3)) return null;
  for (const side of [-1, 1]) {
    let sideWall = 0;
    for (let d = 1; d < D; d++) if (isCliff(at(side * (half + 1), d))) sideWall++;
    if (sideWall < Math.max(2, D - 3)) return null;
  }

  // Keep the mouth and a short apron forecourt free of cliff cells.
  for (let w = -1; w <= 1; w++) {
    for (let d = -1; d >= -2; d--) {
      const p = at(w, d);
      if (p.x < 1 || p.z < 1 || p.x >= grid.width - 1 || p.z >= grid.depth - 1) return null;
      const flat = flatAt(p);
      if (layout.kind[flat] === MountainKind.Cliff || ctx.reserved[flat] !== 0) return null;
    }
  }

  const access = planAccess(ctx, layout, anchor.x, anchor.z, facing, BAYS.bayPadTopY);
  if (access === null) return null;

  const depositCells: number[] = [];
  const back = (w: number, d: number): number => flatAt(at(w, d));
  if (deposit === "OreVein") {
    depositCells.push(back(-half, D - 1));
  } else if (deposit === "GraniteDeposit") {
    for (const w of [-half, -half + 1]) {
      for (const d of [D - 2, D - 1]) depositCells.push(back(w, d));
    }
  }
  for (let i = 0; i < depositCells.length; i++) {
    if (cells.indexOf(depositCells[i]) < 0) return null;
  }
  return { cells, accessCells: access, depositCells };
}

import { PropType, VoxelGrid } from "@sandtide/core-sim";
import terrainConfig from "../../../shared-data/terrain.json";
import { SimplexNoise2D, ridgedMultifractal, valueNoise2D } from "./MountainNoise";

export const MOUNTAIN_SAMPLES_PER_CELL = 4;
export const MOUNTAIN_STEP = 1 / MOUNTAIN_SAMPLES_PER_CELL;

// A small mesh margin beyond the protected tree border lets the rim tuck under
// the smoothed ground while the rendered cliff massifs keep their large x3 scale.
const MOUNTAIN_APRON_CELLS = terrainConfig.mountain.treeBufferCells;
const ROCK_VISUAL_SCALE = 3;
const MIN_SCALED_COMPONENT_CELLS = 50;
const EDGE_BLEND_WIDTH = 0.75;
const BASE_RELAX_PASSES = 2;

const MOUNTAIN_SEED = 0x5a17d1;
const CLIFF_DOME_HEIGHT = 23.2;
const HEIGHT_SIZE_MIN = 0.5;
const MAX_MOUNTAIN_Y = 28.5;
const HEIGHT_SOFT_CEILING = 0.2;
const CLIFF_DETAIL_MASK_RADIUS = 4.5;
const FOOTPRINT_EDGE_FADE = 16.0;
const PEAK_RADIUS_FACTOR = 1.75;
const PEAK_WEIGHT_MIN = 0.55;
// Overlapping visual cliff components are crossfaded over several coarse cells so
// their meeting line does not become a vertical step in the height field.
const COMPONENT_BLEND_RADIUS_CELLS = 3;
const COMPONENT_BLEND_PASSES = 2;

const RIDGE_AMPLITUDE = 5.4;
const RIDGE_OCTAVES = 4;
const RIDGE_BASE_FREQUENCY = 0.017;
const RIDGE_LACUNARITY = 2.0;
const RIDGE_GAIN = 1.8;

const FLUTE_AMPLITUDE = 5.0;
const FLUTE_BROAD_AMPLITUDE = 2.2;
const FLUTE_WARP_FREQ = 0.023;
const FLUTE_DEPTH_FREQ = 0.031;

// Warping the whole coordinate field before the ridged pass bends long rock ribs
// from summit to foot instead of leaving straight radial spokes.
const RIDGE_WARP_FREQ = 0.041;
const RIDGE_WARP_AMPLITUDE = 6.4;
// The rim is tucked this far under the smoothed ground so the grass/sand mesh,
// not a coplanar sheet, hides the outer edge of the mountain.
const SKIRT_TUCK = 0.14;

const SLOPE_DETAIL_AMPLITUDE = 0.085;

interface LogicalPeak {
  readonly x: number;
  readonly z: number;
  readonly count: number;
  readonly weight: number;
}

interface CliffComponent {
  readonly id: number;
  readonly area: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly scaled: boolean;
  readonly peaks: LogicalPeak[];
  visualArea: number;
}

interface VisualPeak {
  readonly x: number;
  readonly z: number;
  readonly amplitude: number;
  readonly radius: number;
  readonly fluteK: number;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  if (edge1 <= edge0) return value >= edge1 ? 1 : 0;
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function chamferDistance(
  dist: Float32Array,
  cols: number,
  rows: number,
  axial: number,
  diagonal: number
): void {
  for (let z = 0; z < rows; z++) {
    const row = z * cols;
    const prev = row - cols;
    for (let x = 0; x < cols; x++) {
      const i = row + x;
      let v = dist[i];
      if (x > 0) {
        const cand = dist[i - 1] + axial;
        if (cand < v) v = cand;
      }
      if (z > 0) {
        let cand = dist[prev + x] + axial;
        if (cand < v) v = cand;
        if (x > 0) {
          cand = dist[prev + x - 1] + diagonal;
          if (cand < v) v = cand;
        }
        if (x < cols - 1) {
          cand = dist[prev + x + 1] + diagonal;
          if (cand < v) v = cand;
        }
      }
      dist[i] = v;
    }
  }
  for (let z = rows - 1; z >= 0; z--) {
    const row = z * cols;
    const next = row + cols;
    for (let x = cols - 1; x >= 0; x--) {
      const i = row + x;
      let v = dist[i];
      if (x < cols - 1) {
        const cand = dist[i + 1] + axial;
        if (cand < v) v = cand;
      }
      if (z < rows - 1) {
        let cand = dist[next + x] + axial;
        if (cand < v) v = cand;
        if (x > 0) {
          cand = dist[next + x - 1] + diagonal;
          if (cand < v) v = cand;
        }
        if (x < cols - 1) {
          cand = dist[next + x + 1] + diagonal;
          if (cand < v) v = cand;
        }
      }
      dist[i] = v;
    }
  }
}

export interface MountainSample {
  height: number;
  normalY: number;
}

/**
 * Smooth normal at a full-resolution field node, accumulated from every incident
 * full-resolution triangle of active cells (same diagonal split as the mesh and
 * sampleSurface). Coarse LOD vertices reuse it so their shading matches LOD 4.
 */
export function writeFieldNormal(
  field: MountainHeightField,
  ix: number,
  iz: number,
  out: Float32Array,
  offset: number
): void {
  const S = MOUNTAIN_SAMPLES_PER_CELL;
  const cols = field.cols;
  const heights = field.heights;
  const cellsX = field.cellsX;
  const cellsZ = field.cellsZ;
  const active = field.cellActive;
  let nx = 0;
  let ny = 0;
  let nz = 0;
  const cxFloor = Math.floor(ix / S);
  const czFloor = Math.floor(iz / S);
  const cx0 = Math.max(0, ix % S === 0 ? cxFloor - 1 : cxFloor);
  const cx1 = Math.min(cellsX - 1, cxFloor);
  const cz0 = Math.max(0, iz % S === 0 ? czFloor - 1 : czFloor);
  const cz1 = Math.min(cellsZ - 1, czFloor);
  for (let lcz = cz0; lcz <= cz1; lcz++) {
    const lz = iz - lcz * S;
    const qz0 = lz > 0 ? lz - 1 : 0;
    const qz1 = lz < S ? lz : S - 1;
    for (let lcx = cx0; lcx <= cx1; lcx++) {
      if (active[lcz * cellsX + lcx] === 0) continue;
      const lx = ix - lcx * S;
      const qx0 = lx > 0 ? lx - 1 : 0;
      const qx1 = lx < S ? lx : S - 1;
      for (let qz = qz0; qz <= qz1; qz++) {
        const az = lcz * S + qz;
        const rowA = az * cols;
        const rowD = rowA + cols;
        const onTop = iz === az;
        for (let qx = qx0; qx <= qx1; qx++) {
          const ax = lcx * S + qx;
          const dx = ax + 1;
          const yA = heights[rowA + ax];
          const yB = heights[rowA + dx];
          const yC = heights[rowD + dx];
          const yD = heights[rowD + ax];
          // Face normals of triangles T1=(A,C,B) and T2=(A,D,C), divided by MOUNTAIN_STEP.
          const t1x = yA - yB;
          const t1y = MOUNTAIN_STEP;
          const t1z = yB - yC;
          const t2x = yD - yC;
          const t2y = MOUNTAIN_STEP;
          const t2z = yA - yD;
          const onLeft = ix === ax;
          if (onTop) {
            if (onLeft) {
              nx += t1x + t2x;
              ny += t1y + t2y;
              nz += t1z + t2z;
            } else {
              nx += t1x;
              ny += t1y;
              nz += t1z;
            }
          } else if (onLeft) {
            nx += t2x;
            ny += t2y;
            nz += t2z;
          } else {
            nx += t1x + t2x;
            ny += t1y + t2y;
            nz += t1z + t2z;
          }
        }
      }
    }
  }
  const len = Math.hypot(nx, ny, nz);
  if (len > 1e-12) {
    out[offset] = nx / len;
    out[offset + 1] = ny / len;
    out[offset + 2] = nz / len;
  } else {
    out[offset] = 0;
    out[offset + 1] = 1;
    out[offset + 2] = 0;
  }
}

/**
 * Visual rock field at 0.25-cell resolution. Logical CliffRock clusters are
 * blown up x3 away from the central canyon and x3 vertically, then shaped into
 * broad massifs with domain-warped radial folds and ridge creases.
 */
export class MountainHeightField {
  private constructor(
    public readonly minCellX: number,
    public readonly minCellZ: number,
    public readonly cellsX: number,
    public readonly cellsZ: number,
    public readonly originX: number,
    public readonly originZ: number,
    public readonly cols: number,
    public readonly rows: number,
    public readonly heights: Float32Array,
    public readonly cliffRatio: Float32Array,
    public readonly oreRatio: Float32Array,
    public readonly used: Uint8Array,
    public readonly cellActive: Uint8Array,
    /** 0 = meadow/grass floor, 1 = sand floor, interpolated from the nearest open ground. */
    public readonly groundSand: Float32Array,
    /** How much of the node sits over logical SlopeRock/CliffRock rather than open soil. */
    public readonly rockBase: Float32Array,
    public maxHeight: number,
    private readonly coarseX0: number,
    private readonly coarseZ0: number,
    private readonly cw: number,
    private readonly ch: number,
    private readonly origType: Uint8Array,
    private readonly cellBase: Float32Array,
    private readonly ownKind: Float32Array,
    private readonly groundRef: Float32Array,
    private readonly groundKind: Float32Array,
    private readonly groundSource: Int32Array,
    private readonly pass1Base: Float32Array,
    private readonly relaxedBase: Float32Array,
    private readonly baseIX: Int32Array,
    private readonly baseTX: Float32Array,
    private readonly baseJZ: Int32Array,
    private readonly baseTZ: Float32Array,
    private readonly relief: Float32Array,
    private readonly edge: Float32Array
  ) {
    const coarseCount = cw * ch;
    const counts = new Int32Array(coarseCount);
    for (let i = 0; i < coarseCount; i++) {
      if (origType[i] === 0) continue;
      const source = groundSource[i];
      if (source >= 0) counts[source]++;
    }
    this.sourceOffsets = new Int32Array(coarseCount + 1);
    for (let i = 0; i < coarseCount; i++) {
      this.sourceOffsets[i + 1] = this.sourceOffsets[i] + counts[i];
    }
    this.sourceMembers = new Int32Array(this.sourceOffsets[coarseCount]);
    const cursor = this.sourceOffsets.slice(0, coarseCount);
    for (let i = 0; i < coarseCount; i++) {
      if (origType[i] === 0) continue;
      const source = groundSource[i];
      if (source >= 0) this.sourceMembers[cursor[source]++] = i;
    }
  }

  private readonly sourceOffsets: Int32Array;
  private readonly sourceMembers: Int32Array;

  public static build(
    grid: VoxelGrid,
    topType: Uint8Array,
    topY: Int16Array,
    groundTopY: Int16Array,
    groundSandCells: Float32Array
  ): MountainHeightField | null {
    const W = grid.width;
    const D = grid.depth;
    const H = grid.height;
    const total = W * D;

    const centerX = W * 0.5 - 0.5;

    // Label the original CliffRock clusters and choose how far each one expands.
    const compLabel = new Int16Array(total);
    const comps: CliffComponent[] = [
      {
        id: 0, area: 0, minX: 0, maxX: 0, minZ: 0, maxZ: 0,
        anchorX: 0, anchorZ: 0, scaled: false, peaks: [], visualArea: 0
      }
    ];
    const queue = new Int32Array(total);
    const peakQueue = new Int32Array(total);
    const seenPeak = new Uint8Array(total);
    let nextId = 0;
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const start = z * W + x;
        if (topType[start] !== 2 || compLabel[start] !== 0) continue;
        const id = ++nextId;
        let head = 0;
        let tail = 0;
        queue[tail++] = start;
        compLabel[start] = id;
        let area = 0;
        let minX = x;
        let maxX = x;
        let minZ = z;
        let maxZ = z;
        let sumX = 0;
        let maxTop = -1;
        while (head < tail) {
          const cur = queue[head++];
          const cx = cur % W;
          const cz = (cur / W) | 0;
          area++;
          sumX += cx;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cz < minZ) minZ = cz;
          if (cz > maxZ) maxZ = cz;
          if (topY[cur] > maxTop) maxTop = topY[cur];
          for (let d = 0; d < 4; d++) {
            const nx = cx + (d === 0 ? 1 : d === 1 ? -1 : 0);
            const nz = cz + (d === 2 ? 1 : d === 3 ? -1 : 0);
            if (nx < 0 || nz < 0 || nx >= W || nz >= D) continue;
            const ni = nz * W + nx;
            if (topType[ni] !== 2 || compLabel[ni] !== 0) continue;
            compLabel[ni] = id;
            queue[tail++] = ni;
          }
        }

        // The highest logical cells form the peak clusters that will become the
        // main summit and secondary shoulders of the enlarged massif.
        const rawPeaks: { x: number; z: number; count: number }[] = [];
        for (let i = 0; i < area; i++) {
          const cell = queue[i];
          if (topY[cell] !== maxTop || seenPeak[cell] !== 0) continue;
          let pkHead = 0;
          let pkTail = 0;
          peakQueue[pkTail++] = cell;
          seenPeak[cell] = 1;
          let count = 0;
          let px = 0;
          let pz = 0;
          while (pkHead < pkTail) {
            const cur = peakQueue[pkHead++];
            const cx = cur % W;
            const cz = (cur / W) | 0;
            count++;
            px += cx;
            pz += cz;
            for (let dz = -1; dz <= 1; dz++) {
              for (let dx = -1; dx <= 1; dx++) {
                if (dx === 0 && dz === 0) continue;
                const nx = cx + dx;
                const nz = cz + dz;
                if (nx < 0 || nz < 0 || nx >= W || nz >= D) continue;
                const ni = nz * W + nx;
                if (
                  topType[ni] !== 2 || compLabel[ni] !== id ||
                  topY[ni] !== maxTop || seenPeak[ni] !== 0
                ) continue;
                seenPeak[ni] = 1;
                peakQueue[pkTail++] = ni;
              }
            }
          }
          rawPeaks.push({ x: px / count, z: pz / count, count });
        }
        for (let i = 0; i < area; i++) {
          const cell = queue[i];
          if (topY[cell] === maxTop) seenPeak[cell] = 0;
        }
        rawPeaks.sort((a, b) => b.count - a.count || a.x - b.x || a.z - b.z);
        const maxCount = rawPeaks.length > 0 ? rawPeaks[0].count : 1;

        const centroidX = sumX / area;
        const expandLeft = centroidX <= centerX;
        comps.push({
          id,
          area,
          minX,
          maxX,
          minZ,
          maxZ,
          anchorX: expandLeft ? maxX + 0.5 : minX - 0.5,
          anchorZ: (minZ + maxZ) * 0.5,
          scaled: area >= MIN_SCALED_COMPONENT_CELLS,
          peaks: rawPeaks.map((peak) => ({
            x: peak.x,
            z: peak.z,
            count: peak.count,
            weight: PEAK_WEIGHT_MIN + (1 - PEAK_WEIGHT_MIN) * (peak.count / maxCount)
          })),
          visualArea: 0
        });
      }
    }

    // Remap the large CliffRock clusters three times outward from the central
    // canyon. This restores the broad, dramatic massifs while the margin below
    // keeps the rim tucked under the surrounding ground.
    const visualCliff = new Uint8Array(total);
    for (let ci = 1; ci < comps.length; ci++) {
      const comp = comps[ci];
      if (!comp.scaled) continue;
      const invScale = 1 / ROCK_VISUAL_SCALE;
      for (let z = 0; z < D; z++) {
        const oz = comp.anchorZ + (z - comp.anchorZ) * invScale;
        const iz = Math.floor(oz + 0.5);
        if (iz < 0 || iz >= D) continue;
        for (let x = 0; x < W; x++) {
          const ox = comp.anchorX + (x - comp.anchorX) * invScale;
          const ix = Math.floor(ox + 0.5);
          if (ix < 0 || ix >= W) continue;
          const flat = z * W + x;
          if (compLabel[iz * W + ix] !== comp.id || visualCliff[flat] !== 0) continue;
          visualCliff[flat] = comp.id;
          comp.visualArea++;
        }
      }
    }

    const renderMask = new Uint8Array(total);
    const renderComp = new Uint8Array(total);
    const seededMask = new Uint8Array(total);
    for (let i = 0; i < total; i++) {
      if (visualCliff[i] !== 0) {
        seededMask[i] = 1;
        renderMask[i] = 1;
        renderComp[i] = visualCliff[i];
      } else if (topType[i] !== 0) {
        seededMask[i] = 1;
        renderMask[i] = 1;
      }
    }
    const apron = Math.max(0, MOUNTAIN_APRON_CELLS);
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const flat = z * W + x;
        if (seededMask[flat] === 0) continue;
        const compId = renderComp[flat];
        for (let dz = -apron; dz <= apron; dz++) {
          const nz = z + dz;
          if (nz < 0 || nz >= D) continue;
          for (let dx = -apron; dx <= apron; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= W) continue;
            const nf = nz * W + nx;
            renderMask[nf] = 1;
            if (compId !== 0 && renderComp[nf] === 0) renderComp[nf] = compId;
          }
        }
      }
    }

    // Fill enclosed inactive pockets inside the rendered footprint: otherwise the
    // mountain mesh gets an internal hole ringed by skirt walls.
    const exterior = new Uint8Array(total);
    const floodQueue = new Int32Array(total);
    let floodHead = 0;
    let floodTail = 0;
    const seedExterior = (x: number, z: number): void => {
      const idx = z * W + x;
      if (renderMask[idx] !== 0 || exterior[idx] !== 0) return;
      exterior[idx] = 1;
      floodQueue[floodTail++] = idx;
    };
    for (let x = 0; x < W; x++) {
      seedExterior(x, 0);
      seedExterior(x, D - 1);
    }
    for (let z = 0; z < D; z++) {
      seedExterior(0, z);
      seedExterior(W - 1, z);
    }
    while (floodHead < floodTail) {
      const cur = floodQueue[floodHead++];
      const cx = cur % W;
      const cz = (cur / W) | 0;
      if (cx > 0) seedExterior(cx - 1, cz);
      if (cx < W - 1) seedExterior(cx + 1, cz);
      if (cz > 0) seedExterior(cx, cz - 1);
      if (cz < D - 1) seedExterior(cx, cz + 1);
    }
    for (let i = 0; i < total; i++) {
      if (renderMask[i] === 0 && exterior[i] === 0) renderMask[i] = 1;
    }

    let minX = W;
    let maxX = -1;
    let minZ = D;
    let maxZ = -1;
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        if (renderMask[z * W + x] === 0) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
    }
    if (maxX < minX) return null;

    const cellsX = maxX - minX + 1;
    const cellsZ = maxZ - minZ + 1;
    const coarseX0 = minX - 1;
    const coarseZ0 = minZ - 1;
    const cw = cellsX + 2;
    const ch = cellsZ + 2;
    const coarseCount = cw * ch;
    const NO_GROUND = 1e9;

    const origType = new Uint8Array(coarseCount);
    const cellRock = new Uint8Array(coarseCount);
    const cellComp = new Uint8Array(coarseCount);
    const cellBase = new Float32Array(coarseCount);
    const ownKind = new Float32Array(coarseCount);
    const groundRef = new Float32Array(coarseCount).fill(NO_GROUND);
    const groundKindRef = new Float32Array(coarseCount).fill(NO_GROUND);
    const groundSource = new Int32Array(coarseCount).fill(-1);
    const oreCell = new Uint8Array(coarseCount);

    for (let lz = 0; lz < ch; lz++) {
      const gz = coarseZ0 + lz;
      for (let lx = 0; lx < cw; lx++) {
        const gx = coarseX0 + lx;
        const local = lz * cw + lx;
        if (gx < 0 || gx >= W || gz < 0 || gz >= D) {
          groundRef[local] = -0.5;
          groundKindRef[local] = 0;
          groundSource[local] = local;
          cellBase[local] = -0.5;
          continue;
        }
        const flat = gz * W + gx;
        const type = topType[flat];
        origType[local] = type;
        cellRock[local] = renderMask[flat];
        cellComp[local] = renderComp[flat];
        if (type !== 0) {
          const top = topY[flat];
          cellBase[local] = top + 0.5;
          if (top + 1 < H) {
            const prop = grid.propType[grid.getIndex(gx, top + 1, gz)] as PropType;
            if (prop === PropType.OreVein) oreCell[local] = 1;
          }
        } else {
          const ground = groundTopY[flat] >= 0 ? groundTopY[flat] + 0.5 : -0.5;
          groundRef[local] = ground;
          groundKindRef[local] = groundSandCells[flat];
          groundSource[local] = local;
          ownKind[local] = groundSandCells[flat];
          cellBase[local] = ground;
        }
      }
    }

    // Extend the surrounding ground height into the mountain cells so that
    // points at the perimeter know what height they need to blend down to.
    const groundQueue = new Int32Array(coarseCount);
    let head = 0;
    let tail = 0;
    for (let i = 0; i < coarseCount; i++) {
      if (groundRef[i] !== NO_GROUND) groundQueue[tail++] = i;
    }
    while (head < tail) {
      const cur = groundQueue[head++];
      const value = groundRef[cur];
      const kind = groundKindRef[cur];
      const cx = cur % cw;
      const cz = (cur / cw) | 0;
      if (cx > 0) {
        const n = cur - 1;
        if (groundRef[n] === NO_GROUND) {
          groundRef[n] = value;
          groundKindRef[n] = kind;
          groundSource[n] = groundSource[cur];
          groundQueue[tail++] = n;
        }
      }
      if (cx < cw - 1) {
        const n = cur + 1;
        if (groundRef[n] === NO_GROUND) {
          groundRef[n] = value;
          groundKindRef[n] = kind;
          groundSource[n] = groundSource[cur];
          groundQueue[tail++] = n;
        }
      }
      if (cz > 0) {
        const n = cur - cw;
        if (groundRef[n] === NO_GROUND) {
          groundRef[n] = value;
          groundKindRef[n] = kind;
          groundSource[n] = groundSource[cur];
          groundQueue[tail++] = n;
        }
      }
      if (cz < ch - 1) {
        const n = cur + cw;
        if (groundRef[n] === NO_GROUND) {
          groundRef[n] = value;
          groundKindRef[n] = kind;
          groundSource[n] = groundSource[cur];
          groundQueue[tail++] = n;
        }
      }
    }
    for (let i = 0; i < coarseCount; i++) {
      if (groundRef[i] === NO_GROUND) groundRef[i] = 0.5;
      if (groundKindRef[i] === NO_GROUND) groundKindRef[i] = 0;
    }

    let relaxedBase = cellBase;
    let pass1Base = cellBase;
    for (let pass = 0; pass < BASE_RELAX_PASSES; pass++) {
      const next = new Float32Array(relaxedBase);
      for (let lz = 1; lz < ch - 1; lz++) {
        for (let lx = 1; lx < cw - 1; lx++) {
          const i = lz * cw + lx;
          if (origType[i] === 0) continue;
          let sum = 0;
          let weight = 0;
          for (let dz = -1; dz <= 1; dz++) {
            for (let dx = -1; dx <= 1; dx++) {
              const w = (dx === 0 ? 2 : 1) * (dz === 0 ? 2 : 1);
              sum += relaxedBase[i + dz * cw + dx] * w;
              weight += w;
            }
          }
          next[i] = relaxedBase[i] + (sum / weight - relaxedBase[i]) * 0.7;
        }
      }
      relaxedBase = next;
      if (pass === 0) pass1Base = next;
    }

    const S = MOUNTAIN_SAMPLES_PER_CELL;
    const cols = cellsX * S + 1;
    const rows = cellsZ * S + 1;
    const originX = minX - 0.5;
    const originZ = minZ - 0.5;
    const nodeCount = cols * rows;
    const INF = 1e6;

    const touchLoX = new Int32Array(cols);
    const touchHiX = new Int32Array(cols);
    const baseIX = new Int32Array(cols);
    const baseTX = new Float32Array(cols);
    for (let ix = 0; ix < cols; ix++) {
      const wx = originX + ix * MOUNTAIN_STEP;
      const lo = Math.ceil(wx - 0.5 - 1e-7);
      const hi = Math.floor(wx + 0.5 + 1e-7);
      touchLoX[ix] = Math.max(0, lo - coarseX0);
      touchHiX[ix] = Math.min(cw - 1, hi - coarseX0);
      const fx = wx - coarseX0;
      let i0 = Math.floor(fx);
      if (i0 < 0) i0 = 0;
      if (i0 > cw - 2) i0 = cw - 2;
      baseIX[ix] = i0;
      baseTX[ix] = smoothstep(0, 1, fx - i0);
    }
    const touchLoZ = new Int32Array(rows);
    const touchHiZ = new Int32Array(rows);
    const baseJZ = new Int32Array(rows);
    const baseTZ = new Float32Array(rows);
    for (let iz = 0; iz < rows; iz++) {
      const wz = originZ + iz * MOUNTAIN_STEP;
      const lo = Math.ceil(wz - 0.5 - 1e-7);
      const hi = Math.floor(wz + 0.5 + 1e-7);
      touchLoZ[iz] = Math.max(0, lo - coarseZ0);
      touchHiZ[iz] = Math.min(ch - 1, hi - coarseZ0);
      const fz = wz - coarseZ0;
      let j0 = Math.floor(fz);
      if (j0 < 0) j0 = 0;
      if (j0 > ch - 2) j0 = ch - 2;
      baseJZ[iz] = j0;
      baseTZ[iz] = smoothstep(0, 1, fz - j0);
    }

    const rockDist = new Float32Array(nodeCount);
    const cliffDist = new Float32Array(nodeCount);
    const cliffRatio = new Float32Array(nodeCount);
    const oreRatio = new Float32Array(nodeCount);
    const used = new Uint8Array(nodeCount);

    for (let iz = 0; iz < rows; iz++) {
      const z0 = touchLoZ[iz];
      const z1 = touchHiZ[iz];
      for (let ix = 0; ix < cols; ix++) {
        const x0 = touchLoX[ix];
        const x1 = touchHiX[ix];
        let total = 0;
        let rock = 0;
        let cliff = 0;
        let ore = 0;
        for (let cz = z0; cz <= z1; cz++) {
          const row = cz * cw;
          for (let cx = x0; cx <= x1; cx++) {
            total++;
            const local = row + cx;
            if (cellRock[local] === 0) continue;
            rock++;
            const cc = cellComp[local];
            if (cc !== 0) {
              cliff++;
            } else if (oreCell[local] === 1) {
              ore++;
            }
          }
        }
        if (rock === 0) continue;
        const idx = iz * cols + ix;
        used[idx] = 1;
        cliffRatio[idx] = cliff / rock;
        oreRatio[idx] = cliff === 0 ? ore / rock : 0;
        rockDist[idx] = rock === total ? INF : 0;
        cliffDist[idx] = cliff === total ? INF : 0;
      }
    }

    const diagonal = MOUNTAIN_STEP * Math.SQRT2;
    chamferDistance(rockDist, cols, rows, MOUNTAIN_STEP, diagonal);
    chamferDistance(cliffDist, cols, rows, MOUNTAIN_STEP, diagonal);

    const compHeight = new Float32Array(comps.length);
    const compPeaks: VisualPeak[][] = comps.map(() => []);
    let maxVisualArea = 0;
    for (let ci = 1; ci < comps.length; ci++) {
      if (comps[ci].scaled && comps[ci].visualArea > maxVisualArea) {
        maxVisualArea = comps[ci].visualArea;
      }
    }
    for (let ci = 1; ci < comps.length; ci++) {
      const comp = comps[ci];
      if (!comp.scaled || maxVisualArea === 0) continue;
      const areaRatio = comp.visualArea / maxVisualArea;
      const sizeFactor = HEIGHT_SIZE_MIN + (1 - HEIGHT_SIZE_MIN) * areaRatio;
      const height = CLIFF_DOME_HEIGHT * sizeFactor;
      compHeight[ci] = height;
      const compRadius = Math.sqrt(comp.visualArea / Math.PI);
      const baseFluteK = Math.max(4, Math.min(10, Math.round(compRadius / 11)));
      for (let pi = 0; pi < comp.peaks.length; pi++) {
        const peak = comp.peaks[pi];
        compPeaks[ci].push({
          x: comp.anchorX + (peak.x - comp.anchorX) * ROCK_VISUAL_SCALE,
          z: comp.anchorZ + (peak.z - comp.anchorZ) * ROCK_VISUAL_SCALE,
          amplitude: height * peak.weight,
          radius: compRadius * PEAK_RADIUS_FACTOR * (0.84 + 0.16 * peak.weight),
          fluteK: Math.max(4, Math.min(10, Math.round(baseFluteK * Math.sqrt(peak.weight))))
        });
      }
    }

    // Blend overlapping visual cliff components over a coarse-cell neighbourhood so
    // the line where one component takes over from another is continuous.
    const scaledComps: number[] = [];
    for (let ci = 1; ci < comps.length; ci++) {
      if (comps[ci].scaled && compHeight[ci] > 0) scaledComps.push(ci);
    }
    const weightGrids: Float32Array[] = [];
    if (scaledComps.length > 0) {
      const coarseCountTotal = cw * ch;
      const radius = COMPONENT_BLEND_RADIUS_CELLS;
      const kernelSize = radius * 2 + 1;
      const temp = new Float32Array(coarseCountTotal);
      for (let si = 0; si < scaledComps.length; si++) {
        const compId = scaledComps[si];
        const grid = new Float32Array(coarseCountTotal);
        for (let i = 0; i < coarseCountTotal; i++) {
          if (cellComp[i] === compId) grid[i] = 1;
        }
        for (let pass = 0; pass < COMPONENT_BLEND_PASSES; pass++) {
          for (let lz = 0; lz < ch; lz++) {
            const row = lz * cw;
            for (let lx = 0; lx < cw; lx++) {
              let sum = 0;
              for (let k = -radius; k <= radius; k++) {
                const sx = lx + k;
                if (sx >= 0 && sx < cw) sum += grid[row + sx];
              }
              temp[row + lx] = sum / kernelSize;
            }
          }
          for (let lz = 0; lz < ch; lz++) {
            const row = lz * cw;
            for (let lx = 0; lx < cw; lx++) {
              let sum = 0;
              for (let k = -radius; k <= radius; k++) {
                const sz = lz + k;
                if (sz >= 0 && sz < ch) sum += temp[sz * cw + lx];
              }
              grid[row + lx] = sum / kernelSize;
            }
          }
        }
        weightGrids.push(grid);
      }
      for (let i = 0; i < coarseCountTotal; i++) {
        let sum = 0;
        for (let si = 0; si < weightGrids.length; si++) sum += weightGrids[si][i];
        if (sum > 1e-6) {
          for (let si = 0; si < weightGrids.length; si++) {
            weightGrids[si][i] /= sum;
          }
        }
      }
    }

    const heights = new Float32Array(nodeCount);
    const groundSand = new Float32Array(nodeCount);
    const rockBase = new Float32Array(nodeCount);
    const relief = new Float32Array(nodeCount);
    const edgeArr = new Float32Array(nodeCount);
    const ridgeNoise = new SimplexNoise2D(MOUNTAIN_SEED + 301);
    const nodeCompWeights = new Float32Array(scaledComps.length);

    const computeCompRelief = (
      comp: number,
      wx: number,
      wz: number,
      edgeMask: number,
      detailMask: number,
      warpX: number,
      warpZ: number,
      factor: number
    ): number => {
      const peaks = compPeaks[comp];
      let peakRelief = 0;
      let fluteAccum = 0;
      let fluteWeight = 0;
      for (let pi = 0; pi < peaks.length; pi++) {
        const pk = peaks[pi];
        const dx = wx - pk.x;
        const dz = wz - pk.z;
        const q = Math.sqrt(dx * dx + dz * dz) / pk.radius;
        if (q >= 1) continue;
        const profile = 1 - smoothstep(0, 1, q);
        const peakHeight = pk.amplitude * profile;
        if (peakHeight > peakRelief) peakRelief = peakHeight;
        if (detailMask > 0) {
          const band = smoothstep(0.05, 0.16, q) * (1 - smoothstep(0.82, 0.98, q)) * detailMask;
          if (band > 0) {
            // The polar angle uses warped coordinates so folds snake downhill.
            const angle = Math.atan2(dz + warpZ * 0.7, dx + warpX * 0.7);
            const warp =
              (valueNoise2D(wx * FLUTE_WARP_FREQ + 11.3, wz * FLUTE_WARP_FREQ - 4.7, MOUNTAIN_SEED + 81) - 0.5) * 1.4;
            const warp2 =
              (valueNoise2D(wx * 0.016 - 7.1, wz * 0.016 + 3.9, MOUNTAIN_SEED + 82) - 0.5) * 1.2;
            const k = pk.fluteK;
            const k2 = Math.max(2, Math.round(k * 0.5));
            const grooves = Math.pow(1 - Math.abs(Math.sin((angle + warp) * k + warp2)), 1.3);
            const broad = Math.pow(1 - Math.abs(Math.sin(angle * k2 - warp2 * 1.7)), 1.12);
            const weight = peakHeight * band;
            fluteAccum +=
              ((grooves - 0.56) * FLUTE_AMPLITUDE + (broad - 0.58) * FLUTE_BROAD_AMPLITUDE) * weight;
            fluteWeight += weight;
          }
        }
      }
      let compRelief = peakRelief;
      if (detailMask > 0) {
        const ridge = ridgedMultifractal(
          ridgeNoise,
          wx + warpX,
          wz + warpZ,
          RIDGE_OCTAVES,
          RIDGE_BASE_FREQUENCY,
          RIDGE_LACUNARITY,
          RIDGE_GAIN
        );
        compRelief += ridge * RIDGE_AMPLITUDE * detailMask * factor;
        if (fluteWeight > 0) {
          const depthMod =
            0.55 + 0.45 * valueNoise2D(wx * FLUTE_DEPTH_FREQ + 5.2, wz * FLUTE_DEPTH_FREQ - 9.4, MOUNTAIN_SEED + 83);
          compRelief += (fluteAccum / fluteWeight) * depthMod * factor;
        }
      }
      return compRelief * edgeMask;
    };
    let maxHeight = -Infinity;
    for (let iz = 0; iz < rows; iz++) {
      const wz = originZ + iz * MOUNTAIN_STEP;
      const j0 = baseJZ[iz];
      const j1 = j0 + 1;
      const tz = baseTZ[iz];
      const row00 = j0 * cw;
      const row01 = j1 * cw;
      for (let ix = 0; ix < cols; ix++) {
        const wx = originX + ix * MOUNTAIN_STEP;
        const i0 = baseIX[ix];
        const i1 = i0 + 1;
        const tx = baseTX[ix];
        const w00 = (1 - tx) * (1 - tz);
        const w10 = tx * (1 - tz);
        const w01 = (1 - tx) * tz;
        const w11 = tx * tz;
        const c00 = row00 + i0;
        const c10 = row00 + i1;
        const c01 = row01 + i0;
        const c11 = row01 + i1;

        const base =
          relaxedBase[c00] * w00 +
          relaxedBase[c10] * w10 +
          relaxedBase[c01] * w01 +
          relaxedBase[c11] * w11;

        let groundSum = 0;
        let groundWeight = 0;
        if (origType[c00] === 0) {
          groundSum += groundRef[c00] * w00;
          groundWeight += w00;
        }
        if (origType[c10] === 0) {
          groundSum += groundRef[c10] * w10;
          groundWeight += w10;
        }
        if (origType[c01] === 0) {
          groundSum += groundRef[c01] * w01;
          groundWeight += w01;
        }
        if (origType[c11] === 0) {
          groundSum += groundRef[c11] * w11;
          groundWeight += w11;
        }
        const ground =
          groundWeight > 1e-6
            ? groundSum / groundWeight
            : groundRef[c00] * w00 +
              groundRef[c10] * w10 +
              groundRef[c01] * w01 +
              groundRef[c11] * w11;
        const sandMix = clamp01(
          groundKindRef[c00] * w00 +
          groundKindRef[c10] * w10 +
          groundKindRef[c01] * w01 +
          groundKindRef[c11] * w11
        );

        const idx = iz * cols + ix;
        groundSand[idx] = sandMix;
        let rockWeight = 0;
        if (origType[c00] !== 0) rockWeight += w00;
        if (origType[c10] !== 0) rockWeight += w10;
        if (origType[c01] !== 0) rockWeight += w01;
        if (origType[c11] !== 0) rockWeight += w11;
        rockBase[idx] = rockWeight;
        let mountain = base;
        let componentRelief = 0;
        let hasComponent = false;
        if (weightGrids.length > 0) {
          let weightSum = 0;
          for (let si = 0; si < weightGrids.length; si++) {
            const grid = weightGrids[si];
            const w = grid[c00] * w00 + grid[c10] * w10 + grid[c01] * w01 + grid[c11] * w11;
            nodeCompWeights[si] = w;
            weightSum += w;
          }
          if (weightSum > 1e-5) {
            hasComponent = true;
            const dCliff = cliffDist[idx];
            const edgeMask = smoothstep(0, FOOTPRINT_EDGE_FADE, dCliff);
            const detailMask = smoothstep(0, CLIFF_DETAIL_MASK_RADIUS, dCliff);
            if (edgeMask > 0) {
              let warpX = 0;
              let warpZ = 0;
              if (detailMask > 0) {
                warpX =
                  (valueNoise2D(wx * RIDGE_WARP_FREQ + 13.7, wz * RIDGE_WARP_FREQ - 6.2, MOUNTAIN_SEED + 91) - 0.5) *
                  RIDGE_WARP_AMPLITUDE;
                warpZ =
                  (valueNoise2D(wx * RIDGE_WARP_FREQ - 8.4, wz * RIDGE_WARP_FREQ + 12.6, MOUNTAIN_SEED + 92) - 0.5) *
                  RIDGE_WARP_AMPLITUDE;
              }
              for (let si = 0; si < weightGrids.length; si++) {
                const w = nodeCompWeights[si];
                if (w <= 1e-4) continue;
                const comp = scaledComps[si];
                const factor = compHeight[comp] / CLIFF_DOME_HEIGHT;
                const compRelief = computeCompRelief(
                  comp, wx, wz, edgeMask, detailMask, warpX, warpZ, factor
                );
                if (compRelief > 0) {
                  componentRelief += (w / weightSum) * compRelief;
                }
              }
            }
          }
        }
        if (hasComponent) {
          if (componentRelief > 0) mountain += componentRelief;
        } else if (used[idx] === 1) {
          const slopeMask = (1 - cliffRatio[idx]) * smoothstep(0, 0.5, rockDist[idx]);
          if (slopeMask > 0) {
            const detail =
              (valueNoise2D(wx * 0.13, wz * 0.13, MOUNTAIN_SEED + 51) - 0.5) * 0.65 +
              (valueNoise2D(wx * 0.31 + 3.1, wz * 0.31 - 1.7, MOUNTAIN_SEED + 52) - 0.5) * 0.35;
            mountain += detail * 2 * SLOPE_DETAIL_AMPLITUDE * slopeMask;
          }
        }

        relief[idx] = mountain - base;
        if (mountain > MAX_MOUNTAIN_Y) {
          mountain = MAX_MOUNTAIN_Y + (mountain - MAX_MOUNTAIN_Y) * HEIGHT_SOFT_CEILING;
        }
        const edge = smoothstep(0, EDGE_BLEND_WIDTH, rockDist[idx]);
        edgeArr[idx] = edge;
        const h = ground + (mountain - ground) * edge - (1 - edge) * SKIRT_TUCK;
        heights[idx] = h;
        if (used[idx] === 1 && h > maxHeight) maxHeight = h;
      }
    }
    if (!Number.isFinite(maxHeight)) maxHeight = 0;

    // Crop the coarse margin off the rendering mask: buildTerrainIndices indexes
    // it with the cellsX stride, not the padded coarse-field stride.
    const cellActive = new Uint8Array(cellsX * cellsZ);
    for (let lz = 0; lz < cellsZ; lz++) {
      for (let lx = 0; lx < cellsX; lx++) {
        cellActive[lz * cellsX + lx] = cellRock[(lz + 1) * cw + lx + 1];
      }
    }

    return new MountainHeightField(
      minX,
      minZ,
      cellsX,
      cellsZ,
      originX,
      originZ,
      cols,
      rows,
      heights,
      cliffRatio,
      oreRatio,
      used,
      cellActive,
      groundSand,
      rockBase,
      maxHeight,
      coarseX0,
      coarseZ0,
      cw,
      ch,
      origType,
      cellBase,
      ownKind,
      groundRef,
      groundKindRef,
      groundSource,
      pass1Base,
      relaxedBase,
      baseIX,
      baseTX,
      baseJZ,
      baseTZ,
      relief,
      edgeArr
    );
  }

  /**
   * Recomputes the ground-dependent part of the field after block changes that
   * did not alter the rock layout. Returns the logical cell rectangle whose
   * nodes changed, or null when nothing in the mountain footprint moved.
   */
  public updateGround(
    grid: VoxelGrid,
    changedColumns: readonly { x: number; z: number }[],
    topType: Uint8Array,
    topY: Int16Array,
    groundTopY: Int16Array,
    groundSandCells: Float32Array
  ): {
    minCellX: number; maxCellX: number; minCellZ: number; maxCellZ: number;
    nodeMinIx: number; nodeMaxIx: number; nodeMinIz: number; nodeMaxIz: number;
  } | null {
    const W = grid.width;
    let touched = false;
    const baseChanged: number[] = [];
    const changedSources: number[] = [];
    const seenCoarse = new Set<number>();
    const changedCoarse: number[] = [];
    const addChangedCoarse = (idx: number): void => {
      if (seenCoarse.has(idx)) return;
      seenCoarse.add(idx);
      changedCoarse.push(idx);
    };
    for (let k = 0; k < changedColumns.length; k++) {
      const c = changedColumns[k];
      const lx = c.x - this.coarseX0;
      const lz = c.z - this.coarseZ0;
      if (lx < 0 || lz < 0 || lx >= this.cw || lz >= this.ch) continue;
      const flat = c.z * W + c.x;
      const local = lz * this.cw + lx;
      const type = topType[flat];
      if (this.origType[local] !== type) return null;
      const oldBase = this.cellBase[local];
      const oldKind = this.ownKind[local];
      if (type !== 0) {
        this.cellBase[local] = topY[flat] + 0.5;
      } else {
        const ground = groundTopY[flat] >= 0 ? groundTopY[flat] + 0.5 : -0.5;
        this.cellBase[local] = ground;
        this.ownKind[local] = groundSandCells[flat];
      }
      if (this.cellBase[local] !== oldBase) baseChanged.push(local);
      if (type === 0 && (this.cellBase[local] !== oldBase || this.ownKind[local] !== oldKind)) {
        if (!changedSources.includes(local)) changedSources.push(local);
      }
      touched = true;
    }
    if (!touched) return null;

    // BFS ownership (groundSource) never changes when rock layout is unchanged:
    // only the value/kind of a source cell moved, so propagate it to its members.
    for (let s = 0; s < changedSources.length; s++) {
      const source = changedSources[s];
      const ref = this.cellBase[source];
      const kind = this.ownKind[source];
      if (this.groundRef[source] !== ref || this.groundKind[source] !== kind) {
        this.groundRef[source] = ref;
        this.groundKind[source] = kind;
        addChangedCoarse(source);
      }
      const start = this.sourceOffsets[source];
      const end = this.sourceOffsets[source + 1];
      for (let m = start; m < end; m++) {
        const i = this.sourceMembers[m];
        if (this.groundRef[i] !== ref || this.groundKind[i] !== kind) {
          this.groundRef[i] = ref;
          this.groundKind[i] = kind;
          addChangedCoarse(i);
        }
      }
    }

    if (baseChanged.length > 0) {
      const region = new Set<number>();
      const addRegion = (list: readonly number[], out: Set<number>): void => {
        for (let k = 0; k < list.length; k++) {
          const idx = list[k];
          const lx = idx % this.cw;
          const lz = (idx / this.cw) | 0;
          for (let dz = -1; dz <= 1; dz++) {
            const nz = lz + dz;
            if (nz < 0 || nz >= this.ch) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = lx + dx;
              if (nx < 0 || nx >= this.cw) continue;
              out.add(nz * this.cw + nx);
            }
          }
        }
      };
      addRegion(baseChanged, region);
      const pass1Changed: number[] = [];
      for (const i of region) {
        const lx = i % this.cw;
        const lz = (i / this.cw) | 0;
        let nextVal: number;
        if (
          this.origType[i] === 0 ||
          lx === 0 || lx === this.cw - 1 || lz === 0 || lz === this.ch - 1
        ) {
          nextVal = this.cellBase[i];
        } else {
          let sum = 0;
          let weight = 0;
          for (let dz = -1; dz <= 1; dz++) {
            for (let dx = -1; dx <= 1; dx++) {
              const w = (dx === 0 ? 2 : 1) * (dz === 0 ? 2 : 1);
              sum += this.cellBase[i + dz * this.cw + dx] * w;
              weight += w;
            }
          }
          nextVal = this.cellBase[i] + (sum / weight - this.cellBase[i]) * 0.7;
        }
        if (nextVal !== this.pass1Base[i]) {
          this.pass1Base[i] = nextVal;
          pass1Changed.push(i);
        }
      }
      if (pass1Changed.length > 0) {
        const region2 = new Set<number>();
        addRegion(pass1Changed, region2);
        for (const i of region2) {
          const lx = i % this.cw;
          const lz = (i / this.cw) | 0;
          let nextVal: number;
          if (
            this.origType[i] === 0 ||
            lx === 0 || lx === this.cw - 1 || lz === 0 || lz === this.ch - 1
          ) {
            nextVal = this.pass1Base[i];
          } else {
            let sum = 0;
            let weight = 0;
            for (let dz = -1; dz <= 1; dz++) {
              for (let dx = -1; dx <= 1; dx++) {
                const w = (dx === 0 ? 2 : 1) * (dz === 0 ? 2 : 1);
                sum += this.pass1Base[i + dz * this.cw + dx] * w;
                weight += w;
              }
            }
            nextVal = this.pass1Base[i] + (sum / weight - this.pass1Base[i]) * 0.7;
          }
          if (nextVal !== this.relaxedBase[i]) {
            this.relaxedBase[i] = nextVal;
            changedCoarse.push(i);
          }
        }
      }
    }
    if (changedCoarse.length === 0) return null;

    let minIx = this.cols;
    let maxIx = -1;
    let minIz = this.rows;
    let maxIz = -1;
    for (let k = 0; k < changedCoarse.length; k++) {
      const i = changedCoarse[k];
      const lx = i % this.cw;
      const lz = (i / this.cw) | 0;
      const ix0 = Math.max(0, lx * 4 - 6);
      const ix1 = Math.min(this.cols - 1, lx * 4 + 1);
      const iz0 = Math.max(0, lz * 4 - 6);
      const iz1 = Math.min(this.rows - 1, lz * 4 + 1);
      if (ix0 < minIx) minIx = ix0;
      if (ix1 > maxIx) maxIx = ix1;
      if (iz0 < minIz) minIz = iz0;
      if (iz1 > maxIz) maxIz = iz1;
    }
    if (maxIx < minIx || maxIz < minIz) return null;

    let oldMaxInRect = -Infinity;
    let newMaxInRect = -Infinity;
    const cols = this.cols;
    for (let iz = minIz; iz <= maxIz; iz++) {
      const j0 = this.baseJZ[iz];
      const j1 = j0 + 1;
      const tz = this.baseTZ[iz];
      const row00 = j0 * this.cw;
      const row01 = j1 * this.cw;
      for (let ix = minIx; ix <= maxIx; ix++) {
        const i0 = this.baseIX[ix];
        const i1 = i0 + 1;
        const tx = this.baseTX[ix];
        const w00 = (1 - tx) * (1 - tz);
        const w10 = tx * (1 - tz);
        const w01 = (1 - tx) * tz;
        const w11 = tx * tz;
        const c00 = row00 + i0;
        const c10 = row00 + i1;
        const c01 = row01 + i0;
        const c11 = row01 + i1;

        const base =
          this.relaxedBase[c00] * w00 +
          this.relaxedBase[c10] * w10 +
          this.relaxedBase[c01] * w01 +
          this.relaxedBase[c11] * w11;
        let groundSum = 0;
        let groundWeight = 0;
        if (this.origType[c00] === 0) {
          groundSum += this.groundRef[c00] * w00;
          groundWeight += w00;
        }
        if (this.origType[c10] === 0) {
          groundSum += this.groundRef[c10] * w10;
          groundWeight += w10;
        }
        if (this.origType[c01] === 0) {
          groundSum += this.groundRef[c01] * w01;
          groundWeight += w01;
        }
        if (this.origType[c11] === 0) {
          groundSum += this.groundRef[c11] * w11;
          groundWeight += w11;
        }
        const ground =
          groundWeight > 1e-6
            ? groundSum / groundWeight
            : this.groundRef[c00] * w00 +
              this.groundRef[c10] * w10 +
              this.groundRef[c01] * w01 +
              this.groundRef[c11] * w11;
        const sandMix = clamp01(
          this.groundKind[c00] * w00 +
          this.groundKind[c10] * w10 +
          this.groundKind[c01] * w01 +
          this.groundKind[c11] * w11
        );
        const idx = iz * cols + ix;
        const oldHeight = this.heights[idx];
        if (this.used[idx] === 1 && oldHeight > oldMaxInRect) oldMaxInRect = oldHeight;
        let mountain = base + this.relief[idx];
        if (mountain > MAX_MOUNTAIN_Y) {
          mountain = MAX_MOUNTAIN_Y + (mountain - MAX_MOUNTAIN_Y) * HEIGHT_SOFT_CEILING;
        }
        const edge = this.edge[idx];
        const h = ground + (mountain - ground) * edge - (1 - edge) * SKIRT_TUCK;
        this.heights[idx] = h;
        this.groundSand[idx] = sandMix;
        if (this.used[idx] === 1 && h > newMaxInRect) newMaxInRect = h;
      }
    }

    if (oldMaxInRect >= this.maxHeight - 1e-5) {
      let maxHeight = -Infinity;
      for (let i = 0; i < this.heights.length; i++) {
        if (this.used[i] === 1 && this.heights[i] > maxHeight) maxHeight = this.heights[i];
      }
      this.maxHeight = Number.isFinite(maxHeight) ? maxHeight : 0;
    } else if (newMaxInRect > this.maxHeight) {
      this.maxHeight = newMaxInRect;
    }

    return {
      minCellX: Math.floor(this.originX + minIx * MOUNTAIN_STEP + 0.5) - 1,
      maxCellX: Math.floor(this.originX + maxIx * MOUNTAIN_STEP + 0.5) + 1,
      minCellZ: Math.floor(this.originZ + minIz * MOUNTAIN_STEP + 0.5) - 1,
      maxCellZ: Math.floor(this.originZ + maxIz * MOUNTAIN_STEP + 0.5) + 1,
      nodeMinIx: minIx,
      nodeMaxIx: maxIx,
      nodeMinIz: minIz,
      nodeMaxIz: maxIz
    };
  }

  /** True when a rendered rock quad covers this world point. */
  public covers(wx: number, wz: number): boolean {
    const fx = (wx - this.originX) / MOUNTAIN_STEP;
    const fz = (wz - this.originZ) / MOUNTAIN_STEP;
    if (fx < 0 || fz < 0 || fx > this.cols - 1 || fz > this.rows - 1) return false;
    let qx = Math.floor(fx);
    let qz = Math.floor(fz);
    if (qx >= this.cols - 1) qx = this.cols - 2;
    if (qz >= this.rows - 1) qz = this.rows - 2;
    const cx = (qx / MOUNTAIN_SAMPLES_PER_CELL) | 0;
    const cz = (qz / MOUNTAIN_SAMPLES_PER_CELL) | 0;
    return this.cellActive[cz * this.cellsX + cx] !== 0;
  }

  /**
   * Height and slope of the rendered surface triangle at a world point. Uses the
   * same diagonal split as buildTerrainIndices, so props sit exactly on the mesh.
   * `heights` optionally overrides the source grid with a renderer height buffer.
   */
  public sampleSurface(
    wx: number,
    wz: number,
    out: MountainSample,
    heights: Float32Array = this.heights
  ): boolean {
    if (!this.covers(wx, wz)) return false;
    const fx = (wx - this.originX) / MOUNTAIN_STEP;
    const fz = (wz - this.originZ) / MOUNTAIN_STEP;
    let i = Math.floor(fx);
    let j = Math.floor(fz);
    if (i >= this.cols - 1) i = this.cols - 2;
    if (j >= this.rows - 1) j = this.rows - 2;
    const u = clamp01(fx - i);
    const v = clamp01(fz - j);
    const row0 = j * this.cols;
    const row1 = row0 + this.cols;
    const y00 = heights[row0 + i];
    const y10 = heights[row0 + i + 1];
    const y01 = heights[row1 + i];
    const y11 = heights[row1 + i + 1];
    let height: number;
    let dhdx: number;
    let dhdz: number;
    if (v <= u) {
      height = y00 + (y10 - y00) * u + (y11 - y10) * v;
      dhdx = (y10 - y00) * MOUNTAIN_SAMPLES_PER_CELL;
      dhdz = (y11 - y10) * MOUNTAIN_SAMPLES_PER_CELL;
    } else {
      height = y00 + (y01 - y00) * v + (y11 - y01) * u;
      dhdx = (y11 - y01) * MOUNTAIN_SAMPLES_PER_CELL;
      dhdz = (y01 - y00) * MOUNTAIN_SAMPLES_PER_CELL;
    }
    out.height = height;
    out.normalY = 1 / Math.sqrt(1 + dhdx * dhdx + dhdz * dhdz);
    return true;
  }

  /** Height of the rendered mountain triangles at a world position, or NaN outside. */
  public sampleHeight(wx: number, wz: number): number {
    const fx = (wx - this.originX) / MOUNTAIN_STEP;
    const fz = (wz - this.originZ) / MOUNTAIN_STEP;
    if (fx < 0 || fz < 0 || fx > this.cols - 1 || fz > this.rows - 1) return NaN;
    let i = Math.floor(fx);
    let j = Math.floor(fz);
    if (i >= this.cols - 1) i = this.cols - 2;
    if (j >= this.rows - 1) j = this.rows - 2;
    const u = clamp01(fx - i);
    const v = clamp01(fz - j);
    const row0 = j * this.cols;
    const row1 = row0 + this.cols;
    const y00 = this.heights[row0 + i];
    const y10 = this.heights[row0 + i + 1];
    const y01 = this.heights[row1 + i];
    const y11 = this.heights[row1 + i + 1];
    if (v <= u) return y00 + (y10 - y00) * u + (y11 - y10) * v;
    return y00 + (y01 - y00) * v + (y11 - y01) * u;
  }
}

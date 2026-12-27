import { describe, expect, it } from "vitest";
import pathfindingConfig from "../../shared-data/pathfinding.json";
import { BlockType, Pathfinder, SeededRandom, SimulationEngine, VoxelGrid, type GridPos } from "../src";

const WALK: number = pathfindingConfig.walkStepCost;
const CLIMB: number = pathfindingConfig.climbStepCost;
const SIZE = 8;
const DX: readonly number[] = [1, -1, 0, 0];
const DZ: readonly number[] = [0, 0, 1, -1];

/** Flat SIZE×SIZE island of wet sand; everything around it is deep sea. Units stand on y = 1. */
function makeGrid(): VoxelGrid {
  const grid = new VoxelGrid();
  for (let z = 0; z < SIZE; z++) {
    for (let x = 0; x < SIZE; x++) {
      grid.setBlock(x, 0, z, BlockType.WetSand);
    }
  }
  return grid;
}

function raise(grid: VoxelGrid, x: number, y: number, z: number, type: BlockType = BlockType.WetSand): void {
  expect(grid.setBlock(x, y, z, type)).toBe(true);
}

function toPos(grid: VoxelGrid, index: number): GridPos {
  return { x: grid.getX(index), y: grid.getY(index), z: grid.getZ(index) };
}

function levels(grid: VoxelGrid, path: Int32Array): number[] {
  const result: number[] = [];
  for (let i = 0; i < path.length; i++) {
    result.push(grid.getY(path[i]));
  }
  return result;
}

function routeCost(grid: VoxelGrid, path: Int32Array): number {
  const ys = levels(grid, path);
  let cost = 0;
  for (let i = 1; i < ys.length; i++) {
    cost += ys[i] === ys[i - 1] ? WALK : CLIMB;
  }
  return cost;
}

function findRoute(pathfinder: Pathfinder, start: GridPos, goal: GridPos): Int32Array {
  const path = pathfinder.findPath(start, goal);
  expect(path).not.toBeNull();
  return path as Int32Array;
}

/** Plain Dijkstra over the same step rules, used as a reference for the A* result. */
function referenceDistance(grid: VoxelGrid, from: number, to: number): number {
  const dist: Map<number, number> = new Map([[from, 0]]);
  const settled: Set<number> = new Set();
  for (;;) {
    let best = -1;
    dist.forEach((d, idx) => {
      if (!settled.has(idx) && (best === -1 || d < (dist.get(best) as number))) best = idx;
    });
    if (best === -1) break;
    settled.add(best);

    const bx = grid.getX(best);
    const by = grid.getY(best);
    const bz = grid.getZ(best);
    for (let d = 0; d < DX.length; d++) {
      for (const dy of [0, 1, -1]) {
        if (!grid.canStep(bx, by, bz, bx + DX[d], by + dy, bz + DZ[d])) continue;
        const next = grid.getIndex(bx + DX[d], by + dy, bz + DZ[d]);
        const cost = (dist.get(best) as number) + (dy === 0 ? WALK : CLIMB);
        if (!dist.has(next) || cost < (dist.get(next) as number)) dist.set(next, cost);
      }
    }
  }
  return dist.get(to) ?? -1;
}

describe("VoxelGrid step rules", () => {
  it("treats a cell as a surface only when it is free and sits on a solid block", () => {
    const grid = makeGrid();
    raise(grid, 4, 1, 4, BlockType.DriftwoodPlank);

    const cases: ReadonlyArray<[string, number, number, number, boolean]> = [
      ["on the ground", 3, 1, 3, true],
      ["on a plank", 4, 2, 4, true],
      ["inside the ground", 3, 0, 3, false],
      ["inside a plank", 4, 1, 4, false],
      ["in the air above the ground", 3, 2, 3, false],
      ["over the sea", 8, 1, 3, false],
      ["the empty sea floor at y = 0", 8, 0, 3, false],
      ["outside the grid", 30, 1, 3, false]
    ];
    for (const [name, x, y, z, expected] of cases) {
      expect(grid.isStandable(x, y, z), name).toBe(expected);
    }
  });

  it("applies the step rules directly, without running a search", () => {
    const grid = makeGrid();
    raise(grid, 4, 1, 4, BlockType.DriftwoodPlank);
    raise(grid, 4, 1, 2);
    raise(grid, 4, 1, 6, BlockType.DriftwoodPlank);
    raise(grid, 4, 2, 6, BlockType.DriftwoodPlank);

    const onGround = (x: number, z: number): GridPos => ({ x, y: 1, z });
    const cases: ReadonlyArray<[string, GridPos, GridPos, boolean]> = [
      ["flat step", onGround(3, 1), onGround(4, 1), true],
      ["diagonal", onGround(3, 1), onGround(4, 2), false],
      ["two cells away", onGround(3, 1), onGround(5, 1), false],
      ["straight up", onGround(3, 1), { x: 3, y: 2, z: 1 }, false],
      ["same cell", onGround(3, 1), onGround(3, 1), false],
      ["onto the sea", onGround(3, 1), onGround(8, 1), false],
      ["out of a solid block", { x: 3, y: 0, z: 1 }, onGround(4, 1), false],
      ["into a solid block", onGround(3, 4), onGround(4, 4), false],
      ["climb onto a plank", onGround(3, 4), { x: 4, y: 2, z: 4 }, true],
      ["descend from a plank", { x: 4, y: 2, z: 4 }, onGround(3, 4), true],
      ["climb onto sand", onGround(3, 2), { x: 4, y: 2, z: 2 }, false],
      ["descend from sand", { x: 4, y: 2, z: 2 }, onGround(3, 2), false],
      ["climb two levels onto a plank", onGround(3, 6), { x: 4, y: 3, z: 6 }, false],
      ["descend two levels from a plank", { x: 4, y: 3, z: 6 }, onGround(3, 6), false]
    ];
    for (const [name, from, to, expected] of cases) {
      expect(grid.canStep(from.x, from.y, from.z, to.x, to.y, to.z), name).toBe(expected);
    }
  });
});

describe("Pathfinder", () => {
  it("walks the shortest flat route between two surfaces", () => {
    const grid = makeGrid();
    const pathfinder = new Pathfinder(grid);

    const path = findRoute(pathfinder, { x: 1, y: 1, z: 1 }, { x: 6, y: 1, z: 6 });

    expect(path.length).toBe(11);
    expect(routeCost(grid, path)).toBe(10 * WALK);
    expect(pathfinder.validatePath(path)).toBe(-1);
    expect(path[0]).toBe(grid.getIndex(1, 1, 1));
    expect(path[path.length - 1]).toBe(grid.getIndex(6, 1, 6));
  });

  it("returns just the start cell when start and goal are the same", () => {
    const grid = makeGrid();
    const pathfinder = new Pathfinder(grid);

    const path = findRoute(pathfinder, { x: 3, y: 1, z: 3 }, { x: 3, y: 1, z: 3 });

    expect(Array.from(path)).toEqual([grid.getIndex(3, 1, 3)]);
    expect(pathfinder.validatePath(path)).toBe(-1);
  });

  it("refuses endpoints that are not a surface", () => {
    const grid = makeGrid();
    const pathfinder = new Pathfinder(grid);
    const start = { x: 3, y: 1, z: 3 };

    expect(pathfinder.findPath(start, { x: 8, y: 1, z: 3 })).toBeNull(); // over the sea
    expect(pathfinder.findPath(start, { x: 3, y: 0, z: 3 })).toBeNull(); // inside the ground
    expect(pathfinder.findPath(start, { x: 3, y: 2, z: 3 })).toBeNull(); // in the air above it
    expect(pathfinder.findPath(start, { x: 40, y: 1, z: 3 })).toBeNull(); // outside the grid
    expect(pathfinder.findPath({ x: 3, y: 0, z: 3 }, start)).toBeNull();
  });

  it("walks around a sand ledge instead of stepping onto it", () => {
    const grid = makeGrid();
    for (let z = 1; z <= 6; z++) {
      raise(grid, 4, 1, z);
    }
    const pathfinder = new Pathfinder(grid);

    const path = findRoute(pathfinder, { x: 2, y: 1, z: 3 }, { x: 6, y: 1, z: 3 });

    expect(path.length).toBe(11);
    expect(routeCost(grid, path)).toBe(10 * WALK);
    expect(levels(grid, path).every((y) => y === 1)).toBe(true);
  });

  it("climbs onto a plank and descends from it, in both directions", () => {
    const grid = makeGrid();
    raise(grid, 4, 1, 4, BlockType.DriftwoodPlank);
    const pathfinder = new Pathfinder(grid);
    const start = { x: 3, y: 1, z: 4 };
    const top = { x: 4, y: 2, z: 4 };

    const up = findRoute(pathfinder, start, top);
    expect(up.length).toBe(2);
    expect(routeCost(grid, up)).toBe(CLIMB);
    expect(pathfinder.validatePath(up)).toBe(-1);

    const down = findRoute(pathfinder, top, start);
    expect(down.length).toBe(2);
    expect(routeCost(grid, down)).toBe(CLIMB);
  });

  it("does not climb the same step when it is plain sand", () => {
    const grid = makeGrid();
    raise(grid, 4, 1, 4, BlockType.WetSand);
    const pathfinder = new Pathfinder(grid);
    const start = { x: 3, y: 1, z: 4 };
    const top = { x: 4, y: 2, z: 4 };

    expect(pathfinder.findPath(start, top)).toBeNull();
    expect(pathfinder.findPath(top, start)).toBeNull();
  });

  it("needs the plank under the upper cell, not under the lower one", () => {
    const grid = makeGrid();
    raise(grid, 4, 1, 4, BlockType.WetSand);
    raise(grid, 3, 0, 4, BlockType.DriftwoodPlank);
    const pathfinder = new Pathfinder(grid);

    expect(pathfinder.findPath({ x: 3, y: 1, z: 4 }, { x: 4, y: 2, z: 4 })).toBeNull();
  });

  it("never steps up or down two levels at once", () => {
    const grid = makeGrid();
    raise(grid, 5, 1, 4, BlockType.DriftwoodPlank);
    raise(grid, 5, 2, 4, BlockType.DriftwoodPlank);
    const pathfinder = new Pathfinder(grid);

    expect(pathfinder.findPath({ x: 4, y: 1, z: 4 }, { x: 5, y: 3, z: 4 })).toBeNull();
    expect(pathfinder.findPath({ x: 5, y: 3, z: 4 }, { x: 4, y: 1, z: 4 })).toBeNull();
  });

  it("climbs two levels only through a plank staircase", () => {
    const grid = makeGrid();
    raise(grid, 4, 1, 4, BlockType.DriftwoodPlank);
    raise(grid, 5, 1, 4, BlockType.DriftwoodPlank);
    raise(grid, 5, 2, 4, BlockType.WetSand);
    const pathfinder = new Pathfinder(grid);
    const start = { x: 3, y: 1, z: 4 };
    const top = { x: 5, y: 3, z: 4 };

    expect(pathfinder.findPath(start, top)).toBeNull(); // the last step lands on sand

    raise(grid, 5, 2, 4, BlockType.DriftwoodPlank);
    const path = findRoute(pathfinder, start, top);

    expect(Array.from(path)).toEqual([
      grid.getIndex(3, 1, 4),
      grid.getIndex(4, 2, 4),
      grid.getIndex(5, 3, 4)
    ]);
    expect(routeCost(grid, path)).toBe(2 * CLIMB);
  });

  it("weighs a plank staircase against walking around", () => {
    const grid = makeGrid();
    for (let z = 2; z <= 4; z++) {
      for (let x = 2; x <= 4; x++) {
        raise(grid, x, 1, z);
      }
    }
    const pathfinder = new Pathfinder(grid);
    const start = { x: 1, y: 1, z: 3 };
    const goal = { x: 5, y: 1, z: 3 };

    let path = findRoute(pathfinder, start, goal);
    expect(routeCost(grid, path)).toBe(8 * WALK); // the only way is around the plateau

    raise(grid, 2, 1, 3, BlockType.DriftwoodPlank);
    raise(grid, 4, 1, 3, BlockType.DriftwoodPlank);
    path = findRoute(pathfinder, start, goal);
    expect(routeCost(grid, path)).toBe(2 * CLIMB + 2 * WALK); // over the top is cheaper
    expect(levels(grid, path)).toEqual([1, 2, 2, 2, 1]);

    raise(grid, 4, 1, 3, BlockType.WetSand); // no way down on the far side
    path = findRoute(pathfinder, start, goal);
    expect(routeCost(grid, path)).toBe(8 * WALK);
  });

  it("gives the same route for the same world, whatever was asked before", () => {
    const grid = makeGrid();
    for (let z = 0; z < SIZE; z++) {
      raise(grid, 2, 1, z);
      raise(grid, 5, 1, z);
    }
    raise(grid, 2, 1, 3, BlockType.DriftwoodPlank);
    raise(grid, 5, 1, 5, BlockType.DriftwoodPlank);
    raise(grid, 0, 1, 7); // isolated sand pillar: its top can never be reached
    const pathfinder = new Pathfinder(grid);
    const start = { x: 0, y: 1, z: 0 };
    const goal = { x: 7, y: 1, z: 7 };

    const first = findRoute(pathfinder, start, goal);
    expect(routeCost(grid, first)).toBe(10 * WALK + 4 * CLIMB);

    findRoute(pathfinder, { x: 0, y: 1, z: 0 }, { x: 2, y: 2, z: 3 });
    findRoute(pathfinder, goal, start);
    expect(pathfinder.findPath({ x: 1, y: 1, z: 1 }, { x: 0, y: 2, z: 7 })).toBeNull();

    expect(Array.from(findRoute(pathfinder, start, goal))).toEqual(Array.from(first));
    expect(Array.from(findRoute(pathfinder, start, goal))).toEqual(Array.from(first));
  });

  it("reports where an old route became impassable", () => {
    const grid = makeGrid();
    raise(grid, 4, 1, 4, BlockType.DriftwoodPlank);
    const pathfinder = new Pathfinder(grid);
    const up = findRoute(pathfinder, { x: 3, y: 1, z: 4 }, { x: 4, y: 2, z: 4 });

    expect(pathfinder.validatePath(up)).toBe(-1);
    expect(pathfinder.validatePath(new Int32Array(0))).toBe(-1);
    expect(pathfinder.validatePath(new Int32Array([-1]))).toBe(0);
    expect(pathfinder.validatePath(new Int32Array([grid.getIndex(3, 1, 4), grid.getIndex(4, 1, 4)]))).toBe(1);
    expect(pathfinder.validatePath(new Int32Array([grid.getIndex(3, 1, 4), grid.getIndex(3, 1, 6)]))).toBe(1);

    expect(grid.setBlock(4, 1, 4, BlockType.Air)).toBe(true);
    expect(pathfinder.validatePath(up)).toBe(1);
  });

  it("agrees with an exhaustive search on random islands", () => {
    const rng = new SeededRandom(20261227);

    for (let map = 0; map < 40; map++) {
      const grid = makeGrid();
      for (let i = 0; i < 30; i++) {
        const x = rng.nextInt(0, SIZE);
        const z = rng.nextInt(0, SIZE);
        const height = rng.nextInt(1, 4);
        for (let y = 1; y <= height; y++) {
          const type = rng.next() < 0.5 ? BlockType.DriftwoodPlank : BlockType.WetSand;
          grid.setBlock(x, y, z, type);
        }
      }

      const surfaces: number[] = [];
      for (let z = 0; z < SIZE; z++) {
        for (let x = 0; x < SIZE; x++) {
          for (let y = 1; y < grid.height; y++) {
            if (grid.isStandable(x, y, z)) surfaces.push(grid.getIndex(x, y, z));
          }
        }
      }

      const pathfinder = new Pathfinder(grid);
      for (let q = 0; q < 6; q++) {
        const from = surfaces[rng.nextInt(0, surfaces.length)];
        const to = surfaces[rng.nextInt(0, surfaces.length)];
        const label = `map ${map}, query ${q}: ${from} -> ${to}`;
        const expected = referenceDistance(grid, from, to);
        const path = pathfinder.findPath(toPos(grid, from), toPos(grid, to));

        if (expected === -1) {
          expect(path, label).toBeNull();
          continue;
        }
        expect(path, label).not.toBeNull();
        if (path === null) continue;

        expect(path[0], label).toBe(from);
        expect(path[path.length - 1], label).toBe(to);
        expect(pathfinder.validatePath(path), label).toBe(-1);
        expect(routeCost(grid, path), label).toBe(expected);
        expect(Array.from(findRoute(pathfinder, toPos(grid, from), toPos(grid, to))), label).toEqual(Array.from(path));
      }
    }
  });

  it("routes across the island generated by the simulation", () => {
    const grid = new SimulationEngine().grid;
    const pathfinder = new Pathfinder(grid);

    const ground: number[] = [];
    for (let z = 0; z < grid.depth; z++) {
      for (let x = 0; x < grid.width; x++) {
        if (grid.isStandable(x, 1, z)) ground.push(grid.getIndex(x, 1, z));
      }
    }
    const west = ground.reduce((a, b) => (grid.getX(b) < grid.getX(a) ? b : a));
    const east = ground.reduce((a, b) => (grid.getX(b) > grid.getX(a) ? b : a));

    const path = findRoute(pathfinder, toPos(grid, west), toPos(grid, east));

    expect(path[0]).toBe(west);
    expect(path[path.length - 1]).toBe(east);
    expect(pathfinder.validatePath(path)).toBe(-1);
  });
});

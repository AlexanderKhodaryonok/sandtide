import gridConfig from "../../shared-data/grid.json";
import { BlockType } from "./grid/BlockType";
import { VoxelGrid } from "./grid/VoxelGrid";
import { SeededRandom } from "./math/SeededRandom";
import { WaterSystem } from "./water/WaterSystem";

export type SimCommand =
  | { type: "PLACE_BLOCK"; x: number; y: number; z: number; block: BlockType }
  | { type: "TOGGLE_SLUICES" };

export class SimulationEngine {
  public readonly grid: VoxelGrid;
  public readonly water: WaterSystem;
  public readonly rng: SeededRandom;

  private tickCount = 0;
  private accumulatorMs = 0;

  constructor(seed = 1337) {
    this.rng = new SeededRandom(seed);
    this.grid = new VoxelGrid();
    this.water = new WaterSystem(this.grid);
    this.initOrganicIsland();
  }

  private initOrganicIsland(): void {
    const cx = this.grid.width * 0.5 - 0.5;
    const cz = this.grid.depth * 0.5 - 0.5;

    for (let z = 0; z < this.grid.depth; z++) {
      for (let x = 0; x < this.grid.width; x++) {
        const dx = (x - cx) / 9.2;
        const dz = (z - cz) / 8.8;
        const angle = Math.atan2(dz, dx);
        const bayIndent = Math.cos(angle * 2.0 + 0.6) * 0.16 + Math.sin(angle * 3.0) * 0.1;
        const dist = Math.sqrt(dx * dx + dz * dz) + bayIndent;

        if (dist <= 1.0) {
          this.grid.seaMask[this.grid.getFlatIndex(x, z)] = 0;
          this.grid.setBlock(x, 0, z, BlockType.WetSand);
        } else {
          this.grid.seaMask[this.grid.getFlatIndex(x, z)] = 1;
          this.grid.waterLevel[this.grid.getIndex(x, 0, z)] = gridConfig.maxWaterLevel;
        }
      }
    }

    for (let z = 8; z <= 14; z++) {
      for (let x = 12; x <= 17; x++) {
        const isWall = z === 8 || z === 14 || x === 12 || x === 17;
        if (isWall) {
          this.grid.setBlock(x, 1, z, BlockType.WetSand);
          this.grid.setBlock(x, 2, z, BlockType.WetSand);
        } else {
          this.grid.waterLevel[this.grid.getIndex(x, 1, z)] = 4;
          this.grid.waterLevel[this.grid.getIndex(x, 2, z)] = 4;
        }
      }
    }

    this.grid.setBlock(12, 1, 11, BlockType.SluiceClosed);
    this.grid.setBlock(12, 2, 11, BlockType.SluiceClosed);

    for (let z = 9; z <= 13; z++) {
      this.grid.setBlock(9, 1, z, BlockType.DrySand);
      this.grid.setBlock(9, 2, z, BlockType.DrySand);
    }
  }

  public enqueueCommand(cmd: SimCommand): void {
    if (cmd.type === "PLACE_BLOCK") {
      this.grid.setBlock(cmd.x, cmd.y, cmd.z, cmd.block);
    } else if (cmd.type === "TOGGLE_SLUICES") {
      for (let i = 0; i < this.grid.totalCells; i++) {
        if (this.grid.blockType[i] === BlockType.SluiceClosed) {
          this.grid.blockType[i] = BlockType.SluiceOpen;
        } else if (this.grid.blockType[i] === BlockType.SluiceOpen) {
          this.grid.blockType[i] = BlockType.SluiceClosed;
        }
      }
    }
  }

  public update(deltaMs: number): void {
    this.accumulatorMs += deltaMs;
    const stepMs = gridConfig.economyTickMs;
    while (this.accumulatorMs >= stepMs) {
      this.accumulatorMs -= stepMs;
      this.step();
    }
  }

  public step(): void {
    this.tickCount++;
    if (this.tickCount % 2 === 0) {
      this.water.step();
    }
  }
}

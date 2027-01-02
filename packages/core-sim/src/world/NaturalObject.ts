import { NaturalObjectType } from "../terrain/TerrainSpecs";

/** One whole natural entity occupying a rectangular footprint of heightmap cells. */
export class NaturalObject {
  public readonly growthStart: number;
  public growthElapsed = 0;
  public alive = true;

  constructor(
    public readonly id: number,
    public readonly type: NaturalObjectType,
    public readonly anchorX: number,
    public readonly anchorZ: number,
    public readonly footprintWidth: number,
    public readonly footprintDepth: number,
    public readonly height: number,
    public readonly maxHp: number,
    public hp: number,
    public growth: number,
    public readonly growSec: number
  ) {
    this.growthStart = growth;
  }
}

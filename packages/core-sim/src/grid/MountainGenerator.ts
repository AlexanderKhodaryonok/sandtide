import terrainConfig from "../../../shared-data/terrain.json";
import { BlockType } from "./BlockType";
import { PropType } from "./PropType";
import { GenerationContext } from "./TerrainContext";
import { buildMountainField, mountainConfig } from "./MountainField";
import { carveMountainBays } from "./MountainBays";
import { MountainBaySite, MountainKind, MountainMassifLayout } from "./MountainLayout";

interface MountainPropStats {
  readonly treeBufferCells: number;
  readonly props: {
    readonly OreVein: { readonly maxHp: number };
    readonly GraniteDeposit: { readonly maxHp: number };
  };
}

const PROPS = terrainConfig as unknown as MountainPropStats;

/**
 * Deterministic interior massifs: rock cores, walkable foothill terraces, carved
 * mine yards with access lanes, and their guaranteed ore/granite deposits.
 */
export class MountainGenerator {
  public static generate(ctx: GenerationContext, seed: number): MountainMassifLayout {
    const layout = buildMountainField(ctx, seed);
    carveMountainBays(ctx, layout, mountainConfig.massifs);
    writeMountainBlocks(ctx, layout);
    placeGuaranteedDeposits(ctx, layout.sites);
    markTreeBuffer(ctx, layout);
    return layout;
  }
}

function writeMountainBlocks(ctx: GenerationContext, layout: MountainMassifLayout): void {
  const grid = ctx.grid;
  for (let flat = 0; flat < layout.kind.length; flat++) {
    const kind = layout.kind[flat];
    if (kind === MountainKind.None) continue;
    const x = flat % grid.width;
    const z = (flat / grid.width) | 0;
    const top = layout.top[flat];
    for (let y = 0; y <= top; y++) {
      const cliffTop = kind === MountainKind.Cliff && y === top;
      grid.setGeneratedBlock(
        x, y, z, cliffTop ? BlockType.CliffRock : BlockType.SlopeRock
      );
    }
  }
}

function placeGuaranteedDeposits(ctx: GenerationContext, sites: readonly MountainBaySite[]): void {
  const grid = ctx.grid;
  for (let s = 0; s < sites.length; s++) {
    const site = sites[s];
    if (site.deposit === "None") continue;
    const type = site.deposit === "OreVein" ? PropType.OreVein : PropType.GraniteDeposit;
    const hp = site.deposit === "OreVein"
      ? PROPS.props.OreVein.maxHp
      : PROPS.props.GraniteDeposit.maxHp;
    for (let i = 0; i < site.depositCells.length; i++) {
      const flat = site.depositCells[i];
      const x = flat % grid.width;
      const z = (flat / grid.width) | 0;
      const y = site.padTopY + 1;
      if (!grid.setProp(x, y, z, type, hp)) continue;
      ctx.used[flat] = 1;
    }
  }
}

/** Keeps trees and flat-land boulders slightly away from rock feet and cliff edges. */
function markTreeBuffer(ctx: GenerationContext, layout: MountainMassifLayout): void {
  const grid = ctx.grid;
  const radius = PROPS.treeBufferCells;
  for (let flat = 0; flat < layout.kind.length; flat++) {
    if (layout.kind[flat] === MountainKind.None) continue;
    const x = flat % grid.width;
    const z = (flat / grid.width) | 0;
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dz * dz > radius * radius) continue;
        const nx = x + dx;
        const nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= grid.width || nz >= grid.depth) continue;
        const nf = nz * grid.width + nx;
        if (layout.kind[nf] === MountainKind.None) ctx.mountainBuffer[nf] = 1;
      }
    }
  }
}

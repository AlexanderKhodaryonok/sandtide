import terrainConfig from "../../../shared-data/terrain.json";
import { NaturalObjectType } from "./TerrainSpecs";

export interface HeightmapConfig {
  readonly seaLevel: number;
  readonly seabedElevation: number;
  readonly beachElevation: number;
  readonly groveElevation: number;
  readonly slopeElevation: number;
  readonly maxWalkableStep: number;
  readonly maxFlatDelta: number;
  readonly accessMaxSteps: number;
  readonly bayAnchorMinSpacingCells: number;
  readonly bayOffsetClearanceCells: number;
}

export interface NaturalObjectConfig {
  readonly maxHp: number;
  readonly footprintWidth: number;
  readonly footprintDepth: number;
}

export interface LobeConfig {
  readonly dx: number;
  readonly dz: number;
  readonly radiusX: number;
  readonly radiusZ: number;
  readonly topY: number;
}

export interface BayConfig {
  readonly facing: string;
  readonly offsetCells: number;
  readonly deposit: string;
}

export interface MassifConfig {
  readonly u: number;
  readonly v: number;
  readonly lobes: readonly LobeConfig[];
  readonly apronWidthCells: number;
  readonly bays: readonly BayConfig[];
}

export interface MountainConfig {
  readonly massifs: readonly MassifConfig[];
  readonly edgeNoiseScale: number;
  readonly edgeNoiseAmplitude: number;
  readonly ridgeNoiseScale: number;
  readonly ridgeNoiseAmplitude: number;
  readonly cliffMinTopY: number;
  readonly bayWidthCells: number;
  readonly bayDepthCells: number;
  readonly treeBufferCells: number;
  readonly apronFringeCells: number;
  readonly apronFringeNoiseScale: number;
  readonly minCoastCells: number;
}

export const HEIGHTMAP: HeightmapConfig = terrainConfig.heightmap;
export const MOUNTAIN: MountainConfig = terrainConfig.mountain as unknown as MountainConfig;

/** Shared forestry rules from shared-data/terrain.json. */
export const FORESTRY = {
  landingZoneMaxX: terrainConfig.forestry.landingZoneMaxX,
  entranceClearanceCells: terrainConfig.forestry.entranceClearanceCells,
  minFreeNeighbors: terrainConfig.forestry.minFreeNeighbors,
  saplingGrowth: terrainConfig.forestry.saplingGrowth,
  matureGrowth: terrainConfig.forestry.matureGrowth,
  defaultTreeGrowSec: terrainConfig.forestry.defaultTreeGrowSec
} as const;

/** Crop growth rules shared by farm fields. */
export interface CropRules {
  readonly maxHp: number;
  readonly minGrowth: number;
  readonly matureGrowth: number;
  readonly growSec: number;
}

export const SUGAR_CANE_CROP: CropRules = {
  maxHp: terrainConfig.props.SugarCaneCrop.maxHp,
  minGrowth: terrainConfig.props.SugarCaneCrop.minGrowth,
  matureGrowth: terrainConfig.props.SugarCaneCrop.matureGrowth,
  growSec: terrainConfig.props.SugarCaneCrop.growSec
};

export const WHEAT_CROP: CropRules = {
  maxHp: terrainConfig.props.WheatCrop.maxHp,
  minGrowth: terrainConfig.props.WheatCrop.minGrowth,
  matureGrowth: terrainConfig.props.WheatCrop.matureGrowth,
  growSec: terrainConfig.props.WheatCrop.growSec
};

/** Config of a natural object, resolved by numeric enum without string maps. */
export function naturalObjectConfig(type: NaturalObjectType): NaturalObjectConfig {
  switch (type) {
    case NaturalObjectType.PalmTree:
      return terrainConfig.props.PalmTree;
    case NaturalObjectType.ForestTree:
      return terrainConfig.props.ForestTree;
    case NaturalObjectType.Boulder:
      return terrainConfig.props.Boulder;
    case NaturalObjectType.OreVein:
      return terrainConfig.props.OreVein;
    case NaturalObjectType.GraniteDeposit:
      return terrainConfig.props.GraniteDeposit;
    default:
      throw new Error(`Unknown natural object type ${type}`);
  }
}

/** Starting growth of a generated natural object. */
export function initialGrowthOf(type: NaturalObjectType): number {
  if (type === NaturalObjectType.PalmTree || type === NaturalObjectType.ForestTree) {
    return terrainConfig.forestry.matureGrowth;
  }
  return 0;
}

import { Color } from "three";

// Shared palette and thresholds for the mountain material and its CPU bake.
export const SNOW_HEIGHT_FLOOR = 5.2;
export const SNOW_CAP_DEPTH = 4.5;
export const SNOW_LINE_HALF_RANGE = 1.8;
export const LOWLAND_TOP_MIN = 2.4;
export const LOWLAND_TOP_MAX = 15.0;
export const LOWLAND_TOP_RATIO = 0.5;
export const LOWLAND_FADE = 4.0;

// Three's default colour management converts these sRGB hex values to linear
// working-space colours, so both uniforms and baked vertex colours are linear.
export const MOUNTAIN_GRASS_COLOR = new Color(0x689646);
export const MOUNTAIN_SAND_COLOR = new Color(0xd8c398);
export const MOUNTAIN_ROCK_LIGHT_COLOR = new Color(0x7c7365);
export const MOUNTAIN_ROCK_DARK_COLOR = new Color(0x585046);
export const MOUNTAIN_SNOW_COLOR = new Color(0xf2f5f8);

/** Lower grassy belt of a massif; higher gentle shelves stay granite. */
export function mountainLowlandTop(maxHeight: number): number {
  return Math.min(
    LOWLAND_TOP_MAX,
    Math.max(LOWLAND_TOP_MIN, maxHeight * LOWLAND_TOP_RATIO)
  );
}

/** Above this height the mountain is rock or snow, so tall trees no longer fit. */
export function mountainGreeneryCeiling(maxHeight: number): number {
  return mountainLowlandTop(maxHeight) + LOWLAND_FADE;
}

/** The 5.2 floor is kept, but the real snow line follows the summit height. */
export function mountainSnowLine(maxHeight: number): number {
  return Math.max(SNOW_HEIGHT_FLOOR, maxHeight - SNOW_CAP_DEPTH);
}

import * as THREE from "three";

const SNOW_HEIGHT_FLOOR = 5.2;
const SNOW_CAP_DEPTH = 4.5;
const SNOW_LINE_HALF_RANGE = 1.8;
const LOWLAND_TOP_MIN = 2.4;
const LOWLAND_TOP_MAX = 15.0;
const LOWLAND_TOP_RATIO = 0.5;
const LOWLAND_FADE = 4.0;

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

const COLOR_GRASS = 0x689646;
const COLOR_SAND = 0xd8c398;
const COLOR_ROCK_LIGHT = 0x7c7365;
const COLOR_ROCK_DARK = 0x585046;
const COLOR_SNOW = 0xf2f5f8;

const VERTEX_PARS = /* glsl */ `
attribute float aGround;
attribute float aRock;
attribute float aOre;
attribute float aCavity;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vGround;
varying float vRockBase;
varying float vOre;
varying float vCavity;
`;

const VERTEX_BODY = /* glsl */ `
  vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
  vGround = aGround;
  vRockBase = aRock;
  vOre = aOre;
  vCavity = aCavity;
`;

const FRAGMENT_PARS = /* glsl */ `
uniform vec3 uGrassColor;
uniform vec3 uSandColor;
uniform vec3 uRockLightColor;
uniform vec3 uRockDarkColor;
uniform vec3 uSnowColor;
uniform float uSnowLine;
uniform float uLowlandTop;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vGround;
varying float vRockBase;
varying float vOre;
varying float vCavity;

float gMountainBump;
float gMountainBumpScale;
float gMountainRoughness;

float mountainHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float mountainNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = mountainHash31(i);
  float n100 = mountainHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = mountainHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = mountainHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = mountainHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = mountainHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = mountainHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = mountainHash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}
`;

const FRAGMENT_COLOR = /* glsl */ `
{
  float footprint = max(length(dFdx(vWorldPos)), length(dFdy(vWorldPos)));
  float detail = 1.0 - smoothstep(0.28, 1.25, footprint);
  vec3 fp = vWorldPos;

  float nLow = mountainNoise3(fp * 0.55 + vec3(3.1, 7.7, 1.3));
  float nMid = mountainNoise3(fp * 1.55 + vec3(9.2, 2.4, 6.8));
  float nFine = mountainNoise3(fp * 4.4 + vec3(4.6, 8.9, 2.7));
  float grain = nLow * 0.52 + nMid * 0.30 + nFine * 0.18 * detail;

  float ridgeLo = 1.0 - abs(2.0 * mountainNoise3(fp * 1.75 + vec3(12.4, 1.7, 9.2)) - 1.0);
  float ridgeHi = 1.0 - abs(2.0 * mountainNoise3(fp * 4.4 + vec3(4.3, 12.8, 6.1)) - 1.0);
  float crack = pow(clamp(max(ridgeLo, ridgeHi * 0.86), 0.0, 1.0), 9.0);
  float strata = 0.5 + 0.5 * sin(fp.y * 1.15 + (nLow - 0.5) * 4.6 + (nMid - 0.5) * 1.57);

  vec3 geomN = normalize(vWorldNormal);
  float flatMask = smoothstep(
    0.728,
    0.822,
    geomN.y + (nLow - 0.5) * 0.10 + (nMid - 0.5) * 0.05
  );
  // Grass and sand climb only the foot of the massif; higher flat shelves stay granite.
  float lowlandHeight = 1.0 - smoothstep(
    uLowlandTop - 0.6,
    uLowlandTop + ${LOWLAND_FADE.toFixed(2)},
    fp.y + (nLow - 0.5) * 0.8
  );
  float lowlandMask = flatMask * lowlandHeight * (1.0 - clamp(vRockBase, 0.0, 1.0) * 0.32);

  float snowNoise = nLow * 0.62 + nMid * 0.38;
  float snowEdge =
    uSnowLine +
    (snowNoise - 0.5) * ${SNOW_LINE_HALF_RANGE.toFixed(2)} +
    (nFine - 0.5) * 0.22 * detail;
  float snowMask = smoothstep(snowEdge - 0.2, snowEdge + 0.75, fp.y);

  vec3 meadow = uGrassColor * mix(0.80, 1.10, grain);
  meadow += vec3(0.025, 0.045, 0.008) * (nFine - 0.5) * detail;
  vec3 sand = uSandColor * mix(0.88, 1.08, grain);
  vec3 lowland = mix(meadow, sand, clamp(vGround, 0.0, 1.0));

  float rockTone = clamp(
    0.18 + strata * 0.34 + grain * 0.48 - vCavity * 0.42,
    0.0,
    1.0
  );
  vec3 granite = mix(uRockDarkColor, uRockLightColor, rockTone);
  granite *= 1.0 - crack * 0.25;
  granite *= 1.0 - clamp(vOre, 0.0, 1.0) * 0.58;

  vec3 surfaceColor = mix(granite, lowland, lowlandMask);
  float snowTone = clamp(
    0.55 + geomN.y * 0.34 + grain * 0.16 - vCavity * 0.28,
    0.0,
    1.0
  );
  vec3 snowColor = uSnowColor * mix(0.84, 1.0, snowTone);
  diffuseColor.rgb = mix(surfaceColor, snowColor, snowMask);

  gMountainBump =
    nLow * 0.55 + nMid * 0.31 + nFine * 0.22 * detail - crack * 0.22;
  gMountainBumpScale = mix(1.1, 0.16, max(lowlandMask, snowMask));
  float rough = clamp(
    0.92 + (nLow - 0.5) * 0.10 + (nFine - 0.5) * 0.08 * detail - crack * 0.10,
    0.74,
    1.0
  );
  gMountainRoughness = mix(rough, 0.82, snowMask);
}
`;

const FRAGMENT_ROUGHNESS = /* glsl */ `
  roughnessFactor = gMountainRoughness;
`;

const FRAGMENT_NORMAL = /* glsl */ `
{
  vec3 n = normalize(vWorldNormal);
  vec3 dpdx = dFdx(vWorldPos);
  vec3 dpdy = dFdy(vWorldPos);
  float dhdx = dFdx(gMountainBump);
  float dhdy = dFdy(gMountainBump);
  vec3 r1 = cross(dpdy, n);
  vec3 r2 = cross(n, dpdx);
  float det = dot(dpdx, r1);
  vec3 bumped = n;
  if (abs(det) > 1e-10) {
    vec3 grad = sign(det) * (dhdx * r1 + dhdy * r2);
    bumped = normalize(abs(det) * n - gMountainBumpScale * grad);
    if (dot(bumped, n) < 0.2) bumped = normalize(mix(n, bumped, 0.5));
  }
  normal = normalize((viewMatrix * vec4(bumped, 0.0)).xyz);
}
`;

/** Granite material for the smoothed mountain mesh and its vertical skirt. */
export class MountainMaterial {
  public readonly material: THREE.MeshStandardMaterial;
  private readonly uniforms: Record<string, THREE.IUniform>;

  constructor() {
    this.uniforms = {
      uGrassColor: { value: new THREE.Color(COLOR_GRASS) },
      uSandColor: { value: new THREE.Color(COLOR_SAND) },
      uRockLightColor: { value: new THREE.Color(COLOR_ROCK_LIGHT) },
      uRockDarkColor: { value: new THREE.Color(COLOR_ROCK_DARK) },
      uSnowColor: { value: new THREE.Color(COLOR_SNOW) },
      uSnowLine: { value: SNOW_HEIGHT_FLOOR },
      uLowlandTop: { value: LOWLAND_TOP_MIN }
    };
    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      flatShading: false,
      roughness: 0.92,
      metalness: 0.0
    });
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_BODY}`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
        .replace("#include <color_fragment>", `#include <color_fragment>\n${FRAGMENT_COLOR}`)
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>\n${FRAGMENT_ROUGHNESS}`
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>\n${FRAGMENT_NORMAL}`
        );
    };
    this.material.customProgramCacheKey = () => "mountain-granite-v2";
  }

  /** The 5.2 floor is kept, but the real snow line follows the summit height. */
  public setSnowLine(maxHeight: number): void {
    this.uniforms.uSnowLine.value = Math.max(
      SNOW_HEIGHT_FLOOR,
      maxHeight - SNOW_CAP_DEPTH
    );
    this.uniforms.uLowlandTop.value = mountainLowlandTop(maxHeight);
  }

  public dispose(): void {
    this.material.dispose();
  }
}

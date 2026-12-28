import * as THREE from "three";
import {
  MOUNTAIN_STEP,
  MountainHeightField,
  writeFieldNormal
} from "./MountainHeightField";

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

function toByte(value: number): number {
  const clamped = value < 0 ? 0 : value > 1 ? 1 : value;
  return Math.round(clamped * 255);
}

/** Linear-filtered, mipmapped RGBA8 data texture for full-field mountain masks. */
function createFieldDataTexture(
  data: Uint8Array, width: number, height: number
): THREE.DataTexture {
  const texture = new THREE.DataTexture(
    data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType
  );
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Linear-filtered RGBA16F field sample: normal.xyz + full-field height in alpha.
 * Mipmaps are intentionally off so colour classification (grass/snow/rock) and
 * shading normals do not change with camera distance or render LOD.
 */
function createFieldSampleTexture(
  data: Uint16Array, width: number, height: number
): THREE.DataTexture {
  const texture = new THREE.DataTexture(
    data, width, height, THREE.RGBAFormat, THREE.HalfFloatType
  );
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function toHalf(value: number): number {
  return THREE.DataUtils.toHalfFloat(value);
}

const VERTEX_PARS = /* glsl */ `
attribute float aGround;
attribute float aRock;
attribute float aOre;
attribute float aCavity;
attribute float aWall;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vGround;
varying float vRockBase;
varying float vOre;
varying float vCavity;
varying float vWall;
`;

const VERTEX_BODY = /* glsl */ `
  vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
  vGround = aGround;
  vRockBase = aRock;
  vOre = aOre;
  vCavity = aCavity;
  vWall = aWall;
`;

const FRAGMENT_PARS = /* glsl */ `
uniform vec3 uGrassColor;
uniform vec3 uSandColor;
uniform vec3 uRockLightColor;
uniform vec3 uRockDarkColor;
uniform vec3 uSnowColor;
uniform float uSnowLine;
uniform float uLowlandTop;
uniform sampler2D uMountainMasks;
uniform sampler2D uMountainNormals;
uniform vec2 uFieldOrigin;
uniform vec2 uFieldSize;
uniform float uFieldStep;
uniform float uLodKeep;
uniform float uLodInvert;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vGround;
varying float vRockBase;
varying float vOre;
varying float vCavity;
varying float vWall;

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

vec2 mountainFieldUv(vec2 worldXZ) {
  return ((worldXZ - uFieldOrigin) / uFieldStep + 0.5) / uFieldSize;
}

vec3 mountainBaseNormal() {
  vec3 sampled = texture2D(uMountainNormals, mountainFieldUv(vWorldPos.xz)).xyz;
  vec3 worldN = normalize(vWorldNormal);
  return normalize(mix(normalize(sampled), worldN, clamp(vWall, 0.0, 1.0)));
}

float mountainBayer2(vec2 a) {
  a = floor(a);
  return fract(a.x / 2.0 + a.y * a.y * 0.75);
}

float mountainBayer4(vec2 a) {
  return mountainBayer2(0.5 * a) * 0.25 + mountainBayer2(a);
}
`;

const FRAGMENT_COLOR = /* glsl */ `
{
  float footprint = max(length(dFdx(vWorldPos)), length(dFdy(vWorldPos)));
  float detail = 1.0 - smoothstep(0.28, 1.25, footprint);
  vec3 fp = vWorldPos;

  // Surfaces read masks, height and normals from the full-resolution field textures
  // so colouring is identical at every render LOD and camera distance; walls keep
  // their vertex-baked rock masks.
  float groundMask = vGround;
  float rockMask = vRockBase;
  float oreMask = vOre;
  float cavityMask = vCavity;
  if (vWall < 0.5) {
    vec2 fieldUv = mountainFieldUv(fp.xz);
    vec4 fieldMasks = texture2D(uMountainMasks, fieldUv);
    groundMask = fieldMasks.r;
    rockMask = fieldMasks.g;
    oreMask = fieldMasks.b;
    cavityMask = fieldMasks.a;
    fp.y = texture2D(uMountainNormals, fieldUv).a;
  }

  float nLow = mountainNoise3(fp * 0.55 + vec3(3.1, 7.7, 1.3));
  float nMid = mountainNoise3(fp * 1.55 + vec3(9.2, 2.4, 6.8));
  float nFine = mountainNoise3(fp * 4.4 + vec3(4.6, 8.9, 2.7));
  float grain = nLow * 0.52 + nMid * 0.30 + nFine * 0.18 * detail;

  float ridgeLo = 1.0 - abs(2.0 * mountainNoise3(fp * 1.75 + vec3(12.4, 1.7, 9.2)) - 1.0);
  float ridgeHi = 1.0 - abs(2.0 * mountainNoise3(fp * 4.4 + vec3(4.3, 12.8, 6.1)) - 1.0);
  float crack = pow(clamp(max(ridgeLo, ridgeHi * 0.86), 0.0, 1.0), 9.0);
  float strata = 0.5 + 0.5 * sin(fp.y * 1.15 + (nLow - 0.5) * 4.6 + (nMid - 0.5) * 1.57);

  vec3 geomN = mountainBaseNormal();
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
  float lowlandMask = flatMask * lowlandHeight * (1.0 - clamp(rockMask, 0.0, 1.0) * 0.32);

  float snowNoise = nLow * 0.62 + nMid * 0.38;
  float snowEdge =
    uSnowLine +
    (snowNoise - 0.5) * ${SNOW_LINE_HALF_RANGE.toFixed(2)} +
    (nFine - 0.5) * 0.22 * detail;
  float snowMask = smoothstep(snowEdge - 0.2, snowEdge + 0.75, fp.y);

  vec3 meadow = uGrassColor * mix(0.80, 1.10, grain);
  meadow += vec3(0.025, 0.045, 0.008) * (nFine - 0.5) * detail;
  vec3 sand = uSandColor * mix(0.88, 1.08, grain);
  vec3 lowland = mix(meadow, sand, clamp(groundMask, 0.0, 1.0));

  float rockTone = clamp(
    0.18 + strata * 0.34 + grain * 0.48 - cavityMask * 0.42,
    0.0,
    1.0
  );
  vec3 granite = mix(uRockDarkColor, uRockLightColor, rockTone);
  granite *= 1.0 - crack * 0.25;
  granite *= 1.0 - clamp(oreMask, 0.0, 1.0) * 0.58;

  vec3 surfaceColor = mix(granite, lowland, lowlandMask);
  float snowTone = clamp(
    0.55 + geomN.y * 0.34 + grain * 0.16 - cavityMask * 0.28,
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
  vec3 n = mountainBaseNormal();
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

const FRAGMENT_DITHER = /* glsl */ `
if (uLodKeep <= 0.0001) {
  discard;
} else if (uLodKeep < 0.999) {
  float dither = mountainBayer4(gl_FragCoord.xy);
  dither = mix(dither, 1.0 - dither, uLodInvert);
  if (dither > uLodKeep) discard;
}
`;

function applyMountainShader(
  material: THREE.MeshStandardMaterial,
  uniforms: Record<string, THREE.IUniform>
): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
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
      )
      .replace(
        "#include <dithering_fragment>",
        `#include <dithering_fragment>\n${FRAGMENT_DITHER}`
      );
  };
  material.customProgramCacheKey = () => "mountain-granite-v3";
}

/** Granite material for the smoothed mountain mesh and its vertical skirt. */
export class MountainMaterial {
  public readonly material: THREE.MeshStandardMaterial;
  private readonly uniforms: Record<string, THREE.IUniform>;
  private masksTexture: THREE.DataTexture;
  private normalsTexture: THREE.DataTexture;
  private masksData: Uint8Array = new Uint8Array([128, 128, 128, 255]);
  private normalsData: Uint16Array = new Uint16Array([
    toHalf(0), toHalf(0), toHalf(1), toHalf(0)
  ]);
  private textureCols = 1;
  private textureRows = 1;
  private hasFieldData = false;
  private readonly normalScratch = new Float32Array(3);

  constructor() {
    this.masksTexture = createFieldDataTexture(this.masksData, 1, 1);
    this.normalsTexture = createFieldSampleTexture(this.normalsData, 1, 1);
    this.uniforms = {
      uGrassColor: { value: new THREE.Color(COLOR_GRASS) },
      uSandColor: { value: new THREE.Color(COLOR_SAND) },
      uRockLightColor: { value: new THREE.Color(COLOR_ROCK_LIGHT) },
      uRockDarkColor: { value: new THREE.Color(COLOR_ROCK_DARK) },
      uSnowColor: { value: new THREE.Color(COLOR_SNOW) },
      uSnowLine: { value: SNOW_HEIGHT_FLOOR },
      uLowlandTop: { value: LOWLAND_TOP_MIN },
      uMountainMasks: { value: this.masksTexture },
      uMountainNormals: { value: this.normalsTexture },
      uFieldOrigin: { value: new THREE.Vector2(0, 0) },
      uFieldSize: { value: new THREE.Vector2(1, 1) },
      uFieldStep: { value: MOUNTAIN_STEP },
      uLodKeep: { value: 1 },
      uLodInvert: { value: 0 }
    };
    this.material = this.createStandardMaterial();
    applyMountainShader(this.material, this.uniforms);
  }

  private createStandardMaterial(): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      flatShading: false,
      roughness: 0.92,
      metalness: 0.0
    });
  }

  /**
   * Material clone sharing the field uniforms but with its own uLodKeep/uLodInvert.
   * Incoming and outgoing fade materials use complementary dither thresholds.
   */
  public createLodFadeMaterial(invertDither: boolean): {
    material: THREE.MeshStandardMaterial;
    keepUniform: THREE.IUniform;
  } {
    const keepUniform: THREE.IUniform = { value: 1 };
    const uniforms: Record<string, THREE.IUniform> = {
      ...this.uniforms,
      uLodKeep: keepUniform,
      uLodInvert: { value: invertDither ? 1 : 0 }
    };
    const material = this.createStandardMaterial();
    applyMountainShader(material, uniforms);
    return { material, keepUniform };
  }

  /** Rebuilds the full-resolution masks and normals textures for a new field. */
  public setFieldData(field: MountainHeightField, cavity: Float32Array): void {
    const cols = field.cols;
    const rows = field.rows;
    if (!this.hasFieldData || cols !== this.textureCols || rows !== this.textureRows) {
      this.textureCols = cols;
      this.textureRows = rows;
      this.masksData = new Uint8Array(cols * rows * 4);
      this.normalsData = new Uint16Array(cols * rows * 4);
      this.masksTexture.dispose();
      this.normalsTexture.dispose();
      this.masksTexture = createFieldDataTexture(this.masksData, cols, rows);
      this.normalsTexture = createFieldSampleTexture(this.normalsData, cols, rows);
      this.uniforms.uMountainMasks.value = this.masksTexture;
      this.uniforms.uMountainNormals.value = this.normalsTexture;
      this.hasFieldData = true;
    }
    this.uniforms.uFieldOrigin.value.set(field.originX, field.originZ);
    this.uniforms.uFieldSize.value.set(cols, rows);
    this.uniforms.uFieldStep.value = MOUNTAIN_STEP;
    this.fillFieldData(field, cavity, 0, cols - 1, 0, rows - 1);
    this.masksTexture.needsUpdate = true;
    this.normalsTexture.needsUpdate = true;
  }

  /** Updates only the field-node rectangle touched by a ground edit. */
  public updateFieldDataRect(
    field: MountainHeightField,
    cavity: Float32Array,
    ix0: number,
    ix1: number,
    iz0: number,
    iz1: number
  ): void {
    if (!this.hasFieldData || field.cols !== this.textureCols || field.rows !== this.textureRows) {
      this.setFieldData(field, cavity);
      return;
    }
    const x0 = Math.max(0, ix0);
    const x1 = Math.min(field.cols - 1, ix1);
    const z0 = Math.max(0, iz0);
    const z1 = Math.min(field.rows - 1, iz1);
    if (x0 > x1 || z0 > z1) return;
    this.fillFieldData(field, cavity, x0, x1, z0, z1);
    this.masksTexture.needsUpdate = true;
    this.normalsTexture.needsUpdate = true;
  }

  private fillFieldData(
    field: MountainHeightField,
    cavity: Float32Array,
    ix0: number,
    ix1: number,
    iz0: number,
    iz1: number
  ): void {
    const cols = field.cols;
    const masks = this.masksData;
    const normals = this.normalsData;
    const scratch = this.normalScratch;
    for (let iz = iz0; iz <= iz1; iz++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        const i = iz * cols + ix;
        const o = i * 4;
        masks[o] = toByte(field.groundSand[i]);
        masks[o + 1] = toByte(field.rockBase[i]);
        masks[o + 2] = toByte(field.oreRatio[i]);
        masks[o + 3] = toByte(cavity[i]);
        writeFieldNormal(field, ix, iz, scratch, 0);
        normals[o] = toHalf(scratch[0]);
        normals[o + 1] = toHalf(scratch[1]);
        normals[o + 2] = toHalf(scratch[2]);
        normals[o + 3] = toHalf(field.heights[i]);
      }
    }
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
    this.masksTexture.dispose();
    this.normalsTexture.dispose();
  }
}

import * as THREE from "three";
import {
  MOUNTAIN_DETAIL_WORLD_SIZE,
  createMountainDetailTexture
} from "./MountainDetailTexture";
import { MOUNTAIN_STEP, type MountainHeightField } from "./MountainHeightField";
import {
  MOUNTAIN_GRASS_COLOR,
  MOUNTAIN_SAND_COLOR,
  MOUNTAIN_SNOW_COLOR
} from "./MountainPalette";
import type { MountainSurfacing } from "./MountainSurfacing";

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
 * Full-field normals are stored without mipmaps so shading detail does not
 * disappear with distance or render LOD.
 */
function createFieldNormalTexture(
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

const VERTEX_PARS = /* glsl */ `
attribute float aGrain;
attribute float aWall;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vGrain;
varying float vWall;
`;

const VERTEX_BODY = /* glsl */ `
  vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
  vGrain = aGrain;
  vWall = aWall;
`;

const FRAGMENT_PARS = /* glsl */ `
uniform vec3 uGrassColor;
uniform vec3 uSandColor;
uniform vec3 uSnowColor;
uniform sampler2D uMountainAlbedo;
uniform sampler2D uMountainMasks;
uniform sampler2D uMountainNormals;
uniform sampler2D uMountainDetail;
uniform vec2 uFieldOrigin;
uniform vec2 uFieldSize;
uniform float uFieldStep;
uniform float uDetailScale;
uniform float uDetailNormalStrength;
uniform float uLodKeep;
uniform float uLodInvert;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vGrain;
varying float vWall;

vec3 gMountainNormal;
float gMountainRoughness;

vec2 mountainFieldUv(vec2 worldXZ) {
  return ((worldXZ - uFieldOrigin) / uFieldStep + 0.5) / uFieldSize;
}

vec3 mountainBaseNormal() {
  if (vWall > 0.5) return normalize(vWorldNormal);
  vec3 sampled = texture2D(uMountainNormals, mountainFieldUv(vWorldPos.xz)).xyz;
  return normalize(sampled);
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
  float detailFade = 1.0 - smoothstep(0.28, 1.25, footprint);

  float groundMask = 0.0;
  float lowlandMask = 0.0;
  float snowMask = 0.0;
  float cavityMask = 0.0;
  vec3 granite = vColor;
  float broadGrain = clamp(vGrain, 0.0, 1.0);
  if (vWall < 0.5) {
    vec2 fieldUv = mountainFieldUv(vWorldPos.xz);
    vec4 fieldMasks = texture2D(uMountainMasks, fieldUv);
    groundMask = fieldMasks.r;
    lowlandMask = fieldMasks.g;
    snowMask = fieldMasks.b;
    cavityMask = fieldMasks.a;
    vec4 fieldAlbedo = texture2D(uMountainAlbedo, fieldUv);
    granite = fieldAlbedo.rgb;
    broadGrain = clamp(fieldAlbedo.a, 0.0, 1.0);
  }

  vec3 baseNormal = mountainBaseNormal();
  float detailAmount =
    detailFade * (1.0 - snowMask) * (1.0 - lowlandMask * 0.82);
  float detailShade = 1.0;
  vec3 worldNormal = baseNormal;
  if (detailAmount > 0.002) {
    vec3 weights = pow(abs(baseNormal), vec3(4.0));
    weights /= max(weights.x + weights.y + weights.z, 1e-4);
    vec2 uvX = vWorldPos.zy * uDetailScale;
    vec2 uvY = vWorldPos.xz * uDetailScale;
    vec2 uvZ = vWorldPos.xy * uDetailScale;
    vec4 sX = texture2D(uMountainDetail, uvX);
    vec4 sY = texture2D(uMountainDetail, uvY);
    vec4 sZ = texture2D(uMountainDetail, uvZ);
    vec3 nX = sX.rgb * 2.0 - 1.0;
    vec3 nY = sY.rgb * 2.0 - 1.0;
    vec3 nZ = sZ.rgb * 2.0 - 1.0;
    vec3 perturb =
      weights.x * vec3(0.0, nX.y, nX.x) +
      weights.y * vec3(nY.x, 0.0, nY.y) +
      weights.z * vec3(nZ.x, nZ.y, 0.0);
    worldNormal = normalize(
      baseNormal + perturb * (uDetailNormalStrength * detailAmount)
    );
    float sampledShade = sX.a * weights.x + sY.a * weights.y + sZ.a * weights.z;
    detailShade = mix(1.0, sampledShade, detailFade);
  }
  gMountainNormal = worldNormal;

  vec3 meadow = uGrassColor * mix(0.80, 1.10, broadGrain);
  vec3 sand = uSandColor * mix(0.88, 1.08, broadGrain);
  vec3 lowland = mix(meadow, sand, clamp(groundMask, 0.0, 1.0));
  granite *= detailShade;

  float snowTone = clamp(
    0.55 + baseNormal.y * 0.34 + broadGrain * 0.16 - cavityMask * 0.28,
    0.0,
    1.0
  );
  vec3 snowColor = uSnowColor * mix(0.84, 1.0, snowTone);
  vec3 surfaceColor = mix(granite, lowland, clamp(lowlandMask, 0.0, 1.0));
  diffuseColor.rgb = mix(surfaceColor, snowColor, snowMask);

  float roughness = clamp(
    0.92 + (broadGrain - 0.5) * 0.10 + (detailShade - 1.0) * 0.12,
    0.74,
    1.0
  );
  gMountainRoughness = mix(roughness, 0.82, snowMask);
}
`;

const FRAGMENT_ROUGHNESS = /* glsl */ `
  roughnessFactor = gMountainRoughness;
`;

const FRAGMENT_NORMAL = /* glsl */ `
  normal = normalize((viewMatrix * vec4(normalize(gMountainNormal), 0.0)).xyz);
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
  material.customProgramCacheKey = () => "mountain-granite-v5";
}

/** Granite material for the smoothed mountain mesh and its vertical skirt. */
export class MountainMaterial {
  public readonly material: THREE.MeshStandardMaterial;
  private readonly uniforms: Record<string, THREE.IUniform>;
  private readonly detailTexture: THREE.DataTexture;
  private albedoTexture: THREE.DataTexture;
  private masksTexture: THREE.DataTexture;
  private normalsTexture: THREE.DataTexture;
  private textureCols = 1;
  private textureRows = 1;
  private hasFieldData = false;

  constructor() {
    this.detailTexture = createMountainDetailTexture();
    const emptyAlbedo = new Uint8Array([0, 0, 0, 0]);
    const emptyMasks = new Uint8Array([0, 0, 0, 0]);
    const emptyNormals = new Uint16Array([
      THREE.DataUtils.toHalfFloat(0),
      THREE.DataUtils.toHalfFloat(0),
      THREE.DataUtils.toHalfFloat(1),
      THREE.DataUtils.toHalfFloat(0)
    ]);
    this.albedoTexture = createFieldDataTexture(emptyAlbedo, 1, 1);
    this.masksTexture = createFieldDataTexture(emptyMasks, 1, 1);
    this.normalsTexture = createFieldNormalTexture(emptyNormals, 1, 1);
    this.uniforms = {
      uGrassColor: { value: MOUNTAIN_GRASS_COLOR },
      uSandColor: { value: MOUNTAIN_SAND_COLOR },
      uSnowColor: { value: MOUNTAIN_SNOW_COLOR },
      uMountainAlbedo: { value: this.albedoTexture },
      uMountainMasks: { value: this.masksTexture },
      uMountainNormals: { value: this.normalsTexture },
      uMountainDetail: { value: this.detailTexture },
      uFieldOrigin: { value: new THREE.Vector2(0, 0) },
      uFieldSize: { value: new THREE.Vector2(1, 1) },
      uFieldStep: { value: MOUNTAIN_STEP },
      uDetailScale: { value: 1 / MOUNTAIN_DETAIL_WORLD_SIZE },
      uDetailNormalStrength: { value: 0.65 },
      uLodKeep: { value: 1 },
      uLodInvert: { value: 0 }
    };
    this.material = this.createStandardMaterial();
    applyMountainShader(this.material, this.uniforms);
  }

  private createStandardMaterial(): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      flatShading: false,
      roughness: 0.92,
      metalness: 0.0
    });
  }

  /**
   * Material clone sharing the field/detail uniforms but with its own
   * uLodKeep/uLodInvert. Fade clones never dispose the shared textures.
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

  /** Rebinds the GPU field textures to the refreshed surface buffers. */
  public setFieldData(field: MountainHeightField, surface: MountainSurfacing): void {
    const cols = field.cols;
    const rows = field.rows;
    this.uniforms.uFieldOrigin.value.set(field.originX, field.originZ);
    this.uniforms.uFieldSize.value.set(cols, rows);
    this.uniforms.uFieldStep.value = MOUNTAIN_STEP;
    const resized =
      !this.hasFieldData || cols !== this.textureCols || rows !== this.textureRows;
    this.textureCols = cols;
    this.textureRows = rows;
    if (resized) {
      this.albedoTexture.dispose();
      this.masksTexture.dispose();
      this.normalsTexture.dispose();
      this.albedoTexture = createFieldDataTexture(surface.albedo, cols, rows);
      this.masksTexture = createFieldDataTexture(surface.masks, cols, rows);
      this.normalsTexture = createFieldNormalTexture(surface.normals, cols, rows);
      this.uniforms.uMountainAlbedo.value = this.albedoTexture;
      this.uniforms.uMountainMasks.value = this.masksTexture;
      this.uniforms.uMountainNormals.value = this.normalsTexture;
      this.hasFieldData = true;
    } else {
      // Same backing arrays unless the surface was resized, handled above.
      this.albedoTexture.needsUpdate = true;
      this.masksTexture.needsUpdate = true;
      this.normalsTexture.needsUpdate = true;
    }
  }

  /** Marks the already-bound full-field buffers for re-upload after a local edit. */
  public updateFieldData(): void {
    if (!this.hasFieldData) return;
    this.albedoTexture.needsUpdate = true;
    this.masksTexture.needsUpdate = true;
    this.normalsTexture.needsUpdate = true;
  }

  public dispose(): void {
    this.material.dispose();
    this.albedoTexture.dispose();
    this.masksTexture.dispose();
    this.normalsTexture.dispose();
    this.detailTexture.dispose();
  }
}

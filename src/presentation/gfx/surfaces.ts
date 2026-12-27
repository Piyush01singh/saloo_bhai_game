import * as THREE from "three";
import { getNoiseTexture } from "./common";

/** World rectangle covered by the baked lamp/neon light map. */
export const LIGHT_RECT = { minX: -90, minZ: -160, width: 320, depth: 260 };

function pixel(r: number, g: number, b: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

export const worldUniforms = {
  uTime: { value: 0 },
  uRain: { value: 0.7 },
  uNoise: { value: null as THREE.Texture | null },
  uLightField: { value: pixel(0, 0, 0, false) as THREE.Texture },
  uLightRect: { value: new THREE.Vector4(LIGHT_RECT.minX, LIGHT_RECT.minZ, 1 / LIGHT_RECT.width, 1 / LIGHT_RECT.depth) },
  uLightGain: { value: 2.6 },
  uReflTex: { value: pixel(0, 0, 0, false) as THREE.Texture },
  uReflMatrix: { value: new THREE.Matrix4() },
  uReflStrength: { value: 0 }
};

type SurfaceName = "road" | "pave" | "plaster" | "brick" | "concrete" | "forest" | "bark";

interface SurfaceSet {
  d: THREE.IUniform<THREE.Texture>;
  n: THREE.IUniform<THREE.Texture>;
  r: THREE.IUniform<THREE.Texture>;
}

// Flat fallbacks keep the old look until the CC0 photo textures arrive.
const fallback: Record<SurfaceName, [number, number, number]> = {
  road: [56, 58, 64],
  pave: [112, 108, 102],
  plaster: [196, 194, 188],
  brick: [116, 74, 60],
  concrete: [128, 126, 120],
  forest: [66, 70, 46],
  bark: [74, 58, 44]
};

export const surfaceTextures = Object.fromEntries(
  (Object.keys(fallback) as SurfaceName[]).map((name) => [
    name,
    {
      d: { value: pixel(...fallback[name], true) },
      n: { value: pixel(128, 128, 255, false) },
      r: { value: pixel(200, 200, 200, false) }
    } satisfies SurfaceSet
  ])
) as unknown as Record<SurfaceName, SurfaceSet>;

let loading = false;

/** Streams the 1k PBR sets after start-up. Swapping uniform values never recompiles a shader. */
export function loadSurfaceTextures(anisotropy: number): void {
  if (loading) return;
  loading = true;
  const loader = new THREE.TextureLoader();
  const load = (file: string, srgb: boolean, target: THREE.IUniform<THREE.Texture>) => {
    loader.load(
      `./textures/${file}.webp`,
      (tex) => {
        if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = anisotropy;
        target.value = tex;
      },
      undefined,
      () => undefined
    );
  };
  const s = surfaceTextures;
  load("road_d", true, s.road.d);
  load("road_n", false, s.road.n);
  load("road_r", false, s.road.r);
  load("pave_d", true, s.pave.d);
  load("pave_n", false, s.pave.n);
  load("pave_r", false, s.pave.r);
  for (const name of ["plaster", "brick", "concrete", "forest", "bark"] as const) {
    load(`${name}_d`, true, s[name].d);
    load(`${name}_n`, false, s[name].n);
  }
}

const VERT_PARS = /* glsl */ `
  varying vec3 vWPos;
  varying vec3 vWNormal;
`;

const VERT_BODY = /* glsl */ `
  {
    vec4 wp = vec4(transformed, 1.0);
    vec3 wn = objectNormal;
    #ifdef USE_INSTANCING
      wp = instanceMatrix * wp;
      wn = mat3(instanceMatrix) * wn;
    #endif
    vWPos = (modelMatrix * wp).xyz;
    vWNormal = normalize(mat3(modelMatrix) * wn);
  }
`;

const LIGHT_PARS = /* glsl */ `
  uniform sampler2D uLightField;
  uniform vec4 uLightRect;
  uniform float uLightGain;
  varying vec3 vWPos;
  varying vec3 vWNormal;
  vec3 cityLight(vec3 p, vec3 n) {
    vec2 uv = (p.xz + n.xz * 0.9 - uLightRect.xy) * uLightRect.zw;
    float fall = 1.0 - smoothstep(1.2, 8.5, p.y) * 0.93;
    float facing = 0.72 + 0.28 * clamp(n.y, 0.0, 1.0);
    return texture2D(uLightField, uv).rgb * uLightGain * fall * facing;
  }
`;

/** Adds the baked street-light field to any lit material (vehicles, trims, foliage, characters). */
export function addCityLight(material: THREE.Material, strength = 1): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLightField = worldUniforms.uLightField;
    shader.uniforms.uLightRect = worldUniforms.uLightRect;
    shader.uniforms.uLightGain = worldUniforms.uLightGain;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERT_PARS}`)
      .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>\n${VERT_BODY}`);
    // Lambert materials have no objectNormal when flat; all materials used here are smooth-shaded.
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${LIGHT_PARS}`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
         totalEmissiveRadiance += diffuseColor.rgb * cityLight(vWPos, vWNormal) * ${(strength / Math.PI).toFixed(4)};`
      );
  };
  material.customProgramCacheKey = () => `cityLight${strength}`;
}

export type SurfaceKind = "road" | "pavement" | "ground" | "water" | "wall";

export interface SurfaceOptions {
  kind: SurfaceKind;
  set: SurfaceName;
  /** Metres covered by one texture tile. */
  scale: number;
  roughness?: number;
  metalness?: number;
  normalStrength?: number;
  /** Albedo multiplier on top of vertex colours. */
  gain?: number;
}

/**
 * MeshStandardMaterial that samples its PBR set in world space (no UVs needed), adds the lamp light
 * field, and on the ground adds rain-wet darkening, puddles, ripples and mirror reflections.
 */
export function createSurfaceMaterial(opts: SurfaceOptions): THREE.Material {
  worldUniforms.uNoise.value = getNoiseTexture();
  // Walls are matte and cover much of the screen: diffuse-only shading costs far less there.
  const material =
    opts.kind === "wall"
      ? new THREE.MeshLambertMaterial({ vertexColors: true })
      : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: opts.roughness ?? 0.85, metalness: opts.metalness ?? 0 });
  const set = surfaceTextures[opts.set];
  const hasRough = opts.set === "road" || opts.set === "pave";
  const wall = opts.kind === "wall";
  const water = opts.kind === "water";
  const ground = opts.kind === "ground";
  const wet = opts.kind === "road" || opts.kind === "pavement" || ground || water;
  const scale = (1 / opts.scale).toFixed(5);
  const strength = (opts.normalStrength ?? 1).toFixed(3);
  const gain = (opts.gain ?? 1).toFixed(3);

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, worldUniforms, { uMapD: set.d, uMapN: set.n, uMapR: set.r });
    if (ground) {
      shader.uniforms.uMapD2 = surfaceTextures.forest.d;
      shader.uniforms.uMapN2 = surfaceTextures.forest.n;
    }
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERT_PARS}`)
      .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>\n${VERT_BODY}`);

    let fs = shader.fragmentShader.replace(
      "#include <common>",
      `#include <common>
      ${LIGHT_PARS}
      uniform float uTime;
      uniform float uRain;
      uniform sampler2D uNoise;
      uniform sampler2D uMapD;
      uniform sampler2D uMapN;
      uniform sampler2D uMapR;
      ${ground ? "uniform sampler2D uMapD2; uniform sampler2D uMapN2;" : ""}
      ${wet ? "uniform sampler2D uReflTex; uniform mat4 uReflMatrix; uniform float uReflStrength;" : ""}

      vec2 surfaceUv(vec3 p, vec3 n) {
        ${wall
          ? "vec3 a = abs(n); if (a.y > 0.6) return p.xz; return a.x > a.z ? vec2(p.z, p.y) : vec2(p.x, p.y);"
          : "return p.xz;"}
      }

      // Expanding raindrop rings, one per grid cell, two offset layers.
      vec2 rippleLayer(vec2 p, float t) {
        vec2 cell = floor(p);
        vec2 f = fract(p) - 0.5;
        float h = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
        f += (vec2(h, fract(h * 17.31)) - 0.5) * 0.45;
        float age = fract(t + h * 7.0);
        float d = length(f);
        float ring = sin((d - age * 0.45) * 46.0) * smoothstep(0.08, 0.0, abs(d - age * 0.45)) * (1.0 - age);
        return d > 1e-4 ? f / d * ring : vec2(0.0);
      }
      `
    );

    fs = fs.replace(
      "#include <map_fragment>",
      /* glsl */ `
      vec3 geoN = normalize(vWNormal);
      vec2 suv = surfaceUv(vWPos, geoN);
      vec2 tuv = suv * ${scale};
      vec3 albedo = texture2D(uMapD, tuv).rgb;
      vec3 nTex = texture2D(uMapN, tuv).xyz * 2.0 - 1.0;
      float forestMix = 0.0;
      ${ground
        ? `vec4 patchN = texture2D(uNoise, vWPos.xz * 0.011);
           float south = smoothstep(-58.0, -66.0, vWPos.z + (patchN.g - 0.5) * 9.0);
           float outside = smoothstep(58.0, 68.0, vWPos.z);
           forestMix = max(south, outside * 0.8);
           albedo = mix(albedo, texture2D(uMapD2, vWPos.xz * 0.22).rgb * 0.9, forestMix);
           nTex = mix(nTex, texture2D(uMapN2, vWPos.xz * 0.22).xyz * 2.0 - 1.0, forestMix);
           albedo *= 0.75 + 0.5 * patchN.r;`
        : ""}
      float grime = texture2D(uNoise, suv * ${wall ? "0.085" : "0.031"}).r;
      albedo *= 0.72 + 0.56 * grime;
      ${wall
        ? `// Rain streaks running down and damp, dirty plinths.
           float streak = texture2D(uNoise, vec2(suv.x * 0.21, suv.y * 0.012)).g;
           albedo *= 1.0 - 0.34 * smoothstep(0.5, 0.75, streak);
           albedo *= mix(0.55, 1.0, smoothstep(0.0, 1.3, vWPos.y));`
        : ""}
      diffuseColor.rgb *= albedo * ${gain};

      float wetness = ${wet ? "uRain" : "uRain * 0.35"};
      float puddle = 0.0;
      ${water
        ? "puddle = 1.0; wetness = 1.0;"
        : wet
          ? `vec2 pn = texture2D(uNoise, vWPos.xz * 0.045 + 0.31).rg;
             float level = pn.r * 0.72 + pn.g * 0.28;
             puddle = smoothstep(0.56, 0.62, level + wetness * 0.06 - 0.03) * (1.0 - forestMix * 0.7) * smoothstep(0.85, 0.98, geoN.y);`
          : ""}
      diffuseColor.rgb *= mix(1.0, ${wall ? "0.8" : "0.5"}, wetness * (1.0 - forestMix * 0.6));
      diffuseColor.rgb *= 1.0 - puddle * 0.35;
      `
    );

    fs = fs.replace(
      "#include <roughnessmap_fragment>",
      /* glsl */ `
      float roughnessFactor = roughness;
      ${hasRough ? "roughnessFactor *= texture2D(uMapR, tuv).g * 1.25;" : ""}
      roughnessFactor = mix(roughnessFactor, ${wall ? "roughnessFactor * 0.7" : "0.34 + grime * 0.22"}, wetness * (1.0 - forestMix * 0.8));
      roughnessFactor = mix(roughnessFactor, 0.045, puddle);
      `
    );

    fs = fs.replace(
      "#include <normal_fragment_maps>",
      /* glsl */ `
      {
        nTex.xy *= ${strength} * (1.0 - puddle) * ${wall ? "1.0" : "(1.0 - wetness * 0.35)"};
        vec3 wN;
        vec3 a = abs(geoN);
        if (a.y > 0.6) {
          wN = normalize(vec3(nTex.x, nTex.z * sign(geoN.y), -nTex.y));
        } else {
          vec3 t = a.x > a.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
          wN = normalize(t * nTex.x + vec3(0.0, nTex.y, 0.0) + geoN * nTex.z);
        }
        vec2 ripple = vec2(0.0);
        ${wet
          ? `if (puddle > 0.02 && uRain > 0.1) {
               ripple = rippleLayer(vWPos.xz * 1.6, uTime * 1.35) + rippleLayer(vWPos.xz * 2.1 + 0.57, uTime * 1.1);
               wN = normalize(wN + vec3(ripple.x, 0.0, ripple.y) * puddle * uRain * 0.55);
             }`
          : ""}
        ${water
          ? `vec2 flow = vec2(uTime * 0.012, uTime * 0.006);
             vec2 wave = (texture2D(uNoise, vWPos.xz * 0.09 + flow).gb - 0.5) + (texture2D(uNoise, vWPos.xz * 0.23 - flow * 1.7).gb - 0.5);
             wN = normalize(vec3(wave.x * 0.22, 1.0, wave.y * 0.22));`
          : ""}
        normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);
      }
      `
    );

    fs = fs.replace(
      "#include <emissivemap_fragment>",
      /* glsl */ `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * cityLight(vWPos, geoN) * ${(1 / Math.PI).toFixed(4)};
      ${wall ? "totalEmissiveRadiance += diffuseColor.rgb * mix(vec3(0.045, 0.034, 0.028), vec3(0.05, 0.065, 0.1), clamp(vWNormal.y * 0.5 + 0.6, 0.0, 1.0));" : ""}
      ${wet
        ? `if (uReflStrength > 0.0 && geoN.y > 0.7) {
             vec3 worldN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
             vec3 toEye = normalize(cameraPosition - vWPos);
             float fres = pow(1.0 - clamp(dot(toEye, worldN), 0.0, 1.0), 3.0);
             float rough = 1.0 - puddle;
             vec4 rc = uReflMatrix * vec4(vWPos, 1.0);
             vec2 ruv = rc.xy / max(rc.w, 1e-4);
             ruv += worldN.xz * 0.035 + (nTex.xy) * 0.012 * rough;
             float smear = 0.004 + rough * 0.052;
             vec3 refl = texture2D(uReflTex, ruv).rgb * 0.3;
             refl += texture2D(uReflTex, ruv + vec2(0.0, smear * 1.3)).rgb * 0.24;
             refl += texture2D(uReflTex, ruv - vec2(0.0, smear * 1.3)).rgb * 0.24;
             refl += texture2D(uReflTex, ruv + vec2(0.0, smear * 3.4)).rgb * 0.21;
             float amount = mix(0.10, 0.85, fres) * mix(0.55 * wetness * (1.0 - forestMix), 1.25, puddle);
             totalEmissiveRadiance += refl * amount * uReflStrength;
             // The lamp field doubles as a soft glossy sheen toward the horizon.
             vec3 far = vWPos - toEye * vec3(1.0, 0.0, 1.0) * (6.0 * (1.0 + 2.0 * fres));
             totalEmissiveRadiance += texture2D(uLightField, (far.xz - uLightRect.xy) * uLightRect.zw).rgb * uLightGain * fres * wetness * 0.09 * (0.4 + puddle);
           }`
        : ""}
      `
    );
    shader.fragmentShader = fs;
  };
  material.customProgramCacheKey = () => `surface:${opts.kind}:${opts.set}:${scale}:${strength}:${gain}`;
  return material;
}

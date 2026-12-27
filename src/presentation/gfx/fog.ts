import * as THREE from "three";

/** Night haze colour. The sky dome's horizon uses the same value so distant geometry melts into it. */
export const FOG_COLOR = new THREE.Color("#1c2233");
export const FOG_DENSITY = 0.0085;

let patched = false;

/** Replaces three's exponential fog with a ground-hugging height fog for every material. */
export function installHeightFog(): void {
  if (patched) return;
  patched = true;
  const chunk = THREE.ShaderChunk as unknown as Record<string, string>;
  chunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying float vFogDepth;
  varying float vFogHeight;
#endif`;
  chunk.fog_vertex = `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogHeight = dot( viewMatrix[ 1 ].xyz, mvPosition.xyz ) + cameraPosition.y;
#endif`;
  chunk.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying float vFogHeight;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
  chunk.fog_fragment = `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogThick = 0.62 + 0.7 * exp( - max( vFogHeight, 0.0 ) * 0.11 );
    float fogAmount = vFogDepth * fogDensity * fogThick;
    float fogFactor = 1.0 - exp( - fogAmount * fogAmount );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;
}

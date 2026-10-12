import { ShaderChunk } from "three";

// Java fogs the world by horizontal distance (a cylinder around the
// camera) and linearly, so looking down from a height stays clear.
// Underwater, lava and Nether fog start at zero and stay spherical.
ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
  varying vec3 vFogOffset;
#endif`;
ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vFogOffset = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
#endif`;
ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor;
  varying vec3 vFogOffset;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
ShaderChunk.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogDistance = length(vFogOffset);
    float fogFactor = 1.0 - exp(-fogDensity * fogDensity * fogDistance * fogDistance);
  #else
    float fogDistance = fogNear > 0.5 ? length(vFogOffset.xz) : length(vFogOffset);
    float fogFactor = clamp((fogDistance - fogNear) / max(fogFar - fogNear, 0.001), 0.0, 1.0);
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
#endif`;

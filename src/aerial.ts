// Luftperspektive: ersetzt den flachen Nebel von three.js durch Höhennebel mit Sonnenschein.
// - Blick nach unten ins Tal: mehr Dunst. Blick hinauf zu den Gipfeln: klarer.
// - Blick Richtung Sonne: der Dunst leuchtet warm (Lichtstreuung).
// Wirkt auf alle Materialien mit fog: true, ohne jedes Material einzeln anzupassen.
import * as THREE from 'three';

export const fogUniforms = {
  fogSunDir: { value: new THREE.Vector3(0, 1, 0) },
  fogSunCol: { value: new THREE.Color(0, 0, 0) },
};

/** Für Materialien mit eigenem onBeforeCompile: Nebel-Uniforms anhängen. */
export function addFogUniforms(sh: { uniforms: Record<string, THREE.IUniform> }) {
  Object.assign(sh.uniforms, fogUniforms);
}

const C = THREE.ShaderChunk as unknown as Record<string, string>;
C.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogRay;
#endif`;
C.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogRay = transpose(mat3(viewMatrix)) * mvPosition.xyz; // Welt-Richtung Kamera -> Punkt
#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform vec3 fogSunDir;
  uniform vec3 fogSunCol;
  varying float vFogDepth;
  varying vec3 vFogRay;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
C.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogDist = length(vFogRay);
    vec3 fogDir = vFogRay / max(fogDist, 1e-3);
    // exponentieller Höhennebel, über den Sehstrahl gemittelt (relativ zur Kamerahöhe)
    float fogDy = vFogRay.y * 0.0026;
    float fogH = abs(fogDy) > 1e-3 ? (1.0 - exp(-fogDy)) / fogDy : 1.0;
    fogH = clamp(fogH, 0.3, 2.2);
    float fogFactor = 1.0 - exp(- fogDensity * fogDensity * fogDist * fogDist * fogH);
    float fogSun = max(dot(fogDir, fogSunDir), 0.0);
    vec3 fogCol = fogColor + fogSunCol * (pow(fogSun, 8.0) * 0.55 + pow(fogSun, 2.0) * 0.12);
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    vec3 fogCol = fogColor;
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogCol, fogFactor );
#endif`;

// Standard-Materialien ohne eigenes onBeforeCompile bekommen die Uniforms über den Prototyp.
// Der Shader-Code ändert sich dabei nicht, deshalb teilen sie sich weiterhin ihre Programme.
THREE.Material.prototype.onBeforeCompile = function (sh: THREE.WebGLProgramParametersWithUniforms) {
  addFogUniforms(sh);
};

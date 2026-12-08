// Nachbearbeitung: MSAA, leichter Bloom (Sonne, Glitzer), Brillen-Farbfilter, Vignette.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTint: { value: new THREE.Vector3(1, 1, 1) },
    uContrast: { value: 1.0 },
    uSat: { value: 1.0 },
    uVignette: { value: 0.22 },
    uDark: { value: 0.0 }, // Stollen: dunkler
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 uTint; uniform float uContrast, uSat, uVignette, uDark; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb * uTint;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat);
      col = (col - 0.5) * uContrast + 0.5;
      // Grundlook: sanfte S-Kurve, Schatten kühl, Lichter warm, etwas mehr Farbe
      vec3 sc = clamp(col, 0.0, 1.0);
      col = mix(col, sc * sc * (3.0 - 2.0 * sc), 0.22);
      float L = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col *= mix(vec3(0.93, 0.98, 1.08), vec3(1.0, 1.0, 0.99), smoothstep(0.2, 0.8, L));
      col = mix(vec3(L), col, 1.1);
      float v = smoothstep(0.85, 0.2, distance(vUv, vec2(0.5)));
      col *= mix(1.0 - uVignette, 1.0, v) * (1.0 - uDark * 0.25);
      gl_FragColor = vec4(max(col, 0.0), c.a);
    }`,
};

export class Post {
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  grade: ShaderPass;
  enabled = true;
  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.22, 0.5, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
  }
  setSamples(n: number) {
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (rt.samples !== n) { rt.samples = n; rt.dispose(); }
    }
  }
  setSize(w: number, h: number) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); }
  setLens(tint: [number, number, number], contrast: number, sat: number) {
    this.grade.uniforms.uTint.value.set(...tint);
    this.grade.uniforms.uContrast.value = contrast;
    this.grade.uniforms.uSat.value = sat;
  }
  render(scene: THREE.Scene, camera: THREE.Camera) {
    if (this.enabled) this.composer.render();
    else this.renderer.render(scene, camera);
  }
}

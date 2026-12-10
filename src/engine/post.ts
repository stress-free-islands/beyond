import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { Quality } from './quality';

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uExposure: { value: 1 },
    uFade: { value: 0 },
    uTime: { value: 0 },
    uVignette: { value: 0.55 },
    uGrain: { value: 0.018 },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform float uExposure, uFade, uTime, uVignette, uGrain, uAspect;
varying vec2 vUv;

// ACES filmic fit by Stephen Hill (MIT), as used by three.js
vec3 RRTAndODTFit(vec3 v){ vec3 a = v * (v + .0245786) - .000090537; vec3 b = v * (.983729 * v + .4329510) + .238081; return a / b; }
vec3 aces(vec3 c){
  const mat3 I = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777);
  const mat3 O = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
  c = I * (c / .6);
  c = RRTAndODTFit(c);
  return clamp(O * c, 0., 1.);
}
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

void main(){
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  // a channel that is negative or not a number becomes zero on its own; the rest of the pixel is kept
  c = vec3(c.r >= 0. ? c.r : 0., c.g >= 0. ? c.g : 0., c.b >= 0. ? c.b : 0.);
  c *= uExposure;
  vec2 q = (vUv - .5) * vec2(min(uAspect, 1.8) / 1.8 + .45, 1.);
  float vig = smoothstep(1.05, .25, length(q) * 1.25);
  c *= mix(1., vig, uVignette);
  c = aces(max(c, 0.));
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
  // a breath of grain: hides banding in the long dark gradients and feels photographic
  float g = hash(gl_FragCoord.xy + fract(uTime) * 311.7) - .5;
  c += g * uGrain * (1. - .6 * dot(c, vec3(.333)));
  c *= 1. - uFade;
  gl_FragColor = vec4(c, 1.);
}`,
};

export class Post {
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass | null = null;
  private final: ShaderPass;
  exposure = 1;
  fade = 0;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, quality: Quality) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: quality.msaa, depthBuffer: true });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    if (quality.bloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.3, 0.55, 1.0);
      // Replace the stock bright-pass: soft knee instead of a hard cut, a ceiling so the sun cannot flood the
      // frame, and a guard so one bad pixel can never spread through the blur chain.
      const hp = this.bloom.materialHighPassFilter;
      hp.fragmentShader = /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float luminosityThreshold;
        varying vec2 vUv;
        void main(){
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          // a channel that is negative or not a number becomes zero on its own; the rest of the pixel is kept
  c = vec3(c.r >= 0. ? c.r : 0., c.g >= 0. ? c.g : 0., c.b >= 0. ? c.b : 0.);
          c = min(c, vec3(48.));
          float v = max(c.r, max(c.g, c.b));
          float knee = luminosityThreshold * .5;
          float soft = clamp(v - luminosityThreshold + knee, 0., 2. * knee);
          soft = soft * soft / (4. * knee + 1e-4);
          gl_FragColor = vec4(c * max(soft, v - luminosityThreshold) / max(v, 1e-4), 1.);
        }`;
      hp.needsUpdate = true;
      this.composer.addPass(this.bloom);
    }
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);
  }

  setSize(w: number, h: number, pixelRatio: number) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.final.uniforms.uAspect.value = w / h;
  }

  render(dt: number, time: number) {
    const u = this.final.uniforms;
    u.uExposure.value = this.exposure;
    u.uFade.value = this.fade;
    u.uTime.value = time;
    this.composer.render(dt);
  }
}

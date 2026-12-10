import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { BloomPass } from './bloom';
import type { Quality } from './quality';

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uExposure: { value: 1 },
    uFade: { value: 0 },
    uTime: { value: 0 },
    uVignette: { value: 0.55 },
    uGrain: { value: 0.018 },
    uGrainMove: { value: 1 },
    uAspect: { value: 1 },
    tBloom: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    uBloom: { value: 0 },
    uTexel: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform sampler2D tBloom;
uniform float uExposure, uFade, uTime, uVignette, uGrain, uGrainMove, uAspect, uBloom;
uniform vec2 uTexel;
varying vec2 vUv;

// a channel that is negative or not a number becomes zero on its own; the rest of the pixel is kept
vec3 scene(vec2 uv){
  vec3 c = texture2D(tDiffuse, uv).rgb;
  return vec3(c.r >= 0. ? c.r : 0., c.g >= 0. ? c.g : 0., c.b >= 0. ? c.b : 0.);
}

#ifdef EDGE_AA
// Edge anti-aliasing without multisampling. A pixel is touched only when two things are true: the
// depth buffer says the outline of something solid runs through it (a limb against the sky, a
// horizon, a rock), and the picture really steps in brightness there. Then it is blended along the
// edge, never across it (after Timothy Lottes' FXAA). Everything else -- cloud and surface detail,
// stars, city lights, the rings, which are textures and filter themselves -- is left exactly as
// rendered. Edges are judged and blended through a reversible tone curve, the way the eye will see
// them after tone mapping, which keeps a bright limb from swallowing the dark sky beside it.
uniform sampler2D tDepth;
vec3 squash(vec3 c){ return c / (1. + max(c.r, max(c.g, c.b))); }
vec3 expand(vec3 c){ return c / max(1. - max(c.r, max(c.g, c.b)), 1e-3); }
float luma(vec3 c){ return dot(c, vec3(.299, .587, .114)); }
float away(vec2 uv){ return 1. - texture2D(tDepth, uv).r; }   // near / distance, more or less; 0 is the sky
vec3 antialiased(vec2 uv){
  vec3 raw = scene(uv);
  // Across a flat surface this value changes evenly from pixel to pixel, however steeply the
  // surface is seen, so a pixel should sit halfway between its opposite neighbours. Where it does
  // not, something ends there.
  float zM = away(uv);
  float zNW = away(uv + uTexel * vec2(-1., -1.)), zNE = away(uv + uTexel * vec2(1., -1.));
  float zSW = away(uv + uTexel * vec2(-1., 1.)), zSE = away(uv + uTexel * vec2(1., 1.));
  float bend = abs(zNW + zSE - 2. * zM) + abs(zNE + zSW - 2. * zM);
  if (bend <= zM * .12 + 4e-7) return raw;
  vec3 m = squash(raw);
  float lM = luma(m);
  float lNW = luma(squash(scene(uv + uTexel * vec2(-1., -1.))));
  float lNE = luma(squash(scene(uv + uTexel * vec2(1., -1.))));
  float lSW = luma(squash(scene(uv + uTexel * vec2(-1., 1.))));
  float lSE = luma(squash(scene(uv + uTexel * vec2(1., 1.))));
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if (lMax - lMin < max(.02, lMax * .1)) return raw;
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float reduce = max((lNW + lNE + lSW + lSE) * .03125, .0078125);
  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + reduce), -6., 6.) * uTexel;
  vec3 a = .5 * (squash(scene(uv + dir * (1. / 3. - .5))) + squash(scene(uv + dir * (2. / 3. - .5))));
  vec3 b = a * .5 + .25 * (squash(scene(uv - dir * .5)) + squash(scene(uv + dir * .5)));
  float lB = luma(b);
  return expand((lB < lMin || lB > lMax) ? a : b);
}
#endif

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
#ifdef EDGE_AA
  vec3 c = antialiased(vUv);
#else
  vec3 c = scene(vUv);
#endif
  c += texture2D(tBloom, vUv).rgb * uBloom;
  c *= uExposure;
  vec2 q = (vUv - .5) * vec2(min(uAspect, 1.8) / 1.8 + .45, 1.);
  float vig = smoothstep(1.05, .25, length(q) * 1.25);
  c *= mix(1., vig, uVignette);
  c = aces(max(c, 0.));
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
  // a breath of grain: hides banding in the long dark gradients and feels photographic
  float g = hash(gl_FragCoord.xy + fract(uTime) * 311.7 * uGrainMove) - .5;
  c += g * uGrain * (1. - .6 * dot(c, vec3(.333)));
  c *= 1. - uFade;
  gl_FragColor = vec4(c, 1.);
}`,
};

export class Post {
  readonly composer: EffectComposer;
  readonly bloom: BloomPass | null = null;
  private final: ShaderPass;
  exposure = 1;
  fade = 0;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, quality: Quality) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: quality.msaa, depthBuffer: true });
    // the edge anti-aliasing finds outlines in the depth buffer, so it has to be a texture it can read
    if (quality.edgeAA) rt.depthTexture = new THREE.DepthTexture(size.x, size.y);
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    if (quality.bloom) {
      this.bloom = new BloomPass(size.x, size.y);
      this.composer.addPass(this.bloom);
    }
    this.final = new ShaderPass(FinalShader);
    if (quality.tier === 'low') {
      // Light runs on phones and televisions, which stretch each rendered pixel over several of
      // their own: living film grain turns into specks swarming over the picture there. Keep only a
      // still, fainter dither, which is all it takes to hide banding in the dark gradients.
      this.final.uniforms.uGrain.value = 0.008;
      this.final.uniforms.uGrainMove.value = 0;
    }
    if (quality.edgeAA) {
      this.final.material.defines.EDGE_AA = 1;
      this.final.material.needsUpdate = true;
    }
    this.composer.addPass(this.final);
  }

  setSize(w: number, h: number, pixelRatio: number) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.final.uniforms.uAspect.value = w / h;
    (this.final.uniforms.uTexel.value as THREE.Vector2).set(1 / Math.max(1, Math.round(w * pixelRatio)), 1 / Math.max(1, Math.round(h * pixelRatio)));
  }

  render(dt: number, time: number) {
    const u = this.final.uniforms;
    u.uExposure.value = this.exposure;
    u.uFade.value = this.fade;
    u.uTime.value = time;
    const on = !!this.bloom && this.bloom.enabled;
    u.tBloom.value = this.bloom ? this.bloom.texture : null;
    u.tDepth.value = this.composer.readBuffer.depthTexture;
    // the layer weights add up to 3; the 3 here keeps a strength of 1 as bright as it was with the stock bloom
    u.uBloom.value = on ? this.bloom!.strength * 3 : 0;
    this.composer.render(dt);
  }
}

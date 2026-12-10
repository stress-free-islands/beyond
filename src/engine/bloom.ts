import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * A light bloom. The glow is built on a pyramid that starts at a quarter of the frame and halves
 * six more times, with small filters on the way down and back up, and it is added to the picture
 * by the final pass itself. Measured against the stock three.js bloom it replaced, which blurred
 * five half-float layers starting at half the frame and then drew over the whole frame twice more,
 * it costs a fraction of the time: that one effect used to be two thirds of every frame.
 */

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

// Bright pass and 4x reduction in one. Each tap is the average of a 2x2 block of the frame and is
// thresholded on its own, so a star one pixel wide keeps its glow; the four taps tile a 4x4 block
// exactly, so nothing flickers as it drifts across pixels.
const PREFILTER = /* glsl */ `
precision highp float;
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uThreshold;
varying vec2 vUv;
vec3 bright(vec2 o){
  vec3 c = texture2D(tSrc, vUv + o * uTexel).rgb;
  // a channel that is negative or not a number becomes zero, so one bad pixel cannot spread
  c = vec3(c.r >= 0. ? c.r : 0., c.g >= 0. ? c.g : 0., c.b >= 0. ? c.b : 0.);
  c = min(c, vec3(48.));               // a ceiling, so the Sun cannot flood the frame
  float v = max(c.r, max(c.g, c.b));
  float knee = uThreshold * .5;         // soft knee instead of a hard cut
  float soft = clamp(v - uThreshold + knee, 0., 2. * knee);
  soft = soft * soft / (4. * knee + 1e-4);
  return c * max(soft, v - uThreshold) / max(v, 1e-4);
}
void main(){
  gl_FragColor = vec4((bright(vec2(-1., -1.)) + bright(vec2(1., -1.)) + bright(vec2(-1., 1.)) + bright(vec2(1., 1.))) * .25, 1.);
}`;

const DOWN = /* glsl */ `
precision highp float;
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main(){
  vec3 c = texture2D(tSrc, vUv).rgb * 4.;
  c += texture2D(tSrc, vUv + uTexel * vec2(-1., -1.)).rgb;
  c += texture2D(tSrc, vUv + uTexel * vec2(1., -1.)).rgb;
  c += texture2D(tSrc, vUv + uTexel * vec2(-1., 1.)).rgb;
  c += texture2D(tSrc, vUv + uTexel * vec2(1., 1.)).rgb;
  gl_FragColor = vec4(c / 8., 1.);
}`;

// One direction of a Gaussian one texel wide (sigma), seven texels across in five fetches. Only the
// tightest layer gets it: next to a very bright point the edge of the filter is what you see, and a
// Gaussian fades out round where a small box or tent would show its square outline.
const BLUR = /* glsl */ `
precision highp float;
uniform sampler2D tSrc;
uniform vec2 uStep;
varying vec2 vUv;
void main(){
  vec3 c = texture2D(tSrc, vUv).rgb * .3989;
  c += (texture2D(tSrc, vUv + uStep * 1.1824).rgb + texture2D(tSrc, vUv - uStep * 1.1824).rgb) * .2960;
  c += (texture2D(tSrc, vUv + uStep * 3.03).rgb + texture2D(tSrc, vUv - uStep * 3.03).rgb) * .00455;
  gl_FragColor = vec4(c, 1.);
}`;

// Widen the smaller layer with a tent filter and lay this layer on top of it.
const UP = /* glsl */ `
precision highp float;
uniform sampler2D tSrc, tBase;
uniform vec2 uTexel;
uniform float uSrcWeight, uBaseWeight;
varying vec2 vUv;
void main(){
  vec2 h = uTexel * .5;
  vec3 c = texture2D(tSrc, vUv + vec2(-2. * h.x, 0.)).rgb + texture2D(tSrc, vUv + vec2(2. * h.x, 0.)).rgb
         + texture2D(tSrc, vUv + vec2(0., -2. * h.y)).rgb + texture2D(tSrc, vUv + vec2(0., 2. * h.y)).rgb;
  c += 2. * (texture2D(tSrc, vUv + vec2(-h.x, h.y)).rgb + texture2D(tSrc, vUv + vec2(h.x, h.y)).rgb
           + texture2D(tSrc, vUv + vec2(-h.x, -h.y)).rgb + texture2D(tSrc, vUv + vec2(h.x, -h.y)).rgb);
  gl_FragColor = vec4(c / 12. * uSrcWeight + texture2D(tBase, vUv).rgb * uBaseWeight, 1.);
}`;

/**
 * How much each layer contributes, from the tightest glow to the widest. Each layer is twice as
 * wide as the one before; the last ones are a few pixels across and cost nothing, and they give
 * the long, faint veil around the Sun.
 */
const WEIGHTS = [0.56, 0.2, 0.4, 0.42, 0.45, 0.4, 0.57];
const LEVELS = WEIGHTS.length;

export class BloomPass extends Pass {
  strength = 0.3;
  threshold = 1;
  private down: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];
  private prefilter = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: PREFILTER, depthTest: false, depthWrite: false, uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1 } } });
  private downMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: DOWN, depthTest: false, depthWrite: false, uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } } });
  private upMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: UP, depthTest: false, depthWrite: false, uniforms: { tSrc: { value: null }, tBase: { value: null }, uTexel: { value: new THREE.Vector2() }, uSrcWeight: { value: 1 }, uBaseWeight: { value: 1 } } });
  private blurMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: BLUR, depthTest: false, depthWrite: false, uniforms: { tSrc: { value: null }, uStep: { value: new THREE.Vector2() } } });
  private soft: THREE.WebGLRenderTarget[] = [];
  private quad = new FullScreenQuad(this.prefilter);

  constructor(width: number, height: number) {
    super();
    this.needsSwap = false; // the frame itself is left untouched; the final pass adds `texture` to it
    const make = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    for (let i = 0; i < LEVELS; i++) this.down.push(make());
    for (let i = 0; i < LEVELS - 1; i++) this.up.push(make());
    this.soft.push(make(), make());
    this.setSize(width, height);
  }

  /** The finished glow, at a quarter of the frame. */
  get texture(): THREE.Texture {
    return this.up[0].texture;
  }

  setSize(width: number, height: number) {
    let w = Math.max(2, Math.round(width / 4)), h = Math.max(2, Math.round(height / 4));
    for (const t of this.soft) t.setSize(w, h);
    for (let i = 0; i < LEVELS; i++) {
      this.down[i].setSize(w, h);
      if (i < LEVELS - 1) this.up[i].setSize(w, h);
      w = Math.max(1, Math.round(w / 2));
      h = Math.max(1, Math.round(h / 2));
    }
  }

  render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    const draw = (mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget) => {
      this.quad.material = mat;
      renderer.setRenderTarget(target);
      this.quad.render(renderer);
    };
    let u = this.prefilter.uniforms;
    u.tSrc.value = read.texture;
    u.uTexel.value.set(1 / read.width, 1 / read.height);
    u.uThreshold.value = this.threshold;
    draw(this.prefilter, this.down[0]);

    u = this.downMat.uniforms;
    for (let i = 1; i < LEVELS; i++) {
      const src = this.down[i - 1];
      u.tSrc.value = src.texture;
      u.uTexel.value.set(1 / src.width, 1 / src.height);
      draw(this.downMat, this.down[i]);
    }

    // the tightest layer, rounded off
    u = this.blurMat.uniforms;
    u.tSrc.value = this.down[0].texture;
    u.uStep.value.set(1 / this.down[0].width, 0);
    draw(this.blurMat, this.soft[0]);
    u.tSrc.value = this.soft[0].texture;
    u.uStep.value.set(0, 1 / this.down[0].height);
    draw(this.blurMat, this.soft[1]);

    u = this.upMat.uniforms;
    for (let i = LEVELS - 2; i >= 0; i--) {
      const widest = i === LEVELS - 2;
      const src = widest ? this.down[i + 1] : this.up[i + 1];
      u.tSrc.value = src.texture;
      u.tBase.value = i === 0 ? this.soft[1].texture : this.down[i].texture;
      u.uTexel.value.set(1 / src.width, 1 / src.height);
      u.uSrcWeight.value = widest ? WEIGHTS[i + 1] : 1;
      u.uBaseWeight.value = WEIGHTS[i];
      draw(this.upMat, this.up[i]);
    }
  }

  dispose() {
    for (const t of [...this.down, ...this.up, ...this.soft]) t.dispose();
    this.prefilter.dispose();
    this.downMat.dispose();
    this.upMat.dispose();
    this.blurMat.dispose();
    this.quad.dispose();
  }
}

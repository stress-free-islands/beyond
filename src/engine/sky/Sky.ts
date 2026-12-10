import * as THREE from 'three';
import { NOISE } from '../shaders/common';
import type { Quality } from '../quality';

/** Mulberry32 — small deterministic PRNG so the sky is the same every visit. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = vec4(p.xy, p.w * 0.99999, p.w);
}`;

const SKY_FRAG = /* glsl */ `
precision highp float;
uniform samplerCube tMilky;
uniform samplerCube tNebula;
uniform float uMilky, uNebula, uHasNebula;
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  vec3 q = vec3(-d.x, d.y, d.z);
  vec3 col = textureCube(tMilky, q).rgb * uMilky;
  if (uHasNebula > .5 && uNebula > .001) col += textureCube(tNebula, q).rgb * uNebula;
  gl_FragColor = vec4(col, 1.);
}`;

const STAR_VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
attribute float aPhase;
uniform float uPx, uTime, uTwinkle, uGain;
varying vec3 vColor;
void main(){
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = vec4(p.xy, p.w * 0.99999, p.w);
  float tw = 1. + uTwinkle * .22 * sin(uTime * (.5 + aPhase * 1.4) + aPhase * 40.);
  vColor = aColor * tw * uGain;
  gl_PointSize = aSize * uPx;
}`;

const STAR_FRAG = /* glsl */ `
precision highp float;
varying vec3 vColor;
void main(){
  vec2 q = gl_PointCoord - .5;
  float r2 = dot(q, q);
  float a = exp(-r2 * 22.) - .004;
  if (a <= 0.) discard;
  gl_FragColor = vec4(vColor * a, 1.);
}`;

const DUST_VERT = /* glsl */ `
attribute float aSeed;
uniform vec3 uCam;
uniform float uBox, uPx, uGain, uTime;
varying float vA;
varying float vSeed;
void main(){
  vec3 p = (fract(position - uCam / uBox) - .5) * uBox;
  float dist = length(p);
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.0);
  gl_Position = clip;
  float fade = smoothstep(uBox * .5, uBox * .28, dist) * smoothstep(uBox * .01, uBox * .07, dist);
  float s = (.6 + aSeed * 1.4) * uBox * .012 / max(dist, 1e-3);
  gl_PointSize = clamp(s * uPx * 60., 1.2 * uPx, 7. * uPx);
  vA = fade * uGain * (.35 + .65 * aSeed) * (1. + .2 * sin(uTime * (.3 + aSeed) + aSeed * 50.));
  vSeed = aSeed;
}`;

const DUST_FRAG = /* glsl */ `
precision highp float;
varying float vA;
varying float vSeed;
void main(){
  vec2 q = gl_PointCoord - .5;
  float a = exp(-dot(q, q) * 20.) - .006;
  if (a <= 0.) discard;
  vec3 tint = mix(vec3(.75, .85, 1.), vec3(1., .9, .78), step(.6, vSeed));
  gl_FragColor = vec4(tint * a * vA, 1.);
}`;

const MILKY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform mat3 uGal;
${NOISE}
void main(){
  vec3 d = normalize(vDir);
  vec3 g = uGal * d;                       // galactic frame: the disc lies in the xz-plane, centre toward +x
  float lon = atan(g.z, g.x);
  float lat = asin(clamp(g.y, -1., 1.));
  vec3 w = vec3(fbm5(g * 2.1 + 1.7), fbm5(g * 2.1 + 9.2), fbm5(g * 2.1 + 5.3)) - .5;
  // the disc thickens and brightens toward the centre
  float toward = clamp(.5 + .5 * cos(lon), 0., 1.);
  float width = mix(.085, .2, pow(toward, 1.5));
  float y = lat + (fbm3(g * 1.6 + 4.) - .5) * .09;
  float band = exp(-pow(abs(y) / width + 1e-6, 1.7));
  float haze = exp(-abs(y) / (width * 3.2));
  float bulge = exp(-(lon * lon / .32 + lat * lat / .05));
  float clouds = fbm5(g * 4.5 + w * 1.6);
  float fine = fbm5(g * 17. + w * 3.);
  // dark dust: a ragged rift along the mid-plane plus filaments reaching out of it
  float rift = smoothstep(.4, .68, fbm5(vec3(g.x * 5., g.y * 16., g.z * 5.) + w * 2.4 + 12.));
  rift *= exp(-pow(abs(y + (clouds - .5) * .05) / (width * .55), 2.));
  float fil = smoothstep(.55, .8, fbm5(g * 9. + w * 4. + 31.)) * exp(-pow(abs(y) / (width * 1.6), 2.));
  float dust = clamp(rift * .9 + fil * .55, 0., 1.);
  vec3 arm = vec3(.44, .6, 1.), core = vec3(1., .78, .5);
  arm = mix(arm, vec3(.85, .76, .8), toward * .55);
  vec3 col = arm * band * (.1 + 1.9 * pow(clouds, 2.5)) * (.45 + .75 * toward) * (.5 + 1.0 * fine);
  col += core * bulge * (.7 + .6 * clouds) * 1.5;
  col += arm * haze * .05;
  col *= 1. - .86 * dust;
  // warm reddening where dust thins the starlight
  col = mix(col, col * vec3(1.25, .9, .7), dust * .35);
  col *= .08;
  // unresolved star grains, densest in the band
  vec3 cell = floor(d * 520.);
  vec3 hc = hashCell(cell);
  vec3 sp = (hashCell(cell + 31.) - .5) * .6;
  float sd = length(fract(d * 520.) - .5 - sp);
  float dens = .0025 + .03 * band * (1. - dust) + .02 * bulge;
  col += vec3(.85, .9, 1.) * step(1. - dens, hc.x) * exp(-sd * sd * 70.) * (.05 + .22 * hc.y);
  // the two Magellanic clouds
  vec3 lmc = normalize(vec3(.15, -.55, -.82)), smc = normalize(vec3(.55, -.7, -.45));
  float dl = max(dot(g, lmc), 0.), dsm = max(dot(g, smc), 0.);
  col += vec3(.7, .78, 1.) * (exp(-(1. - dl) * 900.) * .05 + exp(-(1. - dsm) * 2200.) * .035) * (.5 + clouds);
  gl_FragColor = vec4(max(col, 0.), 1.);
}`;

const NEBULA_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
${NOISE}
vec3 warp3(vec3 p){ return vec3(fbm5(p + 3.1), fbm5(p + vec3(7.7, 1.3, 4.2)), fbm5(p + vec3(11.3, 8.1, 2.9))) - .5; }

// a small tilted spiral galaxy drawn on the tangent plane around direction c
vec3 galaxy(vec3 d, vec3 c, float size, float tilt, float rot, vec3 tint){
  float cd = dot(d, c);
  if (cd < .9) return vec3(0.);
  vec3 ax = normalize(cross(c, vec3(.13, .97, .2)));
  vec3 ay = cross(c, ax);
  vec2 q = vec2(dot(d, ax), dot(d, ay)) / size;
  float cr = cos(rot), sr = sin(rot);
  q = mat2(cr, -sr, sr, cr) * q;
  q.y /= tilt;
  float r = length(q);
  float th = atan(q.y, q.x);
  float arms = .5 + .5 * cos(2. * th - 5.5 * log(r + .08) + 1.);
  arms = pow(max(arms, 0.), 1.6) * (.6 + .8 * vnoise(vec3(q * 9., 2.)));
  float disk = exp(-r * 3.2);
  float core = exp(-r * r * 60.);
  vec3 col = tint * disk * (.25 + 1.1 * arms) * .55 + vec3(1., .86, .66) * core * 1.6;
  return col * smoothstep(1.6, .7, r);
}

void main(){
  vec3 d = normalize(vDir);
  vec3 p = d * 1.55;
  vec3 w = warp3(p * 1.25);
  float n1 = fbm5(p * 1.15 + w * 1.7);
  float n2 = fbm5(p * 3.0 + w * 2.6 + 20.);
  float n3 = fbm5(p * 7.5 - w * 1.4 + 40.);
  // nebulae gather in a few large provinces, leaving wide calm voids
  float province = smoothstep(.44, .7, fbm3(d * .95 + vec3(5., 1., 2.)));
  float dens = smoothstep(.36, .82, n1);
  float fil = pow(max(1. - abs(n2 * 2. - 1.), 0.), 2.6);
  float hue = fbm3(d * 1.35 + 9.);
  vec3 blue = vec3(.07, .16, .52), rose = vec3(.52, .1, .24), teal = vec3(.05, .34, .40), amber = vec3(.5, .3, .13);
  vec3 col = mix(blue, rose, smoothstep(.38, .66, hue));
  col = mix(col, teal, smoothstep(.52, .8, fbm3(d * 2.2 + 30.)) * .8);
  col = mix(col, amber, smoothstep(.62, .85, fbm3(d * 1.7 + 51.)) * .55);
  vec3 c = col * dens * (.22 + 1.25 * fil * (.4 + n3)) * province * 1.6;
  // bright ionised cores
  c += vec3(.9, .55, .6) * pow(max(dens * fil, 0.), 4.) * province * .9;
  // dark dust lanes cut through the glow
  float dust = smoothstep(.48, .78, fbm5(p * 2.3 + w * 3. + 60.));
  c *= 1. - .78 * dust;
  // faint ambient wash so the voids still have depth
  c += vec3(.008, .012, .026) * (.4 + n1) + vec3(.02, .008, .016) * smoothstep(.5, .9, n2) * .4;
  // unresolved star dust
  vec3 cell = floor(d * 420.);
  vec3 hc = hashCell(cell);
  vec3 sp = (hashCell(cell + 31.) - .5) * .6;
  float sd = length(fract(d * 420.) - .5 - sp);
  c += vec3(.9, .95, 1.) * step(.992, hc.x) * exp(-sd * sd * 60.) * (.2 + .9 * hc.y);
  c += galaxy(d, normalize(vec3(-.45, .52, -.72)), .075, .42, .6, vec3(.55, .7, 1.));
  c += galaxy(d, normalize(vec3(.8, -.25, .52)), .03, .75, 2.1, vec3(.8, .8, 1.)) * .7;
  c += galaxy(d, normalize(vec3(.1, .88, .45)), .02, .3, 1.2, vec3(.9, .8, .7)) * .6;
  gl_FragColor = vec4(max(c, 0.), 1.);
}`;

export interface SkyWeights {
  milky: number;
  nebula: number;
  stars: number;
  dust: number;
}

export class Sky {
  readonly group = new THREE.Group();
  readonly weights: SkyWeights = { milky: 1, nebula: 0, stars: 1, dust: 0 };
  twinkle = 1;
  private skyMat: THREE.ShaderMaterial;
  private starMat: THREE.ShaderMaterial;
  private dustMat: THREE.ShaderMaterial;
  private dust: THREE.Points;
  private nebulaRT: THREE.WebGLCubeRenderTarget | null = null;
  private milkyRT: THREE.WebGLCubeRenderTarget | null = null;
  private uGal: THREE.Matrix3;

  constructor(private renderer: THREE.WebGLRenderer, private quality: Quality) {
    // orientation of the galactic plane in our scene: tilted so the band sweeps diagonally across most views
    const gal = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(1.05, 0.6, 0.35));
    this.uGal = new THREE.Matrix3().setFromMatrix4(gal);

    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: {
        tMilky: { value: null },
        tNebula: { value: null },
        uMilky: { value: 1 },
        uNebula: { value: 0 },
        uHasNebula: { value: 0 },
      },
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
    });
    const sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), this.skyMat);
    sphere.frustumCulled = false;
    sphere.renderOrder = -1000;
    this.group.add(sphere);

    // ---- point stars
    const bright = quality.starCount;
    // a second, much fainter population packed into the galactic plane: it turns the Milky Way's glow into star-dust
    const faint = Math.round(bright * 3.6);
    const n = bright + faint;
    const rand = rng(20261210);
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), phase = new Float32Array(n);
    const galInv = gal.clone().invert();
    const v = new THREE.Vector3();
    const palette: [number, number, number, number][] = [
      [0.5, 1.0, 0.96, 0.9],
      [0.7, 0.8, 0.87, 1.0],
      [0.85, 1.0, 0.86, 0.66],
      [0.93, 1.0, 0.72, 0.5],
      [1.0, 0.7, 0.8, 1.0],
    ];
    const lo = Math.pow(10, 0.5 * -1.2), hi = Math.pow(10, 0.5 * 6.6);
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rand() * 0.9999)) * Math.cos(rand() * Math.PI * 2);
    for (let i = bright; i < n; ) {
      const lon = (rand() * 2 - 1) * Math.PI;
      const toward = 0.5 + 0.5 * Math.cos(lon);
      if (rand() > 0.3 + 0.7 * toward) continue;
      const lat = gauss() * (0.06 + 0.1 * toward * toward) + Math.sin(lon * 3.1 + 1.3) * 0.02;
      v.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)).applyMatrix4(galInv);
      pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
      const I = 0.13 + 0.42 * Math.pow(rand(), 2.4);
      const warm = toward * toward * (0.4 + 0.6 * rand());
      col[i * 3] = I * (0.86 + 0.22 * warm);
      col[i * 3 + 1] = I * (0.9 + 0.02 * warm);
      col[i * 3 + 2] = I * (1.0 - 0.3 * warm);
      size[i] = 1.25 + 0.9 * rand();
      phase[i] = rand();
      i++;
    }
    for (let i = 0; i < bright; ) {
      // uniform on the sphere, then thinned away from the galactic plane
      const z = rand() * 2 - 1, a = rand() * Math.PI * 2, r = Math.sqrt(1 - z * z);
      v.set(r * Math.cos(a), z, r * Math.sin(a));
      const dens = 0.32 + 0.68 * Math.exp(-((z / 0.33) ** 2));
      if (rand() > dens) continue;
      v.applyMatrix4(galInv); // galactic -> scene
      pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
      const m = Math.log10(lo + rand() * (hi - lo)) / 0.5;
      const flux = Math.pow(10, -0.4 * m);
      const I = Math.min(Math.max(Math.pow(flux, 0.45) * 3.0, 0.38), 6);
      const pick = rand();
      const c = palette.find((e) => pick <= e[0])!;
      const sat = 0.6 + rand() * 0.5;
      col[i * 3] = (1 + (c[1] - 1) * sat) * I;
      col[i * 3 + 1] = (1 + (c[2] - 1) * sat) * I;
      col[i * 3 + 2] = (1 + (c[3] - 1) * sat) * I;
      size[i] = 1.6 + 1.6 * Math.sqrt(I);
      phase[i] = rand();
      i++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    this.starMat = new THREE.ShaderMaterial({
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      uniforms: { uPx: { value: 1 }, uTime: { value: 0 }, uTwinkle: { value: 1 }, uGain: { value: 1 } },
      // additive but kept in the opaque queue, so it is drawn before any planet and never on top of one
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      transparent: false,
    });
    const stars = new THREE.Points(g, this.starMat);
    stars.frustumCulled = false;
    stars.renderOrder = -999;
    this.group.add(stars);

    // ---- near-field motes: give slow camera drift a sense of depth in deep space
    const dn = Math.round(n * 0.35);
    const dpos = new Float32Array(dn * 3), dseed = new Float32Array(dn);
    for (let i = 0; i < dn; i++) {
      dpos[i * 3] = rand(); dpos[i * 3 + 1] = rand(); dpos[i * 3 + 2] = rand();
      dseed[i] = rand();
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    dg.setAttribute('aSeed', new THREE.BufferAttribute(dseed, 1));
    this.dustMat = new THREE.ShaderMaterial({
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      uniforms: { uCam: { value: new THREE.Vector3() }, uBox: { value: 60 }, uPx: { value: 1 }, uGain: { value: 0 }, uTime: { value: 0 } },
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      transparent: false,
    });
    this.dust = new THREE.Points(dg, this.dustMat);
    this.dust.frustumCulled = false;
    this.dust.renderOrder = -998;
    this.dust.visible = false;
    this.group.add(this.dust);
  }

  /** Renders a procedural sky into a cubemap once; afterwards it costs a single texture fetch per pixel. */
  private bake(fragmentShader: string, size: number, uniforms: Record<string, THREE.IUniform> = {}): THREE.WebGLCubeRenderTarget {
    const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const scene = new THREE.Scene();
    const mat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader,
      uniforms,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(5, 3), mat);
    scene.add(mesh);
    const cam = new THREE.CubeCamera(0.1, 20, rt);
    const prevTarget = this.renderer.getRenderTarget();
    cam.update(this.renderer, scene);
    this.renderer.setRenderTarget(prevTarget);
    mesh.geometry.dispose();
    mat.dispose();
    return rt;
  }

  /** The Milky Way is generated, not photographed: no compression artefacts, and it holds up at any exposure. */
  load() {
    if (this.milkyRT) return;
    this.milkyRT = this.bake(MILKY_FRAG, this.quality.nebulaSize, { uGal: { value: this.uGal } });
    this.skyMat.uniforms.tMilky.value = this.milkyRT.texture;
  }

  bakeNebula() {
    if (this.nebulaRT) return;
    this.nebulaRT = this.bake(NEBULA_FRAG, this.quality.nebulaSize);
    this.skyMat.uniforms.tNebula.value = this.nebulaRT.texture;
    this.skyMat.uniforms.uHasNebula.value = 1;
  }

  update(camera: THREE.PerspectiveCamera, time: number, pixelRatio: number, viewportHeight: number) {
    const w = this.weights;
    this.skyMat.uniforms.uMilky.value = w.milky;
    this.skyMat.uniforms.uNebula.value = w.nebula;
    // keep stars the same apparent size regardless of resolution and field of view
    const px = pixelRatio * Math.max(viewportHeight / 1080, 0.75) * Math.sqrt(50 / camera.fov);
    this.starMat.uniforms.uPx.value = px;
    this.starMat.uniforms.uTime.value = time;
    this.starMat.uniforms.uTwinkle.value = this.twinkle;
    this.starMat.uniforms.uGain.value = w.stars;
    this.dust.visible = w.dust > 0.002;
    if (this.dust.visible) {
      this.dustMat.uniforms.uCam.value.copy(camera.position);
      this.dustMat.uniforms.uPx.value = px;
      this.dustMat.uniforms.uGain.value = w.dust;
      this.dustMat.uniforms.uTime.value = time;
    }
  }
}

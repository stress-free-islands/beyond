import * as THREE from 'three';
import { NOISE } from '../shaders/common';
import type { Quality } from '../quality';
import { rng } from '../sky/Sky';
import { Heightfield } from './Heightfield';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type TerrainStyle = 'moon' | 'mars' | 'ice';

export interface TerrainConfig {
  style: TerrainStyle;
  /** side length of the square terrain patch, metres */
  extent: number;
  /** large-scale shape, sampled into the heightfield */
  base: (x: number, z: number) => number;
  /** craters and other stamps applied to the heightfield */
  stamp?: (hf: Heightfield) => void;
  /** fine relief near the camera (not stored in the heightfield) */
  detail: (x: number, z: number) => number;
  detailRadius: number;
  /** radius of the world, for horizon curvature */
  planetRadius: number;
  sunDir: THREE.Vector3;
  sunE: number;
  sunColor: [number, number, number];
  ambient: [number, number, number];
  rocks: { count: number; min: number; max: number; radius: number; color: THREE.ColorRepresentation; seed: number };
  /** extra GLSL: must define `vec3 fogColor(vec3 viewDir)` when FOG is used */
  fogGLSL?: string;
  fogDistance?: number;
  uniforms?: Record<string, THREE.IUniform>;
}

/** Mars sky colour, shared by the sky dome and the terrain haze so distant hills dissolve into exactly the right tone. */
export const MARS_SKY = /* glsl */ `
uniform vec3 uSkySun;
uniform float uSunRad, uSkyTime;
vec3 marsSky(vec3 d, bool disc){
  float y = max(d.y, 0.);
  float c = clamp(dot(d, uSkySun), -1., 1.);
  float ang = acos(c);
  // dust-laden air: butterscotch at the horizon, dim brown-grey overhead
  vec3 horizon = vec3(.43, .285, .18), zenith = vec3(.09, .074, .068);
  vec3 col = mix(zenith, horizon, exp(-y * 3.4));
  // at dusk the whole sky dims away from the sun
  col *= .2 + .8 * exp(-ang * 1.15);
  // fine dust scatters blue light forward: a cool aureole around the setting sun. It takes the
  // place of the dust's own colour there rather than adding to it, or the two sum to a pale grey
  float aur = exp(-ang * 3.1);
  col *= 1. - .78 * aur;
  vec3 blue = vec3(.07, .27, 1.);
  float low = .35 + .65 * exp(-y * 2.2);
  col += blue * (aur * 1.05 + exp(-ang * 10.) * 1.2) * low;
  col += vec3(.36, .62, 1.) * exp(-ang * 34.) * .8;
  if (disc) col += vec3(1., .97, .93) * smoothstep(uSunRad * 1.2, uSunRad * .8, ang) * 34.;
  // the thickest dust hugs the ground and swallows light
  col *= mix(vec3(.5, .4, .36), vec3(1.), smoothstep(0., .07, y));
  return col;
}
`;

const VERT = /* glsl */ `
uniform float uPlanetR;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vView;
void main(){
  vWorld = position;
  vNormal = normal;
  vec3 p = position;
  p.y -= dot(p.xz, p.xz) / (2. * uPlanetR);
  vView = p - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const LIGHT_COMMON = /* glsl */ `
uniform sampler2D tShadow, tFine;
uniform vec3 uSun, uSunCol, uAmbient, uFill;
uniform float uExtent, uFineHalf, uSunE, uPixelAngle, uFogDist;
const float PI = 3.14159265359;
float shadowAt(vec2 xz){
  float s = texture2D(tShadow, xz / uExtent + .5).r;
  vec2 f = xz / (2. * uFineHalf) + .5;
  float m = min(min(f.x, 1. - f.x), min(f.y, 1. - f.y));
  if (m > 0.) s = min(s, mix(1., texture2D(tFine, f).r, smoothstep(0., .05, m)));
  return s;
}
`;

const FRAG = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vView;
${NOISE}
${LIGHT_COMMON}
#ifdef FOG
FOG_GLSL
#endif

// The ground's colour is built from noise, and noise finer than a pixel does not average out by
// itself: far away it turns into grains that crawl as the camera moves. So every layer of it is
// faded to its mean as it shrinks below the pixel (fp: the pixel's size on the ground, in p's units).
float soften(float fp){ return 1. - smoothstep(.3, .75, fp); }
float fbmF(vec2 p, float fp){
  float a = .5, s = 0.;
  for (int i = 0; i < 4; i++){
    float w = soften(fp);
    s += a * (w > 0. ? mix(.5, vnoise2(p), w) : .5);
    p = p * 2.03 + 17.1; fp *= 2.03; a *= .5;
  }
  return s / .9375;
}
// a thin line in the noise (where it crosses .5), kept as wide as a pixel and dimmed to match
float vein(float n, float w, float g){ return smoothstep(w + g, 0., abs(n - .5)) * w / (w + g); }

// Three bands of procedural micro-relief, each faded out before it would alias.
vec3 detailNormal(vec3 N, vec2 xz, float foot){
  vec2 g = vec2(0.);
  const float e = .22;
  float w1 = 1. - smoothstep(.8, 2.6, foot);
  if (w1 > 0.){ vec2 p = xz / 5.2; float n0 = fbm2d(p); g += vec2(fbm2d(p + vec2(e, 0.)) - n0, fbm2d(p + vec2(0., e)) - n0) / e * BUMP1 * w1; }
#ifdef DETAIL
  float w2 = 1. - smoothstep(.16, .55, foot);
  if (w2 > 0.){ vec2 p = xz / 1.1 + 31.; float n0 = fbm2d(p); g += vec2(fbm2d(p + vec2(e, 0.)) - n0, fbm2d(p + vec2(0., e)) - n0) / e * BUMP2 * w2; }
  float w3 = 1. - smoothstep(.03, .11, foot);
  if (w3 > 0.){ vec2 p = xz / .21 + 77.; float n0 = fbm2d(p); g += vec2(fbm2d(p + vec2(e, 0.)) - n0, fbm2d(p + vec2(0., e)) - n0) / e * BUMP3 * w3; }
#endif
  return normalize(N - vec3(g.x, 0., g.y));
}

void main(){
  vec3 N = normalize(vNormal);
  float dist = length(vView);
  vec3 V = -vView / dist;
  vec2 xz = vWorld.xz;
  // the pixel's size on the ground: across the view it is the distance times the pixel's angle,
  // along the view it stretches without limit toward the horizon. The geometric mean of the two
  // fades detail early enough to stop the crawling without flattening the middle distance.
  float across = dist * uPixelAngle;
  vec2 fw = fwidth(xz);
  float foot = sqrt(across * max(max(fw.x, fw.y), across));
  vec3 Nd = detailNormal(N, xz, foot);
  float sh = shadowAt(xz);
  float mu0 = max(dot(Nd, uSun), 0.);
  float mu = max(dot(Nd, V), .04);
  vec3 H = normalize(uSun + V);
  vec3 col;

#ifdef STYLE_MOON
  float big = fbmF(xz / 210., foot / 210.), mid = fbmF(xz / 11. + 3., foot / 11.), fine = mix(.5, vnoise2(xz * 5.), soften(foot * 5.));
  float alb = .17 * (.66 + .68 * big) * (.82 + .36 * mid) * (.9 + .2 * fine);
  vec3 albedo = alb * vec3(1., .972, .935);
  // regolith: strong backscatter, almost no limb darkening
  float mw = max((dot(Nd, uSun) + .04) / 1.04, 0.);
  float f = mix(mw, 2. * mw / (mw + mu), .5);
  float surge = 1. + .7 * pow(max(dot(V, uSun), 0.), 28.);
  col = albedo * (uSunCol * f * sh * surge * uSunE / PI + uAmbient * (.6 + .4 * N.y) + vec3(.5, .68, 1.) * .0025 * uSunE * max(dot(Nd, uFill), 0.));
#endif

#ifdef STYLE_MARS
  float big = fbmF(xz / 70., foot / 70.), mid = fbmF(xz / 6. + 9., foot / 6.), fine = mix(.5, vnoise2(xz * 7.), soften(foot * 7.));
  vec3 albedo = mix(vec3(.33, .155, .08), vec3(.5, .27, .14), big);
  albedo = mix(albedo, vec3(.13, .075, .055), smoothstep(.56, .78, fbmF(xz / 17. + 40., foot / 17.)) * .7);
  albedo *= (.85 + .3 * mid) * (.93 + .14 * fine);
  vec3 sunH = normalize(vec3(uSun.x, 0., uSun.z));
  vec3 amb = uAmbient * (.45 + .55 * Nd.y) + vec3(.2, .3, .5) * .1 * pow(max(dot(Nd, sunH), 0.), 2.);
  col = albedo * (uSunCol * mu0 * sh + amb) * uSunE / PI;
#endif

#ifdef STYLE_ICE
  float big = fbmF(xz / 90., foot / 90.), mid = fbmF(xz / 7. + 5., foot / 7.);
  vec3 albedo = vec3(.84, .89, .96) * (.88 + .16 * big) * (.94 + .1 * mid);
  // hairline fractures showing deeper, bluer ice
  float veins = vein(fbmF(xz / 31. + 12., foot / 31.), .022, foot / 31. * 1.5) + vein(fbmF(xz / 6.3 + 50., foot / 6.3), .012, foot / 6.3 * 1.5) * .6;
  albedo = mix(albedo, vec3(.3, .55, .85), clamp(veins, 0., 1.) * .55);
  // light bleeds through ice: shadows stay luminous and blue
  vec3 amb = uAmbient * (.55 + .45 * Nd.y) + vec3(1., .88, .66) * .05 * max(dot(Nd, uFill), 0.);
  float wrap = max((dot(Nd, uSun) + .25) / 1.25, 0.);
  vec3 direct = uSunCol * mix(mu0, wrap, .35) * sh + vec3(.25, .5, .9) * .1 * wrap * (1. - sh);
  col = albedo * (direct + amb) * uSunE / PI;
  float gloss = pow(max(dot(Nd, H), 0.), 70.) * .5;
  // frost crystals: each tiny cell has its own facet that flashes as the view shifts
  vec2 cell = floor(xz * 26.);
  vec3 facet = normalize(hash33(vec3(cell, 3.)) - .5 + N * .9);
  float sparkle = pow(max(dot(facet, H), 0.), 700.) * (1. - smoothstep(.02, .12, foot)) * 26.;
  col += uSunCol * (gloss + sparkle) * sh * uSunE * .16;
#endif

#ifdef FOG
  float fa = 1. - exp(-dist / uFogDist);
  col = mix(col, fogColor(-V), fa);
#endif
  gl_FragColor = vec4(col, 1.);
}`;

const ROCK_VERT = /* glsl */ `
uniform float uPlanetR, uPixelAngle;
varying float vFade;
varying vec3 vNormal;
varying vec3 vView;
varying vec2 vBase;
varying float vShade;
void main(){
  vec4 wp = instanceMatrix * vec4(position, 1.0);
  vec4 centre = instanceMatrix * vec4(0., 0., 0., 1.);
  vBase = centre.xz;
  // A rock smaller than a pixel is drawn in one frame and missed in the next, which reads as
  // specks jumping about on the far ground. Keep every rock at least a pixel and a half across and
  // let the small ones fade out instead: a far rock becomes a faint steady dot, then nothing.
  float px = 2. * length(instanceMatrix[0].xyz) / (distance(centre.xyz, cameraPosition) * uPixelAngle);
  wp.xyz = centre.xyz + (wp.xyz - centre.xyz) * max(1., 1.5 / px);
  vFade = smoothstep(.4, 2.6, px);
  vNormal = normalize(mat3(instanceMatrix) * normal);
  // darker toward the base, where a rock sits in its own shade and dust
  vShade = smoothstep(-.9, .3, position.y);
  wp.y -= dot(wp.xz, wp.xz) / (2. * uPlanetR);
  vView = wp.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const ROCK_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uAlbedo;
varying float vFade;
varying vec3 vNormal;
varying vec3 vView;
varying vec2 vBase;
varying float vShade;
${NOISE}
${LIGHT_COMMON}
#ifdef FOG
FOG_GLSL
#endif
void main(){
  vec3 N = normalize(vNormal);
  float dist = length(vView);
  vec3 V = -vView / dist;
  float sh = texture2D(tShadow, vBase / uExtent + .5).r;
  float mu0 = max(dot(N, uSun), 0.);
  vec3 col = uAlbedo * (.75 + .25 * vShade) * (uSunCol * mu0 * sh * uSunE / PI * ROCK_SUN + uAmbient * (.5 + .5 * N.y) * ROCK_AMB);
#ifdef STYLE_ICE
  vec3 H = normalize(uSun + V);
  col += uSunCol * pow(max(dot(N, H), 0.), 40.) * sh * uSunE * .1;
  col += uAlbedo * vec3(.25, .5, .9) * .06 * uSunE / PI;
#endif
#ifdef FOG
  col = mix(col, fogColor(-V), 1. - exp(-dist / uFogDist));
#endif
  gl_FragColor = vec4(col, vFade);
}`;

const BUMPS: Record<TerrainStyle, [string, string, string]> = {
  moon: ['.2', '.24', '.3'],
  mars: ['.3', '.3', '.35'],
  ice: ['.35', '.22', '.2'],
};

export class Terrain {
  readonly group = new THREE.Group();
  readonly hf: Heightfield;
  readonly material: THREE.ShaderMaterial;
  private rockMaterial: THREE.ShaderMaterial;
  private shadowTex: THREE.DataTexture;
  private fineTex: THREE.DataTexture;
  private readonly fineHalf = 96;

  constructor(readonly cfg: TerrainConfig, quality: Quality) {
    const res = quality.tier === 'low' ? 512 : 1024;
    this.hf = new Heightfield(res, cfg.extent).fill(cfg.base);
    cfg.stamp?.(this.hf);
    const sun = cfg.sunDir;

    // ----- rocks first, so their shadows can be baked
    const rand = rng(cfg.rocks.seed);
    const rocks: { x: number; z: number; s: number }[] = [];
    for (let i = 0; i < cfg.rocks.count; i++) {
      // denser near the middle where the camera lives
      const r = Math.pow(rand(), 1.7) * cfg.rocks.radius + 2.5;
      const a = rand() * Math.PI * 2;
      const s = cfg.rocks.min + Math.pow(rand(), 3.2) * (cfg.rocks.max - cfg.rocks.min);
      rocks.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, s });
    }

    // ----- shadows: a coarse map for hills and crater walls, a fine one around the camera for small relief and rocks
    const coarse = this.hf.bakeShadow(sun.x, sun.y, sun.z, 0.3);
    this.shadowTex = new THREE.DataTexture(coarse, res, res, THREE.RedFormat, THREE.UnsignedByteType);
    this.shadowTex.minFilter = this.shadowTex.magFilter = THREE.LinearFilter;
    this.shadowTex.needsUpdate = true;
    const F = quality.tier === 'low' ? 384 : 768;
    this.fineTex = new THREE.DataTexture(this.bakeFine(F, rocks), F, F, THREE.RedFormat, THREE.UnsignedByteType);
    this.fineTex.minFilter = this.fineTex.magFilter = THREE.LinearFilter;
    this.fineTex.needsUpdate = true;

    // ----- ground mesh: vertex spacing grows geometrically with distance from the centre
    const n = quality.terrainSegs, half = n / 2;
    const s0 = quality.tier === 'low' ? 0.9 : 0.5;
    const target = cfg.extent / 2;
    let lo = 1.0001, hi = 1.2;
    for (let k = 0; k < 50; k++) {
      const g = (lo + hi) / 2;
      if ((s0 * (Math.pow(g, half) - 1)) / (g - 1) > target) hi = g; else lo = g;
    }
    const g = (lo + hi) / 2;
    const axis = new Float32Array(n + 1);
    for (let i = 0; i <= half; i++) {
      const d = (s0 * (Math.pow(g, i) - 1)) / (g - 1);
      axis[half + i] = d;
      axis[half - i] = -d;
    }
    const pos = new Float32Array((n + 1) * (n + 1) * 3);
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const x = axis[i], z = axis[j], o = (j * (n + 1) + i) * 3;
        pos[o] = x; pos[o + 1] = this.rawHeight(x, z); pos[o + 2] = z;
      }
    }
    const idx = new Uint32Array(n * n * 6);
    let q = 0;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
        idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();

    const style = `STYLE_${cfg.style.toUpperCase()}`;
    const defines: Record<string, string | number> = { [style]: 1, BUMP1: BUMPS[cfg.style][0], BUMP2: BUMPS[cfg.style][1], BUMP3: BUMPS[cfg.style][2] };
    if (quality.detail) defines.DETAIL = 1;
    if (cfg.fogGLSL) defines.FOG = 1;
    const shared = {
      tShadow: { value: this.shadowTex },
      tFine: { value: this.fineTex },
      uSun: { value: sun.clone() },
      uSunCol: { value: new THREE.Vector3(...cfg.sunColor) },
      uAmbient: { value: new THREE.Vector3(...cfg.ambient) },
      uFill: { value: new THREE.Vector3(0, 1, 0) },
      uExtent: { value: cfg.extent },
      uFineHalf: { value: this.fineHalf },
      uSunE: { value: cfg.sunE },
      uPixelAngle: { value: 0.001 },
      uFogDist: { value: cfg.fogDistance ?? 1e9 },
      uPlanetR: { value: cfg.planetRadius },
      ...(cfg.uniforms ?? {}),
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG.replace('FOG_GLSL', cfg.fogGLSL ?? ''),
      uniforms: shared,
      defines,
    });
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.frustumCulled = false;
    this.group.add(mesh);

    // ----- rocks
    const rawRock = new THREE.IcosahedronGeometry(1, 2);
    const rp = rawRock.getAttribute('position');
    const jr = rng(cfg.rocks.seed + 5);
    const seen = new Map<string, number>();
    for (let i = 0; i < rp.count; i++) {
      // the icosahedron is non-indexed: displace coincident vertices identically so it stays watertight
      const key = `${rp.getX(i).toFixed(3)},${rp.getY(i).toFixed(3)},${rp.getZ(i).toFixed(3)}`;
      let k = seen.get(key);
      if (k === undefined) { k = 0.74 + jr() * 0.42; seen.set(key, k); }
      rp.setXYZ(i, rp.getX(i) * k, rp.getY(i) * k * 0.72, rp.getZ(i) * k);
    }
    rawRock.deleteAttribute('normal');
    rawRock.deleteAttribute('uv');
    const rockGeo = mergeVertices(rawRock, 1e-3);
    rockGeo.computeVertexNormals();
    const rc = new THREE.Color(cfg.rocks.color);
    this.rockMaterial = new THREE.ShaderMaterial({
      vertexShader: ROCK_VERT,
      fragmentShader: ROCK_FRAG.replace('FOG_GLSL', cfg.fogGLSL ?? ''),
      uniforms: { ...shared, uAlbedo: { value: new THREE.Vector3(rc.r, rc.g, rc.b) } },
      defines: { ...defines, ROCK_SUN: cfg.style === 'moon' ? '1.5' : '1.0', ROCK_AMB: '1.0' },
      transparent: true, // only so that far rocks can fade; near ones are opaque and still write depth
    });
    const inst = new THREE.InstancedMesh(rockGeo, this.rockMaterial, rocks.length);
    const m = new THREE.Matrix4(), qq = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), pp = new THREE.Vector3();
    rocks.forEach((r, i) => {
      e.set(jr() * 0.5, jr() * 6.28, jr() * 0.5);
      qq.setFromEuler(e);
      sc.set(r.s * (0.8 + jr() * 0.5), r.s * (0.6 + jr() * 0.5), r.s * (0.8 + jr() * 0.5));
      pp.set(r.x, this.rawHeight(r.x, r.z) + sc.y * 0.18, r.z);
      inst.setMatrixAt(i, m.compose(pp, qq, sc));
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    this.group.add(inst);
  }

  /** Height before planetary curvature. */
  private rawHeight(x: number, z: number): number {
    const r = Math.hypot(x, z), R = this.cfg.detailRadius;
    let h = this.hf.sample(x, z);
    if (r < R) {
      const t = Math.min(Math.max((r - R * 0.6) / (R * 0.4), 0), 1);
      h += this.cfg.detail(x, z) * (1 - t * t * (3 - 2 * t));
    }
    return h;
  }

  /** Ground height in world space (what the camera stands on). */
  height(x: number, z: number): number {
    return this.rawHeight(x, z) - (x * x + z * z) / (2 * this.cfg.planetRadius);
  }

  private bakeFine(F: number, rocks: { x: number; z: number; s: number }[]): Uint8Array {
    const half = this.fineHalf, cell = (2 * half) / (F - 1);
    const h = new Float32Array(F * F);
    for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) h[j * F + i] = this.rawHeight(-half + i * cell, -half + j * cell);
    const sun = this.cfg.sunDir;
    const hl = Math.hypot(sun.x, sun.z), dx = sun.x / hl / cell, dz = sun.z / hl / cell, slope = sun.y / hl;
    const vis = new Float32Array(F * F).fill(1);
    const soft = 0.22;
    for (let j = 0; j < F; j++) {
      for (let i = 0; i < F; i++) {
        const h0 = h[j * F + i] + 0.015;
        let v = 1, t = 0.3, step = 0.3;
        while (t < 90) {
          const u = i + dx * t, w = j + dz * t;
          if (u < 0 || w < 0 || u > F - 1.001 || w > F - 1.001) break;
          const iu = u | 0, iw = w | 0, fu = u - iu, fw = w - iw, o = iw * F + iu;
          const hh = h[o] + (h[o + 1] - h[o]) * fu + (h[o + F] - h[o]) * fw + (h[o] - h[o + 1] - h[o + F] + h[o + F + 1]) * fu * fw;
          const c = (h0 + slope * t - hh) / (t * soft) + 0.5;
          if (c < v) { v = c; if (v <= 0) { v = 0; break; } }
          step *= 1.09;
          t += step;
        }
        vis[j * F + i] = v;
      }
    }
    // rocks cast long soft-edged shadows away from the sun
    const ax = -sun.x / hl, az = -sun.z / hl;
    for (const r of rocks) {
      if (Math.abs(r.x) > half + 20 || Math.abs(r.z) > half + 20) continue;
      const len = Math.min((r.s * 1.15) / Math.max(slope, 0.05), 26);
      const hw = r.s * 0.85;
      const cx = r.x + (ax * len) / 2, cz = r.z + (az * len) / 2;
      const reach = len / 2 + hw + 1;
      const i0 = Math.max(0, Math.floor((cx - reach + half) / cell)), i1 = Math.min(F - 1, Math.ceil((cx + reach + half) / cell));
      const j0 = Math.max(0, Math.floor((cz - reach + half) / cell)), j1 = Math.min(F - 1, Math.ceil((cz + reach + half) / cell));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const px = -half + i * cell - r.x, pz = -half + j * cell - r.z;
          const along = px * ax + pz * az, across = Math.abs(-px * az + pz * ax);
          if (along < -hw * 0.6 || along > len) continue;
          // the shadow tapers and softens toward its tip
          const k = along / len;
          const w = hw * (1 - 0.45 * k);
          const edge = 0.12 + 0.5 * k * r.s;
          const d = Math.min(Math.max((w - across) / edge, 0), 1) * Math.min(Math.max((len - along) / (edge * 2.5), 0), 1);
          const o = j * F + i;
          vis[o] = Math.min(vis[o], 1 - d);
        }
      }
    }
    // a light blur: penumbrae widen and single-texel speckle disappears
    const out = new Uint8Array(F * F);
    for (let j = 0; j < F; j++) {
      for (let i = 0; i < F; i++) {
        let s = 0, wsum = 0;
        for (let dj = -1; dj <= 1; dj++) {
          const jj = j + dj;
          if (jj < 0 || jj >= F) continue;
          for (let di = -1; di <= 1; di++) {
            const ii = i + di;
            if (ii < 0 || ii >= F) continue;
            const w = di === 0 && dj === 0 ? 2 : 1;
            s += Math.min(1, Math.max(0, vis[jj * F + ii])) * w;
            wsum += w;
          }
        }
        out[j * F + i] = Math.round((s / wsum) * 255);
      }
    }
    return out;
  }

  update(camera: THREE.PerspectiveCamera, viewportH: number) {
    this.material.uniforms.uPixelAngle.value = THREE.MathUtils.degToRad(camera.fov) / viewportH;
  }

  dispose() {
    this.shadowTex.dispose();
    this.fineTex.dispose();
  }
}

import * as THREE from 'three';
import { Earth } from '../bodies/Earth';
import { GasGiant, Rings } from '../bodies/GasGiant';
import { NOISE } from '../shaders/common';
import { rng } from '../sky/Sky';
import { craterProfile, fbm, hash, ridged, type Heightfield } from '../terrain/Heightfield';
import { MARS_SKY, Terrain } from '../terrain/Terrain';
import { Locale, dirFromAzEl, type LocaleCtx, type LocaleId } from './Locale';

const SUN_E = 5.2;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Small craters on a jittered grid, so fine relief exists everywhere without storing it. */
function cellCraters(x: number, z: number, cell: number, rMin: number, rMax: number, prob: number, seed: number): number {
  let h = 0;
  const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const ix = cx + di, iz = cz + dj;
      if (hash(ix, iz, seed) > prob) continue;
      const px = (ix + 0.2 + 0.6 * hash(ix, iz, seed + 1)) * cell, pz = (iz + 0.2 + 0.6 * hash(ix, iz, seed + 2)) * cell;
      const k = hash(ix, iz, seed + 3);
      const r = rMin + (rMax - rMin) * k * k;
      const d = Math.hypot(x - px, z - pz) / r;
      if (d < 2.6) h += craterProfile(d, r * 0.3 * (0.5 + 0.5 * hash(ix, iz, seed + 4)), r * 0.06);
    }
  }
  return h;
}

abstract class SurfaceLocale extends Locale {
  readonly kind = 'surface' as const;
  protected terrain!: Terrain;
  groundHeight(x: number, z: number) {
    return this.terrain.height(x, z);
  }
  dispose() {
    this.terrain?.dispose();
    super.dispose();
  }
}

// ------------------------------------------------------------------------------------------------ Moon

/** A quiet plain on the Moon with the Earth hanging over the hills. Units: metres. */
export class MoonSurfaceLocale extends SurfaceLocale {
  readonly id: LocaleId = 'moon';
  private earth: Earth;
  private earthDir = new THREE.Vector3();
  private readonly earthDist = 3.8e5;

  constructor(ctx: LocaleCtx) {
    super(ctx);
    dirFromAzEl(-108, 13, this.sunDir);
    this.sunLook = { radiusDeg: 0.3, intensity: 1, glow: 0.7, color: [1, 0.97, 0.93] };
    this.sky = { milky: 0.85, nebula: 0, stars: 0.75, dust: 0 };
    this.exposure = 1.3;
    this.param = 1;
    this.roam = 70;
    // a smaller texture set: from here the Earth is only a couple of hundred pixels wide
    this.earth = new Earth({ ...ctx.quality, big: '4k', mid: '2k', sphereSegs: 96, detail: false });
    this.earth.group.scale.setScalar(this.earthDist * Math.tan(THREE.MathUtils.degToRad(3.7)));
    this.earth.spin = 4.1;
    this.group.add(this.earth.group);
  }

  async load() {
    await this.earth.load(this.ctx.assets);
    const rand = rng(77);
    this.terrain = new Terrain({
      style: 'moon',
      extent: 8000,
      planetRadius: 1.7374e6,
      sunDir: this.sunDir,
      sunE: SUN_E,
      sunColor: [1, 0.98, 0.95],
      ambient: [0.11, 0.11, 0.118],
      detailRadius: 170,
      base: (x, z) => {
        const r = Math.hypot(x, z);
        let h = 28 * (fbm(x / 1100, z / 1100, 3, 1) - 0.5) + 4 * (fbm(x / 210, z / 210, 2, 2) - 0.5);
        // rounded massifs ring the plain, like the hills around the Apollo valleys
        const m = smooth(1500, 3300, r);
        h += m * (40 + 330 * Math.pow(fbm(x / 1500 + 3, z / 1500 + 7, 4, 9), 1.6));
        return h;
      },
      stamp: (hf: Heightfield) => {
        hf.crater(120, -55, 46, 0.9);
        hf.crater(-330, 220, 130, 0.8);
        hf.crater(980, -760, 400, 0.7);
        hf.crater(520, 610, 210, 0.75);
        for (let i = 0; i < 300; i++) {
          const r = 16 + 230 * Math.pow(rand(), 4.5);
          const x = (rand() - 0.5) * 5600, z = (rand() - 0.5) * 5600;
          if (Math.hypot(x, z) < 30 + r * 1.3 && r > 10) continue; // keep the viewpoint itself clear
          hf.crater(x, z, r, 0.45 + 0.55 * rand());
        }
      },
      detail: (x, z) =>
        cellCraters(x, z, 34, 4, 13, 0.5, 31) + cellCraters(x, z, 15, 1.4, 5, 0.5, 11) + cellCraters(x, z, 4.6, 0.32, 1.2, 0.35, 21) + 0.5 * (fbm(x / 26, z / 26, 2, 5) - 0.5),
      rocks: { count: this.ctx.quality.tier === 'low' ? 160 : 340, min: 0.04, max: 0.62, radius: 120, color: 0x7f7c78, seed: 5 },
    }, this.ctx.quality);
    this.group.add(this.terrain.group);
    this.loaded = true;
  }

  textureFiles() { return this.earth.textureFiles(); }

  dispose() {
    // the Earth owns a baked atmosphere table that the generic clean-up cannot see
    this.earth.dispose();
    super.dispose();
  }

  update(dt: number, time: number, camera: THREE.PerspectiveCamera, viewportH: number) {
    // p animates an Earthrise: 0 = below the hills, 1 = riding high
    const el = THREE.MathUtils.lerp(-4.2, 11.5, smooth(0, 1, this.param));
    dirFromAzEl(0, el, this.earthDir);
    this.earth.group.position.copy(this.earthDir).multiplyScalar(this.earthDist);
    this.earth.update(dt, time, camera, this.sunDir, viewportH);
    this.terrain.update(camera, viewportH);
    (this.terrain.material.uniforms.uFill.value as THREE.Vector3).copy(this.earthDir);
  }
}

// ------------------------------------------------------------------------------------------------ Mars

const MARS_DOME_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform vec3 uStar;
${NOISE}
${MARS_SKY}
void main(){
  vec3 d = normalize(vDir);
  vec3 col = marsSky(d, true);
  // thin veils of high dust drifting on the wind
  float y = max(d.y, 0.);
  vec2 p = d.xz / (y + .22);
  float veil = fbm2d(p * vec2(1.4, 3.2) + vec2(uSkyTime * .004, 0.)) * fbm2d(p * 3.1 - vec2(uSkyTime * .007, 2.));
  col *= 1. + (veil - .25) * .55 * smoothstep(0., .25, y) ;
  // home: a steady blue-white evening star
  float sa = acos(clamp(dot(d, uStar), -1., 1.));
  col += vec3(.82, .9, 1.) * (exp(-pow(sa / .0011, 2.)) * 5. + exp(-sa / .004) * .12);
  gl_FragColor = vec4(col, 1.);
}`;

/** Dusk in a Martian dune field. Units: metres. */
export class MarsLocale extends SurfaceLocale {
  readonly id: LocaleId = 'mars';
  private dome: THREE.Mesh;
  private skyUniforms: Record<string, THREE.IUniform>;

  constructor(ctx: LocaleCtx) {
    super(ctx);
    dirFromAzEl(0, 4.6, this.sunDir);
    // the dome paints the sky and the sun itself
    this.sunLook = { radiusDeg: 0.2, intensity: 0, glow: 0, color: [1, 1, 1] };
    this.sky = { milky: 0, nebula: 0, stars: 0, dust: 0 };
    this.exposure = 1.5;
    this.bloomStrength = 0.24;
    this.roam = 70;
    this.skyUniforms = {
      uSkySun: { value: this.sunDir.clone() },
      uSunRad: { value: THREE.MathUtils.degToRad(0.2) },
      uSkyTime: { value: 0 },
    };
    this.dome = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1, 5),
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = vec4(p.xy, p.w * 0.99999, p.w); }`,
        fragmentShader: MARS_DOME_FRAG,
        uniforms: { ...this.skyUniforms, uStar: { value: dirFromAzEl(24, 17) } },
        side: THREE.BackSide,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -950;
    this.group.add(this.dome);
  }

  async load() {
    const sunAz = 0;
    this.terrain = new Terrain({
      style: 'mars',
      extent: 8000,
      planetRadius: 3.39e6,
      sunDir: this.sunDir,
      sunE: SUN_E,
      sunColor: [0.85, 0.92, 1.12],
      ambient: [0.27, 0.2, 0.15],
      detailRadius: 170,
      fogDistance: 2300,
      fogGLSL: MARS_SKY + /* glsl */ `vec3 fogColor(vec3 v){ return marsSky(normalize(vec3(v.x, max(v.y, 0.) + .012, v.z)), false); }`,
      uniforms: this.skyUniforms,
      base: (x, z) => {
        const r = Math.hypot(x, z);
        let h = 34 * (fbm(x / 1500, z / 1500, 3, 41) - 0.5) + 7 * (fbm(x / 260, z / 260, 3, 42) - 0.5);
        // long transverse dunes, bent by the terrain they cross
        const wv = (fbm(x / 420, z / 420, 3, 43) - 0.5) * 7.5;
        const crest = 1 - Math.abs(Math.sin((x * 0.42 + z * 0.91) / 52 + wv));
        const field = smooth(0.34, 0.6, fbm(x / 900 + 5, z / 900, 3, 44));
        h += 6 * Math.pow(crest, 1.7) * field * (0.45 + fbm(x / 150, z / 150, 2, 45));
        // mesas and buttes along the horizon, parting where the sun goes down
        const far = smooth(1100, 2500, r);
        const mesa = smooth(0.5, 0.57, fbm(x / 1250 + 11, z / 1250 + 3, 4, 46));
        let dAz = Math.atan2(z, x) - THREE.MathUtils.degToRad(sunAz);
        dAz = Math.atan2(Math.sin(dAz), Math.cos(dAz));
        const gap = 1 - 0.88 * Math.exp(-((dAz / 0.3) ** 2));
        h += far * gap * (mesa * (150 + 120 * fbm(x / 700, z / 700, 3, 47)) + 60 * ridged(x / 800, z / 800, 4, 48));
        return h;
      },
      stamp: (hf: Heightfield) => {
        const rand = rng(303);
        for (let i = 0; i < 46; i++) {
          const r = 10 + 120 * Math.pow(rand(), 4);
          const x = (rand() - 0.5) * 5000, z = (rand() - 0.5) * 5000;
          if (Math.hypot(x, z) < 60 + r * 1.5) continue;
          hf.crater(x, z, r, 0.35 + 0.3 * rand()); // wind-softened
        }
      },
      detail: (x, z) => {
        const ripple = Math.sin((x * 0.8 + z * 0.6) / 0.42 + 5 * fbm(x / 7, z / 7, 2, 52)) * 0.035 * smooth(0.4, 0.62, fbm(x / 23, z / 23, 2, 53));
        return 0.3 * (fbm(x / 9, z / 9, 2, 51) - 0.5) + ripple;
      },
      rocks: { count: this.ctx.quality.tier === 'low' ? 200 : 420, min: 0.035, max: 0.55, radius: 115, color: 0x6a3a26, seed: 9 },
    }, this.ctx.quality);
    this.group.add(this.terrain.group);
    this.loaded = true;
  }

  update(_dt: number, time: number, camera: THREE.PerspectiveCamera, viewportH: number) {
    this.skyUniforms.uSkyTime.value = time;
    this.terrain.update(camera, viewportH);
  }
}

// ------------------------------------------------------------------------------------------------ Enceladus

const PLUME_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime, uSeed, uGain, uLean;
${NOISE}
void main(){
  float y = vUv.y, x = vUv.x * 2. - 1.;
  // a narrow vent that fans out as it climbs into vacuum
  y = clamp(y, 0., 1.);
  float w = mix(.035, .85, pow(y, .85));
  x += (y - .1) * uLean;
  float body = exp(-(x / w) * (x / w) * 2.2);
  float rise = uTime * .05;
  float n = fbm2d(vec2(x / w * 1.3 + uSeed, y * 7. - rise)) * .6 + fbm2d(vec2(x / w * 3.1 - uSeed, y * 19. - rise * 2.3)) * .4;
  // each vent is a handful of separate jets that braid together higher up
  float jets = fbm2d(vec2(x / w * 2.4 + uSeed * 3.1, y * 1.2 - rise * .3 + uSeed));
  float streak = mix(smoothstep(.3, .7, jets), 1., smoothstep(.25, .9, y) * .7);
  float I = body * (.25 + 1.1 * n) * (.2 + .8 * streak) * pow(1. - y, 1.6) * smoothstep(0., .02, y) / (w * 2.2 + .12);
  gl_FragColor = vec4(vec3(.72, .86, 1.) * I * uGain, 1.);
}`;

/** The ice plains of Enceladus beneath Saturn. Units: metres. */
export class EnceladusLocale extends SurfaceLocale {
  readonly id: LocaleId = 'enceladus';
  private saturn: GasGiant;
  private rings: Rings;
  private saturnDir = dirFromAzEl(0, 21);
  private plumes: THREE.Mesh[] = [];
  private files: string[];

  constructor(ctx: LocaleCtx) {
    super(ctx);
    dirFromAzEl(-74, 10.5, this.sunDir);
    this.sunLook = { radiusDeg: 0.045, intensity: 1, glow: 0.75, color: [1, 0.97, 0.94] };
    this.sky = { milky: 1.0, nebula: 0, stars: 0.9, dust: 0 };
    this.exposure = 1.35;
    this.roam = 70;
    this.files = [`saturn_${ctx.quality.mid}.jpg`, 'saturn_ring.png'];
    const inner = 1.236, outer = 2.327;
    this.saturn = new GasGiant({ ...ctx.quality, detail: false }, {
      texture: this.files[0], oblate: 0.902, flow: 0.004, turbulence: 0.0012,
      rim: [0.95, 0.85, 0.62], rimPower: 3, rimStrength: 0.1, tint: [1, 0.97, 0.92], saturation: 1.08, gain: 0.8, sunE: SUN_E, dot: 0xf0deb4,
      rings: { inner, outer, texture: null },
    });
    this.rings = new Rings(inner, outer, 0.902, SUN_E);
    this.saturn.setFar();
    this.rings.setFar();
    this.saturn.group.add(this.rings.mesh);
    // Saturn spans almost thirty degrees of this sky; Enceladus orbits in the ring plane, so the rings are a blade of light
    const D = 9e5;
    const s = this.saturnDir;
    this.saturn.group.position.copy(s).multiplyScalar(D);
    this.saturn.group.scale.setScalar(D * Math.tan(THREE.MathUtils.degToRad(13.2)));
    const up = new THREE.Vector3(0, 1, 0).addScaledVector(s, -s.y).normalize();
    const right = new THREE.Vector3().crossVectors(s, up);
    const roll = THREE.MathUtils.degToRad(-19), open = THREE.MathUtils.degToRad(3.2);
    const pole = up.clone().multiplyScalar(Math.cos(roll)).addScaledVector(right, Math.sin(roll));
    pole.multiplyScalar(Math.cos(open)).addScaledVector(s, -Math.sin(open)).normalize();
    this.saturn.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pole);
    this.group.add(this.saturn.group);
  }

  async load() {
    const [, ring] = await Promise.all([
      this.saturn.load(this.ctx.assets),
      this.ctx.assets.texture('saturn_ring.png', { srgb: true, repeatX: false, anisotropy: 1 }),
    ]);
    this.saturn.setRingTexture(ring);
    this.rings.mat.uniforms.tRing.value = ring;

    // "tiger stripes": long fractures with raised flanks
    const stripes = [
      { x: 60, z: 140, a: 0.35 }, { x: -200, z: -260, a: 0.5 }, { x: 420, z: 520, a: 0.28 }, { x: -700, z: 300, a: 0.62 }, { x: 300, z: -900, a: 0.4 },
    ];
    this.terrain = new Terrain({
      style: 'ice',
      extent: 6000,
      planetRadius: 2.52e5,
      sunDir: this.sunDir,
      sunE: SUN_E,
      sunColor: [1, 0.975, 0.94],
      ambient: [0.07, 0.125, 0.22],
      detailRadius: 170,
      base: (x, z) => {
        const r = Math.hypot(x, z);
        let h = 15 * (fbm(x / 1000, z / 1000, 3, 71) - 0.5) + 3 * (fbm(x / 160, z / 160, 3, 72) - 0.5);
        for (const s of stripes) {
          const ca = Math.cos(s.a), sa = Math.sin(s.a);
          const along = (x - s.x) * ca + (z - s.z) * sa;
          const d = -(x - s.x) * sa + (z - s.z) * ca + 60 * (fbm(along / 380, s.a * 10, 3, 73) - 0.5);
          h += -13 * Math.exp(-((d / 15) ** 2)) + 4.5 * Math.exp(-(((Math.abs(d) - 40) / 22) ** 2));
        }
        h += smooth(800, 1900, r) * 80 * ridged(x / 620, z / 620, 4, 75);
        return h;
      },
      stamp: (hf: Heightfield) => {
        const rand = rng(909);
        for (let i = 0; i < 34; i++) {
          const r = 8 + 80 * Math.pow(rand(), 3);
          const x = (rand() - 0.5) * 4200, z = (rand() - 0.5) * 4200;
          if (Math.hypot(x, z) < 50 + r * 1.5) continue;
          hf.crater(x, z, r, 0.3 + 0.2 * rand()); // relaxed, half-filled with snow
        }
      },
      detail: (x, z) => {
        const blocky = smooth(0.5, 0.75, fbm(x / 38, z / 38, 3, 82));
        return 0.5 * (ridged(x / 8, z / 8, 3, 81) - 0.35) * blocky + 0.2 * (fbm(x / 9, z / 9, 2, 83) - 0.5);
      },
      rocks: { count: this.ctx.quality.tier === 'low' ? 140 : 300, min: 0.05, max: 0.9, radius: 125, color: 0xbcd0e6, seed: 15 },
    }, this.ctx.quality);
    this.group.add(this.terrain.group);

    // geysers along a far fracture, roughly up-sun so they are lit from behind
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, 0.5, 0);
    const defs = [
      { az: -99, d: 5200, h: 3300, w: 1300, g: 0.9, lean: 0.12 }, { az: -80, d: 7600, h: 6800, w: 2500, g: 0.62, lean: -0.08 },
      { az: -61, d: 4500, h: 2500, w: 950, g: 0.85, lean: 0.2 }, { az: -44, d: 8200, h: 4300, w: 1500, g: 0.5, lean: -0.16 }, { az: -121, d: 9000, h: 5600, w: 2100, g: 0.42, lean: 0.05 },
    ];
    defs.forEach((d, i) => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: PLUME_FRAG,
        uniforms: { uTime: { value: 0 }, uSeed: { value: i * 7.31 + 1 }, uGain: { value: d.g * 0.34 }, uLean: { value: d.lean } },
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(geo, mat);
      const p = dirFromAzEl(d.az, 0).multiplyScalar(d.d);
      // sink the base to where the curved horizon puts it
      m.position.set(p.x, -(d.d * d.d) / (2 * 2.52e5) - 30, p.z);
      m.scale.set(d.w, d.h, 1);
      m.rotation.y = Math.atan2(-p.x, -p.z);
      m.renderOrder = 4;
      this.plumes.push(m);
      this.group.add(m);
    });
    this.loaded = true;
  }

  textureFiles() { return this.files; }

  update(_dt: number, time: number, camera: THREE.PerspectiveCamera, viewportH: number) {
    this.saturn.update(time, camera, this.sunDir, viewportH);
    this.rings.update(this.saturn.sunLocal, this.saturn.camLocal);
    this.terrain.update(camera, viewportH);
    (this.terrain.material.uniforms.uFill.value as THREE.Vector3).copy(this.saturnDir);
    for (const p of this.plumes) (p.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
  }
}

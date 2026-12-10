import * as THREE from 'three';
import { GasGiant, Rings, SmallMoon } from '../bodies/GasGiant';
import { Locale, dirFromAzEl, type LocaleCtx, type LocaleId } from './Locale';

const SUN_E = 5.2;

interface Satellite {
  moon: SmallMoon;
  dist: number;
  /** degrees per second */
  rate: number;
  angle: number;
  incl: number;
}

abstract class GiantLocale extends Locale {
  readonly kind = 'space' as const;
  protected planet!: GasGiant;
  protected sats: Satellite[] = [];
  protected files: string[] = [];

  protected addSat(name: string, moon: SmallMoon, dist: number, angle: number, rate: number, incl = 0) {
    this.sats.push({ moon, dist, rate, angle, incl });
    this.group.add(moon.group);
    this.anchors[name] = { position: moon.group.position, radius: moon.radius, minDist: 1.6, maxDist: 400 };
    this.placeSat(this.sats[this.sats.length - 1]);
  }

  private placeSat(s: Satellite) {
    dirFromAzEl(s.angle, s.incl * Math.sin(THREE.MathUtils.degToRad(s.angle)), s.moon.group.position).multiplyScalar(s.dist);
  }

  textureFiles() { return this.files; }

  update(dt: number, time: number, camera: THREE.PerspectiveCamera, viewportH: number) {
    for (const s of this.sats) {
      s.angle += s.rate * dt;
      this.placeSat(s);
      s.moon.update(camera, this.sunDir, viewportH);
    }
    this.planet.update(time, camera, this.sunDir, viewportH);
  }
}

/** Jupiter with three of its moons. Units: Jupiter radii. */
export class JupiterLocale extends GiantLocale {
  readonly id: LocaleId = 'jupiter';
  constructor(ctx: LocaleCtx) {
    super(ctx);
    dirFromAzEl(0, 3, this.sunDir);
    this.sunLook = { radiusDeg: 0.09, intensity: 1, glow: 0.9, color: [1, 0.96, 0.9] };
    this.files = [`jupiter_${ctx.quality.mid}.jpg`];
    this.planet = new GasGiant(ctx.quality, {
      texture: this.files[0], oblate: 0.935, flow: 0.014, turbulence: 0.0045,
      rim: [0.8, 0.72, 0.6], rimPower: 3.2, rimStrength: 0.1, tint: [1, 0.98, 0.95], saturation: 1.2, gain: 0.8, sunE: SUN_E, dot: 0xf2dcc0,
    });
    this.planet.group.rotation.set(0.05, 0, 0.055);
    this.group.add(this.planet.group);
    this.anchors.jupiter = { position: new THREE.Vector3(), radius: 1, minDist: 1.06, maxDist: 70 };
    // Io starts just sunward so its shadow is crossing the cloud tops when you arrive
    this.addSat('io', new SmallMoon(0.03, 0xd9c06a, 0xb5722a, SUN_E, 5), 4.3, -14, 0.035);
    this.addSat('europa', new SmallMoon(0.026, 0xd8d2c4, 0x9c7a5c, SUN_E, 7), 6.6, 130, 0.02, 1);
    this.addSat('ganymede', new SmallMoon(0.042, 0x9a8f80, 0x5f5850, SUN_E, 4), 10.2, 235, 0.012, -1);
    this.planet.shadowCasters = this.sats.slice(0, 2).map((s) => ({ position: s.moon.group.position, radius: s.moon.radius }));
  }
  async load() {
    await this.planet.load(this.ctx.assets);
    this.loaded = true;
  }
}

/** Saturn, its rings and a few moons. Units: Saturn radii; the ring plane is the xz-plane. */
export class SaturnLocale extends GiantLocale {
  readonly id: LocaleId = 'saturn';
  private rings: Rings;
  constructor(ctx: LocaleCtx) {
    super(ctx);
    dirFromAzEl(0, 16, this.sunDir);
    this.sunLook = { radiusDeg: 0.06, intensity: 1, glow: 0.85, color: [1, 0.96, 0.9] };
    this.files = [`saturn_${ctx.quality.mid}.jpg`, 'saturn_ring.png'];
    const inner = 1.236, outer = 2.327;
    this.planet = new GasGiant(ctx.quality, {
      texture: this.files[0], oblate: 0.902, flow: 0.004, turbulence: 0.0012,
      rim: [0.95, 0.85, 0.62], rimPower: 3, rimStrength: 0.1, tint: [1, 0.97, 0.92], saturation: 1.1, gain: 0.76, sunE: SUN_E, dot: 0xf0deb4,
      rings: { inner, outer, texture: null },
    });
    this.rings = new Rings(inner, outer, 0.902, SUN_E);
    this.planet.group.add(this.rings.mesh);
    this.group.add(this.planet.group);
    this.anchors.saturn = { position: new THREE.Vector3(), radius: 1, minDist: 1.1, maxDist: 80 };
    this.addSat('enceladus', new SmallMoon(0.012, 0xf4f8ff, 0xd0dcec, SUN_E, 6), 3.6, 70, 0.03);
    this.addSat('dione', new SmallMoon(0.016, 0xc8c8c8, 0x8f8f93, SUN_E, 6), 5.2, 200, 0.02);
    this.addSat('titan', new SmallMoon(0.05, 0xc98f3c, 0xa86f2a, SUN_E, 2, 0xe0a24a), 11, 310, 0.008, 2);
  }
  async load() {
    const [, ring] = await Promise.all([
      this.planet.load(this.ctx.assets),
      this.ctx.assets.texture('saturn_ring.png', { srgb: true, repeatX: false, anisotropy: 1 }),
    ]);
    this.planet.setRingTexture(ring);
    this.rings.mat.uniforms.tRing.value = ring;
    this.loaded = true;
  }
  update(dt: number, time: number, camera: THREE.PerspectiveCamera, viewportH: number) {
    super.update(dt, time, camera, viewportH);
    this.rings.update(this.planet.sunLocal, this.planet.camLocal);
  }
}

/** Neptune and Triton, far from a sun that is now only the brightest star. Units: Neptune radii. */
export class NeptuneLocale extends GiantLocale {
  readonly id: LocaleId = 'neptune';
  constructor(ctx: LocaleCtx) {
    super(ctx);
    dirFromAzEl(0, -5, this.sunDir);
    this.sunLook = { radiusDeg: 0.03, intensity: 0.8, glow: 0.55, color: [1, 0.97, 0.94] };
    this.files = ['neptune_2k.jpg'];
    this.planet = new GasGiant(ctx.quality, {
      texture: this.files[0], oblate: 0.983, flow: 0.012, turbulence: 0.004,
      rim: [0.3, 0.58, 1.0], rimPower: 2.4, rimStrength: 0.34, tint: [0.84, 0.96, 1.1], saturation: 1.12, gain: 1.2, sunE: SUN_E, dot: 0x6f9bff,
    });
    this.planet.group.rotation.set(0.2, 0, -0.42);
    this.group.add(this.planet.group);
    this.anchors.neptune = { position: new THREE.Vector3(), radius: 1, minDist: 1.08, maxDist: 90 };
    this.addSat('triton', new SmallMoon(0.055, 0xcbb9b0, 0x8f8a90, SUN_E, 5), 8.5, 150, -0.012, 12);
    this.sky = { milky: 1.15, nebula: 0, stars: 1.1, dust: 0 };
  }
  async load() {
    await this.planet.load(this.ctx.assets);
    this.loaded = true;
  }
}

/** Open space between the stars. Nothing to orbit; the anchor is a point in the void. */
export class InfinityLocale extends Locale {
  readonly id: LocaleId = 'infinity';
  readonly kind = 'space' as const;
  constructor(ctx: LocaleCtx) {
    super(ctx);
    this.sunLook = { radiusDeg: 0.03, intensity: 0, glow: 0, color: [1, 1, 1] };
    this.sky = { milky: 0.55, nebula: 1, stars: 1.1, dust: 1 };
    this.anchors.void = { position: new THREE.Vector3(), radius: 1, minDist: 1, maxDist: 400, lookOnly: true };
    this.bloomStrength = 0.38;
  }
  async load() {
    this.ctx.sky.bakeNebula();
    this.loaded = true;
  }
  nearFar(): [number, number] { return [0.1, 4e5]; }
  update() {}
}

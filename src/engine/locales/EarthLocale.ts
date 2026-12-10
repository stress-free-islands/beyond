import * as THREE from 'three';
import { Earth } from '../bodies/Earth';
import { Moon } from '../bodies/Moon';
import { Locale, dirFromAzEl, type LocaleCtx, type LocaleId } from './Locale';

/** Earth and its Moon. Units: Earth radii. Distances are compressed so both can share a frame. */
export class EarthLocale extends Locale {
  readonly id: LocaleId = 'earth';
  readonly kind = 'space' as const;
  private earth: Earth;
  private moon: Moon;

  constructor(ctx: LocaleCtx) {
    super(ctx);
    dirFromAzEl(0, 7, this.sunDir);
    this.sunLook = { radiusDeg: 0.34, intensity: 1, glow: 1, color: [1, 0.95, 0.88] };
    this.earth = new Earth(ctx.quality);
    this.earth.spin = 2.2;
    this.moon = new Moon(ctx.quality);
    const moonPos = dirFromAzEl(112, 5).multiplyScalar(26);
    this.moon.group.position.copy(moonPos);
    this.moon.group.scale.setScalar(0.2727);
    // tidally locked: the near side (texture centre, +X) faces Earth
    this.moon.group.rotation.y = Math.atan2(moonPos.z, -moonPos.x);
    this.moon.fillDir.copy(moonPos).normalize().negate();
    this.group.add(this.earth.group, this.moon.group);
    this.anchors = {
      earth: { position: new THREE.Vector3(), radius: 1, minDist: 1.05, maxDist: 80 },
      moon: { position: moonPos.clone(), radius: 0.2727, minDist: 1.07, maxDist: 60 },
    };
  }

  async load() {
    await Promise.all([this.earth.load(this.ctx.assets), this.moon.load(this.ctx.assets)]);
    this.ctx.sky.bakeNebula(); // the journeys end facing deep space
    this.loaded = true;
  }

  textureFiles() {
    return [...this.earth.textureFiles(), ...this.moon.textureFiles()];
  }

  dispose() {
    // the Earth owns a baked atmosphere table that the generic clean-up cannot see
    this.earth.dispose();
    super.dispose();
  }

  update(dt: number, time: number, camera: THREE.PerspectiveCamera, viewportH: number) {
    this.earth.update(dt, time, camera, this.sunDir, viewportH);
    this.moon.update(camera, this.sunDir, viewportH);
    // p drifts the sky from the familiar Milky Way toward deep-space nebulae (used as journeys leave home)
    const p = THREE.MathUtils.clamp(this.param, 0, 1);
    this.sky.nebula = p * 0.9;
    this.sky.dust = p;
    // eyes adapt: beside the sunlit Earth the stars recede, over the night side they come out
    const d = camera.position.length();
    const lit = 0.5 + 0.5 * camera.position.dot(this.sunDir) / Math.max(d, 1e-6);
    const near = 1 - THREE.MathUtils.smoothstep(d, 2.5, 14);
    this.sky.stars = 1 - 0.6 * lit * near;
    this.sky.milky = (1 - 0.35 * p) * (1 - 0.8 * lit * near);
  }
}

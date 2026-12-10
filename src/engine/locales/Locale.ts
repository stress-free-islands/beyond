import * as THREE from 'three';
import type { Assets } from '../assets';
import type { Quality } from '../quality';
import type { Sky, SkyWeights } from '../sky/Sky';
import type { SunLook } from '../sky/Sun';

export type LocaleId = 'earth' | 'moon' | 'mars' | 'jupiter' | 'saturn' | 'enceladus' | 'neptune' | 'infinity';

/** Something the camera can orbit. */
export interface BodyAnchor {
  position: THREE.Vector3;
  radius: number;
  /** closest / farthest camera distance, in body radii */
  minDist: number;
  maxDist: number;
  /** nothing to orbit here: dragging looks around instead */
  lookOnly?: boolean;
}

export interface LocaleCtx {
  renderer: THREE.WebGLRenderer;
  assets: Assets;
  quality: Quality;
  sky: Sky;
}

export const dirFromAzEl = (azDeg: number, elDeg: number, out = new THREE.Vector3()) => {
  const a = THREE.MathUtils.degToRad(azDeg), e = THREE.MathUtils.degToRad(elDeg);
  return out.set(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a));
};

/**
 * A self-contained place with its own reference frame: either a stretch of space
 * around a planet (units: planet radii) or a patch of ground (units: metres).
 */
export abstract class Locale {
  abstract readonly id: LocaleId;
  abstract readonly kind: 'space' | 'surface';
  readonly group = new THREE.Group();
  /** unit vector toward the sun */
  readonly sunDir = new THREE.Vector3(1, 0, 0);
  sunLook: SunLook = { radiusDeg: 0.3, intensity: 1, glow: 1, color: [1, 0.96, 0.9] };
  sky: SkyWeights = { milky: 1, nebula: 0, stars: 1, dust: 0 };
  exposure = 1;
  bloomStrength = 0.3;
  bloomThreshold = 1.0;
  anchors: Record<string, BodyAnchor> = {};
  /** free scalar a camera shot can animate; meaning is up to the locale */
  param = 0;
  loaded = false;
  /** how far the camera may stray from the origin on a surface (metres) */
  roam = 90;

  constructor(protected ctx: LocaleCtx) {
    this.group.visible = false;
  }

  abstract load(): Promise<void>;
  abstract update(dt: number, time: number, camera: THREE.PerspectiveCamera, viewportH: number): void;

  /** Terrain height under (x, z); surfaces only. */
  groundHeight(_x: number, _z: number): number {
    return 0;
  }

  nearFar(camera: THREE.PerspectiveCamera): [number, number] {
    if (this.kind === 'surface') return [0.35, 6e6];
    let nearest = Infinity;
    for (const k in this.anchors) {
      const a = this.anchors[k];
      nearest = Math.min(nearest, camera.position.distanceTo(a.position) - a.radius);
    }
    if (!isFinite(nearest)) nearest = 10;
    return [THREE.MathUtils.clamp(nearest * 0.25, 0.002, 40), 4e5];
  }

  textureFiles(): string[] {
    return [];
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose?.();
    });
    this.ctx.assets.release(this.textureFiles());
    this.loaded = false;
  }
}

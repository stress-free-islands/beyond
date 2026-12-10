// CPU-side terrain: value noise, a square heightfield with bilinear lookup, crater stamping and baked sun shadows.

const hash2 = (ix: number, iy: number, seed: number) => {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

export function vnoise(x: number, y: number, seed = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Fractal noise in roughly [0, 1]. */
export function fbm(x: number, y: number, octaves = 5, seed = 0): number {
  let a = 0.5, s = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    s += a * vnoise(x, y, seed + i * 17);
    norm += a;
    x = x * 2.03 + 11.7;
    y = y * 2.03 - 5.3;
    a *= 0.5;
  }
  return s / norm;
}

/** Ridged fractal noise in [0, 1]: sharp crests, smooth valleys. */
export function ridged(x: number, y: number, octaves = 5, seed = 0): number {
  let a = 0.5, s = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(vnoise(x, y, seed + i * 31) * 2 - 1);
    s += a * n * n;
    norm += a;
    x = x * 2.07 + 3.1;
    y = y * 2.07 + 9.4;
    a *= 0.5;
  }
  return s / norm;
}

export const hash = hash2;

export class Heightfield {
  readonly data: Float32Array;
  constructor(readonly n: number, readonly extent: number) {
    this.data = new Float32Array(n * n);
  }

  fill(fn: (x: number, z: number) => number) {
    const { n, extent, data } = this;
    for (let j = 0; j < n; j++) {
      const z = (j / (n - 1) - 0.5) * extent;
      for (let i = 0; i < n; i++) data[j * n + i] = fn((i / (n - 1) - 0.5) * extent, z);
    }
    return this;
  }

  sample(x: number, z: number): number {
    const { n, extent, data } = this;
    let u = (x / extent + 0.5) * (n - 1), v = (z / extent + 0.5) * (n - 1);
    u = u < 0 ? 0 : u > n - 1.001 ? n - 1.001 : u;
    v = v < 0 ? 0 : v > n - 1.001 ? n - 1.001 : v;
    const i = u | 0, j = v | 0, fu = u - i, fv = v - j, o = j * n + i;
    const a = data[o], b = data[o + 1], c = data[o + n], d = data[o + n + 1];
    return a + (b - a) * fu + (c - a) * fv + (a - b - c + d) * fu * fv;
  }

  /** Stamp an impact crater: parabolic bowl, raised rim, ejecta blanket fading outward. */
  crater(cx: number, cz: number, radius: number, depthScale = 1) {
    const { n, extent, data } = this;
    const cell = extent / (n - 1);
    const reach = radius * 2.6;
    const i0 = Math.max(0, Math.floor((cx - reach) / cell + (n - 1) / 2)), i1 = Math.min(n - 1, Math.ceil((cx + reach) / cell + (n - 1) / 2));
    const j0 = Math.max(0, Math.floor((cz - reach) / cell + (n - 1) / 2)), j1 = Math.min(n - 1, Math.ceil((cz + reach) / cell + (n - 1) / 2));
    const depth = radius * 0.38 * depthScale, rim = radius * 0.075 * depthScale;
    for (let j = j0; j <= j1; j++) {
      const z = (j / (n - 1) - 0.5) * extent - cz;
      for (let i = i0; i <= i1; i++) {
        const x = (i / (n - 1) - 0.5) * extent - cx;
        const d = Math.sqrt(x * x + z * z) / radius;
        data[j * n + i] += craterProfile(d, depth, rim);
      }
    }
  }

  /**
   * Sun visibility per cell (0 = shadow, 1 = lit), by marching each cell toward the sun over the heightfield.
   * `extra` adds finer relief on top of the stored heights.
   */
  bakeShadow(sunX: number, sunY: number, sunZ: number, softness = 0.06, maxDist = 2400): Uint8Array {
    const { n, extent } = this;
    const out = new Uint8Array(n * n);
    const cell = extent / (n - 1);
    const hl = Math.hypot(sunX, sunZ);
    const dx = sunX / hl, dz = sunZ / hl, slope = sunY / hl; // height gained per horizontal metre along the ray
    const step0 = cell * 0.9;
    for (let j = 0; j < n; j++) {
      const z0 = (j / (n - 1) - 0.5) * extent;
      for (let i = 0; i < n; i++) {
        const x0 = (i / (n - 1) - 0.5) * extent;
        const h0 = this.data[j * n + i] + 0.05;
        let vis = 1, t = step0, step = step0;
        while (t < maxDist) {
          const x = x0 + dx * t, z = z0 + dz * t;
          if (Math.abs(x) > extent / 2 || Math.abs(z) > extent / 2) break;
          const clear = h0 + slope * t - this.sample(x, z);
          // penumbra: how close the ray grazes, relative to distance travelled
          const v = clear / (t * softness) + 0.5;
          if (v < vis) vis = v;
          if (vis <= 0) { vis = 0; break; }
          step *= 1.06;
          t += step;
        }
        out[j * n + i] = Math.round(Math.min(1, Math.max(0, vis)) * 255);
      }
    }
    // soften: cell-sized speckle reads as noise, not as shadow
    const blur = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) {
      const j0 = Math.max(j - 1, 0), j1 = Math.min(j + 1, n - 1);
      for (let i = 0; i < n; i++) {
        const i0 = Math.max(i - 1, 0), i1 = Math.min(i + 1, n - 1);
        blur[j * n + i] = (out[j0 * n + i0] + out[j0 * n + i] * 2 + out[j0 * n + i1] + out[j * n + i0] * 2 + out[j * n + i] * 4 + out[j * n + i1] * 2 + out[j1 * n + i0] + out[j1 * n + i] * 2 + out[j1 * n + i1]) >> 4;
      }
    }
    return blur;
  }
}

export function craterProfile(d: number, depth: number, rim: number): number {
  if (d < 1) {
    const bowl = (d * d - 1) * depth;
    return bowl + rim * Math.exp(-((d - 1) * (d - 1)) / 0.045);
  }
  return rim * Math.exp(-((d - 1) * (d - 1)) / 0.045) * 0.5 + rim * 0.5 / (d * d * d);
}

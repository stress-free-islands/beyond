/**
 * Shape-preserving cubic spline through keyframes (monotone cubic Hermite, Fritsch–Carlson).
 * It never overshoots a key, so a camera path cannot dip below the altitude its keys specify,
 * and it comes to rest naturally wherever a value turns around.
 */
export class Track {
  private m: number[];
  /** `rest`: arrive at the last key with zero velocity (the end of a journey). */
  constructor(readonly t: number[], readonly v: number[], rest = false) {
    const n = t.length;
    this.m = new Array(n).fill(0);
    if (n < 2) return;
    const d: number[] = [], h: number[] = [];
    for (let i = 0; i < n - 1; i++) {
      h.push(t[i + 1] - t[i]);
      d.push((v[i + 1] - v[i]) / h[i]);
    }
    this.m[0] = d[0];
    this.m[n - 1] = rest ? 0 : d[n - 2];
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) this.m[i] = 0;
      else {
        const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1];
        this.m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
      }
    }
  }

  /** Outside the key range the track continues along its end tangent (used while shots cross-blend). */
  eval(x: number): number {
    const { t, v, m } = this;
    const n = t.length;
    if (n === 1) return v[0];
    if (x <= t[0]) return v[0] + m[0] * (x - t[0]);
    if (x >= t[n - 1]) return v[n - 1] + m[n - 1] * (x - t[n - 1]);
    let i = 0;
    while (i < n - 2 && x > t[i + 1]) i++;
    const h = t[i + 1] - t[i], s = (x - t[i]) / h, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * v[i] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * v[i + 1] + (s3 - s2) * h * m[i + 1];
  }
}

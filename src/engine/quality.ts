export type Tier = 'low' | 'medium' | 'high';
export type QualityPref = 'auto' | Tier;

export interface Quality {
  tier: Tier;
  /** upper bound for the render pixel ratio (adaptive resolution moves below this) */
  maxPixelRatio: number;
  msaa: number;
  /** edge anti-aliasing in the final pass: the cheap alternative to multisampling */
  edgeAA: boolean;
  /** texture size suffix for the hero maps */
  big: '8k' | '4k';
  mid: '4k' | '2k';
  atmoSteps: number;
  sphereSegs: number;
  terrainSegs: number;
  nebulaSize: number;
  starCount: number;
  bloom: boolean;
  anisotropy: number;
  detail: boolean;
}

const TIERS: Record<Tier, Omit<Quality, 'tier'>> = {
  high: { maxPixelRatio: 2, msaa: 4, edgeAA: false, big: '8k', mid: '4k', atmoSteps: 18, sphereSegs: 192, terrainSegs: 448, nebulaSize: 1024, starCount: 11000, bloom: true, anisotropy: 16, detail: true },
  medium: { maxPixelRatio: 1.75, msaa: 0, edgeAA: true, big: '4k', mid: '4k', atmoSteps: 12, sphereSegs: 128, terrainSegs: 320, nebulaSize: 768, starCount: 8000, bloom: true, anisotropy: 8, detail: true },
  low: { maxPixelRatio: 1.5, msaa: 0, edgeAA: true, big: '4k', mid: '2k', atmoSteps: 8, sphereSegs: 96, terrainSegs: 224, nebulaSize: 512, starCount: 5000, bloom: true, anisotropy: 4, detail: false },
};

export function isMobile(): boolean {
  const ua = navigator.userAgent;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 900);
}

/** Televisions and the boxes plugged into them: a large picture driven by a small graphics chip. */
export function isTV(): boolean {
  return /\b(smart-?tv|googletv|appletv|hbbtv|netcast|web0s|webos|tizen|vidaa|bravia|roku|crkey|aft[a-z0-9]+)\b|\btv\b/i.test(navigator.userAgent);
}

export function detectTier(maxTextureSize: number): Tier {
  if (isMobile() || isTV()) return 'low';
  const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (maxTextureSize >= 8192 && mem >= 8 && cores >= 8) return 'high';
  return 'medium';
}

export function makeQuality(pref: QualityPref, maxTextureSize: number): Quality {
  let tier: Tier = pref === 'auto' ? detectTier(maxTextureSize) : pref;
  if (maxTextureSize < 8192 && tier === 'high') tier = 'medium';
  const q = { tier, ...TIERS[tier] };
  q.maxPixelRatio = Math.min(q.maxPixelRatio, window.devicePixelRatio || 1);
  return q;
}

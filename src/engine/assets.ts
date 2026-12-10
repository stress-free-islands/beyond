import * as THREE from 'three';

export interface TexOpts {
  /** colour data (sRGB-encoded) vs. raw data */
  srgb?: boolean;
  /** upload as a single-channel R8 texture (quarter of the memory) */
  red?: boolean;
  repeatX?: boolean;
  mipmaps?: boolean;
  anisotropy?: number;
}

const BASE = import.meta.env.BASE_URL + 'textures/';

/**
 * Texture cache. Images are decoded off the main thread with createImageBitmap
 * and uploaded to the GPU before the promise resolves, so nothing hitches when
 * a world first becomes visible.
 */
export class Assets {
  private cache = new Map<string, Promise<THREE.Texture>>();
  private textures = new Map<string, THREE.Texture>();
  private refs = new Map<string, number>();
  pending = 0;
  total = 0;
  onProgress: ((done: number, total: number) => void) | null = null;

  constructor(private renderer: THREE.WebGLRenderer) {}

  /** Each call takes one reference; pair it with `release`. */
  texture(file: string, opts: TexOpts = {}): Promise<THREE.Texture> {
    this.refs.set(file, (this.refs.get(file) ?? 0) + 1);
    let p = this.cache.get(file);
    if (!p) {
      p = this.loadTexture(file, opts);
      this.cache.set(file, p);
    }
    return p;
  }

  private async loadTexture(file: string, opts: TexOpts): Promise<THREE.Texture> {
    this.pending++;
    this.total++;
    this.onProgress?.(this.total - this.pending, this.total);
    try {
      const res = await fetch(BASE + file);
      if (!res.ok) throw new Error(`Failed to load ${file}: ${res.status}`);
      const blob = await res.blob();
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const tex = new THREE.Texture(bitmap as unknown as HTMLImageElement);
      tex.flipY = false; // already flipped at decode time
      tex.premultiplyAlpha = false;
      if (opts.red) {
        tex.format = THREE.RedFormat;
        tex.colorSpace = THREE.NoColorSpace;
      } else {
        tex.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      }
      tex.wrapS = opts.repeatX === false ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = opts.mipmaps !== false;
      tex.minFilter = opts.mipmaps === false ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = Math.min(opts.anisotropy ?? 8, this.renderer.capabilities.getMaxAnisotropy());
      tex.needsUpdate = true;
      this.renderer.initTexture(tex);
      this.textures.set(file, tex);
      return tex;
    } finally {
      this.pending--;
      this.onProgress?.(this.total - this.pending, this.total);
      if (this.pending === 0) this.total = 0;
    }
  }

  /** Free GPU memory for textures that are no longer used by any live world. */
  release(files: string[]) {
    for (const f of files) {
      const n = (this.refs.get(f) ?? 1) - 1;
      this.refs.set(f, n);
      if (n > 0) continue; // another world still uses it
      const t = this.textures.get(f);
      if (t) {
        (t.image as ImageBitmap | undefined)?.close?.();
        t.dispose();
      }
      this.textures.delete(f);
      this.cache.delete(f);
    }
  }
}

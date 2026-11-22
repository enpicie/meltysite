// LRU of decoded bitmaps keyed by (image, palette) (phase 1 §Worker; ruling 27). Moved out of
// main.ts on 2026-11-21; unchanged apart from peek(), which the move extent reads.
import type { SpriteMeta } from '../worker/protocol';

export interface Decoded extends SpriteMeta {
  bitmap: ImageBitmap;
  x1: number;
  y1: number;
  width: number;
  height: number;
}

export class BitmapLru {
  private readonly map = new Map<string, Decoded>();
  private readonly limit: number;
  constructor(limit: number) {
    this.limit = limit;
  }
  static key(image: number, palette: number): string {
    return `${image}:${palette}`;
  }
  /** Present, without refreshing recency. */
  has(key: string): boolean {
    return this.map.has(key);
  }
  /** The entry, without refreshing recency. */
  peek(key: string): Decoded | undefined {
    return this.map.get(key);
  }
  get(key: string): Decoded | undefined {
    const v = this.map.get(key);
    if (v) {
      this.map.delete(key); // refresh recency
      this.map.set(key, v);
    }
    return v;
  }
  set(key: string, v: Decoded): void {
    const old = this.map.get(key);
    if (old && old.bitmap !== v.bitmap) old.bitmap.close();
    this.map.delete(key);
    this.map.set(key, v);
    while (this.map.size > this.limit) {
      const [k, oldest] = this.map.entries().next().value as [string, Decoded];
      oldest.bitmap.close();
      this.map.delete(k);
    }
  }
  clear(): void {
    for (const v of this.map.values()) v.bitmap.close();
    this.map.clear();
  }
}

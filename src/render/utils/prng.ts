import { Skia, type SkPath, type SkPathBuilder } from '@shopify/react-native-skia';

/**
 * Deterministic mulberry32 PRNG returning floats in [0, 1).
 * Used for repeatable sand grain speckles, beach pebbles, and particle layouts.
 */
export function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic 32-bit FNV-1a string hash for seeding particle bursts by id. */
export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Appends a 5-pointed star contour to a PathBuilder.
 * Worklet-safe so it can be called inside Skia's `usePathValue` on the UI thread.
 */
export function addStarToBuilder(
  builder: SkPathBuilder,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  rotationRad: number,
): void {
  'worklet';
  const points = 5;
  const step = Math.PI / points;
  const startAngle = -Math.PI / 2 + rotationRad;

  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = startAngle + i * step;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) {
      builder.moveTo(px, py);
    } else {
      builder.lineTo(px, py);
    }
  }
  builder.close();
}

/** Builds a standalone 5-pointed star SkPath centered at (cx, cy). */
export function makeStarPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  rotationRad = 0,
): SkPath {
  const builder = Skia.PathBuilder.Make();
  addStarToBuilder(builder, cx, cy, outerR, innerR, rotationRad);
  return builder.detach();
}

/**
 * Appends a rotated rectangle (with optional 3D flip squish via scaleY) to a PathBuilder.
 * Worklet-safe for high-count confetti rendering in a single SkPath per color bucket.
 */
export function addConfettiRectToBuilder(
  builder: SkPathBuilder,
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  rotationRad: number,
  flipScale: number,
): void {
  'worklet';
  const cos = Math.cos(rotationRad);
  const sin = Math.sin(rotationRad);
  const hh = halfH * flipScale;

  const dx1 = -halfW * cos - -hh * sin;
  const dy1 = -halfW * sin + -hh * cos;
  const dx2 = halfW * cos - -hh * sin;
  const dy2 = halfW * sin + -hh * cos;
  const dx3 = halfW * cos - hh * sin;
  const dy3 = halfW * sin + hh * cos;
  const dx4 = -halfW * cos - hh * sin;
  const dy4 = -halfW * sin + hh * cos;

  builder.moveTo(cx + dx1, cy + dy1);
  builder.lineTo(cx + dx2, cy + dy2);
  builder.lineTo(cx + dx3, cy + dy3);
  builder.lineTo(cx + dx4, cy + dy4);
  builder.close();
}

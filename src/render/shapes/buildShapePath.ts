import { Skia, type SkPath } from '@shopify/react-native-skia';
import { shapeSizeLU } from '../../core/geometry';
import type { ShapeKind } from '../../core/types';

const shapePathCache: Partial<Record<ShapeKind, SkPath>> = {};
const cavityPathCache: Partial<Record<ShapeKind, SkPath>> = {};
const highlightPathCache: Partial<Record<ShapeKind, SkPath>> = {};

/**
 * Builds and caches the exact rotation-0 outline for `kind` in its local box
 * (0, 0) - (shapeSizeLU(kind).w, shapeSizeLU(kind).h), matching src/core/geometry.ts.
 *
 * All contours wind clockwise in y-down coordinates so pieces tile with zero gaps
 * and clipping / inner emboss strokes behave identically across every shape.
 */
export function buildShapePath(kind: ShapeKind): SkPath {
  const cached = shapePathCache[kind];
  if (cached) {
    return cached;
  }

  const { w, h } = shapeSizeLU(kind);
  const b = Skia.PathBuilder.Make();

  switch (kind) {
    case 'square':
    case 'rect': {
      b.moveTo(0, 0);
      b.lineTo(w, 0);
      b.lineTo(w, h);
      b.lineTo(0, h);
      b.close();
      break;
    }

    case 'roof': {
      // Isosceles triangle: apex up at (w/2, 0), flat base at y = h.
      b.moveTo(w / 2, 0);
      b.lineTo(w, h);
      b.lineTo(0, h);
      b.close();
      break;
    }

    case 'ramp': {
      // Right triangle: right angle at bottom-left (0, h), vertical leg on left, slope down-right.
      b.moveTo(0, 0);
      b.lineTo(w, h);
      b.lineTo(0, h);
      b.close();
      break;
    }

    case 'arch': {
      // Full box minus opening = [w/4, 3w/4] x [3h/4, h] U upper half-disc centered (w/2, 3h/4) r = w/4.
      const r = w / 4;
      const archCenterY = h * 0.75;
      const oval = Skia.XYWHRect(w / 4, archCenterY - r, r * 2, r * 2);

      b.moveTo(0, 0);
      b.lineTo(w, 0);
      b.lineTo(w, h);
      b.lineTo((3 * w) / 4, h);
      b.lineTo((3 * w) / 4, archCenterY);
      // Sweep from 0 deg (right edge of arch opening) CCW -180 deg over the top to 180 deg (left edge).
      b.arcToOval(oval, 0, -180, false);
      b.lineTo(w / 4, h);
      b.lineTo(0, h);
      b.close();
      break;
    }

    case 'dome': {
      // Upper half-disc centered at (w/2, h), radius w/2 (w = 2h). Flat side down.
      const r = w / 2;
      const oval = Skia.XYWHRect(0, h - r, r * 2, r * 2);

      b.moveTo(0, h);
      // Sweep from 180 deg (left) CW +180 deg over the top (270 deg) to 360 deg (right).
      b.arcToOval(oval, 180, 180, false);
      b.close();
      break;
    }

    case 'tower': {
      // Body [0, w] x [h/3, h] plus 3 merlons [0, w/5], [2w/5, 3w/5], [4w/5, w] x [0, h/3].
      const m = w / 5;
      const topBodyY = h / 3;

      b.moveTo(0, 0);
      b.lineTo(m, 0);
      b.lineTo(m, topBodyY);
      b.lineTo(2 * m, topBodyY);
      b.lineTo(2 * m, 0);
      b.lineTo(3 * m, 0);
      b.lineTo(3 * m, topBodyY);
      b.lineTo(4 * m, topBodyY);
      b.lineTo(4 * m, 0);
      b.lineTo(w, 0);
      b.lineTo(w, h);
      b.lineTo(0, h);
      b.close();
      break;
    }
  }

  const path = b.detach();
  shapePathCache[kind] = path;
  return path;
}

/**
 * Builds and caches the uniform-wall-thickness hollow cavity path used inside `MoldShape`
 * so every mold reads as an injection-molded plastic beach toy seen from above.
 */
export function buildMoldCavityPath(kind: ShapeKind): SkPath {
  const cached = cavityPathCache[kind];
  if (cached) {
    return cached;
  }

  const { w, h } = shapeSizeLU(kind);
  const b = Skia.PathBuilder.Make();

  switch (kind) {
    case 'square': {
      const t = 15;
      b.addRRect(Skia.RRectXY(Skia.XYWHRect(t, t, w - t * 2, h - t * 2), 10, 10));
      break;
    }

    case 'rect': {
      const t = 13;
      b.addRRect(Skia.RRectXY(Skia.XYWHRect(t, t, w - t * 2, h - t * 2), 9, 9));
      break;
    }

    case 'roof': {
      // Uniform perpendicular inward offset d from all 3 edges of isosceles triangle.
      const d = 13;
      const halfW = w / 2;
      const hyp = Math.hypot(halfW, h);
      const topY = (d * hyp) / halfW;
      const botY = h - d;
      const rightX = halfW + (halfW * botY - d * hyp) / h;
      const leftX = w - rightX;

      b.moveTo(halfW, topY);
      b.lineTo(rightX, botY);
      b.lineTo(leftX, botY);
      b.close();
      break;
    }

    case 'ramp': {
      // Uniform perpendicular inward offset d from right triangle (0,0)-(w,h)-(0,h).
      const d = 14;
      const diagOffset = d * Math.SQRT2;
      const leftX = d;
      const botY = h - d;
      const topY = d + diagOffset;
      const rightX = botY - diagOffset;

      b.moveTo(leftX, topY);
      b.lineTo(rightX, botY);
      b.lineTo(leftX, botY);
      b.close();
      break;
    }

    case 'arch': {
      // Uniform wall thickness t around both the outer contour and the arch cutout.
      const t = 11;
      const archCenterX = w / 2;
      const archCenterY = h * 0.75;
      const innerR = w / 4 + t;
      const innerOval = Skia.XYWHRect(
        archCenterX - innerR,
        archCenterY - innerR,
        innerR * 2,
        innerR * 2,
      );

      b.moveTo(t, t);
      b.lineTo(w - t, t);
      b.lineTo(w - t, h - t);
      b.lineTo((3 * w) / 4 + t, h - t);
      b.lineTo((3 * w) / 4 + t, archCenterY);
      b.arcToOval(innerOval, 0, -180, false);
      b.lineTo(w / 4 - t, h - t);
      b.lineTo(t, h - t);
      b.close();
      break;
    }

    case 'dome': {
      // Uniform inset t inside the half-disc (center (w/2, h), outer r = w/2).
      const t = 12;
      const cx = w / 2;
      const rIn = w / 2 - t;
      const botY = h - t;
      const angleOffsetDeg = (Math.asin(t / rIn) * 180) / Math.PI;
      const startDeg = 180 + angleOffsetDeg;
      const sweepDeg = 180 - angleOffsetDeg * 2;
      const dx = Math.sqrt(rIn * rIn - t * t);
      const oval = Skia.XYWHRect(cx - rIn, h - rIn, rIn * 2, rIn * 2);

      b.moveTo(cx - dx, botY);
      b.arcToOval(oval, startDeg, sweepDeg, false);
      b.close();
      break;
    }

    case 'tower': {
      // Uniform 9 LU walls around all three merlons and the main body.
      const t = 9;
      const m = w / 5;
      const topBodyY = h / 3;

      b.moveTo(t, t);
      b.lineTo(m - t, t);
      b.lineTo(m - t, topBodyY + t);
      b.lineTo(2 * m + t, topBodyY + t);
      b.lineTo(2 * m + t, t);
      b.lineTo(3 * m - t, t);
      b.lineTo(3 * m - t, topBodyY + t);
      b.lineTo(4 * m + t, topBodyY + t);
      b.lineTo(4 * m + t, t);
      b.lineTo(w - t, t);
      b.lineTo(w - t, h - t);
      b.lineTo(t, h - t);
      b.close();
      break;
    }
  }

  const path = b.detach();
  cavityPathCache[kind] = path;
  return path;
}

/**
 * Builds and caches glossy specular white highlight streaks tailored to each mold silhouette.
 */
export function buildMoldHighlightPath(kind: ShapeKind): SkPath {
  const cached = highlightPathCache[kind];
  if (cached) {
    return cached;
  }

  const { w, h } = shapeSizeLU(kind);
  const b = Skia.PathBuilder.Make();

  switch (kind) {
    case 'square': {
      b.moveTo(14, 46);
      b.lineTo(14, 14);
      b.lineTo(66, 14);
      // Small secondary specular dot along top rim
      b.moveTo(82, 14);
      b.lineTo(94, 14);
      break;
    }

    case 'rect': {
      b.moveTo(14, 34);
      b.lineTo(14, 11);
      b.lineTo(92, 11);
      b.moveTo(110, 11);
      b.lineTo(128, 11);
      break;
    }

    case 'roof': {
      // Glossy streak running along the sunlit upper-left roof slope
      b.moveTo(w * 0.45, 16);
      b.lineTo(w * 0.16, h * 0.72);
      b.moveTo(w * 0.12, h * 0.8);
      b.lineTo(w * 0.1, h * 0.84);
      break;
    }

    case 'ramp': {
      // Highlight along left vertical rim and top corner
      b.moveTo(12, 24);
      b.lineTo(12, 86);
      b.moveTo(12, 102);
      b.lineTo(12, 114);
      break;
    }

    case 'arch': {
      // Sunlit top-left rim + curved catchlight along the upper-left curve of the arch rim
      b.moveTo(12, 46);
      b.lineTo(12, 10);
      b.lineTo(122, 10);
      b.moveTo(140, 10);
      b.lineTo(156, 10);
      break;
    }

    case 'dome': {
      // Curved glossy crescent hugging the upper-left arc of the dome
      const r = w / 2 - 9;
      const oval = Skia.XYWHRect(w / 2 - r, h - r, r * 2, r * 2);
      b.addArc(oval, 198, 56);
      b.addArc(oval, 264, 10);
      break;
    }

    case 'tower': {
      // Glossy top-edge catches on each merlon and left wall
      const m = w / 5;
      b.moveTo(8, 28);
      b.lineTo(8, 8);
      b.lineTo(m - 8, 8);
      b.moveTo(2 * m + 7, 8);
      b.lineTo(3 * m - 7, 8);
      b.moveTo(4 * m + 7, 8);
      b.lineTo(w - 8, 8);
      break;
    }
  }

  const path = b.detach();
  highlightPathCache[kind] = path;
  return path;
}

import React, { memo, useMemo } from 'react';
import {
  BlurMask,
  FractalNoise,
  Group,
  LinearGradient,
  Path,
  Rect,
  Shadow,
  Skia,
  vec,
  type SkPath,
} from '@shopify/react-native-skia';
import type { SandPieceShapeProps } from '../../core/contracts';
import { shapeSizeLU } from '../../core/geometry';
import { PALETTE } from '../../core/theme';
import type { ShapeKind } from '../../core/types';
import { createPrng, hashString } from '../utils/prng';
import { buildShapePath } from './buildShapePath';

interface SandSpecklePaths {
  light: SkPath;
  dark: SkPath;
  crumbs: SkPath;
}

/**
 * Generates deterministic sand-grain speckle paths for a given shape and seed.
 * Points are distributed across the bounding box and clipped cleanly by the shape outline.
 */
function buildSandSpeckles(kind: ShapeKind, seed: number): SandSpecklePaths {
  const { w, h } = shapeSizeLU(kind);
  const mixedSeed = (hashString(kind) ^ Math.imul((seed | 0) + 17, 2654435761)) >>> 0;
  const rand = createPrng(mixedSeed);

  // Scale grain density smoothly with bounding area so large arches and small domes match visually.
  const areaUnits = (w * h) / (160 * 160);
  const lightCount = Math.max(22, Math.round(46 * areaUnits));
  const darkCount = Math.max(24, Math.round(52 * areaUnits));
  const crumbCount = Math.max(4, Math.round(7 * areaUnits));

  const lightBuilder = Skia.PathBuilder.Make();
  for (let i = 0; i < lightCount; i++) {
    const x = 4 + rand() * (w - 8);
    const y = 4 + rand() * (h - 8);
    const r = 1.1 + rand() * 1.7;
    lightBuilder.addCircle(x, y, r);
  }

  const darkBuilder = Skia.PathBuilder.Make();
  for (let i = 0; i < darkCount; i++) {
    const x = 4 + rand() * (w - 8);
    const y = 4 + rand() * (h - 8);
    const r = 1.0 + rand() * 1.6;
    darkBuilder.addCircle(x, y, r);
  }

  const crumbBuilder = Skia.PathBuilder.Make();
  for (let i = 0; i < crumbCount; i++) {
    const x = 10 + rand() * (w - 20);
    const y = 10 + rand() * (h - 20);
    const rx = 2.2 + rand() * 1.8;
    const ry = 1.6 + rand() * 1.4;
    crumbBuilder.addOval(Skia.XYWHRect(x - rx, y - ry, rx * 2, ry * 2));
  }

  return {
    light: lightBuilder.detach(),
    dark: darkBuilder.detach(),
    crumbs: crumbBuilder.detach(),
  };
}

/**
 * 2.5D embossed wet-sand castle piece rendered inside a parent Skia <Canvas>/<Group>.
 * Fills the exact rotation-0 outline (0,0)-(shapeSizeLU(kind)) so tiled pieces meet with zero gaps.
 */
export const SandPieceShape = memo(function SandPieceShape({
  kind,
  seed = 1,
}: SandPieceShapeProps) {
  const outerPath = useMemo(() => buildShapePath(kind), [kind]);
  const speckles = useMemo(() => buildSandSpeckles(kind, seed), [kind, seed]);
  const { w, h } = shapeSizeLU(kind);

  const gradStart = useMemo(() => vec(0, 0), []);
  const gradEnd = useMemo(() => vec(w, h), [w, h]);
  const noiseSeed = ((seed | 0) * 13 + hashString(kind)) % 97;

  return (
    <Group>
      {/* Warm drop shadow down-right beneath the molded sand block */}
      <Path path={outerPath} color={PALETTE.wetSandDark}>
        <Shadow dx={4} dy={6} blur={6} color="rgba(90, 58, 26, 0.34)" shadowOnly />
      </Path>

      {/* Rich wet-sand gradient base filling the exact tile silhouette */}
      <Path path={outerPath}>
        <LinearGradient
          start={gradStart}
          end={gradEnd}
          colors={['#EED094', PALETTE.wetSand, '#C38F4F']}
          positions={[0, 0.48, 1]}
        />
      </Path>

      {/* Emboss lighting, micro-grain, and speckles strictly clipped to the exact outline */}
      <Group clip={outerPath}>
        {/* Fine procedural sand texture via low-opacity fractal noise */}
        <Rect x={0} y={0} width={w} height={h} opacity={0.11} blendMode="overlay">
          <FractalNoise freqX={0.14} freqY={0.14} octaves={3} seed={noiseSeed} />
        </Rect>

        {/* Deterministic seeded sand-grain speckles (dark mineral, light quartz, warm crumbs) */}
        <Path path={speckles.dark} color="#8D5E29" opacity={0.38} />
        <Path path={speckles.crumbs} color="#B47F42" opacity={0.42} />
        <Path path={speckles.light} color="#FFF6DE" opacity={0.56} />

        {/* 2.5D top-left sunlit emboss bevel: offset by +strokeWidth/2 lights only TL-facing edges */}
        <Path
          path={outerPath}
          style="stroke"
          strokeWidth={12}
          strokeJoin="round"
          color="rgba(255, 249, 226, 0.62)"
          transform={[{ translateX: 6 }, { translateY: 6 }]}
        >
          <BlurMask blur={4.5} style="normal" />
        </Path>

        {/* 2.5D bottom-right inner shade: offset by -strokeWidth/2 shades only BR-facing edges */}
        <Path
          path={outerPath}
          style="stroke"
          strokeWidth={13}
          strokeJoin="round"
          color="rgba(120, 74, 26, 0.48)"
          transform={[{ translateX: -6.5 }, { translateY: -6.5 }]}
        >
          <BlurMask blur={5} style="normal" />
        </Path>

        {/* Crisp inner catchlight and molded bottom-right ridge so tiled blocks read clearly */}
        <Path
          path={outerPath}
          style="stroke"
          strokeWidth={2.6}
          strokeJoin="round"
          color="rgba(255, 250, 232, 0.44)"
          transform={[{ translateX: 1.3 }, { translateY: 1.3 }]}
        />
        <Path
          path={outerPath}
          style="stroke"
          strokeWidth={3}
          strokeJoin="round"
          color="rgba(116, 72, 26, 0.34)"
          transform={[{ translateX: -1.5 }, { translateY: -1.5 }]}
        />

        {/* Delicate perimeter seam inside the clip for crisp block definition without gaps */}
        <Path
          path={outerPath}
          style="stroke"
          strokeWidth={2}
          strokeJoin="round"
          color="rgba(130, 84, 34, 0.22)"
        />
      </Group>
    </Group>
  );
});

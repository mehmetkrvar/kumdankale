import React, { memo, useMemo } from 'react';
import {
  BlurMask,
  CornerPathEffect,
  Group,
  LinearGradient,
  Path,
  Shadow,
  vec,
  type SkPath,
} from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import type { MoldShapeProps } from '../../core/contracts';
import { shapeSizeLU } from '../../core/geometry';
import { MOLD_HEX, PALETTE } from '../../core/theme';
import {
  buildMoldCavityPath,
  buildMoldHighlightPath,
  buildShapePath,
} from './buildShapePath';

interface MoldPulseProps {
  path: SkPath;
  pulse: SharedValue<number>;
  glowColor: string;
}

const MoldPulseOuterGlow = memo(function MoldPulseOuterGlow({
  path,
  pulse,
  glowColor,
}: MoldPulseProps) {
  const haloWidth = useDerivedValue(() => 6 + pulse.value * 16);
  const haloOpacity = useDerivedValue(() => pulse.value * 0.85);
  const rimWidth = useDerivedValue(() => 2 + pulse.value * 4.5);
  const rimOpacity = useDerivedValue(() => pulse.value * 0.92);

  return (
    <Group>
      <Path
        path={path}
        style="stroke"
        strokeWidth={haloWidth}
        strokeJoin="round"
        strokeCap="round"
        color={PALETTE.star}
        opacity={haloOpacity}
      >
        <BlurMask blur={12} style="normal" />
      </Path>
      <Path
        path={path}
        style="stroke"
        strokeWidth={rimWidth}
        strokeJoin="round"
        strokeCap="round"
        color={glowColor}
        opacity={rimOpacity}
      />
    </Group>
  );
});

const MoldPulseInnerSheen = memo(function MoldPulseInnerSheen({
  path,
  pulse,
}: {
  path: SkPath;
  pulse: SharedValue<number>;
}) {
  const sheenOpacity = useDerivedValue(() => pulse.value * 0.24);
  return <Path path={path} color={PALETTE.white} opacity={sheenOpacity} />;
});

/**
 * Shiny colored toy plastic sand mold rendered inside a parent Skia <Canvas>/<Group>.
 * Draws in logical units inside the rotation-0 local box (0,0)-(shapeSizeLU(kind)).
 */
export const MoldShape = memo(function MoldShape({
  kind,
  color,
  pulse,
}: MoldShapeProps) {
  const outerPath = useMemo(() => buildShapePath(kind), [kind]);
  const cavityPath = useMemo(() => buildMoldCavityPath(kind), [kind]);
  const highlightPath = useMemo(() => buildMoldHighlightPath(kind), [kind]);
  const { w, h } = shapeSizeLU(kind);
  const hex = MOLD_HEX[color];
  const roundCavityCorners = kind !== 'square' && kind !== 'rect';

  const gradStart = useMemo(() => vec(0, 0), []);
  const gradEnd = useMemo(() => vec(w, h), [w, h]);
  const glossEnd = useMemo(() => vec(w * 0.65, h * 0.65), [w, h]);

  return (
    <Group>
      {/* Optional UI-thread pulsing outer halo when placed & waiting to pop */}
      {pulse ? (
        <MoldPulseOuterGlow path={outerPath} pulse={pulse} glowColor={hex.light} />
      ) : null}

      {/* Glossy plastic body with soft drop shadow */}
      <Path path={outerPath}>
        <LinearGradient
          start={gradStart}
          end={gradEnd}
          colors={[hex.light, hex.base, hex.dark]}
          positions={[0, 0.45, 1]}
        />
        <Shadow dx={4} dy={7} blur={6} color="rgba(68, 38, 12, 0.30)" />
      </Path>

      {/* Internal bevels, rim, hollow cavity, and specular streaks clipped cleanly to the exact outline */}
      <Group clip={outerPath}>
        {/* Broad subtle plastic gloss sheen across top-left half */}
        <Path path={outerPath}>
          <LinearGradient
            start={gradStart}
            end={glossEnd}
            colors={['rgba(255, 255, 255, 0.28)', 'rgba(255, 255, 255, 0.0)']}
          />
        </Path>

        {/* Thick darker outer plastic rim (clipped so outer silhouette stays exact) */}
        <Path
          path={outerPath}
          style="stroke"
          strokeWidth={11}
          strokeJoin="round"
          color={hex.dark}
          opacity={0.92}
        />

        {/* Subtle sunlit top-left rim bevel catchlight */}
        <Path
          path={outerPath}
          style="stroke"
          strokeWidth={4}
          strokeJoin="round"
          color="rgba(255, 255, 255, 0.38)"
          transform={[{ translateX: 2.5 }, { translateY: 2.5 }]}
        />

        {/* Inset hollow mold cavity with reversed lighting (dark TL -> light BR) */}
        <Path path={cavityPath}>
          {roundCavityCorners ? <CornerPathEffect r={5} /> : null}
          <LinearGradient
            start={gradStart}
            end={gradEnd}
            colors={[hex.dark, hex.base, hex.light]}
            positions={[0, 0.52, 1]}
          />
          <Shadow dx={3} dy={4} blur={6} color="rgba(25, 10, 0, 0.34)" inner />
        </Path>

        {/* Crisp inner lip rim outlining the hollow cavity */}
        <Path
          path={cavityPath}
          style="stroke"
          strokeWidth={2.5}
          strokeJoin="round"
          color={hex.light}
          opacity={0.5}
        >
          {roundCavityCorners ? <CornerPathEffect r={5} /> : null}
        </Path>

        {/* Specular glossy white highlight streak */}
        <Path
          path={highlightPath}
          style="stroke"
          strokeWidth={5.5}
          strokeCap="round"
          strokeJoin="round"
          color="rgba(255, 255, 255, 0.80)"
        />

        {/* Brightening pulse sheen over body */}
        {pulse ? <MoldPulseInnerSheen path={outerPath} pulse={pulse} /> : null}
      </Group>
    </Group>
  );
});

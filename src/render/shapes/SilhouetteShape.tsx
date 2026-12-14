import React, { memo, useMemo } from 'react';
import {
  BlurMask,
  DashPathEffect,
  Group,
  Path,
  Shadow,
  type SkPath,
} from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import type { SilhouetteShapeProps } from '../../core/contracts';
import { PALETTE } from '../../core/theme';
import { buildShapePath } from './buildShapePath';

const DASH_INTERVALS = [15, 10];

const SilhouetteHighlightOverlay = memo(function SilhouetteHighlightOverlay({
  path,
  highlight,
}: {
  path: SkPath;
  highlight: SharedValue<number>;
}) {
  const fillOpacity = useDerivedValue(() => highlight.value * 0.24);
  const glowOpacity = useDerivedValue(() => highlight.value * 0.85);
  const glowWidth = useDerivedValue(() => 5 + highlight.value * 9);
  const dashOpacity = useDerivedValue(() => highlight.value * 0.98);
  const dashWidth = useDerivedValue(() => 3.5 + highlight.value * 3.5);

  return (
    <Group>
      {/* Warm sunlit golden wash inside the slot when a matching mold hovers */}
      <Path path={path} color={PALETTE.star} opacity={fillOpacity} />

      {/* Soft glowing halo along the dashed perimeter */}
      <Path
        path={path}
        style="stroke"
        strokeWidth={glowWidth}
        strokeCap="round"
        strokeJoin="round"
        color="#FFE566"
        opacity={glowOpacity}
      >
        <DashPathEffect intervals={DASH_INTERVALS} />
        <BlurMask blur={7} style="normal" />
      </Path>

      {/* Crisp brightened & thickened dashed outline */}
      <Path
        path={path}
        style="stroke"
        strokeWidth={dashWidth}
        strokeCap="round"
        strokeJoin="round"
        color="#FFF9D6"
        opacity={dashOpacity}
      >
        <DashPathEffect intervals={DASH_INTERVALS} />
      </Path>
    </Group>
  );
});

/**
 * Recessed hollow target imprint in the sand pit with dashed outline.
 * `highlight` (0..1) drives glow, fill brightening, and outline thickening on the UI thread.
 */
export const SilhouetteShape = memo(function SilhouetteShape({
  kind,
  highlight,
}: SilhouetteShapeProps) {
  const outerPath = useMemo(() => buildShapePath(kind), [kind]);

  return (
    <Group>
      {/* Recessed darker sand imprint with soft inner shadow */}
      <Path path={outerPath} color={PALETTE.silhouette} opacity={0.22}>
        <Shadow dx={3} dy={4} blur={7} color="rgba(90, 58, 26, 0.40)" inner />
      </Path>

      {/* Subtle bottom-right catchlight inside the carved impression */}
      <Group clip={outerPath}>
        <Path
          path={outerPath}
          style="stroke"
          strokeWidth={4}
          strokeJoin="round"
          color="rgba(255, 246, 220, 0.34)"
          transform={[{ translateX: -2 }, { translateY: -2 }]}
        />
      </Group>

      {/* Dotted/dashed target outline */}
      <Path
        path={outerPath}
        style="stroke"
        strokeWidth={3.5}
        strokeCap="round"
        strokeJoin="round"
        color={PALETTE.ink}
        opacity={0.46}
      >
        <DashPathEffect intervals={DASH_INTERVALS} />
      </Path>

      {/* UI-thread highlight glow when a matching mold hovers nearby */}
      {highlight ? (
        <SilhouetteHighlightOverlay path={outerPath} highlight={highlight} />
      ) : null}
    </Group>
  );
});

/**
 * Single Skia Canvas rendering the build board layer:
 *  - Silhouettes for all not-yet-revealed slots (brighter when supported, dimmer when
 *    waiting on lower pieces, highlighted on the UI thread while dragging a matching mold).
 *  - Revealed sand pieces with a spring pop-in (0.8 -> 1 overshoot).
 * Both layers draw bottom-to-top so upper castle tiers overlap lower seams cleanly.
 */
import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Canvas, Group, type Transforms3d } from '@shopify/react-native-skia';
import {
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { SNAP_RADIUS } from '../core/board';
import { isRotationAccepted, pieceCenterLU, shapeSizeLU, shapeTransform } from '../core/geometry';
import type { PieceDef, Rotation } from '../core/types';
import { SandPieceShape, SilhouetteShape } from '../render';
import { hashPieceSeed, isSupported } from './rules';

const ACTIVE_SILHOUETTE_OPACITY = 1;
const BLOCKED_SILHOUETTE_OPACITY = 0.42;
const SNAP_RADIUS_SQ = SNAP_RADIUS * SNAP_RADIUS;

const SAND_POP_SPRING = {
  mass: 1,
  damping: 12,
  stiffness: 280,
} as const;

export interface BoardCanvasProps {
  levelId: number;
  scale: number;
  sortedPieces: readonly PieceDef[];
  filledSlotIds: ReadonlySet<string>;
  revealedIds: ReadonlySet<string>;
  draggingKindSV: SharedValue<string>;
  dragCenterXSV: SharedValue<number>;
  dragCenterYSV: SharedValue<number>;
  dragRotationSV: SharedValue<number>;
}

interface SilhouetteSlotProps {
  piece: PieceDef;
  supported: boolean;
  placed: boolean;
  draggingKindSV: SharedValue<string>;
  dragCenterXSV: SharedValue<number>;
  dragCenterYSV: SharedValue<number>;
  dragRotationSV: SharedValue<number>;
}

const SilhouetteSlot = React.memo(function SilhouetteSlot({
  piece,
  supported,
  placed,
  draggingKindSV,
  dragCenterXSV,
  dragCenterYSV,
  dragRotationSV,
}: SilhouetteSlotProps) {
  const center = useMemo(() => pieceCenterLU(piece), [piece]);
  const transform = useMemo<Transforms3d>(
    () => shapeTransform(piece.kind, piece.rotation, center.x, center.y),
    [piece.kind, piece.rotation, center.x, center.y],
  );

  const opacitySV = useSharedValue(
    supported ? ACTIVE_SILHOUETTE_OPACITY : BLOCKED_SILHOUETTE_OPACITY,
  );
  const supportedSV = useSharedValue(supported);
  const placedSV = useSharedValue(placed);
  const highlightSV = useSharedValue(0);

  useEffect(() => {
    supportedSV.value = supported;
    opacitySV.value = withTiming(
      supported ? ACTIVE_SILHOUETTE_OPACITY : BLOCKED_SILHOUETTE_OPACITY,
      { duration: 220 },
    );
  }, [supported, supportedSV, opacitySV]);

  useEffect(() => {
    placedSV.value = placed;
  }, [placed, placedSV]);

  useAnimatedReaction(
    () => {
      'worklet';
      if (placedSV.value) return 0;
      if (draggingKindSV.value !== piece.kind) return 0;

      const dx = dragCenterXSV.value - center.x;
      const dy = dragCenterYSV.value - center.y;
      const near = dx * dx + dy * dy <= SNAP_RADIUS_SQ;
      const rotOk = isRotationAccepted(
        piece.kind,
        dragRotationSV.value as Rotation,
        piece.rotation,
      );

      if (supportedSV.value) {
        return near && rotOk ? 1 : 0.6;
      }
      // Subtle cue on unsupported slots so the child focuses on active lower slots first.
      return near && rotOk ? 0.25 : 0.14;
    },
    (target, prev) => {
      'worklet';
      if (target !== prev) {
        highlightSV.value = withTiming(target, { duration: 130 });
      }
    },
    [piece.kind, piece.rotation, center.x, center.y],
  );

  return (
    <Group opacity={opacitySV} transform={transform}>
      <SilhouetteShape kind={piece.kind} highlight={highlightSV} />
    </Group>
  );
});

interface RevealedSandSlotProps {
  levelId: number;
  piece: PieceDef;
}

const RevealedSandSlot = React.memo(function RevealedSandSlot({
  levelId,
  piece,
}: RevealedSandSlotProps) {
  const center = useMemo(() => pieceCenterLU(piece), [piece]);
  const size = useMemo(() => shapeSizeLU(piece.kind), [piece.kind]);
  const seed = useMemo(() => hashPieceSeed(levelId, piece.id), [levelId, piece.id]);
  const rad = (piece.rotation * Math.PI) / 180;

  const popScaleSV = useSharedValue(0.8);
  const popOpacitySV = useSharedValue(0.35);

  useEffect(() => {
    popScaleSV.value = withSpring(1, SAND_POP_SPRING);
    popOpacitySV.value = withTiming(1, { duration: 110 });
  }, [popScaleSV, popOpacitySV]);

  const transform = useDerivedValue<Transforms3d>(() => {
    'worklet';
    return [
      { translateX: center.x },
      { translateY: center.y },
      { scale: popScaleSV.value },
      { rotate: rad },
      { translateX: -size.w / 2 },
      { translateY: -size.h / 2 },
    ];
  }, [center.x, center.y, rad, size.w, size.h]);

  return (
    <Group opacity={popOpacitySV} transform={transform}>
      <SandPieceShape kind={piece.kind} seed={seed} />
    </Group>
  );
});

export const BoardCanvas = React.memo(function BoardCanvas({
  levelId,
  scale,
  sortedPieces,
  filledSlotIds,
  revealedIds,
  draggingKindSV,
  dragCenterXSV,
  dragCenterYSV,
  dragRotationSV,
}: BoardCanvasProps) {
  const rootTransform = useMemo<Transforms3d>(() => [{ scale }], [scale]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Canvas style={StyleSheet.absoluteFill}>
        <Group transform={rootTransform}>
          {sortedPieces.map((piece) =>
            revealedIds.has(piece.id) ? null : (
              <SilhouetteSlot
                key={`sil-${piece.id}`}
                piece={piece}
                supported={isSupported(piece, revealedIds)}
                placed={filledSlotIds.has(piece.id)}
                draggingKindSV={draggingKindSV}
                dragCenterXSV={dragCenterXSV}
                dragCenterYSV={dragCenterYSV}
                dragRotationSV={dragRotationSV}
              />
            ),
          )}
          {sortedPieces.map((piece) =>
            revealedIds.has(piece.id) ? (
              <RevealedSandSlot key={`sand-${piece.id}`} levelId={levelId} piece={piece} />
            ) : null,
          )}
        </Group>
      </Canvas>
    </View>
  );
});

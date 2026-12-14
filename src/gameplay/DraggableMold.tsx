/**
 * Interactive plastic sand mold rendered as a center-positioned Animated.View
 * containing a compact Skia Canvas (<MoldShape />).
 *
 * All per-frame motion (drag follow, tap-rotate spring, pickup pop, snap settle,
 * infinite placed pulse, comic gravity wobble + squash + return, and pop lift-off)
 * runs strictly on the UI thread via Reanimated 4 + RNGH v3 worklets.
 */
import React, { useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { Canvas, Group, type Transforms3d } from '@shopify/react-native-skia';
import {
  GestureDetector,
  useExclusiveGestures,
  usePanGesture,
  useTapGesture,
  type PanGestureActiveEvent,
  type PanGestureConfig,
  type PanGestureEvent,
  type TapGestureConfig,
} from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  clamp,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { SCENE_H, SCENE_W } from '../core/board';
import { normalizeRotation, shapeSizeLU } from '../core/geometry';
import type { Rotation } from '../core/types';
import { MoldShape } from '../render';
import type { TrayMoldLayout } from './trayLayout';
import type { SessionMoldPhase } from './useGameSession';

/** Small visual margin around the shape box (in LU) so glows/shadows never clip on Android. */
const BLEED_LU = 10;
/** Minimum effective screen touch target in dp for young children (4-8y). */
const MIN_TOUCH_DP = 58;

const PHASE_TRAY = 0;
const PHASE_PLACED = 1;
const PHASE_REVEALED = 2;

const Z_PLACED_BASE = 10;
const Z_TRAY = 25;
const Z_RETURNING = 45;
const Z_POPPING = 60;
const Z_DRAGGING = 100;

const ROTATE_SPRING = { mass: 1, damping: 12, stiffness: 280 } as const;
const PICKUP_POP_SPRING = { mass: 1, damping: 14, stiffness: 360 } as const;
const PICKUP_SETTLE_SPRING = { mass: 1, damping: 16, stiffness: 240 } as const;
const SNAP_SPRING = { mass: 1, damping: 14, stiffness: 260 } as const;
const RETURN_SPRING = { mass: 1, damping: 15, stiffness: 200 } as const;

const WOBBLE_MOVE_MS = 90;
const WOBBLE_HOLD_MS = 340;
const POP_LIFT_MS = 350;

export interface MoldController {
  snapTo: (slotX: number, slotY: number, drawOrder: number) => void;
  wobbleAt: (slotX: number, slotY: number) => void;
  returnToTray: () => void;
}

export interface DraggableMoldProps {
  layout: TrayMoldLayout;
  scale: number;
  phase: SessionMoldPhase;
  activeDragIdSV: SharedValue<string>;
  draggingKindSV: SharedValue<string>;
  dragCenterXSV: SharedValue<number>;
  dragCenterYSV: SharedValue<number>;
  dragRotationSV: SharedValue<number>;
  registerController: (id: string, controller: MoldController | null) => void;
  onRotate: (id: string, rotation: Rotation) => void;
  onPickup: (id: string) => void;
  onDragCancel: (id: string) => void;
  onDropAttempt: (id: string, cx: number, cy: number, rotation: Rotation) => void;
  onPop: (id: string) => void;
  onPopAnimationDone: (id: string) => void;
}

interface HitSlopRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function computeHitSlop(boxW: number, boxH: number, displayScale: number): HitSlopRect {
  const safeScale = Math.max(0.25, displayScale);
  const effectiveW = boxW * safeScale;
  const effectiveH = boxH * safeScale;
  const horizontal = Math.max(4, Math.ceil((MIN_TOUCH_DP - effectiveW) / (2 * safeScale)));
  const vertical = Math.max(4, Math.ceil((MIN_TOUCH_DP - effectiveH) / (2 * safeScale)));
  return { left: horizontal, right: horizontal, top: vertical, bottom: vertical };
}

export const DraggableMold = React.memo(function DraggableMold({
  layout,
  scale,
  phase,
  activeDragIdSV,
  draggingKindSV,
  dragCenterXSV,
  dragCenterYSV,
  dragRotationSV,
  registerController,
  onRotate,
  onPickup,
  onDragCancel,
  onDropAttempt,
  onPop,
  onPopAnimationDone,
}: DraggableMoldProps) {
  const { id, item, color, center: homeCenter, scale: homeScale } = layout;
  const kind = item.kind;

  const shapeSize = useMemo(() => shapeSizeLU(kind), [kind]);
  const pxW = shapeSize.w * scale;
  const pxH = shapeSize.h * scale;
  const bleedPx = BLEED_LU * scale;
  const boxW = pxW + bleedPx * 2;
  const boxH = pxH + bleedPx * 2;

  const trayHitSlop = useMemo(
    () => computeHitSlop(boxW, boxH, homeScale),
    [boxW, boxH, homeScale],
  );
  const placedHitSlop = useMemo(() => computeHitSlop(boxW, boxH, 1), [boxW, boxH]);
  const activeHitSlop = phase === 'placed' ? placedHitSlop : trayHitSlop;

  // Geometry & home parameters mirrored in SharedValues so worklets never capture stale layout.
  const scaleSV = useSharedValue(scale);
  const homeXSV = useSharedValue(homeCenter.x);
  const homeYSV = useSharedValue(homeCenter.y);
  const homeScaleSV = useSharedValue(homeScale);

  useEffect(() => {
    scaleSV.value = scale;
    homeXSV.value = homeCenter.x;
    homeYSV.value = homeCenter.y;
    homeScaleSV.value = homeScale;
  }, [scale, homeCenter.x, homeCenter.y, homeScale, scaleSV, homeXSV, homeYSV, homeScaleSV]);

  // Animated visual state (all in LU except scale/deg/opacity).
  const cxSV = useSharedValue(homeCenter.x);
  const cySV = useSharedValue(homeCenter.y);
  const liftYSV = useSharedValue(0);
  const moldScaleSV = useSharedValue(homeScale);
  const squashXSV = useSharedValue(1);
  const squashYSV = useSharedValue(1);
  /** Monotonically accumulating target angle (multiples of 90) so taps always spin clockwise. */
  const targetRotDegSV = useSharedValue<number>(item.rotation);
  const visualRotDegSV = useSharedValue<number>(item.rotation);
  const opacitySV = useSharedValue(1);
  const pulseSV = useSharedValue(0);
  const zIndexSV = useSharedValue(Z_TRAY);

  // UI-thread state guards.
  const phaseSV = useSharedValue(PHASE_TRAY);
  const isDraggingSV = useSharedValue(false);
  const busySV = useSharedValue(false);
  const dropPendingSV = useSharedValue(false);
  const panEnabledSV = useSharedValue(true);
  const tapEnabledSV = useSharedValue(true);

  // Drag anchor in window points + LU.
  const hasBeginPosSV = useSharedValue(false);
  const dragStartAbsXSV = useSharedValue(0);
  const dragStartAbsYSV = useSharedValue(0);
  const dragStartCenterXSV = useSharedValue(homeCenter.x);
  const dragStartCenterYSV = useSharedValue(homeCenter.y);

  // Keep gesture enable flags aligned if phase changes from outside.
  useEffect(() => {
    if (phase === 'placed') {
      panEnabledSV.value = false;
      tapEnabledSV.value = true;
    } else if (phase === 'revealed') {
      panEnabledSV.value = false;
      tapEnabledSV.value = false;
    }
  }, [phase, panEnabledSV, tapEnabledSV]);

  // Imperative UI-thread animations invoked by GameBoard right after drop evaluation.
  const controller = useMemo<MoldController>(
    () => ({
      snapTo: (slotX: number, slotY: number, drawOrder: number) => {
        scheduleOnUI(
          (tx: number, ty: number, order: number) => {
            'worklet';
            dropPendingSV.value = false;
            busySV.value = false;
            phaseSV.value = PHASE_PLACED;
            panEnabledSV.value = false;
            tapEnabledSV.value = true;
            zIndexSV.value = Z_PLACED_BASE + order;

            cancelAnimation(cxSV);
            cancelAnimation(cySV);
            cancelAnimation(moldScaleSV);
            cancelAnimation(liftYSV);
            cancelAnimation(squashXSV);
            cancelAnimation(squashYSV);

            cxSV.value = withSpring(tx, SNAP_SPRING);
            cySV.value = withSpring(ty, SNAP_SPRING);
            liftYSV.value = withSpring(0, SNAP_SPRING);
            squashXSV.value = withSpring(1, SNAP_SPRING);
            squashYSV.value = withSpring(1, SNAP_SPRING);
            visualRotDegSV.value = withSpring(targetRotDegSV.value, SNAP_SPRING);
            moldScaleSV.value = withSequence(
              withSpring(1.045, PICKUP_POP_SPRING),
              withSpring(1, SNAP_SPRING),
            );

            // Gentle infinite glow/pulse inviting the child to tap and pop the mold.
            pulseSV.value = 0.15;
            pulseSV.value = withRepeat(
              withSequence(
                withTiming(1, { duration: 680, easing: Easing.inOut(Easing.sin) }),
                withTiming(0.15, { duration: 680, easing: Easing.inOut(Easing.sin) }),
              ),
              -1,
              false,
            );
          },
          slotX,
          slotY,
          drawOrder,
        );
      },

      wobbleAt: (slotX: number, slotY: number) => {
        scheduleOnUI(
          (tx: number, ty: number) => {
            'worklet';
            dropPendingSV.value = false;
            busySV.value = true;
            zIndexSV.value = Z_RETURNING;

            const baseRot = targetRotDegSV.value;

            // Move to slot, hold while wobbling, then spring smoothly back to tray.
            cxSV.value = withSequence(
              withTiming(tx, { duration: WOBBLE_MOVE_MS, easing: Easing.out(Easing.quad) }),
              withDelay(WOBBLE_HOLD_MS, withSpring(homeXSV.value, RETURN_SPRING)),
            );
            cySV.value = withSequence(
              withTiming(ty, { duration: WOBBLE_MOVE_MS, easing: Easing.out(Easing.quad) }),
              withDelay(
                WOBBLE_HOLD_MS,
                withSpring(homeYSV.value, RETURN_SPRING, (finished) => {
                  'worklet';
                  if (finished && phaseSV.value === PHASE_TRAY && !isDraggingSV.value) {
                    zIndexSV.value = Z_TRAY;
                  }
                }),
              ),
            );
            moldScaleSV.value = withSequence(
              withTiming(1, { duration: WOBBLE_MOVE_MS }),
              withDelay(WOBBLE_HOLD_MS, withSpring(homeScaleSV.value, RETURN_SPRING)),
            );

            // Comic rotation wobble (+-12 deg) at the unsupported slot.
            visualRotDegSV.value = withSequence(
              withTiming(baseRot, { duration: WOBBLE_MOVE_MS }),
              withTiming(baseRot - 12, { duration: 60, easing: Easing.inOut(Easing.sin) }),
              withTiming(baseRot + 12, { duration: 75, easing: Easing.inOut(Easing.sin) }),
              withTiming(baseRot - 11, { duration: 75, easing: Easing.inOut(Easing.sin) }),
              withTiming(baseRot + 10, { duration: 70, easing: Easing.inOut(Easing.sin) }),
              withTiming(baseRot - 6, { duration: 60, easing: Easing.inOut(Easing.sin) }),
              withSpring(baseRot, RETURN_SPRING),
            );

            // Slight comic squash + downward gravity sag, unlocking interaction once return starts.
            squashXSV.value = withSequence(
              withTiming(1, { duration: WOBBLE_MOVE_MS }),
              withTiming(1.11, { duration: 90, easing: Easing.out(Easing.quad) }),
              withTiming(0.93, { duration: 90, easing: Easing.inOut(Easing.quad) }),
              withTiming(1.08, { duration: 90, easing: Easing.inOut(Easing.quad) }),
              withTiming(0.97, { duration: 70, easing: Easing.inOut(Easing.quad) }),
              withSpring(1, RETURN_SPRING),
            );
            squashYSV.value = withSequence(
              withTiming(1, { duration: WOBBLE_MOVE_MS }),
              withTiming(0.89, { duration: 90, easing: Easing.out(Easing.quad) }),
              withTiming(1.07, { duration: 90, easing: Easing.inOut(Easing.quad) }),
              withTiming(0.92, { duration: 90, easing: Easing.inOut(Easing.quad) }),
              withTiming(1.03, { duration: 70, easing: Easing.inOut(Easing.quad) }),
              withSpring(1, RETURN_SPRING),
            );
            liftYSV.value = withSequence(
              withTiming(0, { duration: WOBBLE_MOVE_MS }),
              withTiming(10, { duration: 110, easing: Easing.out(Easing.quad) }),
              withTiming(4, { duration: 110, easing: Easing.inOut(Easing.quad) }),
              withTiming(12, { duration: 120, easing: Easing.inOut(Easing.quad) }, () => {
                'worklet';
                busySV.value = false;
              }),
              withSpring(0, RETURN_SPRING),
            );
          },
          slotX,
          slotY,
        );
      },

      returnToTray: () => {
        scheduleOnUI(() => {
          'worklet';
          dropPendingSV.value = false;
          if (phaseSV.value !== PHASE_TRAY) return;
          zIndexSV.value = Z_RETURNING;
          cxSV.value = withSpring(homeXSV.value, RETURN_SPRING);
          cySV.value = withSpring(homeYSV.value, RETURN_SPRING, (finished) => {
            'worklet';
            if (finished && phaseSV.value === PHASE_TRAY && !isDraggingSV.value) {
              zIndexSV.value = Z_TRAY;
            }
          });
          moldScaleSV.value = withSpring(homeScaleSV.value, RETURN_SPRING);
          visualRotDegSV.value = withSpring(targetRotDegSV.value, RETURN_SPRING);
          squashXSV.value = withSpring(1, RETURN_SPRING);
          squashYSV.value = withSpring(1, RETURN_SPRING);
          liftYSV.value = withSpring(0, RETURN_SPRING);
        });
      },
    }),
    [
      dropPendingSV,
      busySV,
      phaseSV,
      panEnabledSV,
      tapEnabledSV,
      zIndexSV,
      cxSV,
      cySV,
      moldScaleSV,
      liftYSV,
      squashXSV,
      squashYSV,
      visualRotDegSV,
      targetRotDegSV,
      pulseSV,
      homeXSV,
      homeYSV,
      homeScaleSV,
      isDraggingSV,
    ],
  );

  useEffect(() => {
    registerController(id, controller);
    return () => {
      registerController(id, null);
    };
  }, [id, controller, registerController]);

  // Release any active global drag lock if this mold unmounts mid-gesture.
  useEffect(() => {
    return () => {
      scheduleOnUI(
        (moldId: string) => {
          'worklet';
          if (activeDragIdSV.value === moldId) {
            activeDragIdSV.value = '';
            draggingKindSV.value = '';
          }
        },
        id,
      );
    };
  }, [id, activeDragIdSV, draggingKindSV]);

  const panConfig = useMemo<PanGestureConfig>(
    () => ({
      enabled: panEnabledSV,
      minDistance: 8,
      maxPointers: 1,
      hitSlop: activeHitSlop,
      onBegin: (event: PanGestureEvent) => {
        'worklet';
        dragStartAbsXSV.value = event.absoluteX;
        dragStartAbsYSV.value = event.absoluteY;
        hasBeginPosSV.value = true;
      },
      onActivate: (event: PanGestureActiveEvent) => {
        'worklet';
        if (phaseSV.value !== PHASE_TRAY) return;
        if (busySV.value || dropPendingSV.value) return;
        if (activeDragIdSV.value !== '' && activeDragIdSV.value !== id) return;

        activeDragIdSV.value = id;
        isDraggingSV.value = true;

        cancelAnimation(cxSV);
        cancelAnimation(cySV);
        cancelAnimation(moldScaleSV);
        cancelAnimation(liftYSV);
        cancelAnimation(squashXSV);
        cancelAnimation(squashYSV);
        liftYSV.value = 0;
        squashXSV.value = 1;
        squashYSV.value = 1;

        if (!hasBeginPosSV.value) {
          dragStartAbsXSV.value = event.absoluteX;
          dragStartAbsYSV.value = event.absoluteY;
        }
        dragStartCenterXSV.value = cxSV.value;
        dragStartCenterYSV.value = cySV.value;

        const invScale = scaleSV.value > 0 ? 1 / scaleSV.value : 1;
        const nextX = clamp(
          dragStartCenterXSV.value + (event.absoluteX - dragStartAbsXSV.value) * invScale,
          -40,
          SCENE_W + 40,
        );
        const nextY = clamp(
          dragStartCenterYSV.value + (event.absoluteY - dragStartAbsYSV.value) * invScale,
          -40,
          SCENE_H + 40,
        );
        cxSV.value = nextX;
        cySV.value = nextY;

        draggingKindSV.value = kind;
        dragCenterXSV.value = nextX;
        dragCenterYSV.value = nextY;
        dragRotationSV.value = normalizeRotation(targetRotDegSV.value);

        zIndexSV.value = Z_DRAGGING;
        moldScaleSV.value = withSequence(
          withSpring(1.06, PICKUP_POP_SPRING),
          withSpring(1, PICKUP_SETTLE_SPRING),
        );

        scheduleOnRN(onPickup, id);
      },
      onUpdate: (event: PanGestureActiveEvent) => {
        'worklet';
        if (!isDraggingSV.value) return;
        const invScale = scaleSV.value > 0 ? 1 / scaleSV.value : 1;
        const nextX = clamp(
          dragStartCenterXSV.value + (event.absoluteX - dragStartAbsXSV.value) * invScale,
          -40,
          SCENE_W + 40,
        );
        const nextY = clamp(
          dragStartCenterYSV.value + (event.absoluteY - dragStartAbsYSV.value) * invScale,
          -40,
          SCENE_H + 40,
        );
        cxSV.value = nextX;
        cySV.value = nextY;
        dragCenterXSV.value = nextX;
        dragCenterYSV.value = nextY;
      },
      onFinalize: (event) => {
        'worklet';
        hasBeginPosSV.value = false;
        if (!isDraggingSV.value) return;

        isDraggingSV.value = false;
        if (activeDragIdSV.value === id) {
          activeDragIdSV.value = '';
          draggingKindSV.value = '';
        }

        if (event.canceled) {
          zIndexSV.value = Z_RETURNING;
          cxSV.value = withSpring(homeXSV.value, RETURN_SPRING);
          cySV.value = withSpring(homeYSV.value, RETURN_SPRING, (finished) => {
            'worklet';
            if (finished && phaseSV.value === PHASE_TRAY && !isDraggingSV.value) {
              zIndexSV.value = Z_TRAY;
            }
          });
          moldScaleSV.value = withSpring(homeScaleSV.value, RETURN_SPRING);
          scheduleOnRN(onDragCancel, id);
          return;
        }

        dropPendingSV.value = true;
        const dropRotation = normalizeRotation(targetRotDegSV.value);
        scheduleOnRN(onDropAttempt, id, cxSV.value, cySV.value, dropRotation);
      },
    }),
    [
      id,
      kind,
      activeHitSlop,
      panEnabledSV,
      phaseSV,
      busySV,
      dropPendingSV,
      activeDragIdSV,
      isDraggingSV,
      cxSV,
      cySV,
      moldScaleSV,
      liftYSV,
      squashXSV,
      squashYSV,
      hasBeginPosSV,
      dragStartAbsXSV,
      dragStartAbsYSV,
      dragStartCenterXSV,
      dragStartCenterYSV,
      scaleSV,
      draggingKindSV,
      dragCenterXSV,
      dragCenterYSV,
      dragRotationSV,
      targetRotDegSV,
      zIndexSV,
      homeXSV,
      homeYSV,
      homeScaleSV,
      onPickup,
      onDragCancel,
      onDropAttempt,
    ],
  );

  const tapConfig = useMemo<TapGestureConfig>(
    () => ({
      enabled: tapEnabledSV,
      numberOfTaps: 1,
      maxDuration: 450,
      maxDistance: 16,
      hitSlop: activeHitSlop,
      onDeactivate: (event) => {
        'worklet';
        if (event.canceled) return;
        if (activeDragIdSV.value !== '') return;
        if (busySV.value || dropPendingSV.value) return;

        if (phaseSV.value === PHASE_TRAY) {
          targetRotDegSV.value += 90;
          const nextLogical = normalizeRotation(targetRotDegSV.value);
          visualRotDegSV.value = withSpring(targetRotDegSV.value, ROTATE_SPRING);
          squashXSV.value = withSequence(
            withTiming(1.07, { duration: 65, easing: Easing.out(Easing.quad) }),
            withSpring(1, ROTATE_SPRING),
          );
          squashYSV.value = withSequence(
            withTiming(1.07, { duration: 65, easing: Easing.out(Easing.quad) }),
            withSpring(1, ROTATE_SPRING),
          );
          scheduleOnRN(onRotate, id, nextLogical);
          return;
        }

        if (phaseSV.value === PHASE_PLACED) {
          phaseSV.value = PHASE_REVEALED;
          tapEnabledSV.value = false;
          panEnabledSV.value = false;

          cancelAnimation(pulseSV);
          pulseSV.value = 0;
          zIndexSV.value = Z_POPPING;

          liftYSV.value = withTiming(-115, {
            duration: POP_LIFT_MS,
            easing: Easing.out(Easing.cubic),
          });
          moldScaleSV.value = withTiming(1.16, {
            duration: POP_LIFT_MS,
            easing: Easing.out(Easing.cubic),
          });
          opacitySV.value = withTiming(
            0,
            { duration: POP_LIFT_MS - 10, easing: Easing.in(Easing.quad) },
            () => {
              'worklet';
              scheduleOnRN(onPopAnimationDone, id);
            },
          );

          scheduleOnRN(onPop, id);
        }
      },
    }),
    [
      id,
      activeHitSlop,
      tapEnabledSV,
      panEnabledSV,
      activeDragIdSV,
      busySV,
      dropPendingSV,
      phaseSV,
      targetRotDegSV,
      visualRotDegSV,
      squashXSV,
      squashYSV,
      pulseSV,
      zIndexSV,
      liftYSV,
      moldScaleSV,
      opacitySV,
      onRotate,
      onPop,
      onPopAnimationDone,
    ],
  );

  const panGesture = usePanGesture(panConfig);
  const tapGesture = useTapGesture(tapConfig);
  const composedGesture = useExclusiveGestures(panGesture, tapGesture);

  const animatedStyle = useAnimatedStyle(() => {
    const breathe = phaseSV.value === PHASE_PLACED ? 1 + pulseSV.value * 0.032 : 1;
    const s = moldScaleSV.value * breathe;
    return {
      zIndex: zIndexSV.value,
      opacity: opacitySV.value,
      transform: [
        { translateX: cxSV.value * scaleSV.value },
        { translateY: (cySV.value + liftYSV.value) * scaleSV.value },
        { scaleX: s * squashXSV.value },
        { scaleY: s * squashYSV.value },
        { rotate: `${visualRotDegSV.value}deg` },
      ],
    };
  });

  const canvasGroupTransform = useMemo<Transforms3d>(
    () => [{ translateX: bleedPx }, { translateY: bleedPx }, { scale }],
    [bleedPx, scale],
  );

  const boxStyle = useMemo(
    () => ({
      left: -boxW / 2,
      top: -boxH / 2,
      width: boxW,
      height: boxH,
    }),
    [boxW, boxH],
  );

  return (
    <GestureDetector gesture={composedGesture}>
      <Animated.View
        style={[styles.moldBase, boxStyle, animatedStyle]}
        hitSlop={activeHitSlop}
        pointerEvents={phase === 'revealed' ? 'none' : 'auto'}
      >
        <Canvas style={styles.canvas} pointerEvents="none">
          <Group transform={canvasGroupTransform}>
            <MoldShape kind={kind} color={color} pulse={pulseSV} />
          </Group>
        </Canvas>
      </Animated.View>
    </GestureDetector>
  );
});

const styles = StyleSheet.create({
  moldBase: {
    position: 'absolute',
  },
  canvas: {
    flex: 1,
  },
});

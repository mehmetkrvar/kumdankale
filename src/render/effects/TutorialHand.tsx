import React, { memo, useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import {
  Canvas,
  Circle,
  Group,
  LinearGradient,
  Path,
  RoundedRect,
  Shadow,
  Skia,
  vec,
  type SkPath,
} from '@shopify/react-native-skia';
import {
  cancelAnimation,
  Easing,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SCENE_H, SCENE_W } from '../../core/board';
import type { TutorialHandProps } from '../../core/contracts';
import { MOLD_HEX, PALETTE } from '../../core/theme';

interface HandPaths {
  body: SkPath;
  creases: SkPath;
  nail: SkPath;
}

let cachedHandPaths: HandPaths | null = null;

/**
 * Builds the procedural friendly cartoon pointing hand anchored with the index fingertip
 * touching local (0, 0). Cached once at module level.
 */
function getHandPaths(): HandPaths {
  if (cachedHandPaths) {
    return cachedHandPaths;
  }

  // Main plump cartoon hand silhouette (fingertip touches (0, 0))
  const body = Skia.PathBuilder.Make();
  body.moveTo(-12, 54);
  body.lineTo(-12, 12);
  body.arcToOval(Skia.XYWHRect(-12, 0, 24, 24), 180, 180, false);
  body.lineTo(12, 44);
  // Curled middle, ring, and pinky fingers
  body.cubicTo(12, 33, 30, 33, 30, 46);
  body.cubicTo(30, 39, 46, 39, 46, 53);
  body.cubicTo(46, 47, 61, 49, 60, 64);
  // Plump palm sweeping to wrist
  body.cubicTo(60, 88, 52, 108, 36, 112);
  body.lineTo(-4, 112);
  // Left palm sweeping out into chubby thumb
  body.cubicTo(-16, 108, -22, 92, -32, 76);
  body.cubicTo(-42, 62, -26, 47, -12, 60);
  body.close();

  // Gentle knuckle & palm crease lines
  const creases = Skia.PathBuilder.Make();
  creases.moveTo(12, 44);
  creases.lineTo(12, 62);
  creases.moveTo(30, 46);
  creases.lineTo(30, 64);
  creases.moveTo(46, 53);
  creases.lineTo(46, 68);
  creases.moveTo(-12, 60);
  creases.quadTo(-4, 72, -10, 86);

  // Cute rounded glossy fingernail near the fingertip
  const nail = Skia.PathBuilder.Make();
  nail.addRRect(Skia.RRectXY(Skia.XYWHRect(-6.5, 5.5, 13, 12), 5.5, 5.5));

  cachedHandPaths = {
    body: body.detach(),
    creases: creases.detach(),
    nail: nail.detach(),
  };
  return cachedHandPaths;
}

const DRAG_ACTIVE_MS = 3600;
const TAP_ACTIVE_MS = 1800;
const LOOP_GAP_MS = 260;

function easeInOutCubic(t: number): number {
  'worklet';
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  'worklet';
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return 1 - (1 - c) * (1 - c) * (1 - c);
}

const TutorialHandScene = memo(function TutorialHandScene({
  scale,
  fromX,
  fromY,
  toX,
  toY,
}: {
  scale: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
}) {
  const paths = useMemo(() => getHandPaths(), []);
  const handGradStart = useMemo(() => vec(-20, 0), []);
  const handGradEnd = useMemo(() => vec(50, 115), []);

  const isTapOnly = Math.hypot(toX - fromX, toY - fromY) < 1;
  const activeMs = isTapOnly ? TAP_ACTIVE_MS : DRAG_ACTIVE_MS;

  const fx = useSharedValue(fromX);
  const fy = useSharedValue(fromY);
  const tx = useSharedValue(toX);
  const ty = useSharedValue(toY);
  const tapOnlySV = useSharedValue(isTapOnly ? 1 : 0);
  const timeMs = useSharedValue(0);

  useEffect(() => {
    fx.value = fromX;
    fy.value = fromY;
    tx.value = toX;
    ty.value = toY;
    tapOnlySV.value = isTapOnly ? 1 : 0;

    cancelAnimation(timeMs);
    timeMs.value = 0;
    timeMs.value = withRepeat(
      withSequence(
        withTiming(activeMs, { duration: activeMs, easing: Easing.linear }),
        withDelay(LOOP_GAP_MS, withTiming(0, { duration: 0 })),
      ),
      -1,
      false,
    );

    return () => {
      cancelAnimation(timeMs);
    };
  }, [activeMs, fromX, fromY, fx, fy, isTapOnly, tapOnlySV, timeMs, toX, toY, tx, ty]);

  const handTransform = useDerivedValue(() => {
    const t = timeMs.value;
    const tapOnly = tapOnlySV.value > 0.5;
    let x = tx.value;
    let y = ty.value;
    let sc = 1;
    let tilt = -0.24;

    if (tapOnly) {
      // Tap-only loop at `to`: appear -> tap 1 -> tap 2 -> fade
      if (t < 220) {
        sc = 1.06 - 0.06 * easeOutCubic(t / 220);
      } else if (t < 350) {
        sc = 1 - 0.2 * easeInOutCubic((t - 220) / 130);
      } else if (t < 520) {
        sc = 0.8 + 0.2 * easeOutCubic((t - 350) / 170);
      } else if (t < 640) {
        sc = 1;
      } else if (t < 770) {
        sc = 1 - 0.2 * easeInOutCubic((t - 640) / 130);
      } else if (t < 940) {
        sc = 0.8 + 0.2 * easeOutCubic((t - 770) / 170);
      }
    } else {
      // Drag + double-tap loop: appear -> press -> drag (1.2s) -> release -> pause -> tap x2 -> fade
      if (t < 280) {
        x = fx.value;
        y = fy.value;
        sc = 1.08 - 0.08 * easeOutCubic(t / 280);
      } else if (t < 480) {
        x = fx.value;
        y = fy.value;
        sc = 1 - 0.16 * easeInOutCubic((t - 280) / 200);
      } else if (t < 1680) {
        const p = easeInOutCubic((t - 480) / 1200);
        x = fx.value + (tx.value - fx.value) * p;
        y = fy.value + (ty.value - fy.value) * p;
        sc = 0.84;
        // Slight playful forward lean mid-drag
        tilt = -0.24 - Math.sin(p * Math.PI) * 0.06;
      } else if (t < 1880) {
        x = tx.value;
        y = ty.value;
        sc = 0.84 + 0.16 * easeOutCubic((t - 1680) / 200);
      } else if (t < 2160) {
        x = tx.value;
        y = ty.value;
        sc = 1;
      } else if (t < 2290) {
        sc = 1 - 0.2 * easeInOutCubic((t - 2160) / 130);
      } else if (t < 2460) {
        sc = 0.8 + 0.2 * easeOutCubic((t - 2290) / 170);
      } else if (t < 2580) {
        sc = 1;
      } else if (t < 2710) {
        sc = 1 - 0.2 * easeInOutCubic((t - 2580) / 130);
      } else if (t < 2880) {
        sc = 0.8 + 0.2 * easeOutCubic((t - 2710) / 170);
      }
    }

    return [
      { translateX: x },
      { translateY: y },
      { scale: sc },
      { rotate: tilt },
    ];
  });

  const handOpacity = useDerivedValue(() => {
    const t = timeMs.value;
    if (tapOnlySV.value > 0.5) {
      if (t < 220) return t / 220;
      if (t < 1400) return 1;
      if (t < 1800) return Math.max(0, 1 - (t - 1400) / 400);
      return 0;
    }
    if (t < 280) return t / 280;
    if (t < 3260) return 1;
    if (t < 3600) return Math.max(0, 1 - (t - 3260) / 340);
    return 0;
  });

  // Expanding ripple ring for tap 1 at `to`
  const ripple1R = useDerivedValue(() => {
    const start = tapOnlySV.value > 0.5 ? 310 : 2250;
    const dur = 560;
    const p = (timeMs.value - start) / dur;
    if (p <= 0 || p >= 1) return 0;
    return 12 + easeOutCubic(p) * 72;
  });

  const ripple1Opacity = useDerivedValue(() => {
    const start = tapOnlySV.value > 0.5 ? 310 : 2250;
    const dur = 560;
    const p = (timeMs.value - start) / dur;
    if (p <= 0 || p >= 1) return 0;
    return (1 - p) * 0.9;
  });

  // Expanding ripple ring for tap 2 at `to`
  const ripple2R = useDerivedValue(() => {
    const start = tapOnlySV.value > 0.5 ? 730 : 2670;
    const dur = 560;
    const p = (timeMs.value - start) / dur;
    if (p <= 0 || p >= 1) return 0;
    return 12 + easeOutCubic(p) * 72;
  });

  const ripple2Opacity = useDerivedValue(() => {
    const start = tapOnlySV.value > 0.5 ? 730 : 2670;
    const dur = 560;
    const p = (timeMs.value - start) / dur;
    if (p <= 0 || p >= 1) return 0;
    return (1 - p) * 0.9;
  });

  // Subtle grab highlight ring at `from` while pressing before drag
  const grabRingR = useDerivedValue(() => {
    if (tapOnlySV.value > 0.5) return 0;
    const p = (timeMs.value - 360) / 420;
    if (p <= 0 || p >= 1) return 0;
    return 10 + easeOutCubic(p) * 48;
  });

  const grabRingOpacity = useDerivedValue(() => {
    if (tapOnlySV.value > 0.5) return 0;
    const p = (timeMs.value - 360) / 420;
    if (p <= 0 || p >= 1) return 0;
    return (1 - p) * 0.65;
  });

  return (
    <Canvas
      pointerEvents="none"
      style={[styles.canvas, { width: SCENE_W * scale, height: SCENE_H * scale }]}
    >
      <Group transform={[{ scale }]}>
        {/* Initial grab indicator ring at `from` */}
        <Circle
          cx={fx}
          cy={fy}
          r={grabRingR}
          style="stroke"
          strokeWidth={5}
          color={PALETTE.white}
          opacity={grabRingOpacity}
        />

        {/* Double-tap expanding ripple rings at `to` */}
        <Circle
          cx={tx}
          cy={ty}
          r={ripple1R}
          style="stroke"
          strokeWidth={6}
          color={PALETTE.star}
          opacity={ripple1Opacity}
        />
        <Circle
          cx={tx}
          cy={ty}
          r={ripple1R}
          style="stroke"
          strokeWidth={2.5}
          color={PALETTE.white}
          opacity={ripple1Opacity}
        />

        <Circle
          cx={tx}
          cy={ty}
          r={ripple2R}
          style="stroke"
          strokeWidth={6}
          color={PALETTE.star}
          opacity={ripple2Opacity}
        />
        <Circle
          cx={tx}
          cy={ty}
          r={ripple2R}
          style="stroke"
          strokeWidth={2.5}
          color={PALETTE.white}
          opacity={ripple2Opacity}
        />

        {/* Procedural cartoon pointing hand */}
        <Group transform={handTransform} opacity={handOpacity}>
          {/* Soft floating drop shadow */}
          <Path path={paths.body} color="rgba(68, 38, 12, 0.30)">
            <Shadow dx={6} dy={11} blur={8} color="rgba(68, 38, 12, 0.32)" shadowOnly />
          </Path>

          {/* Bold cartoon sticker outline behind hand */}
          <Path
            path={paths.body}
            style="stroke"
            strokeWidth={11}
            strokeJoin="round"
            strokeCap="round"
            color={PALETTE.ink}
          />

          {/* Warm creamy cartoon glove/hand fill */}
          <Path path={paths.body}>
            <LinearGradient
              start={handGradStart}
              end={handGradEnd}
              colors={['#FFFFFF', '#FFF4E4', '#F3D9BC']}
              positions={[0, 0.55, 1]}
            />
          </Path>

          {/* Subtle glossy fingernail oval near fingertip */}
          <Path path={paths.nail} color="rgba(255, 255, 255, 0.85)" />
          <Path
            path={paths.nail}
            style="stroke"
            strokeWidth={1.6}
            color="rgba(160, 118, 78, 0.36)"
          />

          {/* Friendly knuckle & palm crease lines */}
          <Path
            path={paths.creases}
            style="stroke"
            strokeWidth={3.2}
            strokeCap="round"
            color={PALETTE.ink}
            opacity={0.55}
          />

          {/* Cheerful toy-blue wrist cuff */}
          <RoundedRect
            x={-8}
            y={107}
            width={50}
            height={19}
            r={8}
            style="stroke"
            strokeWidth={10}
            color={PALETTE.ink}
          />
          <RoundedRect
            x={-8}
            y={107}
            width={50}
            height={19}
            r={8}
            color={MOLD_HEX.blue.base}
          />
          <RoundedRect
            x={-2}
            y={111}
            width={22}
            height={5}
            r={2.5}
            color={MOLD_HEX.blue.light}
            opacity={0.8}
          />
        </Group>
      </Group>
    </Canvas>
  );
});

/**
 * Animated procedural cartoon pointing hand for Level 1 onboarding.
 * Loops drag -> release -> pause -> double-tap with ripple rings on the UI thread,
 * or plays a double-tap loop if `from` equals `to`.
 */
export const TutorialHand = memo(function TutorialHand({
  scale,
  visible,
  from,
  to,
}: TutorialHandProps) {
  if (!visible) {
    return null;
  }

  return (
    <TutorialHandScene
      scale={scale}
      fromX={from.x}
      fromY={from.y}
      toX={to.x}
      toY={to.y}
    />
  );
});

const styles = StyleSheet.create({
  canvas: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
});

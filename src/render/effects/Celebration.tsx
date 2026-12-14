import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import {
  Canvas,
  Group,
  Path,
  useClock,
  usePathValue,
} from '@shopify/react-native-skia';
import {
  cancelAnimation,
  Easing,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SCENE_H, SCENE_W } from '../../core/board';
import type { CelebrationProps } from '../../core/contracts';
import { MOLD_HEX, PALETTE } from '../../core/theme';
import {
  addConfettiRectToBuilder,
  addStarToBuilder,
  createPrng,
} from '../utils/prng';

const CONFETTI_COLORS = [
  MOLD_HEX.red.base,
  MOLD_HEX.blue.base,
  MOLD_HEX.yellow.base,
  MOLD_HEX.green.base,
  MOLD_HEX.orange.base,
  MOLD_HEX.purple.base,
  MOLD_HEX.pink.base,
] as const;

interface RainConfetti {
  x0: number;
  y0: number;
  speedY: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  halfW: number;
  halfH: number;
  rot0: number;
  rotSpeed: number;
  flipFreq: number;
  bucket: number;
}

interface ShowerStar {
  x0: number;
  y0: number;
  speedY: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  outerR: number;
  rot0: number;
  rotSpeed: number;
  twinkleFreq: number;
}

interface FireworkSpark {
  cx: number;
  cy: number;
  delaySec: number;
  periodSec: number;
  angle: number;
  dist: number;
  outerR: number;
  rotSpeed: number;
  bucket: number;
}

const FIREWORK_ORIGINS: ReadonlyArray<{ x: number; y: number; delay: number }> = [
  { x: 210, y: 410, delay: 0.05 },
  { x: 790, y: 380, delay: 0.45 },
  { x: 500, y: 290, delay: 0.85 },
  { x: 265, y: 690, delay: 1.25 },
  { x: 745, y: 650, delay: 1.65 },
];

function useSparkBucketPath(
  sparks: readonly FireworkSpark[],
  bucketIdx: number,
  clock: SharedValue<number>,
) {
  const subset = useMemo(
    () => sparks.filter((s) => s.bucket === bucketIdx),
    [sparks, bucketIdx],
  );
  return usePathValue((b) => {
    'worklet';
    const t = clock.value * 0.001;
    for (let i = 0; i < subset.length; i++) {
      const s = subset[i];
      const elapsed = t - s.delaySec;
      if (elapsed < 0) continue;
      const cycleT = elapsed % s.periodSec;
      const activeDur = 1.45;
      if (cycleT >= activeDur) continue;
      const p = cycleT / activeDur;
      const easeOut = 1 - (1 - p) * (1 - p) * (1 - p);
      const x = s.cx + Math.cos(s.angle) * s.dist * easeOut;
      const y = s.cy + Math.sin(s.angle) * s.dist * easeOut + 75 * p * p;
      const fadeScale = p < 0.16 ? p / 0.16 : 1 - (p - 0.16) / 0.84;
      const twinkle = 0.72 + 0.32 * Math.sin(p * 18 + i);
      const r = s.outerR * fadeScale * twinkle;
      if (r > 1.2) {
        addStarToBuilder(b, x, y, r, r * 0.44, s.rotSpeed * cycleT);
      }
    }
  });
}

const CelebrationFireworks = memo(function CelebrationFireworks({
  clock,
}: {
  clock: SharedValue<number>;
}) {
  const sparks = useMemo(() => {
    const rand = createPrng(9910);
    const list: FireworkSpark[] = [];
    const perOrigin = 14;
    const periodSec = 2.15;

    for (let o = 0; o < FIREWORK_ORIGINS.length; o++) {
      const origin = FIREWORK_ORIGINS[o];
      for (let i = 0; i < perOrigin; i++) {
        const angle = (i / perOrigin) * Math.PI * 2 + (rand() - 0.5) * 0.22;
        list.push({
          cx: origin.x,
          cy: origin.y,
          delaySec: origin.delay,
          periodSec,
          angle,
          dist: 95 + rand() * 115,
          outerR: 11 + rand() * 11,
          rotSpeed: (rand() - 0.5) * 6,
          bucket: (o + i) % 3,
        });
      }
    }
    return list;
  }, []);

  const f0 = useSparkBucketPath(sparks, 0, clock);
  const f1 = useSparkBucketPath(sparks, 1, clock);
  const f2 = useSparkBucketPath(sparks, 2, clock);

  // Subtle expanding shimmer rings at each firework origin
  const ringsPath = usePathValue((b) => {
    'worklet';
    const t = clock.value * 0.001;
    const periodSec = 2.15;
    for (let o = 0; o < FIREWORK_ORIGINS.length; o++) {
      const origin = FIREWORK_ORIGINS[o];
      const elapsed = t - origin.delay;
      if (elapsed < 0) continue;
      const cycleT = elapsed % periodSec;
      if (cycleT >= 0.55) continue;
      const p = cycleT / 0.55;
      const r = 14 + (1 - (1 - p) * (1 - p)) * 105;
      b.addCircle(origin.x, origin.y, r);
    }
  });

  return (
    <Group>
      <Path
        path={ringsPath}
        style="stroke"
        strokeWidth={4}
        color="rgba(255, 245, 190, 0.48)"
      />
      <Path path={f0} color={PALETTE.star} />
      <Path path={f1} color={MOLD_HEX.pink.light} />
      <Path path={f2} color={MOLD_HEX.blue.light} />
    </Group>
  );
});

const WRAP_SPAN = SCENE_H + 220;

function useRainBucketPath(
  confetti: readonly RainConfetti[],
  bucketIdx: number,
  clock: SharedValue<number>,
) {
  const subset = useMemo(
    () => confetti.filter((c) => c.bucket === bucketIdx),
    [confetti, bucketIdx],
  );
  return usePathValue((b) => {
    'worklet';
    const t = clock.value * 0.001;
    for (let i = 0; i < subset.length; i++) {
      const c = subset[i];
      const rawY = c.y0 + c.speedY * t;
      // Wait until the piece enters from above, then wrap cleanly for continuous rain
      const y = rawY < -80 ? rawY : ((rawY + 80) % WRAP_SPAN) - 80;
      if (y < -40 || y > SCENE_H + 40) continue;
      const x = c.x0 + Math.sin(t * c.swayFreq + c.phase) * c.swayAmp;
      const flip = 0.24 + 0.76 * Math.abs(Math.cos(t * c.flipFreq + c.phase));
      addConfettiRectToBuilder(
        b,
        x,
        y,
        c.halfW,
        c.halfH,
        c.rot0 + c.rotSpeed * t,
        flip,
      );
    }
  });
}

const CelebrationScene = memo(function CelebrationScene({
  scale,
  big,
  overlayOpacity,
}: {
  scale: number;
  big: boolean;
  overlayOpacity: SharedValue<number>;
}) {
  const clock = useClock();

  const confetti = useMemo(() => {
    const rand = createPrng(big ? 7710 : 3301);
    const count = big ? 140 : 56;
    const list: RainConfetti[] = [];
    for (let i = 0; i < count; i++) {
      list.push({
        x0: 20 + rand() * (SCENE_W - 40),
        y0: -rand() * (SCENE_H + 180),
        speedY: big ? 260 + rand() * 250 : 220 + rand() * 200,
        swayAmp: 18 + rand() * 40,
        swayFreq: 1.5 + rand() * 2.5,
        phase: rand() * Math.PI * 2,
        halfW: big ? 8 + rand() * 7 : 7.5 + rand() * 5.5,
        halfH: big ? 4.5 + rand() * 4 : 4.2 + rand() * 3.5,
        rot0: rand() * Math.PI * 2,
        rotSpeed: (rand() - 0.5) * 6.5,
        flipFreq: 3.5 + rand() * 5.5,
        bucket: i % CONFETTI_COLORS.length,
      });
    }
    return list;
  }, [big]);

  const stars = useMemo(() => {
    const rand = createPrng(big ? 8810 : 4402);
    const count = big ? 44 : 18;
    const list: ShowerStar[] = [];
    for (let i = 0; i < count; i++) {
      list.push({
        x0: 35 + rand() * (SCENE_W - 70),
        y0: -rand() * (SCENE_H + 160),
        speedY: big ? 190 + rand() * 190 : 165 + rand() * 155,
        swayAmp: 14 + rand() * 28,
        swayFreq: 1.2 + rand() * 2.0,
        phase: rand() * Math.PI * 2,
        outerR: big ? 13 + rand() * 13 : 12 + rand() * 10,
        rot0: rand() * Math.PI * 2,
        rotSpeed: (rand() - 0.5) * 3.2,
        twinkleFreq: 4 + rand() * 5,
      });
    }
    return list;
  }, [big]);

  const c0 = useRainBucketPath(confetti, 0, clock);
  const c1 = useRainBucketPath(confetti, 1, clock);
  const c2 = useRainBucketPath(confetti, 2, clock);
  const c3 = useRainBucketPath(confetti, 3, clock);
  const c4 = useRainBucketPath(confetti, 4, clock);
  const c5 = useRainBucketPath(confetti, 5, clock);
  const c6 = useRainBucketPath(confetti, 6, clock);

  const starShowerOuter = usePathValue((b) => {
    'worklet';
    const t = clock.value * 0.001;
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const rawY = s.y0 + s.speedY * t;
      const y = rawY < -80 ? rawY : ((rawY + 80) % WRAP_SPAN) - 80;
      if (y < -40 || y > SCENE_H + 40) continue;
      const x = s.x0 + Math.sin(t * s.swayFreq + s.phase) * s.swayAmp;
      const twinkle = 0.76 + 0.28 * Math.sin(t * s.twinkleFreq + s.phase);
      const r = s.outerR * twinkle;
      addStarToBuilder(b, x, y, r, r * 0.45, s.rot0 + s.rotSpeed * t);
    }
  });

  const starShowerCore = usePathValue((b) => {
    'worklet';
    const t = clock.value * 0.001;
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const rawY = s.y0 + s.speedY * t;
      const y = rawY < -80 ? rawY : ((rawY + 80) % WRAP_SPAN) - 80;
      if (y < -40 || y > SCENE_H + 40) continue;
      const x = s.x0 + Math.sin(t * s.swayFreq + s.phase) * s.swayAmp;
      const twinkle = 0.76 + 0.28 * Math.sin(t * s.twinkleFreq + s.phase);
      const r = s.outerR * 0.45 * twinkle;
      addStarToBuilder(b, x, y, r, r * 0.45, s.rot0 + s.rotSpeed * t);
    }
  });

  return (
    <Canvas
      pointerEvents="none"
      style={[styles.canvas, { width: SCENE_W * scale, height: SCENE_H * scale }]}
    >
      <Group transform={[{ scale }]} opacity={overlayOpacity}>
        {/* Confetti rain across all 7 bright toy colors */}
        <Path path={c0} color={CONFETTI_COLORS[0]} />
        <Path path={c1} color={CONFETTI_COLORS[1]} />
        <Path path={c2} color={CONFETTI_COLORS[2]} />
        <Path path={c3} color={CONFETTI_COLORS[3]} />
        <Path path={c4} color={CONFETTI_COLORS[4]} />
        <Path path={c5} color={CONFETTI_COLORS[5]} />
        <Path path={c6} color={CONFETTI_COLORS[6]} />

        {/* Golden twinkling star shower */}
        <Path
          path={starShowerOuter}
          style="stroke"
          strokeWidth={3.5}
          strokeJoin="round"
          color={PALETTE.ink}
          opacity={0.35}
        />
        <Path path={starShowerOuter} color={PALETTE.star} />
        <Path path={starShowerCore} color="#FFFBE0" />

        {/* Finale-only extra firework-like star bursts */}
        {big ? <CelebrationFireworks clock={clock} /> : null}
      </Group>
    </Canvas>
  );
});

/**
 * Full-scene celebration overlay with confetti rain, golden star shower, and
 * finale firework bursts (`big = true`). Smoothly fades out and unmounts when hidden.
 */
export const Celebration = memo(function Celebration({
  scale,
  visible,
  big = false,
}: CelebrationProps) {
  const [mounted, setMounted] = useState(visible);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const overlayOpacity = useSharedValue(visible ? 1 : 0);

  const handleFadeOutDone = useCallback(() => {
    if (!visibleRef.current) {
      setMounted(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      cancelAnimation(overlayOpacity);
      overlayOpacity.value = withTiming(1, {
        duration: 240,
        easing: Easing.out(Easing.quad),
      });
    } else if (mounted) {
      cancelAnimation(overlayOpacity);
      overlayOpacity.value = withTiming(
        0,
        { duration: 380, easing: Easing.in(Easing.quad) },
        (finished) => {
          'worklet';
          if (finished) {
            scheduleOnRN(handleFadeOutDone);
          }
        },
      );
    }
  }, [visible, mounted, overlayOpacity, handleFadeOutDone]);

  useEffect(() => {
    return () => {
      cancelAnimation(overlayOpacity);
    };
  }, [overlayOpacity]);

  if (!mounted) {
    return null;
  }

  return (
    <CelebrationScene
      key={big ? 'big' : 'normal'}
      scale={scale}
      big={big}
      overlayOpacity={overlayOpacity}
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

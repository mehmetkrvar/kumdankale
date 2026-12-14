import React, { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { StyleSheet } from 'react-native';
import {
  BlurMask,
  Canvas,
  Group,
  Path,
  usePathValue,
} from '@shopify/react-native-skia';
import {
  cancelAnimation,
  Easing,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SCENE_H, SCENE_W } from '../../core/board';
import type { Burst, BurstKind, ParticleLayerProps } from '../../core/contracts';
import { MOLD_HEX, PALETTE } from '../../core/theme';
import {
  addConfettiRectToBuilder,
  addStarToBuilder,
  createPrng,
  hashString,
} from '../utils/prng';

const BURST_DURATION_MS: Record<BurstKind, number> = {
  sand: 720,
  dust: 620,
  confetti: 1800,
  stars: 1000,
};

/* ───────────────────────── Sand Burst (~24 grains, 720ms) ───────────────────────── */

interface SandGrain {
  vx: number;
  vy: number;
  gravity: number;
  r: number;
  life: number;
  bucket: number;
}

function useSandBucketPath(
  grains: readonly SandGrain[],
  bucketIdx: number,
  bx: number,
  by: number,
  progress: SharedValue<number>,
) {
  const subset = useMemo(
    () => grains.filter((g) => g.bucket === bucketIdx),
    [grains, bucketIdx],
  );
  return usePathValue((b) => {
    'worklet';
    const p = progress.value;
    const t = p * 0.72;
    for (let i = 0; i < subset.length; i++) {
      const g = subset[i];
      const lp = p / g.life;
      if (lp >= 1) {
        continue;
      }
      const x = bx + g.vx * t;
      const y = by + g.vy * t + 0.5 * g.gravity * t * t;
      const r = g.r * (1 - lp * 0.55);
      if (r > 0.4) {
        b.addCircle(x, y, r);
      }
    }
  });
}

const SandBurst = memo(function SandBurst({
  burst,
  progress,
}: {
  burst: Burst;
  progress: SharedValue<number>;
}) {
  const { grains, colors } = useMemo(() => {
    const rand = createPrng(hashString(burst.id) ^ 0x51a7);
    const list: SandGrain[] = [];
    const count = 24;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.35;
      const speed = 130 + rand() * 230;
      list.push({
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (95 + rand() * 145),
        gravity: 580 + rand() * 260,
        r: 4.5 + rand() * 5.8,
        life: 0.72 + rand() * 0.28,
        bucket: i % 4,
      });
    }
    const palette = [
      PALETTE.sandLight,
      PALETTE.wetSand,
      PALETTE.sandDark,
      burst.color ?? PALETTE.sand,
    ];
    return { grains: list, colors: palette };
  }, [burst.id, burst.color]);

  const bx = burst.x;
  const by = burst.y;

  const p0 = useSandBucketPath(grains, 0, bx, by, progress);
  const p1 = useSandBucketPath(grains, 1, bx, by, progress);
  const p2 = useSandBucketPath(grains, 2, bx, by, progress);
  const p3 = useSandBucketPath(grains, 3, bx, by, progress);

  const groupOpacity = useDerivedValue(() => {
    const p = progress.value;
    if (p < 0.55) return 1;
    return Math.max(0, 1 - (p - 0.55) / 0.45);
  });

  const ringPath = usePathValue((b) => {
    'worklet';
    const p = progress.value;
    if (p >= 0.45) return;
    const t = p / 0.45;
    const r = 18 + (1 - (1 - t) * (1 - t)) * 62;
    b.addCircle(bx, by, r);
  });

  const ringOpacity = useDerivedValue(() => {
    const p = progress.value;
    if (p >= 0.45) return 0;
    return (1 - p / 0.45) * 0.5;
  });

  return (
    <Group>
      <Path
        path={ringPath}
        style="stroke"
        strokeWidth={6}
        color={PALETTE.sandLight}
        opacity={ringOpacity}
      />
      <Group opacity={groupOpacity}>
        <Path path={p0} color={colors[0]} />
        <Path path={p1} color={colors[1]} />
        <Path path={p2} color={colors[2]} />
        <Path path={p3} color={colors[3]} />
      </Group>
    </Group>
  );
});

/* ───────────────────────── Dust Burst (soft clouds, 620ms) ───────────────────────── */

interface DustPuff {
  dx: number;
  dy: number;
  startR: number;
  endR: number;
  life: number;
  bucket: number;
}

function useDustBucketPath(
  puffs: readonly DustPuff[],
  bucketIdx: number,
  bx: number,
  by: number,
  progress: SharedValue<number>,
) {
  const subset = useMemo(
    () => puffs.filter((p) => p.bucket === bucketIdx),
    [puffs, bucketIdx],
  );
  return usePathValue((b) => {
    'worklet';
    const p = progress.value;
    for (let i = 0; i < subset.length; i++) {
      const pf = subset[i];
      const lp = Math.min(1, p / pf.life);
      const ease = 1 - (1 - lp) * (1 - lp);
      const x = bx + pf.dx * ease;
      const y = by + pf.dy * ease;
      const r = pf.startR + (pf.endR - pf.startR) * ease;
      b.addCircle(x, y, r);
    }
  });
}

const DustBurst = memo(function DustBurst({
  burst,
  progress,
}: {
  burst: Burst;
  progress: SharedValue<number>;
}) {
  const { puffs, colors } = useMemo(() => {
    const rand = createPrng(hashString(burst.id) ^ 0xd057);
    const list: DustPuff[] = [];
    const count = 12;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.4;
      const dist = 42 + rand() * 68;
      const startR = 14 + rand() * 12;
      list.push({
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist * 0.72 - (16 + rand() * 28),
        startR,
        endR: startR + 22 + rand() * 18,
        life: 0.75 + rand() * 0.25,
        bucket: i % 2,
      });
    }
    return {
      puffs: list,
      colors: [burst.color ?? PALETTE.sandLight, '#E4C48B'],
    };
  }, [burst.id, burst.color]);

  const bx = burst.x;
  const by = burst.y;

  const p0 = useDustBucketPath(puffs, 0, bx, by, progress);
  const p1 = useDustBucketPath(puffs, 1, bx, by, progress);

  const opacity = useDerivedValue(() => {
    const p = progress.value;
    if (p < 0.14) return (p / 0.14) * 0.72;
    return Math.max(0, 0.72 * (1 - (p - 0.14) / 0.86));
  });

  return (
    <Group opacity={opacity}>
      <Path path={p0} color={colors[0]}>
        <BlurMask blur={11} style="normal" />
      </Path>
      <Path path={p1} color={colors[1]}>
        <BlurMask blur={12} style="normal" />
      </Path>
    </Group>
  );
});

/* ───────────────────────── Confetti Burst (~42 rects, 1800ms) ───────────────────────── */

interface ConfettiPiece {
  vx: number;
  vy: number;
  gravity: number;
  swayAmp: number;
  swayFreq: number;
  swayPhase: number;
  halfW: number;
  halfH: number;
  rot0: number;
  rotSpeed: number;
  flipFreq: number;
  life: number;
  bucket: number;
}

function useConfettiBucketPath(
  pieces: readonly ConfettiPiece[],
  bucketIdx: number,
  bx: number,
  by: number,
  progress: SharedValue<number>,
) {
  const subset = useMemo(
    () => pieces.filter((c) => c.bucket === bucketIdx),
    [pieces, bucketIdx],
  );
  return usePathValue((b) => {
    'worklet';
    const p = progress.value;
    const t = p * 1.8;
    // Exponential air drag slows horizontal spread gently
    const dragT = (1 - Math.exp(-1.45 * t)) / 1.45;
    for (let i = 0; i < subset.length; i++) {
      const c = subset[i];
      const lp = p / c.life;
      if (lp >= 1) continue;
      const x =
        bx + c.vx * dragT + Math.sin(t * c.swayFreq + c.swayPhase) * c.swayAmp * p;
      const y = by + c.vy * t + 0.5 * c.gravity * t * t;
      const flip = 0.22 + 0.78 * Math.abs(Math.cos(t * c.flipFreq + c.swayPhase));
      const shrink = lp > 0.75 ? 1 - (lp - 0.75) / 0.25 : 1;
      addConfettiRectToBuilder(
        b,
        x,
        y,
        c.halfW * shrink,
        c.halfH * shrink,
        c.rot0 + c.rotSpeed * t,
        flip,
      );
    }
  });
}

const ConfettiBurst = memo(function ConfettiBurst({
  burst,
  progress,
}: {
  burst: Burst;
  progress: SharedValue<number>;
}) {
  const { pieces, colors } = useMemo(() => {
    const rand = createPrng(hashString(burst.id) ^ 0xc0fe);
    const list: ConfettiPiece[] = [];
    const count = 42;
    for (let i = 0; i < count; i++) {
      const spread = (rand() - 0.5) * 2;
      list.push({
        vx: spread * (160 + rand() * 240),
        vy: -(180 + rand() * 380),
        gravity: 460 + rand() * 220,
        swayAmp: 12 + rand() * 26,
        swayFreq: 3.5 + rand() * 4.5,
        swayPhase: rand() * Math.PI * 2,
        halfW: 6.5 + rand() * 5,
        halfH: 4 + rand() * 3.2,
        rot0: rand() * Math.PI * 2,
        rotSpeed: (rand() - 0.5) * 16,
        flipFreq: 5.5 + rand() * 7.5,
        life: 0.78 + rand() * 0.22,
        bucket: i % 6,
      });
    }
    const palette = [
      MOLD_HEX.red.base,
      MOLD_HEX.blue.base,
      MOLD_HEX.yellow.base,
      MOLD_HEX.green.base,
      MOLD_HEX.orange.base,
      burst.color ?? MOLD_HEX.pink.base,
    ];
    return { pieces: list, colors: palette };
  }, [burst.id, burst.color]);

  const bx = burst.x;
  const by = burst.y;

  const p0 = useConfettiBucketPath(pieces, 0, bx, by, progress);
  const p1 = useConfettiBucketPath(pieces, 1, bx, by, progress);
  const p2 = useConfettiBucketPath(pieces, 2, bx, by, progress);
  const p3 = useConfettiBucketPath(pieces, 3, bx, by, progress);
  const p4 = useConfettiBucketPath(pieces, 4, bx, by, progress);
  const p5 = useConfettiBucketPath(pieces, 5, bx, by, progress);

  const opacity = useDerivedValue(() => {
    const p = progress.value;
    if (p < 0.72) return 1;
    return Math.max(0, 1 - (p - 0.72) / 0.28);
  });

  return (
    <Group opacity={opacity}>
      <Path path={p0} color={colors[0]} />
      <Path path={p1} color={colors[1]} />
      <Path path={p2} color={colors[2]} />
      <Path path={p3} color={colors[3]} />
      <Path path={p4} color={colors[4]} />
      <Path path={p5} color={colors[5]} />
    </Group>
  );
});

/* ───────────────────────── Stars Burst (~14 golden stars, 1000ms) ───────────────────────── */

interface StarParticle {
  angle: number;
  dist: number;
  outerR: number;
  rot0: number;
  rotSpeed: number;
  twinkleFreq: number;
  twinklePhase: number;
  life: number;
}

const StarsBurst = memo(function StarsBurst({
  burst,
  progress,
}: {
  burst: Burst;
  progress: SharedValue<number>;
}) {
  const stars = useMemo(() => {
    const rand = createPrng(hashString(burst.id) ^ 0x57a9);
    const list: StarParticle[] = [];
    const count = 14;
    for (let i = 0; i < count; i++) {
      const baseAngle = (i / count) * Math.PI * 2;
      list.push({
        angle: baseAngle + (rand() - 0.5) * 0.28,
        dist: 82 + rand() * 135,
        outerR: 12 + rand() * 12,
        rot0: rand() * Math.PI * 2,
        rotSpeed: (rand() - 0.5) * 6.5,
        twinkleFreq: 10 + rand() * 8,
        twinklePhase: rand() * Math.PI * 2,
        life: 0.75 + rand() * 0.25,
      });
    }
    return list;
  }, [burst.id]);

  const bx = burst.x;
  const by = burst.y;
  const starColor = burst.color ?? PALETTE.star;

  const outerStarsPath = usePathValue((b) => {
    'worklet';
    const p = progress.value;
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const lp = p / s.life;
      if (lp >= 1) continue;
      const easeOut = 1 - (1 - lp) * (1 - lp) * (1 - lp);
      const x = bx + Math.cos(s.angle) * s.dist * easeOut;
      const y = by + Math.sin(s.angle) * s.dist * easeOut + 18 * lp * lp;
      const popScale = lp < 0.18 ? lp / 0.18 : 1 - (lp - 0.18) * 0.55;
      const twinkle = 0.76 + 0.28 * Math.sin(lp * s.twinkleFreq + s.twinklePhase);
      const r = s.outerR * popScale * twinkle;
      if (r > 1) {
        addStarToBuilder(b, x, y, r, r * 0.45, s.rot0 + s.rotSpeed * lp);
      }
    }
  });

  const coreStarsPath = usePathValue((b) => {
    'worklet';
    const p = progress.value;
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const lp = p / s.life;
      if (lp >= 1) continue;
      const easeOut = 1 - (1 - lp) * (1 - lp) * (1 - lp);
      const x = bx + Math.cos(s.angle) * s.dist * easeOut;
      const y = by + Math.sin(s.angle) * s.dist * easeOut + 18 * lp * lp;
      const popScale = lp < 0.18 ? lp / 0.18 : 1 - (lp - 0.18) * 0.55;
      const twinkle = 0.76 + 0.28 * Math.sin(lp * s.twinkleFreq + s.twinklePhase);
      const r = s.outerR * 0.46 * popScale * twinkle;
      if (r > 0.6) {
        addStarToBuilder(b, x, y, r, r * 0.45, s.rot0 + s.rotSpeed * lp);
      }
    }
  });

  const opacity = useDerivedValue(() => {
    const p = progress.value;
    if (p < 0.6) return 1;
    return Math.max(0, 1 - (p - 0.6) / 0.4);
  });

  return (
    <Group opacity={opacity}>
      <Path
        path={outerStarsPath}
        style="stroke"
        strokeWidth={4}
        strokeJoin="round"
        color={PALETTE.ink}
        opacity={0.4}
      />
      <Path path={outerStarsPath} color={starColor} />
      <Path path={coreStarsPath} color="#FFFBE2" />
    </Group>
  );
});

/* ───────────────────────── Single Burst Controller ───────────────────────── */

const BurstEffect = memo(function BurstEffect({
  burst,
  onDone,
}: {
  burst: Burst;
  onDone: (id: string) => void;
}) {
  const progress = useSharedValue(0);
  const burstId = burst.id;
  const duration = BURST_DURATION_MS[burst.kind];

  useEffect(() => {
    progress.value = 0;
    progress.value = withTiming(
      1,
      { duration, easing: Easing.linear },
      (finished) => {
        'worklet';
        if (finished) {
          scheduleOnRN(onDone, burstId);
        }
      },
    );
    return () => {
      cancelAnimation(progress);
    };
  }, [burstId, duration, onDone, progress]);

  switch (burst.kind) {
    case 'sand':
      return <SandBurst burst={burst} progress={progress} />;
    case 'dust':
      return <DustBurst burst={burst} progress={progress} />;
    case 'confetti':
      return <ConfettiBurst burst={burst} progress={progress} />;
    case 'stars':
      return <StarsBurst burst={burst} progress={progress} />;
  }
});

/* ───────────────────────── Public ParticleLayer ───────────────────────── */

/**
 * Scene-sized non-interactive particle overlay.
 * Renders one UI-thread progress timeline per active Burst and notifies `onBurstDone(id)`
 * on the JS thread once each effect finishes.
 */
export const ParticleLayer = memo(function ParticleLayer({
  scale,
  bursts,
  onBurstDone,
}: ParticleLayerProps) {
  const onBurstDoneRef = useRef(onBurstDone);
  onBurstDoneRef.current = onBurstDone;

  // Stable JS callback safe to pass into scheduleOnRN from worklets.
  const notifyDone = useCallback((id: string) => {
    onBurstDoneRef.current(id);
  }, []);

  if (bursts.length === 0) {
    return null;
  }

  return (
    <Canvas
      pointerEvents="none"
      style={[styles.canvas, { width: SCENE_W * scale, height: SCENE_H * scale }]}
    >
      <Group transform={[{ scale }]}>
        {bursts.map((burst) => (
          <BurstEffect key={burst.id} burst={burst} onDone={notifyDone} />
        ))}
      </Group>
    </Canvas>
  );
});

const styles = StyleSheet.create({
  canvas: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
});

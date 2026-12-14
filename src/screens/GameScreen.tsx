/**
 * Game screen — one fixed portrait sand-pit scene:
 *   sea band (HUD icons + progress pips + best stars) / board / mold tray.
 * Gameplay itself lives in GameBoard; this screen wires HUD, restart,
 * persistence and the win celebration.
 */
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { BOARD_RECT, SCENE_W } from '../core/board';
import type { LevelResult } from '../core/types';
import { PALETTE } from '../core/theme';
import { useNav } from '../shell/navigation';
import { GameBoard } from '../gameplay';
import { getLevel, LEVEL_COUNT } from '../levels';
import { Celebration, SceneBackground } from '../render';
import { useProgressStore } from '../store';
import { IconButton } from './components/IconButton';
import { SceneFrame } from './components/SceneFrame';
import { StarRow } from './components/StarRow';

interface Props {
  levelId: number;
}

export function GameScreen({ levelId }: Props) {
  const level = getLevel(levelId);
  const openSelect = useNav((s) => s.openSelect);
  const openLevel = useNav((s) => s.openLevel);
  const soundEnabled = useProgressStore((s) => s.soundEnabled);
  const toggleSound = useProgressStore((s) => s.toggleSound);
  const completeLevel = useProgressStore((s) => s.completeLevel);
  const bestStars = useProgressStore((s) => s.stars[levelId] ?? 0);

  // Bumping `attempt` remounts GameBoard = clean restart.
  const [attempt, setAttempt] = useState(0);
  const [revealed, setRevealed] = useState(0);
  const [result, setResult] = useState<LevelResult | null>(null);

  const restart = useCallback(() => {
    setResult(null);
    setRevealed(0);
    setAttempt((a) => a + 1);
  }, []);

  const onProgress = useCallback((n: number) => setRevealed(n), []);
  const onComplete = useCallback(
    (r: LevelResult) => {
      completeLevel(r.levelId, r.stars);
      setResult(r);
    },
    [completeLevel],
  );

  if (!level) {
    // Defensive: unknown level id → only the way back to the menu is offered.
    return (
      <SceneFrame>
        {(scale) => (
          <>
            <SceneBackground scale={scale} />
            <IconButton icon="levels" label="levels" x={90} y={84} scale={scale} onPress={openSelect} />
          </>
        )}
      </SceneFrame>
    );
  }

  const total = level.pieces.length;
  const hasNext = levelId < LEVEL_COUNT;

  return (
    <SceneFrame>
      {(scale) => (
        <>
          <SceneBackground scale={scale} />

          <GameBoard
            key={`${levelId}-${attempt}`}
            level={level}
            scale={scale}
            onProgress={onProgress}
            onComplete={onComplete}
          />

          {/* ── HUD (sea band) ── */}
          <IconButton icon="levels" label="levels" x={90} y={84} scale={scale} color="#9B6BFF" onPress={openSelect} />
          <IconButton icon="restart" label="restart" x={222} y={84} scale={scale} color="#FF8C42" onPress={restart} />
          <IconButton
            icon={soundEnabled ? 'soundOn' : 'soundOff'}
            label={soundEnabled ? 'sound on' : 'sound off'}
            x={910}
            y={84}
            scale={scale}
            color="#3D8BFD"
            onPress={toggleSound}
          />
          <ProgressPips total={total} done={revealed} scale={scale} />
          <View
            pointerEvents="none"
            style={[styles.abs, { left: 0, width: SCENE_W * scale, top: 188 * scale, alignItems: 'center' }]}
          >
            <StarRow earned={bestStars} size={52 * scale} gap={4 * scale} />
          </View>

          {/* ── Win ── */}
          {result ? (
            <Animated.View
              entering={FadeIn.duration(300)}
              style={[styles.abs, styles.scrim, { width: SCENE_W * scale, height: 1800 * scale }]}
            >
              <Animated.View
                entering={ZoomIn.springify().damping(12)}
                style={[
                  styles.abs,
                  styles.panel,
                  {
                    left: 150 * scale,
                    top: (BOARD_RECT.y + 230) * scale,
                    width: 700 * scale,
                    height: 470 * scale,
                    borderRadius: 60 * scale,
                    borderWidth: Math.max(3, 10 * scale),
                  },
                ]}
              >
                <View style={{ marginTop: 50 * scale }}>
                  <StarRow earned={result.stars} size={170 * scale} gap={10 * scale} animated />
                </View>
              </Animated.View>
              <IconButton icon="levels" label="levels" x={hasNext ? 300 : 380} y={BOARD_RECT.y + 590} size={140} scale={scale} color="#9B6BFF" onPress={openSelect} />
              <IconButton icon="restart" label="restart" x={hasNext ? 500 : 620} y={BOARD_RECT.y + 590} size={140} scale={scale} color="#FF8C42" onPress={restart} />
              {hasNext ? (
                <IconButton
                  icon="next"
                  label="next level"
                  x={700}
                  y={BOARD_RECT.y + 590}
                  size={160}
                  scale={scale}
                  color="#43C177"
                  onPress={() => openLevel(levelId + 1)}
                />
              ) : null}
            </Animated.View>
          ) : null}
          {/* Confetti above the panel; never intercepts touches. */}
          <Celebration scale={scale} visible={result !== null} big={!!level.finale} />
        </>
      )}
    </SceneFrame>
  );
}

/** Zero-text progress: one sand pip per castle piece, filled as pieces are revealed. */
function ProgressPips({ total, done, scale }: { total: number; done: number; scale: number }) {
  const pip = 34 * scale;
  return (
    <View
      pointerEvents="none"
      style={[styles.abs, styles.pips, { left: 300 * scale, width: 400 * scale, top: 66 * scale, gap: 10 * scale }]}
    >
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          style={{
            width: pip,
            height: pip,
            borderRadius: pip / 2,
            borderWidth: Math.max(2, 5 * scale),
            borderColor: PALETTE.white,
            backgroundColor: i < done ? PALETTE.wetSand : 'rgba(255,255,255,0.25)',
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  scrim: { left: 0, top: 0, backgroundColor: 'rgba(90,58,26,0.28)' },
  panel: {
    alignItems: 'center',
    backgroundColor: PALETTE.sandLight,
    borderColor: PALETTE.white,
    shadowColor: '#5A3A1A',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  pips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
});

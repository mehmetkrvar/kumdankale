/**
 * Level select — zero text. Each tile shows a miniature of its castle,
 * earned stars, or a padlock. The big play button in the tray resumes the
 * newest unlocked level.
 */
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { BOARD_RECT, SEA_RECT, TRAY_RECT } from '../core/board';
import { PALETTE } from '../core/theme';
import { useNav } from '../shell/navigation';
import { getLevel, LEVEL_COUNT } from '../levels';
import { Icon, SceneBackground } from '../render';
import { audio, haptics } from '../services';
import { useProgressStore } from '../store';
import { IconButton } from './components/IconButton';
import { LevelPreview } from './components/LevelPreview';
import { SceneFrame } from './components/SceneFrame';
import { StarRow } from './components/StarRow';

// Tile grid inside the board area (LU): 2 columns x 5 rows.
const COLS = 2;
const TILE_W = 440;
const TILE_H = 172;
const GAP_X = BOARD_RECT.width - COLS * TILE_W - 40; // 40 LU outer padding split below
const TILE_X0 = BOARD_RECT.x + 20;
const TILE_Y0 = BOARD_RECT.y + 14;
const TILE_STEP_Y = 188;

export function LevelSelectScreen() {
  const openLevel = useNav((s) => s.openLevel);
  const unlocked = useProgressStore((s) => s.unlockedLevel);
  const stars = useProgressStore((s) => s.stars);
  const soundEnabled = useProgressStore((s) => s.soundEnabled);
  const toggleSound = useProgressStore((s) => s.toggleSound);

  const finale = getLevel(LEVEL_COUNT);
  const resumeLevel = Math.min(Math.max(1, unlocked), LEVEL_COUNT);

  return (
    <SceneFrame>
      {(scale) => (
        <>
          <SceneBackground scale={scale} />

          {/* Zero-text "logo": the grand finale castle, in sand, floating over the shore. */}
          {finale ? (
            <Animated.View
              entering={FadeIn.duration(600)}
              pointerEvents="none"
              style={[
                styles.abs,
                {
                  left: 260 * scale,
                  top: (SEA_RECT.y + 40) * scale,
                  width: 480 * scale,
                  height: 250 * scale,
                },
              ]}
            >
              <LevelPreview level={finale} width={480 * scale} height={250 * scale} solved />
            </Animated.View>
          ) : null}

          <IconButton
            icon={soundEnabled ? 'soundOn' : 'soundOff'}
            label={soundEnabled ? 'sound on' : 'sound off'}
            x={910}
            y={84}
            scale={scale}
            color="#3D8BFD"
            onPress={toggleSound}
          />

          {Array.from({ length: LEVEL_COUNT }, (_, i) => {
            const id = i + 1;
            const level = getLevel(id);
            const col = i % COLS;
            const row = Math.floor(i / COLS);
            const x = TILE_X0 + col * (TILE_W + GAP_X);
            const y = TILE_Y0 + row * TILE_STEP_Y;
            const locked = id > unlocked;
            const earned = stars[id] ?? 0;
            return (
              <Animated.View
                key={id}
                entering={FadeIn.delay(60 * i).duration(350)}
                style={[
                  styles.abs,
                  { left: x * scale, top: y * scale, width: TILE_W * scale, height: TILE_H * scale },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`level ${id}`}
                  disabled={locked || !level}
                  onPress={() => {
                    audio.play('tap');
                    haptics.rotate();
                    openLevel(id);
                  }}
                  style={({ pressed }) => [
                    styles.tile,
                    {
                      borderRadius: 34 * scale,
                      borderWidth: Math.max(2, 6 * scale),
                      opacity: locked ? 0.62 : 1,
                      transform: [{ scale: pressed ? 0.95 : 1 }],
                      backgroundColor: id === resumeLevel && !locked ? '#FFF1CF' : PALETTE.sandLight,
                    },
                  ]}
                >
                  <View style={{ width: 230 * scale, height: TILE_H * scale * 0.86 }}>
                    {level ? (
                      <LevelPreview
                        level={level}
                        width={230 * scale}
                        height={TILE_H * scale * 0.86}
                        solved={earned > 0}
                      />
                    ) : null}
                  </View>
                  <View style={styles.tileRight}>
                    {locked ? (
                      <Icon name="lock" size={88 * scale} />
                    ) : (
                      <StarRow earned={earned} size={58 * scale} gap={2 * scale} />
                    )}
                  </View>
                </Pressable>
              </Animated.View>
            );
          })}

          {/* Big resume button in the tray. */}
          <IconButton
            icon="play"
            label="play"
            x={TRAY_RECT.x + TRAY_RECT.width / 2}
            y={TRAY_RECT.y + TRAY_RECT.height / 2}
            size={230}
            scale={scale}
            color="#43C177"
            onPress={() => openLevel(resumeLevel)}
          />
        </>
      )}
    </SceneFrame>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  tile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    borderColor: PALETTE.sandDark,
    shadowColor: '#5A3A1A',
    shadowOpacity: 0.22,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  tileRight: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});

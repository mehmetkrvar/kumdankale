/**
 * LOCKED SHARED CONTRACT — public interfaces between modules.
 * Each module's barrel (src/<module>/index.ts) MUST export exactly these names with these types.
 *
 * Module ownership:
 *   src/core/**                     Lead Architect (locked)
 *   src/render/**                   Agent A — Visual engine (Skia)
 *   src/gameplay/**                 Agent B — Gestures, mechanics, game session
 *   src/levels/**, scripts/validate-levels.ts   Agent C — Level data + validator
 *   src/services/**, src/store/**, scripts/generate-sounds.js, assets/sounds/**   Agent D — Audio/haptics/persistence
 *   App.tsx, index.ts, src/shell/**, src/screens/**, config files   Lead Architect (integration)
 */
import type { SharedValue } from 'react-native-reanimated';
import type { LevelDef, LevelResult, MoldColor, ShapeKind, Vec2 } from './types';

/* ───────────────────────── Agent A: src/render ───────────────────────── */

/**
 * SKIA ELEMENT components (render INSIDE a Skia <Canvas>). They draw the rotation-0 shape
 * in its local box (0,0)-(shapeSizeLU(kind)) in LOGICAL UNITS. The caller applies
 * scale/rotation/translation with a parent <Group transform=...> (see shapeTransform()).
 */
export interface MoldShapeProps {
  kind: ShapeKind;
  color: MoldColor;
  /** 0..1 glow/pulse intensity (placed & waiting for pop). Optional. */
  pulse?: SharedValue<number>;
}
export interface SandPieceShapeProps {
  kind: ShapeKind;
  /** Deterministic seed for the grain texture so pieces don't look identical. */
  seed?: number;
}
export interface SilhouetteShapeProps {
  kind: ShapeKind;
  /** 0..1 highlight (e.g. when a matching mold hovers nearby). Optional. */
  highlight?: SharedValue<number>;
}

/** Burst effect request, scene coordinates in LU. */
export type BurstKind = 'sand' | 'dust' | 'confetti' | 'stars';
export interface Burst {
  id: string;
  kind: BurstKind;
  x: number;
  y: number;
  /** Optional tint (hex). */
  color?: string;
}

/**
 * STANDALONE React Native components (own their own <Canvas>), positioned by the caller.
 * Scene-sized ones are meant to be placed absolute-fill inside the scene container whose
 * pixel size is SCENE_W*scale x SCENE_H*scale, and they draw in LU scaled by `scale`.
 */
export interface SceneBackgroundProps {
  scale: number;
}
export interface ParticleLayerProps {
  scale: number;
  bursts: Burst[];
  /** Called once a burst's animation has finished so the owner can drop it. */
  onBurstDone: (id: string) => void;
}
export interface CelebrationProps {
  scale: number;
  visible: boolean;
  /** Finale (level 10): much more confetti + star shower. */
  big?: boolean;
}
export interface TutorialHandProps {
  scale: number;
  visible: boolean;
  /** Where the drag starts (tray mold center), LU. */
  from: Vec2;
  /** Where the drag ends (slot center), LU. After reaching it, the hand taps twice. */
  to: Vec2;
}
export type IconName =
  | 'levels'
  | 'restart'
  | 'soundOn'
  | 'soundOff'
  | 'star'
  | 'starEmpty'
  | 'lock'
  | 'play'
  | 'next'
  | 'back';
export interface IconProps {
  name: IconName;
  /** Square size in device pixels. */
  size: number;
  /** Optional override of the main fill color (hex). */
  color?: string;
}

/* ───────────────────────── Agent B: src/gameplay ───────────────────────── */

export interface GameBoardProps {
  level: LevelDef;
  /** px per LU (from useSceneLayout). GameBoard is placed absolute-fill in the scene container. */
  scale: number;
  /** Fired every time a piece is revealed. */
  onProgress?: (revealed: number, total: number) => void;
  /** Fired once, after the last piece pops (after a short delay for the pop animation). */
  onComplete: (result: LevelResult) => void;
}

/* ───────────────────────── Agent C: src/levels ───────────────────────── */

export interface LevelValidationIssue {
  levelId: number;
  code:
    | 'circular-dependency'
    | 'out-of-bounds'
    | 'tray-mismatch'
    | 'unknown-dependency'
    | 'duplicate-id'
    | 'overlap'
    | 'unsupported'
    | 'bad-support'
    | 'piece-count';
  message: string;
}

/* ───────────────────────── Agent D: src/services + src/store ───────────────────────── */

export type SoundName = 'pickup' | 'rotate' | 'snap' | 'pop' | 'wobble' | 'win' | 'tap';

export interface AudioService {
  /** Load all sounds. Never throws; failures are swallowed and that sound becomes a no-op. */
  init(): Promise<void>;
  /** Fire-and-forget. Respects the persisted sound setting. Never throws. */
  play(name: SoundName): void;
}

export interface HapticsService {
  pickup(): void;
  rotate(): void;
  snap(): void;
  pop(): void;
  warning(): void;
  success(): void;
}

export interface ProgressState {
  /** Highest playable level (1..10). Level n+1 unlocks when level n is completed. */
  unlockedLevel: number;
  /** Best stars per level id (missing = 0). */
  stars: Record<number, 0 | 1 | 2 | 3>;
  soundEnabled: boolean;
  /** True once AsyncStorage rehydration has finished. */
  hydrated: boolean;
  completeLevel: (levelId: number, stars: 1 | 2 | 3) => void;
  toggleSound: () => void;
  resetProgress: () => void;
}

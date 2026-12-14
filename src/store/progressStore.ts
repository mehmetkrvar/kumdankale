import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import type { ProgressState } from '../core/contracts';

export const PROGRESS_STORAGE_KEY = 'kumdankale-progress-v1';
export const PROGRESS_STORE_VERSION = 1;
export const MIN_LEVEL = 1;
export const MAX_LEVEL = 10;

type StarCount = 0 | 1 | 2 | 3;
type EarnedStars = 1 | 2 | 3;

interface PersistedProgress {
  unlockedLevel: number;
  stars: Record<number, StarCount>;
  soundEnabled: boolean;
}

const DEFAULT_PERSISTED: PersistedProgress = {
  unlockedLevel: MIN_LEVEL,
  stars: {},
  soundEnabled: true,
};

function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return MIN_LEVEL;
  return Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, Math.floor(level)));
}

function clampStars(stars: number): StarCount {
  if (!Number.isFinite(stars)) return 0;
  return Math.max(0, Math.min(3, Math.round(stars))) as StarCount;
}

function clampEarnedStars(stars: number): EarnedStars {
  if (!Number.isFinite(stars)) return 1;
  return Math.max(1, Math.min(3, Math.round(stars))) as EarnedStars;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates and normalizes untrusted persisted data (e.g. from older versions or
 * partially corrupted JSON) into safe, bounded defaults.
 */
function sanitizePersistedProgress(raw: unknown): PersistedProgress {
  if (!isPlainRecord(raw)) {
    return { ...DEFAULT_PERSISTED, stars: {} };
  }

  const unlockedLevel =
    typeof raw.unlockedLevel === 'number' ? clampLevel(raw.unlockedLevel) : MIN_LEVEL;

  const stars: Record<number, StarCount> = {};
  if (isPlainRecord(raw.stars)) {
    for (const [key, val] of Object.entries(raw.stars)) {
      const levelId = Number(key);
      if (
        Number.isInteger(levelId) &&
        levelId >= MIN_LEVEL &&
        levelId <= MAX_LEVEL &&
        typeof val === 'number' &&
        Number.isFinite(val)
      ) {
        stars[levelId] = clampStars(val);
      }
    }
  }

  const soundEnabled =
    typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : DEFAULT_PERSISTED.soundEnabled;

  return { unlockedLevel, stars, soundEnabled };
}

/**
 * AsyncStorage wrapper that prevents storage driver failures from causing
 * unhandled rejections. Note: getItem returns the raw string as-is so invalid
 * JSON triggers persist's error path in onRehydrateStorage, which resets to defaults.
 */
const safeAsyncStorage: StateStorage = {
  getItem: async (name) => {
    try {
      return await AsyncStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: async (name, value) => {
    try {
      await AsyncStorage.setItem(name, value);
    } catch {
      // Never crash gameplay if device storage is full or unavailable.
    }
  },
  removeItem: async (name) => {
    try {
      await AsyncStorage.removeItem(name);
    } catch {
      // Ignore storage cleanup failures.
    }
  },
};

// Captured from the store creator to avoid Temporal Dead Zone issues if storage
// ever completes synchronously before `useProgressStore` finishes initializing.
let finalizeHydration: ((resetToDefaults: boolean) => void) | null = null;

export const useProgressStore = create<ProgressState>()(
  persist(
    (set) => {
      finalizeHydration = (resetToDefaults: boolean) => {
        if (resetToDefaults) {
          set({
            unlockedLevel: MIN_LEVEL,
            stars: {},
            soundEnabled: DEFAULT_PERSISTED.soundEnabled,
            hydrated: true,
          });
        } else {
          set({ hydrated: true });
        }
      };

      return {
        unlockedLevel: MIN_LEVEL,
        stars: {},
        soundEnabled: DEFAULT_PERSISTED.soundEnabled,
        hydrated: false,

        completeLevel: (levelId: number, stars: EarnedStars) => {
          if (!Number.isInteger(levelId) || levelId < MIN_LEVEL || levelId > MAX_LEVEL) {
            return;
          }
          const earned = clampEarnedStars(stars);
          set((state) => {
            const prevBest = state.stars[levelId] ?? 0;
            const best = (earned > prevBest ? earned : prevBest) as StarCount;
            const nextUnlocked = clampLevel(Math.max(state.unlockedLevel, levelId + 1));
            return {
              unlockedLevel: nextUnlocked,
              stars: {
                ...state.stars,
                [levelId]: best,
              },
            };
          });
        },

        toggleSound: () => {
          set((state) => ({ soundEnabled: !state.soundEnabled }));
        },

        // Resets gameplay progress (unlocks & stars) while preserving audio preference & hydration.
        resetProgress: () => {
          set({
            unlockedLevel: MIN_LEVEL,
            stars: {},
          });
        },
      };
    },
    {
      name: PROGRESS_STORAGE_KEY,
      version: PROGRESS_STORE_VERSION,
      storage: createJSONStorage<PersistedProgress>(() => safeAsyncStorage),
      partialize: (state): PersistedProgress => ({
        unlockedLevel: state.unlockedLevel,
        stars: state.stars,
        soundEnabled: state.soundEnabled,
      }),
      migrate: (persistedState: unknown, _version: number): PersistedProgress => {
        return sanitizePersistedProgress(persistedState);
      },
      merge: (persistedState: unknown, currentState: ProgressState): ProgressState => {
        const clean = sanitizePersistedProgress(persistedState);
        return {
          ...currentState,
          ...clean,
          hydrated: true,
        };
      },
      onRehydrateStorage: () => (rehydratedState, error) => {
        if (error) {
          // Corrupted JSON or unexpected hydration failure: restore defaults (which also
          // overwrites the corrupt entry via persist's setItem) and unblock the UI.
          finalizeHydration?.(true);
          return;
        }
        if (!rehydratedState?.hydrated) {
          finalizeHydration?.(false);
        }
      },
    },
  ),
);

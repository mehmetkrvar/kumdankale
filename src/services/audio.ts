import type { AudioPlayer, AudioSource } from 'expo-audio';
import type * as ExpoAudioNamespace from 'expo-audio';
import type { AudioService, SoundName } from '../core/contracts';
import { useProgressStore } from '../store';

type ExpoAudioModule = typeof ExpoAudioNamespace;

const ALL_SOUNDS: readonly SoundName[] = [
  'pickup',
  'rotate',
  'snap',
  'pop',
  'wobble',
  'win',
  'tap',
];

/**
 * Pool size per sound: frequent tactile sounds get 2 players so rapid interactions
 * overlap cleanly without cutting each other off.
 */
const POOL_SIZE: Record<SoundName, number> = {
  pickup: 2,
  rotate: 2,
  snap: 2,
  pop: 2,
  tap: 2,
  wobble: 1,
  win: 1,
};

interface SoundPool {
  players: AudioPlayer[];
  nextIndex: number;
}

/**
 * Static literal requires so Metro bundles all 7 WAV assets.
 * Wrapped in try/catch per asset so a load failure degrades gracefully to a no-op.
 */
function resolveSoundSource(name: SoundName): AudioSource | null {
  try {
    switch (name) {
      case 'pickup':
        return require('../../assets/sounds/pickup.wav') as AudioSource;
      case 'rotate':
        return require('../../assets/sounds/rotate.wav') as AudioSource;
      case 'snap':
        return require('../../assets/sounds/snap.wav') as AudioSource;
      case 'pop':
        return require('../../assets/sounds/pop.wav') as AudioSource;
      case 'wobble':
        return require('../../assets/sounds/wobble.wav') as AudioSource;
      case 'win':
        return require('../../assets/sounds/win.wav') as AudioSource;
      case 'tap':
        return require('../../assets/sounds/tap.wav') as AudioSource;
    }
  } catch {
    return null;
  }
}

/**
 * Lazy-load expo-audio inside try/catch because expo-audio evaluates
 * requireNativeModule('ExpoAudio') at module load time.
 */
function loadExpoAudio(): ExpoAudioModule | null {
  try {
    return require('expo-audio') as ExpoAudioModule;
  } catch {
    return null;
  }
}

const pools = new Map<SoundName, SoundPool>();
let initPromise: Promise<void> | null = null;

async function initializeAudio(): Promise<void> {
  const expoAudio = loadExpoAudio();
  if (!expoAudio) {
    return;
  }

  try {
    await expoAudio.setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: 'mixWithOthers',
      shouldPlayInBackground: false,
      allowsRecording: false,
      shouldRouteThroughEarpiece: false,
    });
  } catch {
    // Proceed even if configuring audio mode fails on the current runtime.
  }

  for (const name of ALL_SOUNDS) {
    const source = resolveSoundSource(name);
    if (source == null) {
      continue;
    }

    const count = POOL_SIZE[name];
    const created: AudioPlayer[] = [];

    for (let i = 0; i < count; i++) {
      try {
        const player = expoAudio.createAudioPlayer(source, {
          updateInterval: 1000,
          keepAudioSessionActive: false,
        });
        created.push(player);
      } catch {
        // Skip failed player slot; remaining players (if any) still work.
      }
    }

    if (created.length > 0) {
      pools.set(name, { players: created, nextIndex: 0 });
    }
  }
}

function pickPlayer(pool: SoundPool): AudioPlayer | null {
  const { players } = pool;
  if (players.length === 0) return null;

  // Prefer an idle player in the pool so overlapping plays don't truncate each other.
  for (let offset = 0; offset < players.length; offset++) {
    const idx = (pool.nextIndex + offset) % players.length;
    const candidate = players[idx];
    let isBusy = false;
    try {
      isBusy = Boolean(candidate.playing);
    } catch {
      isBusy = false;
    }
    if (!isBusy) {
      pool.nextIndex = (idx + 1) % players.length;
      return candidate;
    }
  }

  // All slots busy: steal the next round-robin player.
  const selected = players[pool.nextIndex % players.length];
  pool.nextIndex = (pool.nextIndex + 1) % players.length;
  return selected;
}

export const audio: AudioService = {
  init(): Promise<void> {
    if (initPromise) {
      return initPromise;
    }
    initPromise = initializeAudio().catch(() => {
      // Never throw by contract; any sound that failed to load stays a no-op.
    });
    return initPromise;
  },

  play(name: SoundName): void {
    try {
      if (!useProgressStore.getState().soundEnabled) {
        return;
      }

      const pool = pools.get(name);
      if (!pool) {
        return;
      }

      const player = pickPlayer(pool);
      if (!player) {
        return;
      }

      const triggerPlay = () => {
        try {
          if (useProgressStore.getState().soundEnabled) {
            player.play();
          }
        } catch {
          // Swallow playback errors.
        }
      };

      // Pass exact zero seek tolerances (iOS AVPlayer defaults to +Infinity tolerance,
      // which can skip seeking back to 0 on short clips that just finished).
      const seekPromise = player.seekTo(0, 0, 0);
      if (seekPromise && typeof seekPromise.then === 'function') {
        seekPromise.then(triggerPlay, triggerPlay);
      } else {
        triggerPlay();
      }
    } catch {
      // Never throw by contract.
    }
  },
};

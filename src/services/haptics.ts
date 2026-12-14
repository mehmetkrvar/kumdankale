import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import type { HapticsService } from '../core/contracts';

function runHaptic(fn: () => Promise<void>): void {
  if (Platform.OS === 'web') {
    return;
  }
  try {
    fn().catch(() => {});
  } catch {
    // Swallow synchronous native unavailability errors.
  }
}

export const haptics: HapticsService = {
  pickup(): void {
    runHaptic(() => Haptics.selectionAsync());
  },

  rotate(): void {
    runHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
  },

  snap(): void {
    runHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
  },

  pop(): void {
    runHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy));
  },

  warning(): void {
    runHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
  },

  success(): void {
    runHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
  },
};

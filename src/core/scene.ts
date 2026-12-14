/**
 * LOCKED SHARED CONTRACT — responsive virtual scene.
 * The whole game scene (SCENE_W x SCENE_H LU) is aspect-fit into the safe area.
 * px = offset + lu * scale. Every screen-space component receives `scale` (px per LU).
 */
import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SCENE_H, SCENE_W } from './board';

export interface SceneLayout {
  /** Device pixels per logical unit. */
  scale: number;
  /** Top-left of the scene container in window pixels. */
  offsetX: number;
  offsetY: number;
  /** Scene container size in pixels (= SCENE_W * scale, SCENE_H * scale). */
  width: number;
  height: number;
}

export function computeSceneLayout(
  winW: number,
  winH: number,
  insets: { top: number; bottom: number; left: number; right: number },
): SceneLayout {
  const availW = Math.max(1, winW - insets.left - insets.right);
  const availH = Math.max(1, winH - insets.top - insets.bottom);
  const scale = Math.min(availW / SCENE_W, availH / SCENE_H);
  const width = SCENE_W * scale;
  const height = SCENE_H * scale;
  return {
    scale,
    width,
    height,
    offsetX: insets.left + (availW - width) / 2,
    offsetY: insets.top + (availH - height) / 2,
  };
}

export function useSceneLayout(): SceneLayout {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return useMemo(
    () => computeSceneLayout(width, height, insets),
    [width, height, insets.top, insets.bottom, insets.left, insets.right],
  );
}

/**
 * Hosts the fixed 1000 x 1800 LU virtual scene, aspect-fit inside the safe area.
 * Children receive the px-per-LU scale and are laid out absolutely inside the scene box.
 */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSceneLayout } from '../../core/scene';
import { PALETTE } from '../../core/theme';

interface Props {
  children: (scale: number) => ReactNode;
}

export function SceneFrame({ children }: Props) {
  const layout = useSceneLayout();
  return (
    <View style={styles.root}>
      <View
        style={[
          styles.scene,
          {
            left: layout.offsetX,
            top: layout.offsetY,
            width: layout.width,
            height: layout.height,
          },
        ]}
      >
        {children(layout.scale)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Letterbox color matches the beach so any spare margin blends in.
  root: { flex: 1, backgroundColor: PALETTE.sand },
  scene: { position: 'absolute', overflow: 'hidden' },
});

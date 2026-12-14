/**
 * Chunky round candy-style button carrying a procedural Icon. Zero text.
 * Sizes are given in logical units and converted with the scene scale.
 */
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import type { IconName } from '../../core/contracts';
import { Icon } from '../../render';
import { audio, haptics } from '../../services';

interface Props {
  icon: IconName;
  /** Center position in LU (scene space). */
  x: number;
  y: number;
  /** Diameter in LU. */
  size?: number;
  scale: number;
  color?: string;
  onPress: () => void;
  disabled?: boolean;
  /** Accessibility label for screen readers (not rendered). */
  label: string;
}

export function IconButton({
  icon,
  x,
  y,
  size = 112,
  scale,
  color = '#FF8C42',
  onPress,
  disabled,
  label,
}: Props) {
  const press = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: press.value }] }));
  const px = size * scale;

  return (
    <Animated.View
      style={[
        styles.wrap,
        { left: (x - size / 2) * scale, top: (y - size / 2) * scale, width: px, height: px },
        style,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        hitSlop={12}
        onPressIn={() => {
          press.value = withSpring(0.88, { damping: 12, stiffness: 400 });
        }}
        onPressOut={() => {
          press.value = withSpring(1, { damping: 8, stiffness: 300 });
        }}
        onPress={() => {
          audio.play('tap');
          haptics.rotate();
          onPress();
        }}
        style={[
          styles.button,
          {
            width: px,
            height: px,
            borderRadius: px / 2,
            backgroundColor: color,
            borderWidth: Math.max(2, 7 * scale),
            opacity: disabled ? 0.5 : 1,
          },
        ]}
      >
        <View pointerEvents="none">
          <Icon name={icon} size={px * 0.6} />
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute' },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: 'rgba(255,255,255,0.85)',
    shadowColor: '#5A3A1A',
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});

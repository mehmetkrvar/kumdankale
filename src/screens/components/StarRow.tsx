/** Row of 1..3 stars (filled = earned). Optional staggered spring pop-in. */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import { Icon } from '../../render';

interface Props {
  earned: number;
  /** Size of one star in px. */
  size: number;
  animated?: boolean;
  gap?: number;
}

function AnimatedStar({ filled, size, delay, animated }: {
  filled: boolean;
  size: number;
  delay: number;
  animated: boolean;
}) {
  const s = useSharedValue(animated ? 0 : 1);
  useEffect(() => {
    if (animated) s.value = withDelay(delay, withSpring(1, { damping: 7, stiffness: 180 }));
  }, [animated, delay, s]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Animated.View style={style}>
      <Icon name={filled ? 'star' : 'starEmpty'} size={size} />
    </Animated.View>
  );
}

export function StarRow({ earned, size, animated = false, gap = 4 }: Props) {
  return (
    <View style={[styles.row, { gap }]} pointerEvents="none">
      {[0, 1, 2].map((i) => (
        <AnimatedStar
          key={i}
          filled={i < earned}
          size={size}
          delay={250 + i * 260}
          animated={animated}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});

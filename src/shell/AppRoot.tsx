import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PALETTE } from '../core/theme';
import { audio } from '../services';
import { useProgressStore } from '../store';
import { GameScreen } from '../screens/GameScreen';
import { LevelSelectScreen } from '../screens/LevelSelectScreen';
import { useNav } from './navigation';

function RootNavigator() {
  const route = useNav((s) => s.route);
  const hydrated = useProgressStore((s) => s.hydrated);

  // Until saved progress is back from storage, show the plain sand backdrop.
  if (!hydrated) return <View style={styles.fill} />;

  return route.name === 'game' ? (
    <GameScreen key={`game-${route.levelId}`} levelId={route.levelId} />
  ) : (
    <LevelSelectScreen />
  );
}

export default function AppRoot() {
  useEffect(() => {
    // Never throws by contract; sounds that fail to load become no-ops.
    audio.init().catch(() => {});
  }, []);

  return (
    <GestureHandlerRootView style={styles.fill}>
      <SafeAreaProvider>
        <StatusBar hidden />
        <RootNavigator />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: PALETTE.sand },
});

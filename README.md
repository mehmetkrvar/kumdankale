# Kalıp Ustası: Kumdan Kale

A zero-text sand-castle shape puzzle for children aged 4–8, built with Expo (React Native, TypeScript) for iOS and Android.

Drag colorful plastic molds from the tray onto the castle silhouette, tap to rotate them, and tap again to pop out a wet-sand castle piece. Pieces obey gravity: an upper piece wobbles back to the tray until the pieces under it are revealed.

- 10 levels with rising difficulty: stacking, multi-support arches, 90° rotations, ramps, and a 9-piece finale castle
- 100% procedural graphics with Skia — no image files
- UI-thread animation with Reanimated 4 and Gesture Handler 3
- Procedurally synthesized sound effects, haptics, and offline progress saving

## Run

```bash
npm install
npx expo start
```

Open it with Expo Go, or with a development build (`npx expo run:android` / `npx expo run:ios`).

## Quality checks

```bash
npm run qa   # generate sounds + typecheck + validate all 10 levels
```

## Structure

```
src/core/      locked shared contracts: types, virtual scene, board grid, shape geometry, theme
src/render/    Skia visual engine (molds, sand pieces, sea, particles, icons, tutorial hand)
src/gameplay/  gestures, snapping, gravity rule, pop effect, game session
src/levels/    level data + validator
src/services/  audio and haptics
src/store/     persisted progress (zustand + AsyncStorage)
src/screens/   level select and game screens
src/shell/     app root and navigation
scripts/       sound synthesizer and level validator
```

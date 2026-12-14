/**
 * Main interactive gameplay surface placed absolute-fill inside the scene container
 * (SCENE_W * scale x SCENE_H * scale px) above SceneBackground.
 *
 * Composes:
 *  1. BoardCanvas   — single Skia canvas for silhouettes + revealed sand pieces
 *  2. DraggableMold — per-mold gesture + animated plastic mold views
 *  3. ParticleLayer — dust / sand burst effects
 *  4. TutorialHand  — animated drag + tap hint on tutorial levels
 */
import React, { useCallback, useRef, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import type { GameBoardProps } from '../core/contracts';
import type { Rotation } from '../core/types';
import { ParticleLayer, TutorialHand } from '../render';
import { BoardCanvas } from './BoardCanvas';
import { DraggableMold, type MoldController } from './DraggableMold';
import { useGameSession } from './useGameSession';

function GameBoardSession({ level, scale, onProgress, onComplete }: GameBoardProps): ReactElement {
  const session = useGameSession({ level, onProgress, onComplete });

  // UI-thread shared coordination values (updated at 60 FPS without JS re-renders).
  const activeDragIdSV = useSharedValue('');
  const draggingKindSV = useSharedValue('');
  const dragCenterXSV = useSharedValue(0);
  const dragCenterYSV = useSharedValue(0);
  const dragRotationSV = useSharedValue(0);

  const controllersRef = useRef<Map<string, MoldController>>(new Map());

  const registerController = useCallback((id: string, controller: MoldController | null) => {
    if (controller) {
      controllersRef.current.set(id, controller);
    } else {
      controllersRef.current.delete(id);
    }
  }, []);

  const handleDropAttempt = useCallback(
    (id: string, cx: number, cy: number, rotation: Rotation) => {
      const verdict = session.handleDropAttempt(id, cx, cy, rotation);
      const controller = controllersRef.current.get(id);
      if (!controller) return;

      if (verdict.kind === 'snap') {
        controller.snapTo(verdict.slotCenter.x, verdict.slotCenter.y, verdict.drawOrder);
      } else if (verdict.kind === 'wobble') {
        controller.wobbleAt(verdict.slotCenter.x, verdict.slotCenter.y);
      } else {
        controller.returnToTray();
      }
    },
    [session.handleDropAttempt],
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <View style={[StyleSheet.absoluteFill, styles.boardLayer]} pointerEvents="none">
        <BoardCanvas
          levelId={level.id}
          scale={scale}
          sortedPieces={session.sortedPieces}
          filledSlotIds={session.filledSlotIds}
          revealedIds={session.revealedIds}
          draggingKindSV={draggingKindSV}
          dragCenterXSV={dragCenterXSV}
          dragCenterYSV={dragCenterYSV}
          dragRotationSV={dragRotationSV}
        />
      </View>

      <View style={[StyleSheet.absoluteFill, styles.moldsLayer]} pointerEvents="box-none">
        {session.trayLayouts.map((layout) => {
          const moldState = session.molds[layout.id];
          if (!moldState || moldState.unmounted) return null;

          return (
            <DraggableMold
              key={layout.id}
              layout={layout}
              scale={scale}
              phase={moldState.phase}
              activeDragIdSV={activeDragIdSV}
              draggingKindSV={draggingKindSV}
              dragCenterXSV={dragCenterXSV}
              dragCenterYSV={dragCenterYSV}
              dragRotationSV={dragRotationSV}
              registerController={registerController}
              onRotate={session.handleRotate}
              onPickup={session.handlePickup}
              onDragCancel={session.handleDragCancel}
              onDropAttempt={handleDropAttempt}
              onPop={session.handlePop}
              onPopAnimationDone={session.handlePopAnimationDone}
            />
          );
        })}
      </View>

      <View style={[StyleSheet.absoluteFill, styles.particleLayer]} pointerEvents="none">
        <ParticleLayer
          scale={scale}
          bursts={session.bursts}
          onBurstDone={session.handleBurstDone}
        />
      </View>

      {session.tutorial ? (
        <View style={[StyleSheet.absoluteFill, styles.tutorialLayer]} pointerEvents="none">
          <TutorialHand
            scale={scale}
            visible={session.tutorial.visible}
            from={session.tutorial.from}
            to={session.tutorial.to}
          />
        </View>
      ) : null}
    </View>
  );
}

export function GameBoard(props: GameBoardProps): ReactElement {
  // Keying by level.id guarantees a clean session reset if the level prop changes
  // without the parent changing GameBoard's React key.
  return <GameBoardSession key={props.level.id} {...props} />;
}

const styles = StyleSheet.create({
  boardLayer: {
    zIndex: 1,
  },
  moldsLayer: {
    zIndex: 2,
  },
  particleLayer: {
    zIndex: 3,
  },
  tutorialLayer: {
    zIndex: 4,
  },
});

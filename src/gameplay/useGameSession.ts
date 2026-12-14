/**
 * Gameplay session state hook for a single level run.
 * Owns mold lifecycle phases, slot occupancy, gravity-mistake counting,
 * particle burst queue, tutorial guidance state, audio/haptics triggers,
 * and the delayed completion callback.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Burst, BurstKind } from '../core/contracts';
import { isRotationAccepted, pieceCenterLU } from '../core/geometry';
import type { LevelDef, LevelResult, PieceDef, Rotation, Vec2 } from '../core/types';
import { audio, haptics } from '../services';
import { computeStars, findDropTarget, isSupported, sortPiecesBottomToTop } from './rules';
import { layoutTray, type TrayMoldLayout } from './trayLayout';

const COMPLETE_DELAY_MS = 700;
const MAX_ACTIVE_BURSTS = 20;

export type SessionMoldPhase = 'tray' | 'placed' | 'revealed';

export interface MoldSessionState {
  phase: SessionMoldPhase;
  slotId: string | null;
  /** True after the ~350ms pop lift-off animation completes so the Canvas can unmount. */
  unmounted: boolean;
}

export type DropVerdict =
  | { kind: 'snap'; slotCenter: Vec2; drawOrder: number }
  | { kind: 'wobble'; slotCenter: Vec2 }
  | { kind: 'return' };

export interface TutorialState {
  visible: boolean;
  from: Vec2;
  to: Vec2;
}

export interface UseGameSessionParams {
  level: LevelDef;
  onProgress?: (revealed: number, total: number) => void;
  onComplete: (result: LevelResult) => void;
}

export interface GameSession {
  trayLayouts: TrayMoldLayout[];
  sortedPieces: PieceDef[];
  molds: Record<string, MoldSessionState>;
  filledSlotIds: ReadonlySet<string>;
  revealedIds: ReadonlySet<string>;
  bursts: Burst[];
  tutorial: TutorialState | null;
  handleRotate: (moldId: string, nextRotation: Rotation) => void;
  handlePickup: (moldId: string) => void;
  handleDragCancel: (moldId: string) => void;
  handleDropAttempt: (
    moldId: string,
    centerX: number,
    centerY: number,
    rotation: Rotation,
  ) => DropVerdict;
  handlePop: (moldId: string) => void;
  handlePopAnimationDone: (moldId: string) => void;
  handleBurstDone: (burstId: string) => void;
}

interface MutableSessionSnapshot {
  molds: Record<string, MoldSessionState>;
  rotations: Record<string, Rotation>;
  filledSlotIds: Set<string>;
  revealedIds: Set<string>;
  mistakes: number;
  completed: boolean;
}

function buildInitialMolds(level: LevelDef): {
  molds: Record<string, MoldSessionState>;
  rotations: Record<string, Rotation>;
} {
  const molds: Record<string, MoldSessionState> = {};
  const rotations: Record<string, Rotation> = {};
  for (let i = 0; i < level.tray.length; i += 1) {
    const item = level.tray[i];
    molds[item.id] = { phase: 'tray', slotId: null, unmounted: false };
    rotations[item.id] = item.rotation;
  }
  return { molds, rotations };
}

export function useGameSession({
  level,
  onProgress,
  onComplete,
}: UseGameSessionParams): GameSession {
  const trayLayouts = useMemo(() => layoutTray(level.tray), [level.tray]);
  const sortedPieces = useMemo(() => sortPiecesBottomToTop(level.pieces), [level.pieces]);

  const layoutById = useMemo(() => {
    const map = new Map<string, TrayMoldLayout>();
    for (const l of trayLayouts) map.set(l.id, l);
    return map;
  }, [trayLayouts]);

  const pieceById = useMemo(() => {
    const map = new Map<string, PieceDef>();
    for (const p of level.pieces) map.set(p.id, p);
    return map;
  }, [level.pieces]);

  const drawOrderById = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < sortedPieces.length; i += 1) {
      map.set(sortedPieces[i].id, i);
    }
    return map;
  }, [sortedPieces]);

  const initial = useMemo(() => buildInitialMolds(level), [level]);

  // Synchronous mirror of session state so rapid sequential callbacks (e.g. fast pops)
  // never observe stale closure snapshots.
  const sessionRef = useRef<MutableSessionSnapshot>({
    molds: initial.molds,
    rotations: initial.rotations,
    filledSlotIds: new Set<string>(),
    revealedIds: new Set<string>(),
    mistakes: 0,
    completed: false,
  });

  const [molds, setMolds] = useState<Record<string, MoldSessionState>>(initial.molds);
  const [filledSlotIds, setFilledSlotIds] = useState<ReadonlySet<string>>(() => new Set());
  const [revealedIds, setRevealedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [draggingMoldId, setDraggingMoldId] = useState<string | null>(null);

  const burstSeqRef = useRef(0);
  const completeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    return () => {
      if (completeTimerRef.current !== null) {
        clearTimeout(completeTimerRef.current);
        completeTimerRef.current = null;
      }
    };
  }, []);

  const emitBurst = useCallback((kind: BurstKind, x: number, y: number, color?: string) => {
    burstSeqRef.current += 1;
    const id = `burst-${burstSeqRef.current}`;
    const burst: Burst = color ? { id, kind, x, y, color } : { id, kind, x, y };
    setBursts((prev) => {
      const next = prev.length >= MAX_ACTIVE_BURSTS ? prev.slice(-(MAX_ACTIVE_BURSTS - 1)) : prev;
      return [...next, burst];
    });
  }, []);

  const handleBurstDone = useCallback((burstId: string) => {
    setBursts((prev) => {
      if (!prev.some((b) => b.id === burstId)) return prev;
      return prev.filter((b) => b.id !== burstId);
    });
  }, []);

  const handleRotate = useCallback((moldId: string, nextRotation: Rotation) => {
    const snap = sessionRef.current;
    const mold = snap.molds[moldId];
    if (!mold || mold.phase !== 'tray') return;
    snap.rotations[moldId] = nextRotation;
    audio.play('rotate');
    haptics.rotate();
  }, []);

  const handlePickup = useCallback((moldId: string) => {
    audio.play('pickup');
    haptics.pickup();
    setDraggingMoldId(moldId);
  }, []);

  const handleDragCancel = useCallback((moldId: string) => {
    setDraggingMoldId((cur) => (cur === moldId ? null : cur));
  }, []);

  const handleDropAttempt = useCallback(
    (moldId: string, centerX: number, centerY: number, rotation: Rotation): DropVerdict => {
      setDraggingMoldId((cur) => (cur === moldId ? null : cur));

      const snap = sessionRef.current;
      const mold = snap.molds[moldId];
      const layout = layoutById.get(moldId);
      if (!mold || !layout || mold.phase !== 'tray') {
        return { kind: 'return' };
      }

      snap.rotations[moldId] = rotation;

      const target = findDropTarget(
        level,
        layout.item.kind,
        rotation,
        { x: centerX, y: centerY },
        snap.filledSlotIds,
      );

      if (target === null) {
        return { kind: 'return' };
      }

      const slotCenter = pieceCenterLU(target);

      if (isSupported(target, snap.revealedIds)) {
        snap.filledSlotIds.add(target.id);
        const updatedMold: MoldSessionState = {
          phase: 'placed',
          slotId: target.id,
          unmounted: false,
        };
        snap.molds = { ...snap.molds, [moldId]: updatedMold };

        setMolds(snap.molds);
        setFilledSlotIds(new Set(snap.filledSlotIds));

        audio.play('snap');
        haptics.snap();

        return {
          kind: 'snap',
          slotCenter,
          drawOrder: drawOrderById.get(target.id) ?? 0,
        };
      }

      // Gravity rule violation: matching slot exists but its supporting base is not revealed yet.
      snap.mistakes += 1;
      emitBurst('dust', slotCenter.x, slotCenter.y);
      audio.play('wobble');
      haptics.warning();

      return { kind: 'wobble', slotCenter };
    },
    [level, layoutById, drawOrderById, emitBurst],
  );

  const handlePop = useCallback(
    (moldId: string) => {
      const snap = sessionRef.current;
      const mold = snap.molds[moldId];
      if (!mold || mold.phase !== 'placed' || !mold.slotId) return;

      const slotId = mold.slotId;
      const slot = pieceById.get(slotId);

      snap.revealedIds.add(slotId);
      const updatedMold: MoldSessionState = {
        ...mold,
        phase: 'revealed',
      };
      snap.molds = { ...snap.molds, [moldId]: updatedMold };

      setMolds(snap.molds);
      setRevealedIds(new Set(snap.revealedIds));

      if (slot) {
        const slotCenter = pieceCenterLU(slot);
        emitBurst('sand', slotCenter.x, slotCenter.y);
      }

      audio.play('pop');
      haptics.pop();

      const revealedCount = snap.revealedIds.size;
      const total = level.pieces.length;
      onProgressRef.current?.(revealedCount, total);

      if (total > 0 && revealedCount >= total && !snap.completed) {
        snap.completed = true;
        const finalMistakes = snap.mistakes;
        const levelId = level.id;
        completeTimerRef.current = setTimeout(() => {
          completeTimerRef.current = null;
          haptics.success();
          audio.play('win');
          onCompleteRef.current({
            levelId,
            mistakes: finalMistakes,
            stars: computeStars(finalMistakes),
          });
        }, COMPLETE_DELAY_MS);
      }
    },
    [level.id, level.pieces.length, pieceById, emitBurst],
  );

  const handlePopAnimationDone = useCallback((moldId: string) => {
    const snap = sessionRef.current;
    const mold = snap.molds[moldId];
    if (!mold || mold.unmounted) return;
    snap.molds = {
      ...snap.molds,
      [moldId]: { ...mold, unmounted: true },
    };
    setMolds(snap.molds);
  }, []);

  // Tutorial guidance (level 1 only): guide the first tray mold to its slot,
  // then show the tap-to-pop hint at that slot; hide while dragging or after reveal.
  const tutorial = useMemo<TutorialState | null>(() => {
    if (!level.tutorial || trayLayouts.length === 0) return null;

    const firstLayout = trayLayouts[0];
    const firstMold = molds[firstLayout.id];
    if (!firstMold || firstMold.phase === 'revealed') {
      return { visible: false, from: firstLayout.center, to: firstLayout.center };
    }

    if (firstMold.phase === 'placed') {
      const placedSlot = firstMold.slotId ? pieceById.get(firstMold.slotId) : undefined;
      if (!placedSlot) {
        return { visible: false, from: firstLayout.center, to: firstLayout.center };
      }
      const center = pieceCenterLU(placedSlot);
      return {
        visible: draggingMoldId === null,
        from: center,
        to: center,
      };
    }

    // In tray: find the best unfilled slot for this first mold.
    const kind = firstLayout.item.kind;
    const startRot = firstLayout.item.rotation;

    let targetSlot: PieceDef | undefined = sortedPieces.find(
      (p) =>
        p.kind === kind &&
        !filledSlotIds.has(p.id) &&
        isSupported(p, revealedIds) &&
        isRotationAccepted(kind, startRot, p.rotation),
    );
    if (!targetSlot) {
      targetSlot = sortedPieces.find(
        (p) => p.kind === kind && !filledSlotIds.has(p.id) && isSupported(p, revealedIds),
      );
    }
    if (!targetSlot) {
      targetSlot = sortedPieces.find((p) => p.kind === kind && !filledSlotIds.has(p.id));
    }

    if (!targetSlot) {
      return { visible: false, from: firstLayout.center, to: firstLayout.center };
    }

    return {
      visible: draggingMoldId === null,
      from: firstLayout.center,
      to: pieceCenterLU(targetSlot),
    };
  }, [level.tutorial, trayLayouts, molds, pieceById, sortedPieces, filledSlotIds, revealedIds, draggingMoldId]);

  return {
    trayLayouts,
    sortedPieces,
    molds,
    filledSlotIds,
    revealedIds,
    bursts,
    tutorial,
    handleRotate,
    handlePickup,
    handleDragCancel,
    handleDropAttempt,
    handlePop,
    handlePopAnimationDone,
    handleBurstDone,
  };
}

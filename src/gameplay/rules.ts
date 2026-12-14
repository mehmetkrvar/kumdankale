/**
 * Pure, deterministic gameplay rules for Kalıp Ustası: Kumdan Kale.
 * All coordinates are in logical units (LU).
 */
import { SNAP_RADIUS } from '../core/board';
import { isRotationAccepted, pieceCenterLU, pieceRectLU } from '../core/geometry';
import type { LevelDef, PieceDef, Rotation, ShapeKind, Vec2 } from '../core/types';

/**
 * Find the nearest unfilled target slot that matches `kind` and accepts `rotation`
 * (respecting shape symmetry rules) within `SNAP_RADIUS` of `centerLU`.
 *
 * Returns `null` if no slot qualifies.
 */
export function findDropTarget(
  level: LevelDef,
  kind: ShapeKind,
  rotation: Rotation,
  centerLU: Vec2,
  filledSlotIds: ReadonlySet<string>,
): PieceDef | null {
  let bestSlot: PieceDef | null = null;
  let bestDist = SNAP_RADIUS;

  for (let i = 0; i < level.pieces.length; i += 1) {
    const piece = level.pieces[i];
    if (filledSlotIds.has(piece.id)) continue;
    if (piece.kind !== kind) continue;
    if (!isRotationAccepted(kind, rotation, piece.rotation)) continue;

    const slotCenter = pieceCenterLU(piece);
    const dx = centerLU.x - slotCenter.x;
    const dy = centerLU.y - slotCenter.y;
    const dist = Math.hypot(dx, dy);

    if (dist <= bestDist && (bestSlot === null || dist < bestDist)) {
      bestDist = dist;
      bestSlot = piece;
    }
  }

  return bestSlot;
}

/**
 * Gravity / build-order rule: a slot can be filled only after every piece
 * listed in `slot.dependsOn` has already been REVEALED (popped out of its mold).
 */
export function isSupported(slot: PieceDef, revealedIds: ReadonlySet<string>): boolean {
  for (let i = 0; i < slot.dependsOn.length; i += 1) {
    if (!revealedIds.has(slot.dependsOn[i])) {
      return false;
    }
  }
  return true;
}

/**
 * Star rating from total gravity-wobble mistakes:
 *  - 0..1 mistakes -> 3 stars
 *  - 2..3 mistakes -> 2 stars
 *  - 4+   mistakes -> 1 star
 */
export function computeStars(mistakes: number): 1 | 2 | 3 {
  if (mistakes <= 1) return 3;
  if (mistakes <= 3) return 2;
  return 1;
}

/**
 * Compute dependency depth for each piece so supporting pieces draw before
 * pieces leaning on them at the same elevation. Handles cyclic graphs safely.
 */
function computeDependencyDepths(pieces: readonly PieceDef[]): Map<string, number> {
  const byId = new Map<string, PieceDef>();
  for (const p of pieces) byId.set(p.id, p);

  const memo = new Map<string, number>();
  const visiting = new Set<string>();

  const depthOf = (id: string): number => {
    const cached = memo.get(id);
    if (cached !== undefined) return cached;
    if (visiting.has(id)) return 0;

    visiting.add(id);
    const piece = byId.get(id);
    let maxParent = -1;
    if (piece) {
      for (const depId of piece.dependsOn) {
        const d = depthOf(depId);
        if (d > maxParent) maxParent = d;
      }
    }
    visiting.delete(id);

    const depth = maxParent + 1;
    memo.set(id, depth);
    return depth;
  };

  for (const p of pieces) depthOf(p.id);
  return memo;
}

/**
 * Sort pieces bottom-to-top (ground first, higher tiers later) so upper pieces
 * render naturally over lower edges. Ties break by dependency depth, then left-to-right.
 */
export function sortPiecesBottomToTop(pieces: readonly PieceDef[]): PieceDef[] {
  const depths = computeDependencyDepths(pieces);

  return [...pieces].sort((a, b) => {
    const ra = pieceRectLU(a);
    const rb = pieceRectLU(b);

    // Larger bottom Y (closer to ground) draws first.
    const bottomDiff = (rb.y + rb.height) - (ra.y + ra.height);
    if (bottomDiff !== 0) return bottomDiff;

    // Lower dependency depth (supporting base / wall) draws first.
    const depthDiff = (depths.get(a.id) ?? 0) - (depths.get(b.id) ?? 0);
    if (depthDiff !== 0) return depthDiff;

    // Larger center Y draws first.
    const centerYDiff = (rb.y + rb.height / 2) - (ra.y + ra.height / 2);
    if (centerYDiff !== 0) return centerYDiff;

    // Deterministic left-to-right tiebreaker.
    const xDiff = ra.x - rb.x;
    if (xDiff !== 0) return xDiff;

    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/**
 * Deterministic positive integer seed for a sand piece's procedural grain texture.
 */
export function hashPieceSeed(levelId: number, pieceId: string): number {
  let h = (2166136261 ^ levelId) >>> 0;
  for (let i = 0; i < pieceId.length; i += 1) {
    h ^= pieceId.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h % 999983) + 1;
}

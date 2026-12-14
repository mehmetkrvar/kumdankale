/**
 * Pure level validator — zero React Native imports so it runs both in-app and under Node (tsx).
 * Verifies DAG acyclicity, board bounds, tray/id integrity, physical support, and piece counts.
 */
import { BOARD_COLS, BOARD_ROWS } from '../core/board';
import type { LevelValidationIssue } from '../core/contracts';
import { FLAT_TOP_KINDS, ROTATIONS, SHAPE_KINDS, rotatedCells } from '../core/geometry';
import type { LevelDef, PieceDef, Rotation, ShapeKind } from '../core/types';

/** Mandatory target piece counts for levels 1..10 (0-indexed by levelId - 1). */
export const EXPECTED_PIECE_COUNTS: readonly number[] = [1, 2, 4, 4, 3, 5, 6, 4, 7, 9] as const;

export const MAX_TRAY_ITEMS = 9;

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
  w: number;
  h: number;
}

const VALID_KINDS = new Set<string>(SHAPE_KINDS);
const VALID_ROTATIONS = new Set<number>(ROTATIONS);
const FLAT_TOP_SET = new Set<ShapeKind>(FLAT_TOP_KINDS);

/** Whether a piece's bottom edge is flat in the given rotation (required to rest stably). */
export function hasFlatBottom(kind: ShapeKind, rotation: Rotation): boolean {
  switch (kind) {
    case 'square':
    case 'rect':
      return true;
    case 'roof':
    case 'dome':
    case 'tower':
    case 'arch':
      return rotation === 0;
    case 'ramp':
      return rotation === 0 || rotation === 270;
  }
}

/** Whether a piece's top edge is flat and able to support other pieces. */
export function hasFlatTop(kind: ShapeKind, rotation: Rotation): boolean {
  if (!FLAT_TOP_SET.has(kind)) return false;
  if (kind === 'arch') return rotation === 0;
  return true;
}

/**
 * Horizontal [x0, x1] cell intervals along a piece's bottom row that actually touch support.
 * For an upright arch (rotation 0), only its two outer legs (width w/4 each) make contact.
 */
export function bottomContactSegments(piece: PieceDef): readonly [number, number][] {
  const { w } = rotatedCells(piece.kind, piece.rotation);
  const x0 = piece.pos.col;
  const x1 = x0 + w;
  if (piece.kind === 'arch' && piece.rotation === 0) {
    const legW = w / 4;
    return [
      [x0, x0 + legW],
      [x1 - legW, x1],
    ];
  }
  return [[x0, x1]];
}

/**
 * Vertical [y0, y1] solid edge interval on the left or right boundary of a piece's bbox,
 * or null if that boundary meets the bbox only at a corner / curved tip (length 0).
 */
function sideVerticalEdge(piece: PieceDef, box: Box, side: 'left' | 'right'): [number, number] | null {
  switch (piece.kind) {
    case 'square':
    case 'rect':
      return [box.top, box.bottom];
    case 'arch':
      return piece.rotation === 0 || piece.rotation === 180 ? [box.top, box.bottom] : null;
    case 'tower':
      if (piece.rotation === 0 || piece.rotation === 180) return [box.top, box.bottom];
      if (piece.rotation === 90) return side === 'left' ? [box.top, box.bottom] : null;
      return side === 'right' ? [box.top, box.bottom] : null;
    case 'ramp':
      // Local rot 0 has vertical leg on LEFT; CW 90 -> LEFT, 180 -> RIGHT, 270 -> RIGHT.
      if (piece.rotation === 0 || piece.rotation === 90) {
        return side === 'left' ? [box.top, box.bottom] : null;
      }
      return side === 'right' ? [box.top, box.bottom] : null;
    case 'roof':
    case 'dome':
      // Flat base becomes left edge at rot 90, right edge at rot 270; at rot 0/180 no vertical flat edge.
      if (piece.rotation === 90) return side === 'left' ? [box.top, box.bottom] : null;
      if (piece.rotation === 270) return side === 'right' ? [box.top, box.bottom] : null;
      return null;
  }
}

function overlapLength(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

/**
 * Returns the first uncovered sub-interval [gapStart, gapEnd] within [s0, s1]
 * not covered by the union of `intervals`, or null if fully covered.
 */
function findUncoveredGap(
  s0: number,
  s1: number,
  intervals: readonly [number, number][],
): [number, number] | null {
  const clipped: [number, number][] = [];
  for (const [a, b] of intervals) {
    const start = Math.max(a, s0);
    const end = Math.min(b, s1);
    if (start < end) clipped.push([start, end]);
  }
  clipped.sort((u, v) => u[0] - v[0] || u[1] - v[1]);

  let covered = s0;
  for (const [start, end] of clipped) {
    if (start > covered) {
      return [covered, start];
    }
    if (end > covered) {
      covered = end;
    }
    if (covered >= s1) return null;
  }
  return covered < s1 ? [covered, s1] : null;
}

function canonicalCycleKey(cycleNodes: readonly string[]): string {
  if (cycleNodes.length === 0) return '';
  let minIdx = 0;
  for (let i = 1; i < cycleNodes.length; i++) {
    if (cycleNodes[i] < cycleNodes[minIdx]) minIdx = i;
  }
  const rotated = [...cycleNodes.slice(minIdx), ...cycleNodes.slice(0, minIdx)];
  return rotated.join('->');
}

/**
 * Computes a deterministic valid build order (dependencies revealed before dependents)
 * via Kahn's algorithm, or returns null if the dependency graph contains a cycle or unknown dep.
 */
export function topologicalBuildOrder(level: LevelDef): string[] | null {
  const ids = level.pieces.map((p) => p.id);
  const idSet = new Set(ids);
  if (idSet.size !== ids.length) return null;

  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  const orderIndex = new Map<string, number>();

  level.pieces.forEach((p, idx) => {
    inDegree.set(p.id, 0);
    dependents.set(p.id, []);
    orderIndex.set(p.id, idx);
  });

  for (const piece of level.pieces) {
    const seenDeps = new Set<string>();
    for (const depId of piece.dependsOn) {
      if (!idSet.has(depId)) return null;
      if (seenDeps.has(depId)) continue;
      seenDeps.add(depId);
      inDegree.set(piece.id, (inDegree.get(piece.id) ?? 0) + 1);
      dependents.get(depId)!.push(piece.id);
    }
  }

  const ready: string[] = [];
  for (const piece of level.pieces) {
    if ((inDegree.get(piece.id) ?? 0) === 0) ready.push(piece.id);
  }

  const result: string[] = [];
  while (ready.length > 0) {
    // Stable ordering: prefer pieces lower on the board first, then definition order.
    ready.sort((a, b) => (orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0));
    const current = ready.shift()!;
    result.push(current);
    for (const next of dependents.get(current) ?? []) {
      const deg = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, deg);
      if (deg === 0) ready.push(next);
    }
  }

  return result.length === level.pieces.length ? result : null;
}

/** Validates an array of LevelDef objects and returns every structural & physical issue found. */
export function validateLevels(levels: LevelDef[]): LevelValidationIssue[] {
  const issues: LevelValidationIssue[] = [];
  const seenLevelIds = new Set<number>();

  for (const level of levels) {
    const levelId = level.id;

    if (seenLevelIds.has(levelId)) {
      issues.push({
        levelId,
        code: 'duplicate-id',
        message: `Duplicate level id ${levelId}.`,
      });
    } else {
      seenLevelIds.add(levelId);
    }

    // 1. Piece count check for canonical levels 1..10 (and non-empty for any level).
    if (levelId >= 1 && levelId <= EXPECTED_PIECE_COUNTS.length) {
      const expected = EXPECTED_PIECE_COUNTS[levelId - 1];
      if (level.pieces.length !== expected) {
        issues.push({
          levelId,
          code: 'piece-count',
          message: `Level ${levelId} must have exactly ${expected} piece(s), found ${level.pieces.length}.`,
        });
      }
    } else if (level.pieces.length === 0) {
      issues.push({
        levelId,
        code: 'piece-count',
        message: `Level ${levelId} has 0 pieces.`,
      });
    }

    // 2. Duplicate IDs (pieces & tray).
    const pieceById = new Map<string, PieceDef>();
    for (const piece of level.pieces) {
      if (!piece.id || piece.id.trim().length === 0) {
        issues.push({
          levelId,
          code: 'duplicate-id',
          message: `Piece has an empty id.`,
        });
      } else if (pieceById.has(piece.id)) {
        issues.push({
          levelId,
          code: 'duplicate-id',
          message: `Duplicate piece id "${piece.id}".`,
        });
      } else {
        pieceById.set(piece.id, piece);
      }
    }

    const seenTrayIds = new Set<string>();
    for (const item of level.tray) {
      if (!item.id || item.id.trim().length === 0) {
        issues.push({
          levelId,
          code: 'duplicate-id',
          message: `Tray item has an empty id.`,
        });
      } else if (seenTrayIds.has(item.id)) {
        issues.push({
          levelId,
          code: 'duplicate-id',
          message: `Duplicate tray id "${item.id}".`,
        });
      } else {
        seenTrayIds.add(item.id);
      }
    }

    // 3. Bounds, integer positions, valid shape kinds & rotations (pieces and tray).
    const validBoxes = new Map<string, { piece: PieceDef; box: Box }>();
    const validPieceList: { piece: PieceDef; box: Box }[] = [];

    for (const piece of level.pieces) {
      let geometryValid = true;

      if (!VALID_KINDS.has(piece.kind)) {
        issues.push({
          levelId,
          code: 'out-of-bounds',
          message: `Piece "${piece.id}" has unknown shape kind "${String(piece.kind)}".`,
        });
        geometryValid = false;
      }

      if (!VALID_ROTATIONS.has(piece.rotation)) {
        issues.push({
          levelId,
          code: 'out-of-bounds',
          message: `Piece "${piece.id}" has invalid rotation ${String(piece.rotation)} (must be 0, 90, 180, or 270).`,
        });
        geometryValid = false;
      }

      if (!Number.isInteger(piece.pos.col) || !Number.isInteger(piece.pos.row)) {
        issues.push({
          levelId,
          code: 'out-of-bounds',
          message: `Piece "${piece.id}" position (${piece.pos.col}, ${piece.pos.row}) must be integers.`,
        });
        geometryValid = false;
      }

      if (geometryValid) {
        const { w, h } = rotatedCells(piece.kind, piece.rotation);
        const box: Box = {
          left: piece.pos.col,
          right: piece.pos.col + w,
          top: piece.pos.row,
          bottom: piece.pos.row + h,
          w,
          h,
        };

        if (box.left < 0 || box.top < 0 || box.right > BOARD_COLS || box.bottom > BOARD_ROWS) {
          issues.push({
            levelId,
            code: 'out-of-bounds',
            message: `Piece "${piece.id}" bbox [${box.left}..${box.right}]x[${box.top}..${box.bottom}] exceeds board 0..${BOARD_COLS}x0..${BOARD_ROWS}.`,
          });
        }

        const entry = { piece, box };
        validPieceList.push(entry);
        if (!validBoxes.has(piece.id)) {
          validBoxes.set(piece.id, entry);
        }
      }
    }

    for (const item of level.tray) {
      if (!VALID_ROTATIONS.has(item.rotation)) {
        issues.push({
          levelId,
          code: 'out-of-bounds',
          message: `Tray item "${item.id}" has invalid rotation ${String(item.rotation)} (must be 0, 90, 180, or 270).`,
        });
      }
    }

    // 4. Tray multiset match & max tray size.
    if (level.tray.length > MAX_TRAY_ITEMS) {
      issues.push({
        levelId,
        code: 'tray-mismatch',
        message: `Tray has ${level.tray.length} items, exceeding max ${MAX_TRAY_ITEMS}.`,
      });
    }

    const pieceCounts = new Map<string, number>();
    const trayCounts = new Map<string, number>();
    for (const p of level.pieces) {
      pieceCounts.set(p.kind, (pieceCounts.get(p.kind) ?? 0) + 1);
    }
    for (const t of level.tray) {
      trayCounts.set(t.kind, (trayCounts.get(t.kind) ?? 0) + 1);
    }

    const allKinds = new Set<string>([...pieceCounts.keys(), ...trayCounts.keys()]);
    for (const kind of allKinds) {
      const pCount = pieceCounts.get(kind) ?? 0;
      const tCount = trayCounts.get(kind) ?? 0;
      if (pCount !== tCount) {
        issues.push({
          levelId,
          code: 'tray-mismatch',
          message: `Kind "${kind}" mismatch: ${pCount} target piece(s) vs ${tCount} tray mold(s).`,
        });
      }
    }

    // 5. Unknown dependencies.
    for (const piece of level.pieces) {
      for (const depId of piece.dependsOn) {
        if (!pieceById.has(depId)) {
          issues.push({
            levelId,
            code: 'unknown-dependency',
            message: `Piece "${piece.id}" depends on unknown piece "${depId}".`,
          });
        }
      }
    }

    // 6. Circular dependency detection (3-color DFS with exact cycle extraction).
    const color = new Map<string, 0 | 1 | 2>();
    const stack: string[] = [];
    const stackIndex = new Map<string, number>();
    const reportedCycles = new Set<string>();

    const dfs = (uId: string): void => {
      color.set(uId, 1);
      stackIndex.set(uId, stack.length);
      stack.push(uId);

      const u = pieceById.get(uId);
      if (u) {
        for (const depId of u.dependsOn) {
          if (!pieceById.has(depId)) continue;
          const depColor = color.get(depId) ?? 0;
          if (depColor === 1) {
            const startIdx = stackIndex.get(depId) ?? 0;
            const cycleNodes = stack.slice(startIdx);
            const key = canonicalCycleKey(cycleNodes);
            if (!reportedCycles.has(key)) {
              reportedCycles.add(key);
              const path = [...cycleNodes, depId].join(' -> ');
              issues.push({
                levelId,
                code: 'circular-dependency',
                message: `Circular dependency detected: ${path}.`,
              });
            }
          } else if (depColor === 0) {
            dfs(depId);
          }
        }
      }

      stack.pop();
      stackIndex.delete(uId);
      color.set(uId, 2);
    };

    for (const piece of level.pieces) {
      if ((color.get(piece.id) ?? 0) === 0) {
        dfs(piece.id);
      }
    }

    // 7. Bounding-box interior overlap check.
    for (let i = 0; i < validPieceList.length; i++) {
      const a = validPieceList[i];
      for (let j = i + 1; j < validPieceList.length; j++) {
        const b = validPieceList[j];
        const overlaps =
          a.box.left < b.box.right &&
          b.box.left < a.box.right &&
          a.box.top < b.box.bottom &&
          b.box.top < a.box.bottom;
        if (overlaps) {
          issues.push({
            levelId,
            code: 'overlap',
            message: `Pieces "${a.piece.id}" and "${b.piece.id}" have overlapping bounding boxes.`,
          });
        }
      }
    }

    // 8. Physical support (flat bottom + ground/full flat-top coverage) & dependsOn consistency.
    for (const entry of validPieceList) {
      const { piece, box } = entry;

      // 8a. Resting piece's own bottom must be flat in its rotation.
      if (!hasFlatBottom(piece.kind, piece.rotation)) {
        issues.push({
          levelId,
          code: 'unsupported',
          message: `Piece "${piece.id}" (${piece.kind} rot ${piece.rotation}) does not have a flat bottom.`,
        });
      }

      const contactSegs = bottomContactSegments(piece);

      // 8b. Ground or full coverage of every bottom contact segment by FLAT_TOP_KINDS beneath.
      if (box.bottom < BOARD_ROWS) {
        const flatTopSupportIntervals: [number, number][] = [];
        for (const other of validPieceList) {
          if (other.piece.id === piece.id) continue;
          if (other.box.top === box.bottom && hasFlatTop(other.piece.kind, other.piece.rotation)) {
            flatTopSupportIntervals.push([other.box.left, other.box.right]);
          }
        }

        for (const [s0, s1] of contactSegs) {
          const gap = findUncoveredGap(s0, s1, flatTopSupportIntervals);
          if (gap !== null) {
            issues.push({
              levelId,
              code: 'unsupported',
              message: `Piece "${piece.id}" bottom contact [${s0}..${s1}] at row ${box.bottom} has unsupported gap [${gap[0]}..${gap[1]}].`,
            });
          }
        }
      }

      // 8c. bad-support (Direction A): every piece directly beneath touching bottom contact MUST be in dependsOn.
      const depSet = new Set<string>();
      for (const depId of piece.dependsOn) {
        if (depSet.has(depId)) {
          issues.push({
            levelId,
            code: 'bad-support',
            message: `Piece "${piece.id}" lists duplicate dependency "${depId}".`,
          });
        }
        depSet.add(depId);
      }

      if (box.bottom < BOARD_ROWS) {
        for (const other of validPieceList) {
          if (other.piece.id === piece.id) continue;
          if (other.box.top !== box.bottom) continue;
          const touchesContact = contactSegs.some(
            ([s0, s1]) => overlapLength(other.box.left, other.box.right, s0, s1) > 0,
          );
          if (touchesContact && !depSet.has(other.piece.id)) {
            issues.push({
              levelId,
              code: 'bad-support',
              message: `Piece "${piece.id}" rests on "${other.piece.id}" at row ${box.bottom} but omits it from dependsOn.`,
            });
          }
        }
      }

      // 8d. bad-support (Direction B): every dependsOn entry must physically touch beneath or side-by-side.
      for (const depId of depSet) {
        if (depId === piece.id) continue; // Self-loop already reported as circular-dependency.
        const depEntry = validBoxes.get(depId);
        if (!depEntry) continue; // Unknown dependency already reported.

        const dep = depEntry.piece;
        const depBox = depEntry.box;

        const touchesBeneath =
          depBox.top === box.bottom &&
          contactSegs.some(([s0, s1]) => overlapLength(depBox.left, depBox.right, s0, s1) > 0);

        let touchesSideBySide = false;
        if (depBox.right === box.left) {
          const depRightEdge = sideVerticalEdge(dep, depBox, 'right');
          const pieceLeftEdge = sideVerticalEdge(piece, box, 'left');
          if (
            depRightEdge &&
            pieceLeftEdge &&
            overlapLength(depRightEdge[0], depRightEdge[1], pieceLeftEdge[0], pieceLeftEdge[1]) > 0
          ) {
            touchesSideBySide = true;
          }
        } else if (box.right === depBox.left) {
          const pieceRightEdge = sideVerticalEdge(piece, box, 'right');
          const depLeftEdge = sideVerticalEdge(dep, depBox, 'left');
          if (
            pieceRightEdge &&
            depLeftEdge &&
            overlapLength(pieceRightEdge[0], pieceRightEdge[1], depLeftEdge[0], depLeftEdge[1]) > 0
          ) {
            touchesSideBySide = true;
          }
        }

        if (!touchesBeneath && !touchesSideBySide) {
          issues.push({
            levelId,
            code: 'bad-support',
            message: `Piece "${piece.id}" depends on "${depId}", which neither supports it beneath nor shares a positive-length vertical edge.`,
          });
        }
      }
    }
  }

  return issues;
}

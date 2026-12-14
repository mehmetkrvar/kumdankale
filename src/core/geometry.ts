/**
 * LOCKED SHARED CONTRACT — canonical shape geometry. Render, gameplay and the level
 * validator MUST all derive sizes/outlines from here so pieces fit without gaps.
 *
 * Every shape is defined at rotation 0 inside a local box (0,0)-(w,h) in LU,
 * where w = SHAPE_CELLS[kind].w * CELL and h = SHAPE_CELLS[kind].h * CELL.
 * Local outlines at rotation 0 (y-down):
 *  - square : full box.
 *  - rect   : full box (horizontal, 6 x 2 cells).
 *  - roof   : triangle (0,h) → (w/2,0) → (w,h). Apex up, flat base.
 *  - ramp   : right triangle (0,0) → (0,h) → (w,h). Right angle at BOTTOM-LEFT,
 *             vertical leg on the LEFT, slope descends to the right.
 *             Rotating clockwise moves the right-angle corner BL → TL (90) → TR (180) → BR (270).
 *             So a ramp leaning on a wall to its RIGHT (slope descending left) is rotation 270.
 *  - arch   : full box MINUS an opening = rect [w/4, 3w/4] x [h*3/4, h]  ∪  upper half-disc
 *             centered (w/2, h*3/4) with radius w/4. Legs are w/4 wide, top beam is
 *             h - h/4 - w/4 thick (= 1 cell for 8x4). Bottom contact = the two legs only.
 *  - dome   : upper half-disc centered (w/2, h) radius w/2 (w = 2h). Flat side down.
 *  - tower  : body [0,w] x [h/3,h] plus 3 merlons on top: [0,w/5], [2w/5,3w/5], [4w/5,w] x [0,h/3].
 *
 * Only kinds in FLAT_TOP_KINDS can support a piece resting on top of them.
 * All functions are worklet-safe (usable from Reanimated UI-thread callbacks).
 */
import { BOARD_RECT, CELL } from './board';
import type { PieceDef, RectLU, Rotation, ShapeKind, Vec2 } from './types';

export const SHAPE_KINDS: readonly ShapeKind[] = [
  'square',
  'rect',
  'roof',
  'ramp',
  'arch',
  'dome',
  'tower',
] as const;

/** Unrotated (rotation 0) bounding box size in CELLS. */
export const SHAPE_CELLS: Record<ShapeKind, { w: number; h: number }> = {
  square: { w: 4, h: 4 },
  rect: { w: 6, h: 2 },
  roof: { w: 4, h: 3 },
  ramp: { w: 4, h: 4 },
  arch: { w: 8, h: 4 },
  dome: { w: 4, h: 2 },
  tower: { w: 4, h: 3 },
};

/**
 * Rotational symmetry step in degrees: a mold at rotation r fits a slot of rotation t
 * iff (r - t) mod 360 is a multiple of this step.
 * square → 90 (4 valid orientations), rect → 180 (2), everything else → 360 (exact only).
 */
export const SYMMETRY_STEP: Record<ShapeKind, 90 | 180 | 360> = {
  square: 90,
  rect: 180,
  roof: 360,
  ramp: 360,
  arch: 360,
  dome: 360,
  tower: 360,
};

/** Kinds whose top edge is flat and can carry another piece. */
export const FLAT_TOP_KINDS: readonly ShapeKind[] = ['square', 'rect', 'arch'] as const;

export const ROTATIONS: readonly Rotation[] = [0, 90, 180, 270] as const;

export function nextRotation(r: Rotation): Rotation {
  'worklet';
  return ((r + 90) % 360) as Rotation;
}

export function normalizeRotation(deg: number): Rotation {
  'worklet';
  const n = (((Math.round(deg / 90) * 90) % 360) + 360) % 360;
  return n as Rotation;
}

export function isRotationAccepted(kind: ShapeKind, current: Rotation, target: Rotation): boolean {
  'worklet';
  const step = SYMMETRY_STEP[kind];
  const diff = (((current - target) % 360) + 360) % 360;
  return diff % step === 0;
}

/** Unrotated local box size in LU. */
export function shapeSizeLU(kind: ShapeKind): { w: number; h: number } {
  'worklet';
  const c = SHAPE_CELLS[kind];
  return { w: c.w * CELL, h: c.h * CELL };
}

/** Bounding-box size in CELLS after rotation (90/270 swap w and h). */
export function rotatedCells(kind: ShapeKind, rotation: Rotation): { w: number; h: number } {
  'worklet';
  const c = SHAPE_CELLS[kind];
  return rotation === 90 || rotation === 270 ? { w: c.h, h: c.w } : { w: c.w, h: c.h };
}

/** Scene-space (LU) bounding rect of a placed target piece. */
export function pieceRectLU(piece: PieceDef): RectLU {
  'worklet';
  const s = rotatedCells(piece.kind, piece.rotation);
  return {
    x: BOARD_RECT.x + piece.pos.col * CELL,
    y: BOARD_RECT.y + piece.pos.row * CELL,
    width: s.w * CELL,
    height: s.h * CELL,
  };
}

/** Scene-space (LU) center of a target piece — molds snap their center to this point. */
export function pieceCenterLU(piece: PieceDef): Vec2 {
  'worklet';
  const r = pieceRectLU(piece);
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}

/**
 * Skia/RN transform list that draws a rotation-0 local-box shape (size shapeSizeLU(kind))
 * rotated by `rotation` with its center at (cx, cy). Rotation in radians for Skia.
 * Usage (Skia): <Group transform={shapeTransform(kind, rot, cx, cy)}> <SandPieceShape .../> </Group>
 */
export function shapeTransform(
  kind: ShapeKind,
  rotation: number,
  cx: number,
  cy: number,
): ({ translateX: number } | { translateY: number } | { rotate: number })[] {
  'worklet';
  const { w, h } = shapeSizeLU(kind);
  return [
    { translateX: cx },
    { translateY: cy },
    { rotate: (rotation * Math.PI) / 180 },
    { translateX: -w / 2 },
    { translateY: -h / 2 },
  ];
}

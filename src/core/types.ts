/**
 * LOCKED SHARED CONTRACT — owned by the Lead Architect.
 * Sub-agents must NOT edit anything under src/core/. Request changes instead.
 *
 * COORDINATE SYSTEM (all game logic + level data):
 *  - "Logical units" (LU): a fixed virtual scene of SCENE_W x SCENE_H (see board.ts),
 *    origin top-left, +x right, +y DOWN. Converted to device pixels by a single
 *    uniform scale (aspect-fit) — see scene.ts.
 *  - "Cells": the build board is a grid of BOARD_COLS x BOARD_ROWS cells, each CELL LU.
 *    Level pieces are positioned in cells (integers). Row 0 is the TOP row; the ground
 *    line is the bottom edge of the last row (i.e. pos.row + height === BOARD_ROWS).
 *  - Rotation is CLOCKWISE in degrees (screen space, y-down), one of 0 | 90 | 180 | 270.
 *    A piece always rotates about the CENTER of its bounding box.
 */

/** The 7 geometric mold kinds. */
export type ShapeKind =
  | 'square' // Kare blok
  | 'rect' // Uzun dikdörtgen (horizontal at rotation 0)
  | 'roof' // İkizkenar çatı üçgeni (apex up at rotation 0)
  | 'ramp' // Dik üçgen rampa (right angle bottom-left at rotation 0)
  | 'arch' // Kemerli kapı / köprü (opening at bottom center)
  | 'dome' // Yarım daire kubbe (flat side down at rotation 0)
  | 'tower'; // Mazgallı kale burcu (crenellations on top at rotation 0)

export type Rotation = 0 | 90 | 180 | 270;

/** Plastic mold colors (bright toy palette). Hex values live in theme.ts. */
export type MoldColor = 'red' | 'blue' | 'yellow' | 'green' | 'orange' | 'purple' | 'pink';

/** Integer cell coordinates of the TOP-LEFT of a bounding box. */
export interface CellPos {
  col: number;
  row: number;
}

/** A point in logical units. */
export interface Vec2 {
  x: number;
  y: number;
}

/** Axis-aligned rect in logical units. */
export interface RectLU {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One target slot (silhouette) of the castle on the board. */
export interface PieceDef {
  /** Unique within the level, e.g. "base-left". */
  id: string;
  kind: ShapeKind;
  /** Required final rotation. Symmetry-equivalent rotations are also accepted (geometry.ts). */
  rotation: Rotation;
  /** Top-left of the ROTATED bounding box, in cells. */
  pos: CellPos;
  /**
   * Ids of pieces that must be REVEALED (popped out of the mold) before this one can be placed.
   * Every piece not resting on the ground must depend on the piece(s) directly beneath it.
   * Lateral supports (e.g. a ramp leaning on a wall) are also allowed. Must be acyclic.
   */
  dependsOn: string[];
}

/** One plastic mold waiting in the tray at level start. */
export interface TrayItemDef {
  /** Unique within the level, e.g. "m1". */
  id: string;
  kind: ShapeKind;
  /** Orientation the mold has when the level starts (child may need to tap-rotate it). */
  rotation: Rotation;
  /** Optional explicit color; defaults to DEFAULT_MOLD_COLOR[kind] (theme.ts). */
  color?: MoldColor;
}

export interface LevelDef {
  /** 1-based level number (1..10). */
  id: number;
  /** Target castle pieces. */
  pieces: PieceDef[];
  /** Molds in the tray. Multiset of kinds must equal that of `pieces`. */
  tray: TrayItemDef[];
  /** Level 1 only: show the animated hand tutorial. */
  tutorial?: boolean;
  /** Level 10: extra-large celebration. */
  finale?: boolean;
}

/** Runtime state of a mold during play. */
export type MoldPhase =
  | 'tray' // resting in the tray
  | 'dragging' // under the finger
  | 'placed' // locked into a slot, pulsing, waiting for the pop tap
  | 'revealed'; // mold lifted away, sand piece visible (terminal)

export interface LevelResult {
  levelId: number;
  /** Number of wobble (unsupported placement) failures. */
  mistakes: number;
  stars: 1 | 2 | 3;
}

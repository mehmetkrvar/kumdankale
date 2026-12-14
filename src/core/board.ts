/**
 * LOCKED SHARED CONTRACT — virtual scene & board layout in LOGICAL UNITS (LU).
 *
 *   y=0    ┌──────────────────────────┐
 *          │  SEA / HUD  (0..310)     │  turquoise shore, foam, icon buttons, stars
 *   y=310  ├──────────────────────────┤
 *          │  BOARD (sand pit)        │  24 x 24 cells of 40 LU = 960 x 960 LU
 *          │  grid origin (20, 330)   │  ground line at y = 1290
 *   y=1310 ├──────────────────────────┤
 *          │  TRAY (plastic molds)    │  y 1330 .. 1780
 *   y=1800 └──────────────────────────┘
 *          x=0                    x=1000
 */
import type { RectLU } from './types';

export const SCENE_W = 1000;
export const SCENE_H = 1800;

/** Top band: sea, foam and HUD controls. */
export const SEA_RECT: RectLU = { x: 0, y: 0, width: SCENE_W, height: 310 };

/** HUD row inside the sea band (icon buttons live here). */
export const HUD_RECT: RectLU = { x: 24, y: 24, width: SCENE_W - 48, height: 120 };

/** Edge length of one board cell in LU. */
export const CELL = 40;
export const BOARD_COLS = 24;
export const BOARD_ROWS = 24;

/** The build grid (sand pit). */
export const BOARD_RECT: RectLU = {
  x: 20,
  y: 330,
  width: BOARD_COLS * CELL, // 960
  height: BOARD_ROWS * CELL, // 960
};

/** y of the ground line (bottom of the board grid). */
export const GROUND_Y = BOARD_RECT.y + BOARD_RECT.height; // 1290

/** Visual sand-pit frame around the grid (slightly larger than BOARD_RECT). */
export const PIT_RECT: RectLU = { x: 8, y: 318, width: 984, height: 992 };

/** Mold tray region. */
export const TRAY_RECT: RectLU = { x: 20, y: 1330, width: 960, height: 450 };

/** Max distance (LU) between a dropped mold's center and a slot's center to count as "near". */
export const SNAP_RADIUS = 95;

/** Max scale at which molds are displayed while resting in the tray (board scale = 1). */
export const TRAY_MOLD_MAX_SCALE = 0.75;

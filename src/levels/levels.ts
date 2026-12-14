/**
 * The 10 handcrafted sandcastle levels for "Kalıp Ustası: Kumdan Kale".
 * Pure data — zero React Native imports.
 *
 * Board grid: 24 x 24 cells (col 0..23, row 0..23). Horizontal center is col 12.
 * Ground line is row 24 (pos.row + rotatedHeight === 24).
 */
import type { LevelDef } from '../core/types';

export const LEVEL_COUNT = 10;

export const LEVELS: LevelDef[] = [
  /* ─── Level 1: Tutorial (1 piece) ───────────────────────────────────────────
   * Single centered square on the ground so the child learns drag-snap-pop.
   */
  {
    id: 1,
    tutorial: true,
    pieces: [
      {
        id: 'base',
        kind: 'square',
        rotation: 0,
        pos: { col: 10, row: 20 },
        dependsOn: [],
      },
    ],
    tray: [{ id: 'm1', kind: 'square', rotation: 0, color: 'red' }],
  },

  /* ─── Level 2: Vertical stack (2 pieces) ────────────────────────────────────
   * Square base with a pointed roof directly on top (introduces vertical dependency).
   */
  {
    id: 2,
    pieces: [
      {
        id: 'base',
        kind: 'square',
        rotation: 0,
        pos: { col: 10, row: 20 },
        dependsOn: [],
      },
      {
        id: 'roof',
        kind: 'roof',
        rotation: 0,
        pos: { col: 10, row: 17 },
        dependsOn: ['base'],
      },
    ],
    tray: [
      { id: 'm1', kind: 'square', rotation: 0, color: 'red' },
      { id: 'm2', kind: 'roof', rotation: 0, color: 'yellow' },
    ],
  },

  /* ─── Level 3: Twin towers (4 pieces) ───────────────────────────────────────
   * Two side-by-side squares [8..12] & [12..16] each topped with a roof.
   * Tray is shuffled (roofs interleaved ahead of squares).
   */
  {
    id: 3,
    pieces: [
      {
        id: 'left-base',
        kind: 'square',
        rotation: 0,
        pos: { col: 8, row: 20 },
        dependsOn: [],
      },
      {
        id: 'right-base',
        kind: 'square',
        rotation: 0,
        pos: { col: 12, row: 20 },
        dependsOn: [],
      },
      {
        id: 'left-roof',
        kind: 'roof',
        rotation: 0,
        pos: { col: 8, row: 17 },
        dependsOn: ['left-base'],
      },
      {
        id: 'right-roof',
        kind: 'roof',
        rotation: 0,
        pos: { col: 12, row: 17 },
        dependsOn: ['right-base'],
      },
    ],
    tray: [
      { id: 'm1', kind: 'roof', rotation: 0, color: 'yellow' },
      { id: 'm2', kind: 'square', rotation: 0, color: 'blue' },
      { id: 'm3', kind: 'roof', rotation: 0, color: 'orange' },
      { id: 'm4', kind: 'square', rotation: 0, color: 'red' },
    ],
  },

  /* ─── Level 4: Castle gate / multi-dependency (4 pieces) ────────────────────
   * Two vertical rect columns (2x6, rot 90) at [8..10] & [14..16] supporting an
   * 8x4 arch [8..16] on its two 2-cell legs, crowned by a centered dome [10..14].
   * Columns arrive already vertical (rot 90); rotation puzzles begin in Level 5.
   */
  {
    id: 4,
    pieces: [
      {
        id: 'col-left',
        kind: 'rect',
        rotation: 90,
        pos: { col: 8, row: 18 },
        dependsOn: [],
      },
      {
        id: 'col-right',
        kind: 'rect',
        rotation: 90,
        pos: { col: 14, row: 18 },
        dependsOn: [],
      },
      {
        id: 'gate-arch',
        kind: 'arch',
        rotation: 0,
        pos: { col: 8, row: 14 },
        dependsOn: ['col-left', 'col-right'],
      },
      {
        id: 'top-dome',
        kind: 'dome',
        rotation: 0,
        pos: { col: 10, row: 12 },
        dependsOn: ['gate-arch'],
      },
    ],
    tray: [
      { id: 'm1', kind: 'dome', rotation: 0, color: 'purple' },
      { id: 'm2', kind: 'rect', rotation: 90, color: 'blue' },
      { id: 'm3', kind: 'arch', rotation: 0, color: 'orange' },
      { id: 'm4', kind: 'rect', rotation: 90, color: 'green' },
    ],
  },

  /* ─── Level 5: First 90° rotation (3 pieces) ────────────────────────────────
   * Watchtower: two vertical rects (rot 90, 2x6) side by side at [10..12] & [12..14]
   * arriving HORIZONTAL (rot 0) in the tray, topped by a crenellated tower [10..14].
   */
  {
    id: 5,
    pieces: [
      {
        id: 'pillar-left',
        kind: 'rect',
        rotation: 90,
        pos: { col: 10, row: 18 },
        dependsOn: [],
      },
      {
        id: 'pillar-right',
        kind: 'rect',
        rotation: 90,
        pos: { col: 12, row: 18 },
        dependsOn: [],
      },
      {
        id: 'crown-tower',
        kind: 'tower',
        rotation: 0,
        pos: { col: 10, row: 15 },
        dependsOn: ['pillar-left', 'pillar-right'],
      },
    ],
    tray: [
      { id: 'm1', kind: 'tower', rotation: 0, color: 'pink' },
      { id: 'm2', kind: 'rect', rotation: 0, color: 'blue' },
      { id: 'm3', kind: 'rect', rotation: 0, color: 'yellow' },
    ],
  },

  /* ─── Level 6: Wide fortress (5 pieces) ─────────────────────────────────────
   * Ground wall: square [4..8] + arch gate [8..16] + square [16..20],
   * central keep square [10..14] on the arch, dome [10..14] on the keep.
   * Arch & dome arrive rotated wrong to reinforce tap-to-rotate.
   */
  {
    id: 6,
    pieces: [
      {
        id: 'wall-left',
        kind: 'square',
        rotation: 0,
        pos: { col: 4, row: 20 },
        dependsOn: [],
      },
      {
        id: 'gate-arch',
        kind: 'arch',
        rotation: 0,
        pos: { col: 8, row: 20 },
        dependsOn: [],
      },
      {
        id: 'wall-right',
        kind: 'square',
        rotation: 0,
        pos: { col: 16, row: 20 },
        dependsOn: [],
      },
      {
        id: 'keep-block',
        kind: 'square',
        rotation: 0,
        pos: { col: 10, row: 16 },
        dependsOn: ['gate-arch'],
      },
      {
        id: 'keep-dome',
        kind: 'dome',
        rotation: 0,
        pos: { col: 10, row: 14 },
        dependsOn: ['keep-block'],
      },
    ],
    tray: [
      { id: 'm1', kind: 'dome', rotation: 270, color: 'purple' },
      { id: 'm2', kind: 'square', rotation: 0, color: 'red' },
      { id: 'm3', kind: 'arch', rotation: 180, color: 'orange' },
      { id: 'm4', kind: 'square', rotation: 0, color: 'green' },
      { id: 'm5', kind: 'square', rotation: 0, color: 'blue' },
    ],
  },

  /* ─── Level 7: Stepped pyramid 3-2-1 (6 pieces) ─────────────────────────────
   * Six squares in a 3-2-1 pyramid [6..18]: every upper block bridges two blocks below.
   */
  {
    id: 7,
    pieces: [
      {
        id: 'b1',
        kind: 'square',
        rotation: 0,
        pos: { col: 6, row: 20 },
        dependsOn: [],
      },
      {
        id: 'b2',
        kind: 'square',
        rotation: 0,
        pos: { col: 10, row: 20 },
        dependsOn: [],
      },
      {
        id: 'b3',
        kind: 'square',
        rotation: 0,
        pos: { col: 14, row: 20 },
        dependsOn: [],
      },
      {
        id: 'm1',
        kind: 'square',
        rotation: 0,
        pos: { col: 8, row: 16 },
        dependsOn: ['b1', 'b2'],
      },
      {
        id: 'm2',
        kind: 'square',
        rotation: 0,
        pos: { col: 12, row: 16 },
        dependsOn: ['b2', 'b3'],
      },
      {
        id: 'top',
        kind: 'square',
        rotation: 0,
        pos: { col: 10, row: 12 },
        dependsOn: ['m1', 'm2'],
      },
    ],
    tray: [
      { id: 'm1', kind: 'square', rotation: 0, color: 'purple' },
      { id: 'm2', kind: 'square', rotation: 0, color: 'yellow' },
      { id: 'm3', kind: 'square', rotation: 0, color: 'red' },
      { id: 'm4', kind: 'square', rotation: 0, color: 'green' },
      { id: 'm5', kind: 'square', rotation: 0, color: 'orange' },
      { id: 'm6', kind: 'square', rotation: 0, color: 'blue' },
    ],
  },

  /* ─── Level 8: Sloped ramparts / direction puzzle (4 pieces) ────────────────
   * 2-storey central square tower [10..14] flanked by two ground ramps leaning
   * laterally on the bottom square: left rot 270 [6..10], right rot 0 [14..18].
   * Tray ramps arrive in different wrong rotations (90 and 180).
   */
  {
    id: 8,
    pieces: [
      {
        id: 'tower-bottom',
        kind: 'square',
        rotation: 0,
        pos: { col: 10, row: 20 },
        dependsOn: [],
      },
      {
        id: 'tower-top',
        kind: 'square',
        rotation: 0,
        pos: { col: 10, row: 16 },
        dependsOn: ['tower-bottom'],
      },
      {
        id: 'ramp-left',
        kind: 'ramp',
        rotation: 270,
        pos: { col: 6, row: 20 },
        dependsOn: ['tower-bottom'],
      },
      {
        id: 'ramp-right',
        kind: 'ramp',
        rotation: 0,
        pos: { col: 14, row: 20 },
        dependsOn: ['tower-bottom'],
      },
    ],
    tray: [
      { id: 'm1', kind: 'ramp', rotation: 90, color: 'green' },
      { id: 'm2', kind: 'square', rotation: 0, color: 'red' },
      { id: 'm3', kind: 'ramp', rotation: 180, color: 'orange' },
      { id: 'm4', kind: 'square', rotation: 0, color: 'blue' },
    ],
  },

  /* ─── Level 9: Double-arch palace (3 layers, 7 pieces) ──────────────────────
   * Layer 1 (ground): two side-by-side arches [4..12] & [12..20].
   * Layer 2: twin vertical rect columns [10..12] & [12..14] (arrive horizontal!)
   *          flanked by flying-buttress ramps [6..10] (rot 270) & [14..18] (rot 0)
   *          that depend both on the arch beneath and the column beside them.
   * Layer 3: pointed palace roof spire [10..14] bridging both columns.
   */
  {
    id: 9,
    pieces: [
      {
        id: 'arch-left',
        kind: 'arch',
        rotation: 0,
        pos: { col: 4, row: 20 },
        dependsOn: [],
      },
      {
        id: 'arch-right',
        kind: 'arch',
        rotation: 0,
        pos: { col: 12, row: 20 },
        dependsOn: [],
      },
      {
        id: 'col-left',
        kind: 'rect',
        rotation: 90,
        pos: { col: 10, row: 14 },
        dependsOn: ['arch-left'],
      },
      {
        id: 'col-right',
        kind: 'rect',
        rotation: 90,
        pos: { col: 12, row: 14 },
        dependsOn: ['arch-right'],
      },
      {
        id: 'ramp-left',
        kind: 'ramp',
        rotation: 270,
        pos: { col: 6, row: 16 },
        dependsOn: ['arch-left', 'col-left'],
      },
      {
        id: 'ramp-right',
        kind: 'ramp',
        rotation: 0,
        pos: { col: 14, row: 16 },
        dependsOn: ['arch-right', 'col-right'],
      },
      {
        id: 'spire-roof',
        kind: 'roof',
        rotation: 0,
        pos: { col: 10, row: 11 },
        dependsOn: ['col-left', 'col-right'],
      },
    ],
    tray: [
      { id: 'm1', kind: 'roof', rotation: 180, color: 'yellow' },
      { id: 'm2', kind: 'ramp', rotation: 90, color: 'green' },
      { id: 'm3', kind: 'rect', rotation: 0, color: 'blue' },
      { id: 'm4', kind: 'arch', rotation: 0, color: 'orange' },
      { id: 'm5', kind: 'ramp', rotation: 180, color: 'pink' },
      { id: 'm6', kind: 'rect', rotation: 0, color: 'purple' },
      { id: 'm7', kind: 'arch', rotation: 270, color: 'red' },
    ],
  },

  /* ─── Level 10: Finale — Grand beach castle (9 pieces, symmetric) ───────────
   * Full 24-cell-wide symmetrical fortress:
   * Layer 1 (ground): ramp [0..4] + wall [4..8] + arch gate [8..16] + wall [16..20] + ramp [20..24].
   * Layer 2 (stepped): crenellated towers [6..10] & [14..18] (each bridging a wall + the arch)
   *                    flanking the central keep square [10..14].
   * Layer 3 (crown): royal dome [10..14] atop the keep.
   */
  {
    id: 10,
    finale: true,
    pieces: [
      {
        id: 'wall-left',
        kind: 'square',
        rotation: 0,
        pos: { col: 4, row: 20 },
        dependsOn: [],
      },
      {
        id: 'gate-arch',
        kind: 'arch',
        rotation: 0,
        pos: { col: 8, row: 20 },
        dependsOn: [],
      },
      {
        id: 'wall-right',
        kind: 'square',
        rotation: 0,
        pos: { col: 16, row: 20 },
        dependsOn: [],
      },
      {
        id: 'ramp-left',
        kind: 'ramp',
        rotation: 270,
        pos: { col: 0, row: 20 },
        dependsOn: ['wall-left'],
      },
      {
        id: 'ramp-right',
        kind: 'ramp',
        rotation: 0,
        pos: { col: 20, row: 20 },
        dependsOn: ['wall-right'],
      },
      {
        id: 'tower-left',
        kind: 'tower',
        rotation: 0,
        pos: { col: 6, row: 17 },
        dependsOn: ['wall-left', 'gate-arch'],
      },
      {
        id: 'keep',
        kind: 'square',
        rotation: 0,
        pos: { col: 10, row: 16 },
        dependsOn: ['gate-arch'],
      },
      {
        id: 'tower-right',
        kind: 'tower',
        rotation: 0,
        pos: { col: 14, row: 17 },
        dependsOn: ['gate-arch', 'wall-right'],
      },
      {
        id: 'keep-dome',
        kind: 'dome',
        rotation: 0,
        pos: { col: 10, row: 14 },
        dependsOn: ['keep'],
      },
    ],
    tray: [
      { id: 'm1', kind: 'dome', rotation: 270, color: 'purple' },
      { id: 'm2', kind: 'ramp', rotation: 90, color: 'green' },
      { id: 'm3', kind: 'square', rotation: 0, color: 'red' },
      { id: 'm4', kind: 'tower', rotation: 180, color: 'pink' },
      { id: 'm5', kind: 'arch', rotation: 270, color: 'orange' },
      { id: 'm6', kind: 'square', rotation: 0, color: 'blue' },
      { id: 'm7', kind: 'ramp', rotation: 180, color: 'yellow' },
      { id: 'm8', kind: 'tower', rotation: 270, color: 'red' },
      { id: 'm9', kind: 'square', rotation: 0, color: 'green' },
    ],
  },
];

export function getLevel(id: number): LevelDef | undefined {
  return LEVELS.find((l) => l.id === id);
}

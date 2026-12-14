/**
 * Public barrel for src/levels — pure TypeScript/JS with zero React Native imports.
 * Keeps exact contract exports: LEVELS, LEVEL_COUNT, getLevel, validateLevels.
 */
export { LEVEL_COUNT, LEVELS, getLevel } from './levels';
export {
  EXPECTED_PIECE_COUNTS,
  MAX_TRAY_ITEMS,
  bottomContactSegments,
  hasFlatBottom,
  hasFlatTop,
  topologicalBuildOrder,
  validateLevels,
} from './validate';

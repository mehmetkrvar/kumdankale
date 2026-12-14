/**
 * Public barrel for the gameplay module (Agent B).
 * Keeps the exact contract export (`GameBoard`) from src/core/contracts.ts
 * plus pure gameplay utilities.
 */
export { GameBoard } from './GameBoard';
export {
  computeStars,
  findDropTarget,
  hashPieceSeed,
  isSupported,
  sortPiecesBottomToTop,
} from './rules';
export { layoutTray, type TrayMoldLayout } from './trayLayout';

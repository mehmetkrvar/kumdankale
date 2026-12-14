/**
 * Minimal in-memory navigator for the two-screen app (Level Select ⇄ Game).
 * Kept deliberately tiny: the game has a single fixed scene and no deep links,
 * so a router would only add weight.
 */
import { create } from 'zustand';

export type Route = { name: 'select' } | { name: 'game'; levelId: number };

interface NavState {
  route: Route;
  openLevel: (levelId: number) => void;
  openSelect: () => void;
}

export const useNav = create<NavState>()((set) => ({
  route: { name: 'select' },
  openLevel: (levelId) => set({ route: { name: 'game', levelId } }),
  openSelect: () => set({ route: { name: 'select' } }),
}));

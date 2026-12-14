/** LOCKED SHARED CONTRACT — color palette. */
import type { MoldColor, ShapeKind } from './types';

export const MOLD_HEX: Record<MoldColor, { base: string; light: string; dark: string }> = {
  red: { base: '#F2545B', light: '#FF9AA0', dark: '#B8323A' },
  blue: { base: '#3D8BFD', light: '#9CC6FF', dark: '#2159B8' },
  yellow: { base: '#FFC93C', light: '#FFE79A', dark: '#C9921A' },
  green: { base: '#43C177', light: '#9BE8B9', dark: '#278A50' },
  orange: { base: '#FF8C42', light: '#FFC193', dark: '#C65E1C' },
  purple: { base: '#9B6BFF', light: '#CDB6FF', dark: '#6A3FC9' },
  pink: { base: '#FF6FB5', light: '#FFB6DA', dark: '#C63F84' },
};

export const DEFAULT_MOLD_COLOR: Record<ShapeKind, MoldColor> = {
  square: 'red',
  rect: 'blue',
  roof: 'yellow',
  ramp: 'green',
  arch: 'orange',
  dome: 'purple',
  tower: 'pink',
};

export const PALETTE = {
  seaDeep: '#1BA7B5',
  sea: '#3FD0D4',
  seaLight: '#8FEDE6',
  foam: '#FFFFFF',
  sandLight: '#F8E3B4',
  sand: '#F3D9A4',
  sandMid: '#E5C083',
  sandDark: '#C89A5B',
  wetSand: '#D9AE6E',
  wetSandDark: '#A87B42',
  silhouette: '#B98B52',
  trayWood: '#C98B52',
  trayWoodDark: '#8E5A2E',
  star: '#FFD23F',
  starEmpty: '#E8D2A6',
  ink: '#5A3A1A',
  white: '#FFFFFF',
} as const;

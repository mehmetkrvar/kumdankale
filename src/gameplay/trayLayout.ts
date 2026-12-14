/**
 * Pure, deterministic tray layout calculator.
 * Arranges up to 9 plastic molds inside TRAY_RECT in 1 or 2 rows at a uniform
 * scale <= TRAY_MOLD_MAX_SCALE. Each mold reserves a square max(w, h) footprint
 * so rotating it by 90° never overlaps neighbors or escapes TRAY_RECT.
 */
import { TRAY_MOLD_MAX_SCALE, TRAY_RECT } from '../core/board';
import { shapeSizeLU } from '../core/geometry';
import { DEFAULT_MOLD_COLOR } from '../core/theme';
import type { MoldColor, TrayItemDef, Vec2 } from '../core/types';

export interface TrayMoldLayout {
  id: string;
  item: TrayItemDef;
  color: MoldColor;
  /** Resting center of this mold in scene logical units (LU). */
  center: Vec2;
  /** Uniform tray scale (<= TRAY_MOLD_MAX_SCALE). */
  scale: number;
  /** Reserved square footprint side length in LU (= max(w, h) * scale). */
  footprint: number;
}

const PAD_X = 28;
const PAD_Y = 24;
const MIN_GAP_X = 20;
const MAX_GAP_X = 72;
const MIN_GAP_Y = 20;
const MAX_GAP_Y = 42;

interface RowMetrics {
  items: readonly TrayItemDef[];
  footprints: readonly number[];
  sumFootprint: number;
  maxFootprint: number;
}

function measureRow(items: readonly TrayItemDef[], footprints: readonly number[]): RowMetrics {
  let sumFootprint = 0;
  let maxFootprint = 0;
  for (let i = 0; i < footprints.length; i += 1) {
    const f = footprints[i];
    sumFootprint += f;
    if (f > maxFootprint) maxFootprint = f;
  }
  return { items, footprints, sumFootprint, maxFootprint };
}

function computeUniformScale(
  rows: readonly RowMetrics[],
  usableW: number,
  usableH: number,
): number {
  let scale = TRAY_MOLD_MAX_SCALE;

  let totalUnscaledH = 0;
  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r];
    totalUnscaledH += row.maxFootprint;

    const minGapsW = Math.max(0, row.items.length - 1) * MIN_GAP_X;
    if (row.sumFootprint > 0) {
      const rowScaleW = Math.max(0.1, (usableW - minGapsW) / row.sumFootprint);
      if (rowScaleW < scale) scale = rowScaleW;
    }
  }

  const minGapsH = Math.max(0, rows.length - 1) * MIN_GAP_Y;
  if (totalUnscaledH > 0) {
    const scaleH = Math.max(0.1, (usableH - minGapsH) / totalUnscaledH);
    if (scaleH < scale) scale = scaleH;
  }

  return Math.min(TRAY_MOLD_MAX_SCALE, scale);
}

/**
 * Lay out all tray items inside TRAY_RECT in 1 or 2 centered rows.
 * Picks the layout (1 row vs best 2-row split) that maximizes uniform scale;
 * ties prefer 1 row, or balanced 2-row splits.
 */
export function layoutTray(tray: readonly TrayItemDef[]): TrayMoldLayout[] {
  const count = tray.length;
  if (count === 0) return [];

  const usableW = TRAY_RECT.width - PAD_X * 2;
  const usableH = TRAY_RECT.height - PAD_Y * 2;

  const unscaledFootprints = tray.map((item) => {
    const { w, h } = shapeSizeLU(item.kind);
    return Math.max(w, h);
  });

  // Candidate 0: single row
  const singleRow = [measureRow(tray, unscaledFootprints)];
  let bestRows: RowMetrics[] = singleRow;
  let bestScale = computeUniformScale(singleRow, usableW, usableH);
  let bestBalance = 0;

  // Candidates 1..count-1: two rows split at index k (preserving tray order)
  if (count >= 2) {
    for (let k = 1; k < count; k += 1) {
      const row0 = measureRow(tray.slice(0, k), unscaledFootprints.slice(0, k));
      const row1 = measureRow(tray.slice(k), unscaledFootprints.slice(k));
      const candidateRows = [row0, row1];
      const candidateScale = computeUniformScale(candidateRows, usableW, usableH);

      // Prefer strictly larger scale (with tiny epsilon so 1 row wins ties at max scale).
      const countImbalance = Math.abs(k - (count - k));
      const widthImbalance = Math.abs(row0.sumFootprint - row1.sumFootprint) / 1000;
      const balancePenalty = countImbalance + widthImbalance;

      const EPS = 0.001;
      if (
        candidateScale > bestScale + EPS ||
        (bestRows.length === 2 &&
          Math.abs(candidateScale - bestScale) <= EPS &&
          balancePenalty < bestBalance)
      ) {
        bestRows = candidateRows;
        bestScale = candidateScale;
        bestBalance = balancePenalty;
      }
    }
  }

  // Compute vertical centers of each row, centered inside TRAY_RECT.
  const rowHeights = bestRows.map((row) => row.maxFootprint * bestScale);
  const sumRowH = rowHeights.reduce((acc, h) => acc + h, 0);
  const extraH = Math.max(0, usableH - sumRowH);
  const actualGapY =
    bestRows.length > 1
      ? Math.min(extraH, Math.max(MIN_GAP_Y, Math.min(MAX_GAP_Y, extraH * 0.45)))
      : 0;
  const totalBlockH = sumRowH + actualGapY * (bestRows.length - 1);
  let cursorY = TRAY_RECT.y + (TRAY_RECT.height - totalBlockH) / 2;

  const result: TrayMoldLayout[] = [];

  for (let r = 0; r < bestRows.length; r += 1) {
    const row = bestRows[r];
    const rowH = rowHeights[r];
    const centerY = cursorY + rowH / 2;
    cursorY += rowH + actualGapY;

    const m = row.items.length;
    const scaledRowW = row.sumFootprint * bestScale;
    const extraW = Math.max(0, usableW - scaledRowW);
    const actualGapX =
      m > 1
        ? Math.min(
            extraW / (m - 1),
            Math.max(MIN_GAP_X, Math.min(MAX_GAP_X, extraW / (m + 1))),
          )
        : 0;

    const totalRowW = scaledRowW + actualGapX * Math.max(0, m - 1);
    let cursorX = TRAY_RECT.x + (TRAY_RECT.width - totalRowW) / 2;

    for (let i = 0; i < m; i += 1) {
      const item = row.items[i];
      const fp = row.footprints[i] * bestScale;
      const centerX = cursorX + fp / 2;
      cursorX += fp + actualGapX;

      result.push({
        id: item.id,
        item,
        color: item.color ?? DEFAULT_MOLD_COLOR[item.kind],
        center: { x: centerX, y: centerY },
        scale: bestScale,
        footprint: fp,
      });
    }
  }

  return result;
}

/**
 * Miniature picture of a level's castle (zero-text level identification).
 * Solved levels show wet-sand pieces, unsolved ones the hollow silhouettes.
 */
import { memo, useMemo } from 'react';
import { Canvas, Group } from '@shopify/react-native-skia';
import { pieceCenterLU, pieceRectLU, shapeTransform } from '../../core/geometry';
import type { LevelDef } from '../../core/types';
import { SandPieceShape, SilhouetteShape } from '../../render';

interface Props {
  level: LevelDef;
  /** Size in device px. */
  width: number;
  height: number;
  solved: boolean;
}

function LevelPreviewImpl({ level, width, height, solved }: Props) {
  const fit = useMemo(() => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of level.pieces) {
      const r = pieceRectLU(p);
      minX = Math.min(minX, r.x);
      minY = Math.min(minY, r.y);
      maxX = Math.max(maxX, r.x + r.width);
      maxY = Math.max(maxY, r.y + r.height);
    }
    const bw = Math.max(1, maxX - minX);
    const bh = Math.max(1, maxY - minY);
    const s = Math.min(width / bw, height / bh) * 0.88;
    // Center horizontally, rest on the bottom like a castle on the ground.
    const tx = (width - bw * s) / 2 - minX * s;
    const ty = height - bh * s - height * 0.04 - minY * s;
    return { s, tx, ty };
  }, [level, width, height]);

  // Draw bottom pieces first so upper pieces overlap correctly.
  const ordered = useMemo(
    () => [...level.pieces].sort((a, b) => b.pos.row - a.pos.row),
    [level],
  );

  return (
    <Canvas style={{ width, height }} pointerEvents="none">
      <Group transform={[{ translateX: fit.tx }, { translateY: fit.ty }, { scale: fit.s }]}>
        {ordered.map((p, i) => {
          const c = pieceCenterLU(p);
          return (
            <Group key={p.id} transform={shapeTransform(p.kind, p.rotation, c.x, c.y)}>
              {solved ? (
                <SandPieceShape kind={p.kind} seed={level.id * 31 + i} />
              ) : (
                <SilhouetteShape kind={p.kind} />
              )}
            </Group>
          );
        })}
      </Group>
    </Canvas>
  );
}

export const LevelPreview = memo(LevelPreviewImpl);

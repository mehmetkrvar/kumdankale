import React, { memo, useMemo } from 'react';
import {
  Canvas,
  CornerPathEffect,
  Group,
  Path,
  Shadow,
  Skia,
  type SkPath,
} from '@shopify/react-native-skia';
import type { IconName, IconProps } from '../../core/contracts';
import { PALETTE } from '../../core/theme';
import { makeStarPath } from '../utils/prng';

interface IconGeometry {
  levelsTiles: SkPath;
  restartArc: SkPath;
  restartHead: SkPath;
  speaker: SkPath;
  soundWaves: SkPath;
  soundCross: SkPath;
  star: SkPath;
  starShine: SkPath;
  lockShackle: SkPath;
  lockBody: SkPath;
  lockKeyhole: SkPath;
  play: SkPath;
  next: SkPath;
  back: SkPath;
}

let cachedIcons: IconGeometry | null = null;

/**
 * Builds and caches all 10 chunky kid-friendly icon paths in a 100x100 local coordinate space.
 */
function getIconGeometry(): IconGeometry {
  if (cachedIcons) {
    return cachedIcons;
  }

  // 1. levels: 2x2 grid of plump rounded tiles
  const levelsTiles = Skia.PathBuilder.Make();
  levelsTiles.addRRect(Skia.RRectXY(Skia.XYWHRect(14, 14, 28, 28), 7, 7));
  levelsTiles.addRRect(Skia.RRectXY(Skia.XYWHRect(58, 14, 28, 28), 7, 7));
  levelsTiles.addRRect(Skia.RRectXY(Skia.XYWHRect(14, 58, 28, 28), 7, 7));
  levelsTiles.addRRect(Skia.RRectXY(Skia.XYWHRect(58, 58, 28, 28), 7, 7));

  // 2. restart: 275-degree clockwise circular arc + chunky arrowhead at upper-right
  const restartArc = Skia.PathBuilder.Make();
  restartArc.addArc(Skia.XYWHRect(22, 24, 56, 56), 28, 276);

  const restartHead = Skia.PathBuilder.Make();
  restartHead.moveTo(79, 37);
  restartHead.lineTo(69, 13);
  restartHead.lineTo(52, 37);
  restartHead.close();

  // 3 & 4. speaker cone shared by soundOn and soundOff
  const speaker = Skia.PathBuilder.Make();
  speaker.moveTo(12, 37);
  speaker.lineTo(27, 37);
  speaker.lineTo(47, 20);
  speaker.lineTo(47, 80);
  speaker.lineTo(27, 63);
  speaker.lineTo(12, 63);
  speaker.close();

  const soundWaves = Skia.PathBuilder.Make();
  soundWaves.addArc(Skia.XYWHRect(44, 34, 24, 32), -45, 90);
  soundWaves.addArc(Skia.XYWHRect(44, 19, 44, 62), -48, 96);

  const soundCross = Skia.PathBuilder.Make();
  soundCross.moveTo(63, 37);
  soundCross.lineTo(87, 63);
  soundCross.moveTo(87, 37);
  soundCross.lineTo(63, 63);

  // 5 & 6. plump 5-pointed star + top-left inner glint
  const star = makeStarPath(50, 52, 40, 20, 0);
  const starShine = Skia.PathBuilder.Make();
  starShine.moveTo(39, 38);
  starShine.quadTo(44, 31, 50, 26);

  // 7. lock: U-shackle, chunky rounded body, and centered keyhole
  const lockShackle = Skia.PathBuilder.Make();
  lockShackle.moveTo(34, 48);
  lockShackle.lineTo(34, 34);
  lockShackle.arcToOval(Skia.XYWHRect(34, 18, 32, 32), 180, 180, false);
  lockShackle.lineTo(66, 48);

  const lockBody = Skia.PathBuilder.Make();
  lockBody.addRRect(Skia.RRectXY(Skia.XYWHRect(22, 46, 56, 42), 11, 11));

  const lockKeyhole = Skia.PathBuilder.Make();
  lockKeyhole.addCircle(50, 62, 6.5);
  lockKeyhole.moveTo(47, 65);
  lockKeyhole.lineTo(53, 65);
  lockKeyhole.lineTo(54.5, 78);
  lockKeyhole.lineTo(45.5, 78);
  lockKeyhole.close();

  // 8. play: optically centered right-pointing triangle
  const play = Skia.PathBuilder.Make();
  play.moveTo(27, 17);
  play.lineTo(83, 50);
  play.lineTo(27, 83);
  play.close();

  // 9. next: bold right-pointing arrow
  const next = Skia.PathBuilder.Make();
  next.moveTo(15, 38);
  next.lineTo(50, 38);
  next.lineTo(50, 21);
  next.lineTo(87, 50);
  next.lineTo(50, 79);
  next.lineTo(50, 62);
  next.lineTo(15, 62);
  next.close();

  // 10. back: bold left-pointing arrow
  const back = Skia.PathBuilder.Make();
  back.moveTo(85, 38);
  back.lineTo(50, 38);
  back.lineTo(50, 21);
  back.lineTo(13, 50);
  back.lineTo(50, 79);
  back.lineTo(50, 62);
  back.lineTo(85, 62);
  back.close();

  cachedIcons = {
    levelsTiles: levelsTiles.detach(),
    restartArc: restartArc.detach(),
    restartHead: restartHead.detach(),
    speaker: speaker.detach(),
    soundWaves: soundWaves.detach(),
    soundCross: soundCross.detach(),
    star,
    starShine: starShine.detach(),
    lockShackle: lockShackle.detach(),
    lockBody: lockBody.detach(),
    lockKeyhole: lockKeyhole.detach(),
    play: play.detach(),
    next: next.detach(),
    back: back.detach(),
  };

  return cachedIcons;
}

function defaultIconColor(name: IconName): string {
  if (name === 'star') return PALETTE.star;
  if (name === 'starEmpty') return PALETTE.starEmpty;
  return PALETTE.white;
}

/**
 * Chunky, bold, kid-friendly procedural vector icon with a dark sticker outline.
 * Drawn in 100x100 local units inside its own `size x size` Canvas.
 */
export const Icon = memo(function Icon({ name, size, color }: IconProps) {
  const geo = useMemo(() => getIconGeometry(), []);
  const fill = color ?? defaultIconColor(name);
  const scale = size / 100;

  return (
    <Canvas pointerEvents="none" style={{ width: size, height: size }}>
      <Group transform={[{ scale }]}>
        {name === 'levels' && (
          <Group>
            <Path
              path={geo.levelsTiles}
              style="stroke"
              strokeWidth={10}
              strokeJoin="round"
              color={PALETTE.ink}
            />
            <Path path={geo.levelsTiles} color={fill} />
          </Group>
        )}

        {name === 'restart' && (
          <Group>
            {/* Unified outline pass behind arc + arrowhead */}
            <Path
              path={geo.restartArc}
              style="stroke"
              strokeWidth={22}
              strokeCap="round"
              color={PALETTE.ink}
            />
            <Path
              path={geo.restartHead}
              style="stroke"
              strokeWidth={10}
              strokeJoin="round"
              color={PALETTE.ink}
            >
              <CornerPathEffect r={3} />
            </Path>
            <Path path={geo.restartHead} color={PALETTE.ink}>
              <CornerPathEffect r={3} />
            </Path>

            {/* Foreground fill pass */}
            <Path
              path={geo.restartArc}
              style="stroke"
              strokeWidth={12}
              strokeCap="round"
              color={fill}
            />
            <Path path={geo.restartHead} color={fill}>
              <CornerPathEffect r={3} />
            </Path>
          </Group>
        )}

        {name === 'soundOn' && (
          <Group>
            <Path
              path={geo.speaker}
              style="stroke"
              strokeWidth={10}
              strokeJoin="round"
              color={PALETTE.ink}
            >
              <CornerPathEffect r={4} />
            </Path>
            <Path
              path={geo.soundWaves}
              style="stroke"
              strokeWidth={16}
              strokeCap="round"
              color={PALETTE.ink}
            />

            <Path path={geo.speaker} color={fill}>
              <CornerPathEffect r={4} />
            </Path>
            <Path
              path={geo.soundWaves}
              style="stroke"
              strokeWidth={7.5}
              strokeCap="round"
              color={fill}
            />
          </Group>
        )}

        {name === 'soundOff' && (
          <Group>
            <Path
              path={geo.speaker}
              style="stroke"
              strokeWidth={10}
              strokeJoin="round"
              color={PALETTE.ink}
            >
              <CornerPathEffect r={4} />
            </Path>
            <Path
              path={geo.soundCross}
              style="stroke"
              strokeWidth={19}
              strokeCap="round"
              color={PALETTE.ink}
            />

            <Path path={geo.speaker} color={fill}>
              <CornerPathEffect r={4} />
            </Path>
            <Path
              path={geo.soundCross}
              style="stroke"
              strokeWidth={9.5}
              strokeCap="round"
              color={fill}
            />
          </Group>
        )}

        {name === 'star' && (
          <Group>
            <Path
              path={geo.star}
              style="stroke"
              strokeWidth={10}
              strokeJoin="round"
              color={PALETTE.ink}
            >
              <CornerPathEffect r={5} />
            </Path>
            <Path path={geo.star} color={fill}>
              <CornerPathEffect r={5} />
              <Shadow dx={-2} dy={-4} blur={4} color="rgba(186, 114, 12, 0.35)" inner />
            </Path>
            <Path
              path={geo.starShine}
              style="stroke"
              strokeWidth={5}
              strokeCap="round"
              color="rgba(255, 255, 255, 0.68)"
            />
          </Group>
        )}

        {name === 'starEmpty' && (
          <Group>
            <Path
              path={geo.star}
              style="stroke"
              strokeWidth={9}
              strokeJoin="round"
              color={PALETTE.ink}
              opacity={0.55}
            >
              <CornerPathEffect r={5} />
            </Path>
            <Path path={geo.star} color={fill}>
              <CornerPathEffect r={5} />
              <Shadow dx={2} dy={3} blur={4} color="rgba(90, 58, 26, 0.28)" inner />
            </Path>
          </Group>
        )}

        {name === 'lock' && (
          <Group>
            {/* Unified outline pass */}
            <Path
              path={geo.lockShackle}
              style="stroke"
              strokeWidth={20}
              strokeCap="round"
              strokeJoin="round"
              color={PALETTE.ink}
            />
            <Path
              path={geo.lockBody}
              style="stroke"
              strokeWidth={10}
              strokeJoin="round"
              color={PALETTE.ink}
            />
            <Path path={geo.lockBody} color={PALETTE.ink} />

            {/* Fill pass */}
            <Path
              path={geo.lockShackle}
              style="stroke"
              strokeWidth={10}
              strokeCap="round"
              strokeJoin="round"
              color={fill}
            />
            <Path path={geo.lockBody} color={fill} />

            {/* Crisp keyhole */}
            <Path path={geo.lockKeyhole} color={PALETTE.ink} />
          </Group>
        )}

        {name === 'play' && (
          <Group>
            <Path
              path={geo.play}
              style="stroke"
              strokeWidth={10}
              strokeJoin="round"
              color={PALETTE.ink}
            >
              <CornerPathEffect r={9} />
            </Path>
            <Path path={geo.play} color={fill}>
              <CornerPathEffect r={9} />
            </Path>
          </Group>
        )}

        {name === 'next' && (
          <Group>
            <Path
              path={geo.next}
              style="stroke"
              strokeWidth={10}
              strokeJoin="round"
              color={PALETTE.ink}
            >
              <CornerPathEffect r={5} />
            </Path>
            <Path path={geo.next} color={fill}>
              <CornerPathEffect r={5} />
            </Path>
          </Group>
        )}

        {name === 'back' && (
          <Group>
            <Path
              path={geo.back}
              style="stroke"
              strokeWidth={10}
              strokeJoin="round"
              color={PALETTE.ink}
            >
              <CornerPathEffect r={5} />
            </Path>
            <Path path={geo.back} color={fill}>
              <CornerPathEffect r={5} />
            </Path>
          </Group>
        )}
      </Group>
    </Canvas>
  );
});

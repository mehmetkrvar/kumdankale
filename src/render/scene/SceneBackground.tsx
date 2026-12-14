import React, { memo, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import {
  BlendMode,
  BlurStyle,
  Canvas,
  ClipOp,
  createPicture,
  Group,
  LinearGradient,
  PaintStyle,
  Path,
  Picture,
  Skia,
  StrokeCap,
  StrokeJoin,
  TileMode,
  useClock,
  usePathValue,
  vec,
  type SkCanvas,
  type SkPicture,
} from '@shopify/react-native-skia';
import { useDerivedValue } from 'react-native-reanimated';
import {
  GROUND_Y,
  PIT_RECT,
  SCENE_H,
  SCENE_W,
  SEA_RECT,
  TRAY_RECT,
} from '../../core/board';
import type { SceneBackgroundProps } from '../../core/contracts';
import { PALETTE } from '../../core/theme';
import { createPrng } from '../utils/prng';

let cachedStaticBackground: SkPicture | null = null;

function drawStarfish(canvas: SkCanvas, cx: number, cy: number, outerR: number): void {
  const b = Skia.PathBuilder.Make();
  const arms = 5;
  const innerR = outerR * 0.44;
  const rot = -0.35;

  for (let i = 0; i < arms; i++) {
    const aTip = rot + (i * 2 * Math.PI) / arms;
    const aMid1 = aTip - Math.PI / arms;
    const aMid2 = aTip + Math.PI / arms;

    const ix1 = cx + Math.cos(aMid1) * innerR;
    const iy1 = cy + Math.sin(aMid1) * innerR;
    const tx = cx + Math.cos(aTip) * outerR;
    const ty = cy + Math.sin(aTip) * outerR;
    const ix2 = cx + Math.cos(aMid2) * innerR;
    const iy2 = cy + Math.sin(aMid2) * innerR;

    if (i === 0) {
      b.moveTo(ix1, iy1);
    }
    b.quadTo(tx, ty, ix2, iy2);
  }
  b.close();
  const starPath = b.detach();

  const shadowPaint = Skia.Paint();
  shadowPaint.setAntiAlias(true);
  shadowPaint.setColor(Skia.Color('rgba(110, 70, 28, 0.25)'));
  canvas.save();
  canvas.translate(2, 3);
  canvas.drawPath(starPath, shadowPaint);
  canvas.restore();

  const fillPaint = Skia.Paint();
  fillPaint.setAntiAlias(true);
  fillPaint.setShader(
    Skia.Shader.MakeLinearGradient(
      vec(cx - outerR, cy - outerR),
      vec(cx + outerR, cy + outerR),
      [Skia.Color('#FF9F89'), Skia.Color('#F26D5B'), Skia.Color('#D14C3E')],
      [0, 0.55, 1],
      TileMode.Clamp,
    ),
  );
  canvas.drawPath(starPath, fillPaint);

  const strokePaint = Skia.Paint();
  strokePaint.setAntiAlias(true);
  strokePaint.setStyle(PaintStyle.Stroke);
  strokePaint.setStrokeWidth(1.8);
  strokePaint.setColor(Skia.Color('rgba(130, 50, 36, 0.45)'));
  canvas.drawPath(starPath, strokePaint);

  // Cute tiny center dots along each arm
  const dotPaint = Skia.Paint();
  dotPaint.setAntiAlias(true);
  dotPaint.setColor(Skia.Color('rgba(255, 240, 224, 0.72)'));
  canvas.drawCircle(cx, cy, 2.2, dotPaint);
  for (let i = 0; i < arms; i++) {
    const aTip = rot + (i * 2 * Math.PI) / arms;
    canvas.drawCircle(
      cx + Math.cos(aTip) * (outerR * 0.48),
      cy + Math.sin(aTip) * (outerR * 0.48),
      1.3,
      dotPaint,
    );
  }
}

function drawScallopShell(canvas: SkCanvas, cx: number, cy: number, r: number): void {
  const b = Skia.PathBuilder.Make();
  const oval = Skia.XYWHRect(cx - r, cy - r * 0.85, r * 2, r * 1.7);
  b.moveTo(cx - r * 0.35, cy + r * 0.65);
  b.lineTo(cx - r, cy + r * 0.05);
  b.arcToOval(oval, 180, 180, false);
  b.lineTo(cx + r * 0.35, cy + r * 0.65);
  b.close();
  const shellPath = b.detach();

  const shadowPaint = Skia.Paint();
  shadowPaint.setAntiAlias(true);
  shadowPaint.setColor(Skia.Color('rgba(110, 70, 28, 0.24)'));
  canvas.save();
  canvas.translate(2, 3);
  canvas.drawPath(shellPath, shadowPaint);
  canvas.restore();

  const fillPaint = Skia.Paint();
  fillPaint.setAntiAlias(true);
  fillPaint.setShader(
    Skia.Shader.MakeLinearGradient(
      vec(cx, cy - r),
      vec(cx, cy + r),
      [Skia.Color('#FFF6EC'), Skia.Color('#FFD4C8'), Skia.Color('#E8A699')],
      [0, 0.6, 1],
      TileMode.Clamp,
    ),
  );
  canvas.drawPath(shellPath, fillPaint);

  // Delicate fan ribs
  const ribPaint = Skia.Paint();
  ribPaint.setAntiAlias(true);
  ribPaint.setStyle(PaintStyle.Stroke);
  ribPaint.setStrokeWidth(1.5);
  ribPaint.setStrokeCap(StrokeCap.Round);
  ribPaint.setColor(Skia.Color('rgba(176, 112, 98, 0.48)'));
  const baseX = cx;
  const baseY = cy + r * 0.58;
  for (let i = -2; i <= 2; i++) {
    const angle = -Math.PI / 2 + i * 0.34;
    canvas.drawLine(
      baseX,
      baseY,
      cx + Math.cos(angle) * (r * 0.86),
      cy + Math.sin(angle) * (r * 0.72),
      ribPaint,
    );
  }
  canvas.drawPath(shellPath, ribPaint);
}

function drawPebble(
  canvas: SkCanvas,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  angleDeg: number,
): void {
  canvas.save();
  canvas.translate(cx, cy);
  canvas.rotate(angleDeg, 0, 0);

  const shadowPaint = Skia.Paint();
  shadowPaint.setAntiAlias(true);
  shadowPaint.setColor(Skia.Color('rgba(105, 68, 28, 0.22)'));
  canvas.drawOval(Skia.XYWHRect(-rx + 1.5, -ry + 2, rx * 2, ry * 2), shadowPaint);

  const fillPaint = Skia.Paint();
  fillPaint.setAntiAlias(true);
  fillPaint.setColor(Skia.Color(color));
  canvas.drawOval(Skia.XYWHRect(-rx, -ry, rx * 2, ry * 2), fillPaint);

  const highlightPaint = Skia.Paint();
  highlightPaint.setAntiAlias(true);
  highlightPaint.setColor(Skia.Color('rgba(255, 252, 240, 0.45)'));
  canvas.drawOval(
    Skia.XYWHRect(-rx * 0.55, -ry * 0.65, rx * 0.85, ry * 0.55),
    highlightPaint,
  );

  canvas.restore();
}

/**
 * Builds the static beach, recessed sand pit, chunky wooden tray, and safe-margin
 * coastal decorations once into a GPU-friendly SkPicture.
 */
function getStaticBackgroundPicture(): SkPicture {
  if (cachedStaticBackground) {
    return cachedStaticBackground;
  }

  cachedStaticBackground = createPicture((canvas) => {
    // 1. Warm sunny beach sand base covering the entire scene below the sea
    const beachPaint = Skia.Paint();
    beachPaint.setAntiAlias(true);
    beachPaint.setShader(
      Skia.Shader.MakeLinearGradient(
        vec(0, 220),
        vec(0, SCENE_H),
        [
          Skia.Color('#DFBA7C'),
          Skia.Color(PALETTE.sandLight),
          Skia.Color(PALETTE.sand),
          Skia.Color(PALETTE.sandMid),
        ],
        [0, 0.11, 0.55, 1],
        TileMode.Clamp,
      ),
    );
    canvas.drawRect(Skia.XYWHRect(0, 0, SCENE_W, SCENE_H), beachPaint);

    // Subtle organic sand grain texture over the dry beach
    const grainPaint = Skia.Paint();
    grainPaint.setAlphaf(0.055);
    grainPaint.setBlendMode(BlendMode.Overlay);
    grainPaint.setShader(Skia.Shader.MakeFractalNoise(0.055, 0.055, 2, 11, 0, 0));
    canvas.drawRect(Skia.XYWHRect(0, 230, SCENE_W, SCENE_H - 230), grainPaint);

    // Damp shoreline sand strip just below where the sea foam laps
    const dampPaint = Skia.Paint();
    dampPaint.setAntiAlias(true);
    dampPaint.setShader(
      Skia.Shader.MakeLinearGradient(
        vec(0, 248),
        vec(0, 314),
        [Skia.Color('rgba(182, 134, 72, 0.34)'), Skia.Color('rgba(182, 134, 72, 0.0)')],
        [0, 1],
        TileMode.Clamp,
      ),
    );
    canvas.drawRect(Skia.XYWHRect(0, 248, SCENE_W, 66), dampPaint);

    // Subtle warm beach speckles outside the pit & tray
    const rand = createPrng(4242);
    const lightGrain = Skia.Paint();
    lightGrain.setAntiAlias(true);
    lightGrain.setColor(Skia.Color('rgba(255, 250, 232, 0.45)'));
    const darkGrain = Skia.Paint();
    darkGrain.setAntiAlias(true);
    darkGrain.setColor(Skia.Color('rgba(164, 118, 58, 0.26)'));
    for (let i = 0; i < 120; i++) {
      const gx = rand() * SCENE_W;
      const gy = 278 + rand() * (SCENE_H - 282);
      const r = 1.2 + rand() * 1.9;
      canvas.drawCircle(gx, gy, r, i % 2 === 0 ? lightGrain : darkGrain);
    }

    // 2. Recessed Sand Pit (PIT_RECT: 8, 318, 984, 992)
    const pitR = 28;
    const pitRect = Skia.XYWHRect(PIT_RECT.x, PIT_RECT.y, PIT_RECT.width, PIT_RECT.height);
    const pitRRect = Skia.RRectXY(pitRect, pitR, pitR);

    // Sunlit outer rim lip along bottom-right edge of pit
    const pitLipPaint = Skia.Paint();
    pitLipPaint.setAntiAlias(true);
    pitLipPaint.setStyle(PaintStyle.Stroke);
    pitLipPaint.setStrokeWidth(4);
    pitLipPaint.setColor(Skia.Color('rgba(255, 248, 224, 0.62)'));
    canvas.save();
    canvas.translate(2, 3);
    canvas.drawRRect(pitRRect, pitLipPaint);
    canvas.restore();

    // Slightly darker recessed sand interior
    const pitFill = Skia.Paint();
    pitFill.setAntiAlias(true);
    pitFill.setShader(
      Skia.Shader.MakeLinearGradient(
        vec(PIT_RECT.x, PIT_RECT.y),
        vec(PIT_RECT.x, PIT_RECT.y + PIT_RECT.height),
        [Skia.Color('#E3BE80'), Skia.Color('#E9C88E'), Skia.Color('#DEB574')],
        [0, 0.45, 1],
        TileMode.Clamp,
      ),
    );
    canvas.drawRRect(pitRRect, pitFill);

    // Clip inside pit for inner shadow, fine grain, and subtle ground floor ledge
    canvas.save();
    canvas.clipRRect(pitRRect, ClipOp.Intersect, true);

    // Soft inner shadow along top and left recessed walls
    const pitInnerShadow = Skia.Paint();
    pitInnerShadow.setAntiAlias(true);
    pitInnerShadow.setStyle(PaintStyle.Stroke);
    pitInnerShadow.setStrokeWidth(18);
    pitInnerShadow.setColor(Skia.Color('rgba(138, 94, 42, 0.34)'));
    pitInnerShadow.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 9, true));
    canvas.save();
    canvas.translate(5, 6);
    canvas.drawRRect(pitRRect, pitInnerShadow);
    canvas.restore();

    // Subtle packed-sand base ledge strictly below GROUND_Y (y = 1290..1310)
    const groundBand = Skia.Paint();
    groundBand.setAntiAlias(true);
    groundBand.setColor(Skia.Color('rgba(164, 118, 60, 0.24)'));
    canvas.drawRect(
      Skia.XYWHRect(
        PIT_RECT.x,
        GROUND_Y,
        PIT_RECT.width,
        PIT_RECT.y + PIT_RECT.height - GROUND_Y,
      ),
      groundBand,
    );

    const groundLine = Skia.Paint();
    groundLine.setAntiAlias(true);
    groundLine.setStyle(PaintStyle.Stroke);
    groundLine.setStrokeWidth(3);
    groundLine.setColor(Skia.Color('rgba(148, 102, 48, 0.30)'));
    canvas.drawLine(PIT_RECT.x + 14, GROUND_Y, PIT_RECT.x + PIT_RECT.width - 14, GROUND_Y, groundLine);

    // Subtle sand dots inside the pit
    for (let i = 0; i < 85; i++) {
      const px = PIT_RECT.x + 16 + rand() * (PIT_RECT.width - 32);
      const py = PIT_RECT.y + 16 + rand() * (PIT_RECT.height - 32);
      const pr = 1.1 + rand() * 1.5;
      canvas.drawCircle(px, py, pr, i % 3 === 0 ? lightGrain : darkGrain);
    }

    canvas.restore();

    // Crisp soft outer border around sand pit
    const pitBorder = Skia.Paint();
    pitBorder.setAntiAlias(true);
    pitBorder.setStyle(PaintStyle.Stroke);
    pitBorder.setStrokeWidth(3);
    pitBorder.setColor(Skia.Color('rgba(156, 110, 54, 0.36)'));
    canvas.drawRRect(pitRRect, pitBorder);

    // 3. Chunky Rounded Wooden Tray (TRAY_RECT: 20, 1330, 960, 450)
    const trayR = 36;
    const trayOuterRect = Skia.XYWHRect(
      TRAY_RECT.x,
      TRAY_RECT.y,
      TRAY_RECT.width,
      TRAY_RECT.height,
    );
    const trayOuterRRect = Skia.RRectXY(trayOuterRect, trayR, trayR);

    // Soft drop shadow beneath the tray
    const trayDropShadow = Skia.Paint();
    trayDropShadow.setAntiAlias(true);
    trayDropShadow.setColor(Skia.Color(PALETTE.trayWoodDark));
    trayDropShadow.setImageFilter(
      Skia.ImageFilter.MakeDropShadowOnly(0, 9, 10, 10, Skia.Color('rgba(80, 46, 16, 0.34)')),
    );
    canvas.drawRRect(trayOuterRRect, trayDropShadow);

    // Chunky wooden outer frame
    const trayFramePaint = Skia.Paint();
    trayFramePaint.setAntiAlias(true);
    trayFramePaint.setShader(
      Skia.Shader.MakeLinearGradient(
        vec(TRAY_RECT.x, TRAY_RECT.y),
        vec(TRAY_RECT.x, TRAY_RECT.y + TRAY_RECT.height),
        [Skia.Color('#DEA166'), Skia.Color(PALETTE.trayWood), Skia.Color('#A66B36')],
        [0, 0.45, 1],
        TileMode.Clamp,
      ),
    );
    canvas.drawRRect(trayOuterRRect, trayFramePaint);

    // Subtle wood-grain highlight streaks clipped to outer wooden rim
    canvas.save();
    canvas.clipRRect(trayOuterRRect, ClipOp.Intersect, true);
    const rimHighlight = Skia.Paint();
    rimHighlight.setAntiAlias(true);
    rimHighlight.setStyle(PaintStyle.Stroke);
    rimHighlight.setStrokeWidth(6);
    rimHighlight.setColor(Skia.Color('rgba(255, 236, 200, 0.48)'));
    canvas.save();
    canvas.translate(0, 3);
    canvas.drawRRect(trayOuterRRect, rimHighlight);
    canvas.restore();
    canvas.restore();

    // Inner recessed tray compartment
    const inset = 18;
    const innerRect = Skia.XYWHRect(
      TRAY_RECT.x + inset,
      TRAY_RECT.y + inset,
      TRAY_RECT.width - inset * 2,
      TRAY_RECT.height - inset * 2,
    );
    const innerRRect = Skia.RRectXY(innerRect, 24, 24);

    const trayBedPaint = Skia.Paint();
    trayBedPaint.setAntiAlias(true);
    trayBedPaint.setShader(
      Skia.Shader.MakeLinearGradient(
        vec(innerRect.x, innerRect.y),
        vec(innerRect.x, innerRect.y + innerRect.height),
        [Skia.Color('#B5763E'), Skia.Color('#C4854C'), Skia.Color('#B2743C')],
        [0, 0.55, 1],
        TileMode.Clamp,
      ),
    );
    canvas.drawRRect(innerRRect, trayBedPaint);

    // Subtle wood grain planks & inner shadow inside the tray bed
    canvas.save();
    canvas.clipRRect(innerRRect, ClipOp.Intersect, true);

    const plankPaint = Skia.Paint();
    plankPaint.setAntiAlias(true);
    plankPaint.setStyle(PaintStyle.Stroke);
    plankPaint.setStrokeWidth(2);
    plankPaint.setColor(Skia.Color('rgba(122, 72, 30, 0.16)'));
    for (let i = 1; i <= 3; i++) {
      const py = innerRect.y + (innerRect.height * i) / 4;
      canvas.drawLine(innerRect.x, py, innerRect.x + innerRect.width, py, plankPaint);
    }

    const trayInnerShadow = Skia.Paint();
    trayInnerShadow.setAntiAlias(true);
    trayInnerShadow.setStyle(PaintStyle.Stroke);
    trayInnerShadow.setStrokeWidth(18);
    trayInnerShadow.setColor(Skia.Color('rgba(78, 42, 12, 0.38)'));
    trayInnerShadow.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 9, true));
    canvas.save();
    canvas.translate(3, 6);
    canvas.drawRRect(innerRRect, trayInnerShadow);
    canvas.restore();

    canvas.restore();

    // Inner compartment lip outline + dark wooden outer stroke
    const innerStroke = Skia.Paint();
    innerStroke.setAntiAlias(true);
    innerStroke.setStyle(PaintStyle.Stroke);
    innerStroke.setStrokeWidth(2.5);
    innerStroke.setColor(Skia.Color('rgba(255, 226, 182, 0.34)'));
    canvas.drawRRect(innerRRect, innerStroke);

    const outerStroke = Skia.Paint();
    outerStroke.setAntiAlias(true);
    outerStroke.setStyle(PaintStyle.Stroke);
    outerStroke.setStrokeWidth(4.5);
    outerStroke.setColor(Skia.Color(PALETTE.trayWoodDark));
    canvas.drawRRect(trayOuterRRect, outerStroke);

    // Decorative wooden corner pegs on the tray frame (strictly inside frame border)
    const pegInset = 11;
    const pegs: [number, number][] = [
      [TRAY_RECT.x + pegInset + 6, TRAY_RECT.y + pegInset + 6],
      [TRAY_RECT.x + TRAY_RECT.width - pegInset - 6, TRAY_RECT.y + pegInset + 6],
      [TRAY_RECT.x + pegInset + 6, TRAY_RECT.y + TRAY_RECT.height - pegInset - 6],
      [TRAY_RECT.x + TRAY_RECT.width - pegInset - 6, TRAY_RECT.y + TRAY_RECT.height - pegInset - 6],
    ];
    const pegPaint = Skia.Paint();
    pegPaint.setAntiAlias(true);
    pegPaint.setColor(Skia.Color('#8A5529'));
    const pegShine = Skia.Paint();
    pegShine.setAntiAlias(true);
    pegShine.setColor(Skia.Color('rgba(255, 232, 198, 0.55)'));
    for (const [px, py] of pegs) {
      canvas.drawCircle(px, py, 4.2, pegPaint);
      canvas.drawCircle(px - 1.2, py - 1.2, 1.5, pegShine);
    }

    // 4. Small procedural beach decorations strictly in safe margins
    // Shoreline strip (y: 278..315, strictly above PIT_RECT.y = 318 and below HUD_RECT)
    drawStarfish(canvas, 76, 297, 17);
    drawScallopShell(canvas, 922, 296, 17);
    drawPebble(canvas, 134, 304, 8, 5, '#D7C4A3', -12);
    drawPebble(canvas, 152, 308, 5.5, 3.8, '#C8AD88', 18);
    drawPebble(canvas, 846, 303, 7.5, 4.8, '#E6CFAF', 10);
    drawPebble(canvas, 868, 308, 5, 3.5, '#C4A681', -20);

    // Tiny pebbles in the narrow margins between pit and tray / bottom edge
    drawPebble(canvas, 44, 1320, 7, 4, '#D5BA92', 8);
    drawPebble(canvas, 954, 1320, 6.5, 3.8, '#C7A67D', -14);
    drawPebble(canvas, 74, 1790, 7, 4, '#D9C09A', -8);
    drawPebble(canvas, 928, 1790, 6, 3.6, '#C4A27A', 12);
  }, Skia.XYWHRect(0, 0, SCENE_W, SCENE_H));

  return cachedStaticBackground;
}

const SCALLOP_COUNT = 8;

/**
 * Full-scene beach, sea, recessed sand pit, and wooden tray background.
 * Static scenery is cached into a single SkPicture; only the turquoise waves
 * and scalloped shore foam animate continuously on the UI thread.
 */
export const SceneBackground = memo(function SceneBackground({
  scale,
}: SceneBackgroundProps) {
  const staticPicture = useMemo(() => getStaticBackgroundPicture(), []);
  const clock = useClock();

  const seaGradStart = useMemo(() => vec(0, 0), []);
  const seaGradEnd = useMemo(() => vec(0, SEA_RECT.height - 24), []);

  // Receding thin turquoise wash just ahead of the main scalloped foam
  const washPath = usePathValue((b) => {
    'worklet';
    const t = clock.value * 0.001;
    const baseY = 264 + Math.sin(t * 1.15 - 0.55) * 9;
    const segW = SCENE_W / SCALLOP_COUNT;

    b.moveTo(0, 0);
    b.lineTo(SCENE_W, 0);
    b.lineTo(SCENE_W, baseY);

    for (let i = SCALLOP_COUNT; i > 0; i--) {
      const xStart = i * segW;
      const xEnd = (i - 1) * segW;
      const xMid = (xStart + xEnd) * 0.5;
      const arch = 14 + Math.sin(t * 1.6 + i * 0.85) * 4;
      b.quadTo(xMid, baseY + arch, xEnd, baseY + Math.sin(t * 1.3 + i) * 2.5);
    }
    b.close();
  });

  // Main turquoise sea body with gently undulating scalloped shoreline
  const seaPath = usePathValue((b) => {
    'worklet';
    const t = clock.value * 0.001;
    const baseY = 250 + Math.sin(t * 1.15) * 9;
    const segW = SCENE_W / SCALLOP_COUNT;
    const rightY = baseY + Math.cos(t * 1.4 + (SCALLOP_COUNT + 1) * 0.9) * 2.5;

    b.moveTo(0, 0);
    b.lineTo(SCENE_W, 0);
    b.lineTo(SCENE_W, rightY);

    for (let i = SCALLOP_COUNT; i > 0; i--) {
      const xStart = i * segW;
      const xEnd = (i - 1) * segW;
      const xMid = (xStart + xEnd) * 0.5;
      const arch = 15 + Math.sin(t * 1.7 + i * 1.05) * 4.5;
      const endDip = Math.cos(t * 1.4 + i * 0.9) * 2.5;
      b.quadTo(xMid, baseY + arch, xEnd, baseY + endDip);
    }
    b.close();
  });

  // Frothy white scalloped foam line hugging the shoreline edge
  const foamPath = usePathValue((b) => {
    'worklet';
    const t = clock.value * 0.001;
    const baseY = 250 + Math.sin(t * 1.15) * 9;
    const segW = SCENE_W / SCALLOP_COUNT;
    const rightY = baseY + Math.cos(t * 1.4 + (SCALLOP_COUNT + 1) * 0.9) * 2.5;

    b.moveTo(SCENE_W, rightY);
    for (let i = SCALLOP_COUNT; i > 0; i--) {
      const xStart = i * segW;
      const xEnd = (i - 1) * segW;
      const xMid = (xStart + xEnd) * 0.5;
      const arch = 15 + Math.sin(t * 1.7 + i * 1.05) * 4.5;
      const endDip = Math.cos(t * 1.4 + i * 0.9) * 2.5;
      b.quadTo(xMid, baseY + arch, xEnd, baseY + endDip);
    }
  });

  // 3 calm shimmering wave lines in the lower sea band (strictly below HUD_RECT y=144)
  const wavesPath = usePathValue((b) => {
    'worklet';
    const t = clock.value * 0.001;

    // Wave ribbon 1 (y ~ 164)
    const drift1 = Math.sin(t * 0.75) * 24;
    const y1 = 164 + Math.sin(t * 1.1) * 4;
    b.moveTo(60 + drift1, y1);
    b.quadTo(165 + drift1, y1 - 8, 270 + drift1, y1);
    b.quadTo(375 + drift1, y1 + 8, 480 + drift1, y1);

    b.moveTo(580 - drift1 * 0.7, y1 + 5);
    b.quadTo(710 - drift1 * 0.7, y1 - 4, 840 - drift1 * 0.7, y1 + 5);
    b.quadTo(905 - drift1 * 0.7, y1 + 10, 955 - drift1 * 0.7, y1 + 4);

    // Wave ribbon 2 (y ~ 198)
    const drift2 = Math.cos(t * 0.65) * 28;
    const y2 = 198 + Math.sin(t * 1.2 + 1.4) * 4.5;
    b.moveTo(120 + drift2, y2);
    b.quadTo(240 + drift2, y2 + 9, 360 + drift2, y2);
    b.quadTo(480 + drift2, y2 - 9, 600 + drift2, y2);
    b.quadTo(720 + drift2, y2 + 9, 850 + drift2, y2);

    // Wave ribbon 3 (y ~ 228)
    const drift3 = Math.sin(t * 0.85 + 2.1) * 20;
    const y3 = 228 + Math.sin(t * 1.15 + 0.6) * 5;
    b.moveTo(45 + drift3, y3);
    b.quadTo(170 + drift3, y3 - 7, 295 + drift3, y3);
    b.moveTo(440 - drift3, y3 + 2);
    b.quadTo(575 - drift3, y3 + 9, 710 - drift3, y3 + 2);
    b.moveTo(790 + drift3 * 0.6, y3 - 2);
    b.quadTo(875 + drift3 * 0.6, y3 - 8, 960 + drift3 * 0.6, y3 - 1);
  });

  const washOpacity = useDerivedValue(() => {
    const t = clock.value * 0.001;
    return 0.28 + 0.14 * Math.sin(t * 1.15 - 0.55);
  });

  const width = SCENE_W * scale;
  const height = SCENE_H * scale;

  return (
    <Canvas
      pointerEvents="none"
      style={[styles.canvas, { width, height }]}
    >
      <Group transform={[{ scale }]}>
        {/* Memoized static beach sand, sand pit, wooden tray & coastal decorations */}
        <Picture picture={staticPicture} />

        {/* Soft translucent receding shore wash */}
        <Path path={washPath} color={PALETTE.seaLight} opacity={washOpacity} />

        {/* Animated turquoise sea with rich depth gradient */}
        <Path path={seaPath}>
          <LinearGradient
            start={seaGradStart}
            end={seaGradEnd}
            colors={[PALETTE.seaDeep, PALETTE.sea, PALETTE.seaLight]}
            positions={[0, 0.56, 1]}
          />
        </Path>

        {/* Gently moving calm wave highlights */}
        <Path
          path={wavesPath}
          style="stroke"
          strokeWidth={4.5}
          strokeCap="round"
          color="rgba(255, 255, 255, 0.44)"
        />

        {/* Soft wide outer foam glow */}
        <Path
          path={foamPath}
          style="stroke"
          strokeWidth={18}
          strokeCap="round"
          strokeJoin="round"
          color="rgba(255, 255, 255, 0.45)"
        />

        {/* Crisp frothy white scalloped foam crest */}
        <Path
          path={foamPath}
          style="stroke"
          strokeWidth={10}
          strokeCap="round"
          strokeJoin="round"
          color={PALETTE.foam}
        />
      </Group>
    </Canvas>
  );
});

const styles = StyleSheet.create({
  canvas: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
});

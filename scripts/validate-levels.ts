/**
 * CLI validator & visual inspector for all 10 levels.
 * Run with: npx tsx scripts/validate-levels.ts
 */
import { BOARD_COLS, BOARD_ROWS } from '../src/core/board';
import type { LevelValidationIssue } from '../src/core/contracts';
import { SHAPE_CELLS, rotatedCells } from '../src/core/geometry';
import type { LevelDef, PieceDef, Rotation } from '../src/core/types';
import { LEVEL_COUNT, LEVELS, topologicalBuildOrder, validateLevels } from '../src/levels';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Tests whether point (gx, gy) in board cell coordinates lies inside the piece's canonical outline. */
function pointInPieceShape(piece: PieceDef, gx: number, gy: number): boolean {
  const { w: rw, h: rh } = rotatedCells(piece.kind, piece.rotation);
  const { w, h } = SHAPE_CELLS[piece.kind];

  // Translate to rotated-bbox center, then apply inverse rotation (-rotation) into local rotation-0 coords.
  const cx = piece.pos.col + rw / 2;
  const cy = piece.pos.row + rh / 2;
  const dx = gx - cx;
  const dy = gy - cy;

  let rdx: number;
  let rdy: number;
  switch (piece.rotation) {
    case 0:
      rdx = dx;
      rdy = dy;
      break;
    case 90:
      // Inverse of 90° CW (x,y)->(-y,x) is 90° CCW (dx,dy)->(dy,-dx).
      rdx = dy;
      rdy = -dx;
      break;
    case 180:
      rdx = -dx;
      rdy = -dy;
      break;
    case 270:
      // Inverse of 270° CW (x,y)->(y,-x) is 90° CW (dx,dy)->(-dy,dx).
      rdx = -dy;
      rdy = dx;
      break;
  }

  const lx = rdx + w / 2;
  const ly = rdy + h / 2;
  if (lx < 0 || lx > w || ly < 0 || ly > h) return false;

  switch (piece.kind) {
    case 'square':
    case 'rect':
      return true;
    case 'roof':
      return Math.abs(lx - w / 2) <= (w / 2) * (ly / h) + 1e-6;
    case 'ramp':
      return lx / w <= ly / h + 1e-6;
    case 'arch': {
      const r = w / 4;
      const archCenterY = (3 * h) / 4;
      const inRectOpening = lx > w / 4 && lx < (3 * w) / 4 && ly >= archCenterY;
      const inArcOpening =
        ly < archCenterY &&
        (lx - w / 2) * (lx - w / 2) + (ly - archCenterY) * (ly - archCenterY) < r * r;
      return !inRectOpening && !inArcOpening;
    }
    case 'dome': {
      const r = w / 2;
      return (lx - w / 2) * (lx - w / 2) + (ly - h) * (ly - h) <= r * r + 1e-6;
    }
    case 'tower': {
      if (ly >= h / 3) return true;
      return (
        lx <= w / 5 ||
        (lx >= (2 * w) / 5 && lx <= (3 * w) / 5) ||
        lx >= (4 * w) / 5
      );
    }
  }
}

function renderLevelAscii(level: LevelDef): string {
  // 2 horizontal chars per cell so squares look visually square in monospace terminals.
  const subCols = BOARD_COLS * 2;
  let minRow = BOARD_ROWS;
  for (const p of level.pieces) {
    if (p.pos.row < minRow) minRow = p.pos.row;
  }
  const startRow = Math.max(0, minRow - 1);

  const lines: string[] = [];
  const headerTag = level.tutorial ? ' [TUTORIAL]' : level.finale ? ' [FINALE]' : '';
  lines.push(`--- Level ${level.id}${headerTag} (${level.pieces.length} pieces) ---`);

  // Column ruler (every 2 cols).
  let ruler = '    ';
  for (let c = 0; c < BOARD_COLS; c += 2) {
    ruler += String(c).padEnd(4, ' ');
  }
  lines.push(ruler.trimEnd());

  for (let r = startRow; r < BOARD_ROWS; r++) {
    let rowStr = `${String(r).padStart(2, ' ')} |`;
    for (let sc = 0; sc < subCols; sc++) {
      const gx = (sc + 0.5) / 2;
      const gy = r + 0.5;
      let ch = '.';
      for (let pi = 0; pi < level.pieces.length; pi++) {
        if (pointInPieceShape(level.pieces[pi], gx, gy)) {
          ch = LETTERS[pi % LETTERS.length];
          break;
        }
      }
      rowStr += ch;
    }
    rowStr += '|';
    lines.push(rowStr);
  }
  lines.push(`24 +${'='.repeat(subCols)}+ (GROUND)`);

  // Legend
  level.pieces.forEach((p, idx) => {
    const letter = LETTERS[idx % LETTERS.length];
    const { w, h } = rotatedCells(p.kind, p.rotation);
    const deps = p.dependsOn.length > 0 ? p.dependsOn.join(', ') : '-';
    lines.push(
      `  ${letter}: ${p.id.padEnd(13)} ${p.kind.padEnd(6)} rot=${String(p.rotation).padStart(3)}  ` +
        `col=[${String(p.pos.col).padStart(2)}..${String(p.pos.col + w).padStart(2)}] ` +
        `row=[${String(p.pos.row).padStart(2)}..${String(p.pos.row + h).padStart(2)}]  deps=[${deps}]`,
    );
  });

  const traySummary = level.tray
    .map((t) => `${t.kind}(${t.rotation}deg/${t.color ?? 'default'})`)
    .join(', ');
  lines.push(`  Tray: ${traySummary}`);

  return lines.join('\n');
}

function checkStatus(levelIssues: LevelValidationIssue[], codes: LevelValidationIssue['code'][]): string {
  const codeSet = new Set(codes);
  return levelIssues.some((i) => codeSet.has(i.code)) ? 'FAIL' : 'PASS';
}

function runSelfTests(): boolean {
  console.log('\n=== VALIDATOR SELF-TESTS ===');

  const brokenCycle: LevelDef = {
    id: 901,
    pieces: [
      { id: 'a', kind: 'square', rotation: 0, pos: { col: 8, row: 20 }, dependsOn: ['b'] },
      { id: 'b', kind: 'square', rotation: 0, pos: { col: 12, row: 20 }, dependsOn: ['a'] },
    ],
    tray: [
      { id: 't1', kind: 'square', rotation: 0 },
      { id: 't2', kind: 'square', rotation: 0 },
    ],
  };

  const brokenBounds: LevelDef = {
    id: 902,
    pieces: [
      { id: 'oob', kind: 'square', rotation: 0, pos: { col: 22, row: 20 }, dependsOn: [] },
      {
        id: 'badrot',
        kind: 'square',
        rotation: 45 as unknown as Rotation,
        pos: { col: 2.5, row: 20 },
        dependsOn: [],
      },
    ],
    tray: [
      { id: 't1', kind: 'square', rotation: 0 },
      { id: 't2', kind: 'square', rotation: 0 },
    ],
  };

  const brokenTray: LevelDef = {
    id: 903,
    pieces: [{ id: 'base', kind: 'square', rotation: 0, pos: { col: 10, row: 20 }, dependsOn: [] }],
    tray: [{ id: 't1', kind: 'roof', rotation: 0 }],
  };

  const brokenOverlapAndSupport: LevelDef = {
    id: 904,
    pieces: [
      { id: 's1', kind: 'square', rotation: 0, pos: { col: 10, row: 20 }, dependsOn: [] },
      // Overlaps s1 horizontally
      { id: 's2', kind: 'square', rotation: 0, pos: { col: 12, row: 20 }, dependsOn: [] },
      // Floating in mid-air with an unknown dependency and non-touching dependency
      { id: 'air', kind: 'roof', rotation: 180, pos: { col: 2, row: 10 }, dependsOn: ['s1', 'ghost'] },
    ],
    tray: [
      { id: 't1', kind: 'square', rotation: 0 },
      { id: 't2', kind: 'square', rotation: 0 },
      { id: 't3', kind: 'roof', rotation: 0 },
    ],
  };

  const brokenArchLegAndMissingDep: LevelDef = {
    id: 905,
    pieces: [
      // Only supports left leg [8..10]; right leg [14..16] hangs in air!
      { id: 'colL', kind: 'rect', rotation: 90, pos: { col: 8, row: 18 }, dependsOn: [] },
      // Omits colL from dependsOn!
      { id: 'arch', kind: 'arch', rotation: 0, pos: { col: 8, row: 14 }, dependsOn: [] },
    ],
    tray: [
      { id: 't1', kind: 'rect', rotation: 90 },
      { id: 't2', kind: 'arch', rotation: 0 },
    ],
  };

  const brokenDupCountAndRamp: LevelDef = {
    id: 1, // Level 1 expects 1 piece, giving it 2 triggers piece-count
    pieces: [
      { id: 'dup', kind: 'square', rotation: 0, pos: { col: 10, row: 20 }, dependsOn: [] },
      // Wrong-facing ramp (rot 0 has vertical leg on LEFT, so right edge is just a corner touching square)
      { id: 'dup', kind: 'ramp', rotation: 0, pos: { col: 6, row: 20 }, dependsOn: ['dup'] },
    ],
    tray: [
      { id: 't1', kind: 'square', rotation: 0 },
      { id: 't1', kind: 'ramp', rotation: 0 },
    ],
  };

  const brokenWrongRampDir: LevelDef = {
    id: 906,
    pieces: [
      { id: 'wall', kind: 'square', rotation: 0, pos: { col: 10, row: 20 }, dependsOn: [] },
      // Ramp on left with rot 0 faces AWAY from wall (slope tip touches wall, not vertical leg)
      { id: 'bad-ramp', kind: 'ramp', rotation: 0, pos: { col: 6, row: 20 }, dependsOn: ['wall'] },
    ],
    tray: [
      { id: 't1', kind: 'square', rotation: 0 },
      { id: 't2', kind: 'ramp', rotation: 0 },
    ],
  };

  const tests: { name: string; level: LevelDef; expectedCodes: LevelValidationIssue['code'][] }[] = [
    { name: 'Broken Level 1: Circular dependency', level: brokenCycle, expectedCodes: ['circular-dependency'] },
    { name: 'Broken Level 2: Out of bounds & bad rotation', level: brokenBounds, expectedCodes: ['out-of-bounds'] },
    { name: 'Broken Level 3: Tray kind mismatch', level: brokenTray, expectedCodes: ['tray-mismatch'] },
    {
      name: 'Bonus Test 4: Overlap + unsupported + unknown/bad dep',
      level: brokenOverlapAndSupport,
      expectedCodes: ['overlap', 'unsupported', 'unknown-dependency', 'bad-support'],
    },
    {
      name: 'Bonus Test 5: Arch hanging leg + missing beneath dep',
      level: brokenArchLegAndMissingDep,
      expectedCodes: ['unsupported', 'bad-support'],
    },
    {
      name: 'Bonus Test 6: Duplicate IDs + wrong piece-count',
      level: brokenDupCountAndRamp,
      expectedCodes: ['duplicate-id', 'piece-count'],
    },
    {
      name: 'Bonus Test 7: Wrong-facing ramp lateral dependency',
      level: brokenWrongRampDir,
      expectedCodes: ['bad-support'],
    },
  ];

  let allPassed = true;
  for (const t of tests) {
    const found = validateLevels([t.level]);
    const foundCodes = new Set(found.map((i) => i.code));
    const missing = t.expectedCodes.filter((c) => !foundCodes.has(c));
    const ok = missing.length === 0;
    if (!ok) allPassed = false;
    console.log(
      `  [${ok ? 'PASS' : 'FAIL'}] ${t.name} -> caught: [${[...foundCodes].join(', ')}]` +
        (missing.length > 0 ? ` (MISSED: ${missing.join(', ')})` : ''),
    );
  }
  return allPassed;
}

function main(): void {
  console.log('=== KALIP USTASI: KUMDAN KALE — LEVEL VALIDATION REPORT ===\n');

  let structureError = false;
  if (LEVELS.length !== LEVEL_COUNT) {
    console.error(`ERROR: Expected LEVEL_COUNT=${LEVEL_COUNT} levels, found ${LEVELS.length}.`);
    structureError = true;
  }
  for (let i = 0; i < LEVELS.length; i++) {
    if (LEVELS[i].id !== i + 1) {
      console.error(`ERROR: Expected LEVELS[${i}].id === ${i + 1}, found ${LEVELS[i].id}.`);
      structureError = true;
    }
  }

  const allIssues = validateLevels(LEVELS);

  // Per-level summary table
  const header =
    'Lv | Pcs | Tray | Deps | (a)DAG | (b)Bnd | (c)Tr/ID | Phys | Build Order';
  console.log(header);
  console.log('-'.repeat(header.length + 30));

  for (const level of LEVELS) {
    const li = allIssues.filter((issue) => issue.levelId === level.id);
    const depEdges = level.pieces.reduce((sum, p) => sum + p.dependsOn.length, 0);
    const dagStatus = checkStatus(li, ['circular-dependency']);
    const bndStatus = checkStatus(li, ['out-of-bounds']);
    const trayIdStatus = checkStatus(li, ['tray-mismatch', 'duplicate-id', 'unknown-dependency']);
    const physStatus = checkStatus(li, ['overlap', 'unsupported', 'bad-support', 'piece-count']);
    const order = topologicalBuildOrder(level);
    const orderStr = order ? order.join(' -> ') : 'CYCLE / INVALID';

    console.log(
      `${String(level.id).padStart(2)} | ` +
        `${String(level.pieces.length).padStart(3)} | ` +
        `${String(level.tray.length).padStart(4)} | ` +
        `${String(depEdges).padStart(4)} | ` +
        `${dagStatus.padEnd(6)} | ` +
        `${bndStatus.padEnd(6)} | ` +
        `${trayIdStatus.padEnd(8)} | ` +
        `${physStatus.padEnd(4)} | ` +
        orderStr,
    );
  }

  if (allIssues.length > 0) {
    console.log('\n=== ISSUES FOUND ===');
    for (const issue of allIssues) {
      console.log(`  [Level ${issue.levelId}] (${issue.code}) ${issue.message}`);
    }
  } else {
    console.log('\nAll 10 levels PASSED every structural and physical validation check!');
  }

  console.log('\n=== LEVEL ASCII ART PREVIEWS ===\n');
  for (const level of LEVELS) {
    console.log(renderLevelAscii(level));
    console.log('');
  }

  const selfTestsOk = runSelfTests();

  const ok = !structureError && allIssues.length === 0 && selfTestsOk;
  console.log(`\nFINAL STATUS: ${ok ? 'ALL PASS' : 'FAILED'}`);
  if (!ok) {
    process.exit(1);
  }
}

main();

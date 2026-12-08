import { Grid, type GridPoint } from './grid'
import { BOUQUET_LEAVES, BOUQUET_TULIPS, BOW_CELLS, STEM_END_CELLS } from './bouquet'
import {
  ARRIVAL_SWELL_LEAD_MS,
  ARRIVAL_SWELL_MS,
  ARRIVAL_SWELL_RISE_SHARE,
  BOW_TIMING,
  KNOT_SWELL_MS,
  KNOT_SWELL_START_MS,
  LEAF_TIMINGS,
  SCENE_FINISHED_MS,
  STEM_ENDS_TIMING,
  TULIP_TIMINGS,
  type GrowthTiming,
} from './choreography'
import { colorSteps } from './color'
import { petalGlintAt, type PetalGlint } from './glint'
import { drawMotes } from './motes'
import {
  clampUnit,
  easeInOutCubic,
  easeOutCubic,
  growthFrontPosition,
  growthGlow,
  growthOpacity,
  phaseProgress,
  swellEnvelope,
} from './motion'
import {
  BACK_ARCH_PALETTES,
  GROWTH_GLOW_COLOR,
  LEAF_GREENS,
  RIBBON_COLORS,
  RIBBON_GLOW_COLOR,
  STEM_GREENS,
  TULIP_PALETTES,
  type GreenShade,
} from './palettes'
import { sceneOriginFor } from './footprint'
import { drawStars } from './stars'
import { drawTulip, type TulipSize } from './tulip'
import { headDip, headSway, leafCellSway, stemCellDip, stemCellSway, updateWind } from './wind'

export { SCENE_COLUMNS, SCENE_ROWS } from './bouquet'
export { SCENE_FINISHED_MS } from './choreography'

/**
 * Growth fronts: every growing shape reveals its cells behind a soft front
 * (`softness`, in that shape's reveal keys) and the newest cells glow, cooling
 * to the shape's own colour `glowLength` keys behind the front. Stems count
 * keys in cells along the stem, leaves, stem ends and the bow in rows.
 */
type GrowthFront = { softness: number; glowLength: number }

const STEM_FRONT: GrowthFront = { softness: 2.5, glowLength: 7 }
const LEAF_FRONT: GrowthFront = { softness: 2.5, glowLength: 5 }
const STEM_END_FRONT: GrowthFront = { softness: 1.5, glowLength: 2.5 }
const BOW_FRONT: GrowthFront = { softness: 1.5, glowLength: 2.5 }

/** How far a cell right at a growth front gets towards the glow colour. */
const GROWTH_GLOW_STRENGTH = 0.9
/** How far the knot gets towards the ribbon glow at the top of its swell. */
const KNOT_SWELL_STRENGTH = 0.7
/** Bow cells this close to the knot (in rows) share its swell. */
const KNOT_SWELL_RADIUS = 1.2
const GLOW_STEP_COUNT = 16

const STEM_SHADE_CYCLE: readonly GreenShade[] = ['mid', 'light', 'dark']

/** Columns count half as much as rows when measuring along a leaf, matching the cell shape. */
const CELL_WIDTH_TO_HEIGHT = 0.5

/** Per base colour: the steps from it to its glow, so a frame picks a colour instead of mixing one. */
const glowStepsByColor = new Map<string, readonly string[]>()

function registerGlowSteps(baseColors: Iterable<string>, glowColor: string): void {
  for (const baseColor of baseColors) {
    glowStepsByColor.set(baseColor, colorSteps(baseColor, glowColor, GLOW_STEP_COUNT))
  }
}

registerGlowSteps(Object.values(STEM_GREENS), GROWTH_GLOW_COLOR)
registerGlowSteps(Object.values(LEAF_GREENS), GROWTH_GLOW_COLOR)
registerGlowSteps(Object.values(RIBBON_COLORS), RIBBON_GLOW_COLOR)

/** `baseColor` lifted `amount` (0 to 1) of the way to its glow. */
function glowingColor(baseColor: string, amount: number): string {
  if (amount <= 0) return baseColor
  const steps = glowStepsByColor.get(baseColor)
  return steps ? steps[Math.round(clampUnit(amount) * GLOW_STEP_COUNT)] : baseColor
}

/** The order cells of one shape are revealed in: a key per cell and the largest key. */
type RevealOrder = { keys: readonly number[]; lastKey: number }

function revealOrder(keys: readonly number[]): RevealOrder {
  return { keys, lastKey: Math.max(0, ...keys) }
}

const LEAF_REVEAL_ORDERS: readonly RevealOrder[] = BOUQUET_LEAVES.map((leaf) =>
  revealOrder(
    leaf.cells.map((cell) => Math.hypot((cell.x - leaf.base.x) * CELL_WIDTH_TO_HEIGHT, cell.y - leaf.base.y)),
  ),
)
const STEM_END_REVEAL_ORDER = revealOrder(STEM_END_CELLS.map((cell) => cell.y - STEM_END_CELLS[0].y))
const BOW_REVEAL_ORDER = revealOrder(BOW_CELLS.map((cell) => cell.distanceFromKnot))

/** Where the growth front of a shape stands at `elapsedMs`; growth eases out like a plant settling. */
function frontPositionAt(elapsedMs: number, timing: GrowthTiming, order: RevealOrder, front: GrowthFront): number {
  const progress = easeOutCubic(phaseProgress(elapsedMs, timing.startMs, timing.growthMs))
  return growthFrontPosition(progress, order.lastKey, front.softness, front.glowLength)
}

function drawLeaves(grid: Grid, origin: GridPoint, elapsedMs: number): void {
  for (let leafIndex = 0; leafIndex < BOUQUET_LEAVES.length; leafIndex += 1) {
    const timing = LEAF_TIMINGS[leafIndex]
    if (elapsedMs <= timing.startMs) continue
    const leaf = BOUQUET_LEAVES[leafIndex]
    const order = LEAF_REVEAL_ORDERS[leafIndex]
    const frontPosition = frontPositionAt(elapsedMs, timing, order, LEAF_FRONT)
    for (let cellIndex = 0; cellIndex < leaf.cells.length; cellIndex += 1) {
      const distanceBehindFront = frontPosition - order.keys[cellIndex]
      const opacity = growthOpacity(distanceBehindFront, LEAF_FRONT.softness)
      if (opacity <= 0) continue
      const cell = leaf.cells[cellIndex]
      const glow = growthGlow(distanceBehindFront, LEAF_FRONT.glowLength) * GROWTH_GLOW_STRENGTH
      const color = glowingColor(LEAF_GREENS[cell.shade], glow)
      grid.put(origin.x + cell.x, origin.y + cell.y, cell.char, color, opacity, leafCellSway(leafIndex, cellIndex))
    }
  }
}

function drawStemEnds(grid: Grid, origin: GridPoint, elapsedMs: number): void {
  if (elapsedMs <= STEM_ENDS_TIMING.startMs) return
  const frontPosition = frontPositionAt(elapsedMs, STEM_ENDS_TIMING, STEM_END_REVEAL_ORDER, STEM_END_FRONT)
  for (let cellIndex = 0; cellIndex < STEM_END_CELLS.length; cellIndex += 1) {
    const distanceBehindFront = frontPosition - STEM_END_REVEAL_ORDER.keys[cellIndex]
    const opacity = growthOpacity(distanceBehindFront, STEM_END_FRONT.softness)
    if (opacity <= 0) continue
    const cell = STEM_END_CELLS[cellIndex]
    const glow = growthGlow(distanceBehindFront, STEM_END_FRONT.glowLength) * GROWTH_GLOW_STRENGTH
    grid.put(origin.x + cell.x, origin.y + cell.y, cell.char, glowingColor(STEM_GREENS[cell.shade], glow), opacity)
  }
}

function drawStems(grid: Grid, origin: GridPoint, elapsedMs: number): void {
  for (const tulip of BOUQUET_TULIPS) {
    const timing = TULIP_TIMINGS[tulip.index]
    if (elapsedMs <= timing.stemStartMs) continue
    const progress = easeOutCubic(phaseProgress(elapsedMs, timing.stemStartMs, timing.stemGrowthMs))
    const lastCellIndex = tulip.stemCells.length - 1
    const frontPosition = growthFrontPosition(progress, lastCellIndex, STEM_FRONT.softness, STEM_FRONT.glowLength)
    const baseColor = STEM_GREENS[STEM_SHADE_CYCLE[tulip.index % STEM_SHADE_CYCLE.length]]
    for (let cellIndex = 0; cellIndex <= lastCellIndex; cellIndex += 1) {
      const distanceBehindFront = frontPosition - cellIndex
      const opacity = growthOpacity(distanceBehindFront, STEM_FRONT.softness)
      if (opacity <= 0) break
      const cell = tulip.stemCells[cellIndex]
      const glow = growthGlow(distanceBehindFront, STEM_FRONT.glowLength) * GROWTH_GLOW_STRENGTH
      grid.put(
        origin.x + cell.x,
        origin.y + cell.y,
        cell.char,
        glowingColor(baseColor, glow),
        opacity,
        stemCellSway(tulip.index, cellIndex),
        stemCellDip(tulip.index, cellIndex),
      )
    }
  }
}

/** How far a head has opened at `elapsedMs`, eased in and out as `drawTulip` expects. */
function headProgressAt(elapsedMs: number, tulipIndex: number): number {
  const timing = TULIP_TIMINGS[tulipIndex]
  return easeInOutCubic(phaseProgress(elapsedMs, timing.headStartMs, timing.bloomMs))
}

/**
 * Clean head silhouettes. Stems, leaves and stars behind a head would poke
 * out beside its petals and between its tips, and slide in and out of it as
 * the breeze sways them differently. So before the heads are drawn, anything
 * drawn on a head's row span, or within one column either side of it, fades
 * out as far as that row of the head has appeared. The head's shape is read
 * back from `drawTulip` itself on a small scratch grid, so it always matches
 * the stage being drawn.
 */
const SILHOUETTE_GUTTER_COLUMNS = 1
/** A glyph whose drawn centre is within half a cell of the gutter overlaps it. */
const SILHOUETTE_EDGE_TOLERANCE = 0.5
/** Things behind a head sway by up to a few cells of their own, so the scan looks this far past the band. */
const SILHOUETTE_SCAN_MARGIN_COLUMNS = 4
const SILHOUETTE_GRID_COLUMNS = 41
const SILHOUETTE_GRID_ROWS = 21
/** Where the scratch head's centre column and lowest row sit, with room for any stage on every side. */
const SILHOUETTE_ANCHOR: GridPoint = { x: 20, y: 15 }
const NO_COLUMN = -1

const silhouetteGrid = new Grid(SILHOUETTE_GRID_COLUMNS, SILHOUETTE_GRID_ROWS)
/** Per scratch row: the head's leftmost and rightmost columns and how opaque its strongest cell is. */
const silhouetteLeftColumns = new Int16Array(SILHOUETTE_GRID_ROWS)
const silhouetteRightColumns = new Int16Array(SILHOUETTE_GRID_ROWS)
const silhouetteStrengths = new Float32Array(SILHOUETTE_GRID_ROWS)

function recordSilhouetteCell(column: number, row: number, _char: string, _color: string, opacity: number): void {
  if (silhouetteLeftColumns[row] === NO_COLUMN || column < silhouetteLeftColumns[row]) silhouetteLeftColumns[row] = column
  if (column > silhouetteRightColumns[row]) silhouetteRightColumns[row] = column
  if (opacity > silhouetteStrengths[row]) silhouetteStrengths[row] = opacity
}

/** Fills the silhouette rows with the shape a tulip's head of `size` has at `progress`. */
function measureHeadSilhouette(tulipIndex: number, size: TulipSize, progress: number): void {
  silhouetteGrid.clear()
  silhouetteLeftColumns.fill(NO_COLUMN)
  silhouetteRightColumns.fill(NO_COLUMN)
  silhouetteStrengths.fill(0)
  drawTulip(silhouetteGrid, {
    x: SILHOUETTE_ANCHOR.x,
    y: SILHOUETTE_ANCHOR.y,
    progress,
    palette: TULIP_PALETTES.cream,
    size,
    offsetX: 0,
    offsetY: 0,
    swellAmount: 0,
    glintCellRoll: 0,
    glintAmount: 0,
    variantIndex: tulipIndex,
  })
  silhouetteGrid.forEachCell(recordSilhouetteCell)
}

function maskBehindHeads(grid: Grid, origin: GridPoint, elapsedMs: number): void {
  for (const tulip of BOUQUET_TULIPS) {
    if (elapsedMs <= TULIP_TIMINGS[tulip.index].headStartMs) continue
    measureHeadSilhouette(tulip.index, tulip.size, headProgressAt(elapsedMs, tulip.index))
    const drawnCenterX = origin.x + tulip.head.x + headSway(tulip.index) - SILHOUETTE_ANCHOR.x
    const lowestRow = origin.y + tulip.head.y
    for (let silhouetteRow = 0; silhouetteRow < SILHOUETTE_GRID_ROWS; silhouetteRow += 1) {
      const strength = silhouetteStrengths[silhouetteRow]
      if (strength <= 0) continue
      const row = lowestRow + silhouetteRow - SILHOUETTE_ANCHOR.y
      const reach = SILHOUETTE_GUTTER_COLUMNS + SILHOUETTE_EDGE_TOLERANCE
      const spanLeft = drawnCenterX + silhouetteLeftColumns[silhouetteRow] - reach
      const spanRight = drawnCenterX + silhouetteRightColumns[silhouetteRow] + reach
      const lastColumn = Math.ceil(spanRight) + SILHOUETTE_SCAN_MARGIN_COLUMNS
      for (let column = Math.floor(spanLeft) - SILHOUETTE_SCAN_MARGIN_COLUMNS; column <= lastColumn; column += 1) {
        const cell = grid.get(column, row)
        if (!cell) continue
        const drawnX = column + cell.offsetX
        if (drawnX >= spanLeft && drawnX <= spanRight) grid.fade(column, row, 1 - strength)
      }
    }
  }
}

/** Reused for every flower in every frame, so glints allocate nothing. */
const petalGlint: PetalGlint = { cellRoll: 0, amount: 0 }

function drawHeads(grid: Grid, origin: GridPoint, elapsedMs: number): void {
  const ambientMs = elapsedMs - SCENE_FINISHED_MS
  for (const tulip of BOUQUET_TULIPS) {
    const timing = TULIP_TIMINGS[tulip.index]
    if (elapsedMs <= timing.headStartMs) continue
    petalGlintAt(tulip.index, ambientMs, petalGlint)
    drawTulip(grid, {
      x: origin.x + tulip.head.x,
      y: origin.y + tulip.head.y,
      progress: headProgressAt(elapsedMs, tulip.index),
      palette: tulip.isInBackArch ? BACK_ARCH_PALETTES[tulip.color] : TULIP_PALETTES[tulip.color],
      size: tulip.size,
      offsetX: headSway(tulip.index),
      offsetY: headDip(tulip.index),
      swellAmount: swellEnvelope(
        elapsedMs - (timing.bloomEndMs - ARRIVAL_SWELL_LEAD_MS),
        ARRIVAL_SWELL_MS,
        ARRIVAL_SWELL_RISE_SHARE,
      ),
      glintCellRoll: petalGlint.cellRoll,
      glintAmount: petalGlint.amount,
      variantIndex: tulip.index,
    })
  }
}

function drawBow(grid: Grid, origin: GridPoint, elapsedMs: number): void {
  if (elapsedMs <= BOW_TIMING.startMs) return
  const frontPosition = frontPositionAt(elapsedMs, BOW_TIMING, BOW_REVEAL_ORDER, BOW_FRONT)
  const knotSwell = swellEnvelope(elapsedMs - KNOT_SWELL_START_MS, KNOT_SWELL_MS, ARRIVAL_SWELL_RISE_SHARE)
  for (let cellIndex = 0; cellIndex < BOW_CELLS.length; cellIndex += 1) {
    const distanceBehindFront = frontPosition - BOW_REVEAL_ORDER.keys[cellIndex]
    const opacity = growthOpacity(distanceBehindFront, BOW_FRONT.softness)
    if (opacity <= 0) continue
    const cell = BOW_CELLS[cellIndex]
    const x = origin.x + cell.x
    const y = origin.y + cell.y
    // A masked cell is ribbon covering the stems behind a loop, so it fades them out as the bow arrives.
    if (cell.shade === null) {
      grid.fade(x, y, 1 - opacity)
      continue
    }
    const frontGlow = growthGlow(distanceBehindFront, BOW_FRONT.glowLength) * GROWTH_GLOW_STRENGTH
    const swellGlow = cell.distanceFromKnot <= KNOT_SWELL_RADIUS ? knotSwell * KNOT_SWELL_STRENGTH : 0
    grid.put(x, y, cell.char, glowingColor(RIBBON_COLORS[cell.shade], Math.max(frontGlow, swellGlow)), opacity)
  }
}

/**
 * Draws the whole picture for a moment in the animation. Pure in `elapsedMs`:
 * the same time always produces the same frame. After `SCENE_FINISHED_MS` a
 * soft breeze, petal glints, drifting motes and a rare shooting star keep the
 * bouquet alive; all of them ease in from rest at that moment.
 */
export function drawScene(grid: Grid, elapsedMs: number): void {
  const origin = sceneOriginFor(grid.columns, grid.rows)
  const ambientMs = elapsedMs - SCENE_FINISHED_MS
  updateWind(ambientMs)
  // Motes go first so stars and flowers drawn over them hide them instead of being dimmed.
  drawMotes(grid, origin, ambientMs)
  drawStars(grid, origin, elapsedMs, ambientMs)
  drawLeaves(grid, origin, elapsedMs)
  drawStemEnds(grid, origin, elapsedMs)
  drawStems(grid, origin, elapsedMs)
  maskBehindHeads(grid, origin, elapsedMs)
  drawHeads(grid, origin, elapsedMs)
  drawBow(grid, origin, elapsedMs)
}

import type { Grid, GridPoint } from './grid'
import { BOUQUET_LEAVES, BOUQUET_TULIPS, BOW_CELLS, STEM_END_CELLS } from './bouquet'
import { clampUnit, easeInOutCubic, easeOutCubic, phaseProgress, softRevealOpacity } from './motion'
import { LEAF_GREENS, RIBBON_COLORS, STEM_GREENS, TULIP_PALETTES } from './palettes'
import { drawStars } from './stars'
import { drawTulip, type Shade } from './tulip'

export const SCENE_COLUMNS = 100
export const SCENE_ROWS = 64

/** Stars fade in alone before the bouquet starts growing. */
const BOUQUET_START_MS = 800
/** Delay between the centre stem and the outermost stem starting to grow. */
const STEM_STAGGER_MS = 1600
const STEM_GROWTH_MS = 1700
/** Cells behind a growing stem tip that are still fading in, so the tip glides. */
const STEM_TIP_SOFT_CELLS = 3
/** Share of a stem's growth after which its bud starts to appear, so the two overlap. */
const HEAD_STARTS_AT_STEM_SHARE = 0.8
const BLOOM_MS = 1900
const LEAF_START_MS = 1000
const LEAF_STAGGER_MS = 1200
const LEAF_GROWTH_MS = 2000
/** Width of a leaf's soft growing edge, in rows (columns count half). */
const LEAF_SOFT_DISTANCE = 2.5
const STEM_END_GROWTH_MS = 900
const STEM_END_SOFT_ROWS = 1.5
/** The bow starts tying this long before the last flower is fully open. */
const BOW_OVERLAP_MS = 300
const BOW_DRAW_MS = 800
const BOW_SOFT_DISTANCE = 1.5
const SHIMMER_PERIOD_MS = 400
/** How long shimmering cells take to crossfade at each shimmer tick. */
const SHIMMER_CROSSFADE_MS = 200

/** Columns count half as much as rows when measuring along a leaf, matching the cell shape. */
const CELL_WIDTH_TO_HEIGHT = 0.5

function stemStartMs(spreadRank: number): number {
  return BOUQUET_START_MS + spreadRank * STEM_STAGGER_MS
}

function bloomStartMs(spreadRank: number): number {
  return stemStartMs(spreadRank) + STEM_GROWTH_MS * HEAD_STARTS_AT_STEM_SHARE
}

const LAST_BLOOM_END_MS = Math.max(...BOUQUET_TULIPS.map((tulip) => bloomStartMs(tulip.spreadRank) + BLOOM_MS))
const BOW_START_MS = LAST_BLOOM_END_MS - BOW_OVERLAP_MS

/**
 * The first moment everything has grown and every flower's shimmer has settled
 * outside a crossfade, so the finished frame is fully opaque.
 */
function settledFinishMs(): number {
  const firstFullShimmerTickMs = Math.ceil(LAST_BLOOM_END_MS / SHIMMER_PERIOD_MS) * SHIMMER_PERIOD_MS
  const candidateMs = Math.max(BOW_START_MS + BOW_DRAW_MS, firstFullShimmerTickMs + SHIMMER_CROSSFADE_MS)
  const timeIntoTickMs = candidateMs % SHIMMER_PERIOD_MS
  return timeIntoTickMs >= SHIMMER_CROSSFADE_MS ? candidateMs : candidateMs - timeIntoTickMs + SHIMMER_CROSSFADE_MS
}

export const SCENE_FINISHED_MS = settledFinishMs()

const STEM_SHADE_CYCLE: readonly Shade[] = ['mid', 'light', 'dark']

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

function sceneOrigin(grid: Grid): GridPoint {
  return {
    x: grid.centerX - Math.floor(SCENE_COLUMNS / 2),
    y: grid.centerY - Math.floor(SCENE_ROWS / 2),
  }
}

function drawLeaves(grid: Grid, origin: GridPoint, elapsedMs: number): void {
  BOUQUET_LEAVES.forEach((leaf, leafIndex) => {
    const startMs = LEAF_START_MS + leaf.spreadRank * LEAF_STAGGER_MS
    const progress = easeOutCubic(phaseProgress(elapsedMs, startMs, LEAF_GROWTH_MS))
    if (progress <= 0) return
    const order = LEAF_REVEAL_ORDERS[leafIndex]
    leaf.cells.forEach((cell, cellIndex) => {
      const opacity = softRevealOpacity(order.keys[cellIndex], order.lastKey, LEAF_SOFT_DISTANCE, progress)
      grid.put(origin.x + cell.x, origin.y + cell.y, cell.char, LEAF_GREENS[cell.shade], opacity)
    })
  })
}

function drawStems(grid: Grid, origin: GridPoint, elapsedMs: number): void {
  const stemEndProgress = easeOutCubic(phaseProgress(elapsedMs, BOUQUET_START_MS, STEM_END_GROWTH_MS))
  STEM_END_CELLS.forEach((cell, cellIndex) => {
    const opacity = softRevealOpacity(
      STEM_END_REVEAL_ORDER.keys[cellIndex],
      STEM_END_REVEAL_ORDER.lastKey,
      STEM_END_SOFT_ROWS,
      stemEndProgress,
    )
    grid.put(origin.x + cell.x, origin.y + cell.y, cell.char, STEM_GREENS[cell.shade], opacity)
  })

  for (const tulip of BOUQUET_TULIPS) {
    const progress = easeInOutCubic(phaseProgress(elapsedMs, stemStartMs(tulip.spreadRank), STEM_GROWTH_MS))
    if (progress <= 0) continue
    const color = STEM_GREENS[STEM_SHADE_CYCLE[tulip.index % STEM_SHADE_CYCLE.length]]
    const lastCellIndex = tulip.stemCells.length - 1
    for (let cellIndex = 0; cellIndex <= lastCellIndex; cellIndex += 1) {
      const opacity = softRevealOpacity(cellIndex, lastCellIndex, STEM_TIP_SOFT_CELLS, progress)
      if (opacity <= 0) break
      const cell = tulip.stemCells[cellIndex]
      grid.put(origin.x + cell.x, origin.y + cell.y, cell.char, color, opacity)
    }
  }
}

function drawHeads(grid: Grid, origin: GridPoint, elapsedMs: number): void {
  const shimmerTick = Math.floor(elapsedMs / SHIMMER_PERIOD_MS)
  const shimmerTickStartMs = shimmerTick * SHIMMER_PERIOD_MS
  const shimmerFade = clampUnit((elapsedMs - shimmerTickStartMs) / SHIMMER_CROSSFADE_MS)
  for (const tulip of BOUQUET_TULIPS) {
    const startMs = bloomStartMs(tulip.spreadRank)
    if (elapsedMs <= startMs) continue
    // A head only shimmers in ticks that began after it was fully open, so the first shimmer crossfades in too.
    const fullyOpenMs = startMs + BLOOM_MS
    drawTulip(grid, {
      x: origin.x + tulip.head.x,
      y: origin.y + tulip.head.y,
      progress: easeInOutCubic(phaseProgress(elapsedMs, startMs, BLOOM_MS)),
      palette: TULIP_PALETTES[tulip.color],
      size: tulip.size,
      shimmerTick: shimmerTickStartMs >= fullyOpenMs ? shimmerTick : undefined,
      previousShimmerTick: shimmerTickStartMs - SHIMMER_PERIOD_MS >= fullyOpenMs ? shimmerTick - 1 : undefined,
      shimmerFade,
      seed: tulip.index,
    })
  }
}

function drawBow(grid: Grid, origin: GridPoint, elapsedMs: number): void {
  const progress = easeOutCubic(phaseProgress(elapsedMs, BOW_START_MS, BOW_DRAW_MS))
  if (progress <= 0) return
  BOW_CELLS.forEach((cell, cellIndex) => {
    const opacity = softRevealOpacity(BOW_REVEAL_ORDER.keys[cellIndex], BOW_REVEAL_ORDER.lastKey, BOW_SOFT_DISTANCE, progress)
    const x = origin.x + cell.x
    const y = origin.y + cell.y
    // A masked cell is ribbon covering the stems behind a loop, so it fades them out as the bow arrives.
    if (cell.shade === null) grid.fade(x, y, 1 - opacity)
    else grid.put(x, y, cell.char, RIBBON_COLORS[cell.shade], opacity)
  })
}

/**
 * Draws the whole picture for a moment in the animation. Pure in `elapsedMs`:
 * the same time always produces the same frame.
 */
export function drawScene(grid: Grid, elapsedMs: number): void {
  drawStars(grid, elapsedMs)
  if (elapsedMs < BOUQUET_START_MS) return
  const origin = sceneOrigin(grid)
  drawLeaves(grid, origin, elapsedMs)
  drawStems(grid, origin, elapsedMs)
  drawHeads(grid, origin, elapsedMs)
  drawBow(grid, origin, elapsedMs)
}

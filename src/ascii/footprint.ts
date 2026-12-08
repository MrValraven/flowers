import { BOUQUET_LEAVES, BOUQUET_TULIPS, BOW_CELLS, SCENE_COLUMNS, SCENE_ROWS, STEM_END_CELLS } from './bouquet'
import { Grid, type GridPoint } from './grid'
import { TULIP_PALETTES } from './palettes'
import { drawTulip } from './tulip'
import { headSway, leafCellSway, updateWind } from './wind'

/**
 * Where the finished bouquet can draw, in scene cells, with the breeze
 * included. Worked out once from the bouquet layout, the real head stencils
 * and the real wind, so the sky and the page layout follow every change to
 * them. Nothing here is computed per frame.
 */

/** A cell mask in scene coordinates that may reach past the scene box on every side. */
export type SceneMask = {
  /** Scene column and row of the mask's first cell; negative when the mask reaches past the scene's top left. */
  firstColumn: number
  firstRow: number
  columns: number
  rows: number
  /** 1 where the mask is set, row by row. */
  cells: Uint8Array
}

/** Inclusive scene cell bounds. */
export type SceneBounds = { left: number; right: number; top: number; bottom: number }

/** Cells of slack around the scene box, so a head swaying past the scene edge is still covered. */
const FOOTPRINT_PADDING = 8
/** The breeze is sampled over this long after the bouquet finishes, often enough to catch every peak. */
const WIND_SAMPLE_SPAN_MS = 40000
const WIND_SAMPLE_STEP_MS = 100

export function createSceneMask(firstColumn: number, firstRow: number, columns: number, rows: number): SceneMask {
  return { firstColumn, firstRow, columns, rows, cells: new Uint8Array(columns * rows) }
}

export function isMaskSet(mask: SceneMask, sceneColumn: number, sceneRow: number): boolean {
  const column = sceneColumn - mask.firstColumn
  const row = sceneRow - mask.firstRow
  if (column < 0 || row < 0 || column >= mask.columns || row >= mask.rows) return false
  return mask.cells[row * mask.columns + column] === 1
}

/** Sets every cell from `sceneColumn - reachColumns` to `sceneColumn + reachColumns` on one row. */
function setMaskSpan(mask: SceneMask, sceneColumn: number, sceneRow: number, reachColumns: number): void {
  const row = sceneRow - mask.firstRow
  if (row < 0 || row >= mask.rows) return
  const firstColumn = Math.max(0, sceneColumn - reachColumns - mask.firstColumn)
  const lastColumn = Math.min(mask.columns - 1, sceneColumn + reachColumns - mask.firstColumn)
  for (let column = firstColumn; column <= lastColumn; column += 1) mask.cells[row * mask.columns + column] = 1
}

/** The widest sideways sway each head and each leaf ever reaches, in whole cells. */
function sampleSwayReach(): { headReach: readonly number[]; leafReach: readonly number[] } {
  const widestHeadSway = new Float32Array(BOUQUET_TULIPS.length)
  const widestLeafSway = new Float32Array(BOUQUET_LEAVES.length)
  for (let ambientMs = 0; ambientMs <= WIND_SAMPLE_SPAN_MS; ambientMs += WIND_SAMPLE_STEP_MS) {
    updateWind(ambientMs)
    for (const tulip of BOUQUET_TULIPS) {
      widestHeadSway[tulip.index] = Math.max(widestHeadSway[tulip.index], Math.abs(headSway(tulip.index)))
    }
    BOUQUET_LEAVES.forEach((leaf, leafIndex) => {
      for (let cellIndex = 0; cellIndex < leaf.cells.length; cellIndex += 1) {
        widestLeafSway[leafIndex] = Math.max(widestLeafSway[leafIndex], Math.abs(leafCellSway(leafIndex, cellIndex)))
      }
    })
  }
  // Back to rest, so the first drawn frame starts from the same still wind it always did.
  updateWind(0)
  return {
    headReach: Array.from(widestHeadSway, (sway) => Math.ceil(sway)),
    leafReach: Array.from(widestLeafSway, (sway) => Math.ceil(sway)),
  }
}

function buildFootprint(): SceneMask {
  const footprint = createSceneMask(
    -FOOTPRINT_PADDING,
    -FOOTPRINT_PADDING,
    SCENE_COLUMNS + FOOTPRINT_PADDING * 2,
    SCENE_ROWS + FOOTPRINT_PADDING * 2,
  )
  const { headReach, leafReach } = sampleSwayReach()

  // Heads are drawn with their real stencils into a scratch grid; the open bloom covers every earlier stage.
  const scratch = new Grid(footprint.columns, footprint.rows)
  for (const tulip of BOUQUET_TULIPS) {
    scratch.clear()
    drawTulip(scratch, {
      x: tulip.head.x - footprint.firstColumn,
      y: tulip.head.y - footprint.firstRow,
      progress: 1,
      palette: TULIP_PALETTES[tulip.color],
      size: tulip.size,
      offsetX: 0,
      offsetY: 0,
      swellAmount: 0,
      glintCellRoll: 0,
      glintAmount: 0,
    })
    scratch.forEachCell((column, row) => {
      setMaskSpan(footprint, column + footprint.firstColumn, row + footprint.firstRow, headReach[tulip.index])
    })
    // A stem never sways further than its head.
    for (const cell of tulip.stemCells) setMaskSpan(footprint, cell.x, cell.y, headReach[tulip.index])
  }
  BOUQUET_LEAVES.forEach((leaf, leafIndex) => {
    for (const cell of leaf.cells) setMaskSpan(footprint, cell.x, cell.y, leafReach[leafIndex])
  })
  const stillCells: readonly GridPoint[] = [...STEM_END_CELLS, ...BOW_CELLS]
  for (const cell of stillCells) setMaskSpan(footprint, cell.x, cell.y, 0)
  return footprint
}

function boundsOf(mask: SceneMask): SceneBounds {
  const bounds: SceneBounds = {
    left: Number.POSITIVE_INFINITY,
    right: Number.NEGATIVE_INFINITY,
    top: Number.POSITIVE_INFINITY,
    bottom: Number.NEGATIVE_INFINITY,
  }
  for (let row = 0; row < mask.rows; row += 1) {
    for (let column = 0; column < mask.columns; column += 1) {
      if (mask.cells[row * mask.columns + column] === 0) continue
      bounds.left = Math.min(bounds.left, column + mask.firstColumn)
      bounds.right = Math.max(bounds.right, column + mask.firstColumn)
      bounds.top = Math.min(bounds.top, row + mask.firstRow)
      bounds.bottom = Math.max(bounds.bottom, row + mask.firstRow)
    }
  }
  return bounds
}

/** Every scene cell the finished bouquet can draw on, at any moment of the breeze. */
export const BOUQUET_FOOTPRINT: SceneMask = buildFootprint()

/** The bounds of `BOUQUET_FOOTPRINT`: the box the viewport has to fit so nothing is ever cropped. */
export const BOUQUET_BOUNDS: SceneBounds = boundsOf(BOUQUET_FOOTPRINT)

/** The lowest scene row of the cut stem ends, the bottom of the bouquet itself. */
export const LOWEST_STEM_END_ROW = Math.max(...STEM_END_CELLS.map((cell) => cell.y))

/**
 * The grid cell where scene cell (0, 0) is drawn: the scene box is centred on
 * the grid. This is the same rule `drawScene` places the scene with.
 */
export function sceneOriginFor(gridColumns: number, gridRows: number): GridPoint {
  return {
    x: Math.floor(gridColumns / 2) - Math.floor(SCENE_COLUMNS / 2),
    y: Math.floor(gridRows / 2) - Math.floor(SCENE_ROWS / 2),
  }
}

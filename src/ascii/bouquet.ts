import type { GridPoint } from './grid'
import type { GreenShade, RibbonShade, TulipColorName } from './palettes'
import { traceLeafBlade, traceStem, type ShadedCell, type StemCell } from './plant'
import type { TulipSize } from './tulip'

/**
 * The scene is laid out on this many columns and rows, centred on the grid.
 * The columns hug the bouquet so phones show it as large as they can: heads
 * and leaves reach columns 4 to 88 at rest, and about 3 to 90 at the
 * strongest gust, which leans right. An odd count puts the tie point on the
 * exact middle column.
 */
export const SCENE_COLUMNS = 93
export const SCENE_ROWS = 64

/** Where every stem is gathered and tied, in scene coordinates: the scene's middle column. */
export const TIE_POINT: GridPoint = { x: Math.floor(SCENE_COLUMNS / 2), y: 52 }

type TulipPlacement = {
  headX: number
  /** Scene row of the head's lowest row. */
  headBottomY: number
  size: TulipSize
  color: TulipColorName
  bend: number
}

/**
 * Hand-placed heads, back arch first so the lower front heads are drawn over
 * it. Centre is tallest, the arch drops and spreads towards both sides.
 */
const TULIP_PLACEMENTS: readonly TulipPlacement[] = [
  { headX: 46, headBottomY: 10, size: 'regular', color: 'red', bend: 0 },
  { headX: 32, headBottomY: 13, size: 'regular', color: 'yellow', bend: 0 },
  { headX: 60, headBottomY: 14, size: 'regular', color: 'purple', bend: 0 },
  { headX: 19, headBottomY: 18, size: 'regular', color: 'pink', bend: 2 },
  { headX: 73, headBottomY: 19, size: 'regular', color: 'orange', bend: -2 },
  { headX: 10, headBottomY: 26, size: 'regular', color: 'lilac', bend: 3 },
  { headX: 82, headBottomY: 27, size: 'regular', color: 'rembrandt', bend: -3 },
  { headX: 39, headBottomY: 20, size: 'small', color: 'magenta', bend: 0 },
  { headX: 53, headBottomY: 21, size: 'small', color: 'apricot', bend: 0 },
  { headX: 26, headBottomY: 26, size: 'regular', color: 'blush', bend: 0 },
  { headX: 67, headBottomY: 27, size: 'regular', color: 'cream', bend: 0 },
  { headX: 15, headBottomY: 34, size: 'small', color: 'orange', bend: 2 },
  { headX: 77, headBottomY: 35, size: 'small', color: 'magenta', bend: -2 },
  { headX: 33, headBottomY: 33, size: 'small', color: 'red', bend: 0 },
  { headX: 59, headBottomY: 33, size: 'small', color: 'yellow', bend: 0 },
  { headX: 46, headBottomY: 29, size: 'regular', color: 'pink', bend: 0 },
]

/** The first placements form the back arch, drawn a touch darker so the front heads stand forward. */
const BACK_ARCH_HEAD_COUNT = 7

export type BouquetTulip = {
  index: number
  head: GridPoint
  size: TulipSize
  color: TulipColorName
  stemCells: readonly StemCell[]
  /** 0 for the centre stem, 1 for the outermost; drives the centre-to-sides stagger. */
  spreadRank: number
  /** True for the back and top heads, which sit deeper in the bouquet. */
  isInBackArch: boolean
}

const MAXIMUM_TIE_SPREAD = 2
const TIE_SPREAD_COLUMNS_PER_STEP = 12

function stemStart(headX: number): GridPoint {
  const offset = Math.round((headX - TIE_POINT.x) / TIE_SPREAD_COLUMNS_PER_STEP)
  return {
    x: TIE_POINT.x + Math.max(-MAXIMUM_TIE_SPREAD, Math.min(MAXIMUM_TIE_SPREAD, offset)),
    y: TIE_POINT.y,
  }
}

const MAXIMUM_HEAD_DISTANCE = Math.max(...TULIP_PLACEMENTS.map((placement) => Math.abs(placement.headX - TIE_POINT.x)))

export const BOUQUET_TULIPS: readonly BouquetTulip[] = TULIP_PLACEMENTS.map((placement, index) => {
  const head = { x: placement.headX, y: placement.headBottomY }
  return {
    index,
    head,
    size: placement.size,
    color: placement.color,
    stemCells: traceStem(stemStart(placement.headX), { x: head.x, y: head.y + 1 }, placement.bend),
    spreadRank: Math.abs(placement.headX - TIE_POINT.x) / MAXIMUM_HEAD_DISTANCE,
    isInBackArch: index < BACK_ARCH_HEAD_COUNT,
  }
})

type LeafPlacement = { base: GridPoint; tip: GridPoint; bend: number; maxHalfWidth: number }

/** Outer leaves rise fairly upright, so the green fan frames the flowers and ends well inside the scene edges. */
const LEAF_PLACEMENTS: readonly LeafPlacement[] = [
  { base: { x: 43, y: 50 }, tip: { x: 9, y: 32 }, bend: -5, maxHalfWidth: 2.5 },
  { base: { x: 49, y: 50 }, tip: { x: 83, y: 33 }, bend: 5, maxHalfWidth: 2.5 },
  { base: { x: 44, y: 50 }, tip: { x: 23, y: 36 }, bend: 3, maxHalfWidth: 2.5 },
  { base: { x: 48, y: 50 }, tip: { x: 68, y: 37 }, bend: -3, maxHalfWidth: 2.5 },
]

export type BouquetLeaf = { base: GridPoint; cells: readonly ShadedCell[]; spreadRank: number }

export const BOUQUET_LEAVES: readonly BouquetLeaf[] = LEAF_PLACEMENTS.map((placement) => ({
  base: placement.base,
  cells: traceLeafBlade(placement),
  spreadRank: Math.abs(placement.tip.x - TIE_POINT.x) / MAXIMUM_HEAD_DISTANCE,
}))

/**
 * Cut stem ends below the bow: a compact, nearly parallel bundle, hand drawn
 * so the short lines stay clean. The middle column sits under the knot; shade
 * codes are L light, M mid and D dark.
 */
const STEM_END_ROWS: readonly string[] = [
  '   |||   ',
  '  /|||\\  ',
  '  || ||  ',
]

const STEM_END_SHADES: readonly string[] = [
  '   LMD   ',
  '  MLMDM  ',
  '  LM MD  ',
]

const STEM_END_FIRST_ROW = TIE_POINT.y + 1

const STEM_SHADE_BY_CODE: Record<string, GreenShade> = { L: 'light', M: 'mid', D: 'dark' }

function resolveStemEnds(): ShadedCell[] {
  const centerColumn = Math.floor(STEM_END_ROWS[0].length / 2)
  const cells: ShadedCell[] = []
  STEM_END_ROWS.forEach((row, rowIndex) => {
    for (let columnIndex = 0; columnIndex < row.length; columnIndex += 1) {
      const char = row[columnIndex]
      if (char === ' ') continue
      const shadeCode = STEM_END_SHADES[rowIndex][columnIndex]
      const shade = STEM_SHADE_BY_CODE[shadeCode]
      if (!shade) {
        throw new Error(
          `Stem end row ${rowIndex} column ${columnIndex} holds "${char}" but its shade code is "${shadeCode}" (expected L, M or D)`,
        )
      }
      cells.push({ x: TIE_POINT.x + columnIndex - centerColumn, y: STEM_END_FIRST_ROW + rowIndex, char, shade })
    }
  })
  return cells
}

/** Stem end cells ordered top row first, so drawing a prefix grows them downwards. */
export const STEM_END_CELLS: readonly ShadedCell[] = resolveStemEnds()

/**
 * The ribbon bow, centred on the tie point. Shade codes: K knot (the one cell
 * the bow is centred on), L light, M mid, D dark, and `~` masks the stems
 * behind a loop.
 */
const BOW_ROWS: readonly string[] = [
  '.--.   .--.',
  '(~~~>@<~~~)',
  "'--'/ \\'--'",
  '  _/   \\_  ',
]

const BOW_SHADES: readonly string[] = [
  'LLMM   MMMD',
  'L~~~LKM~~~D',
  'MMDDM MDDDD',
  '  MM   DD  ',
]

const KNOT_SHADE_CODE = 'K'

/** The row and column of the knot, found by its shade code. */
function findBowKnot(): GridPoint {
  const knotCells = BOW_SHADES.flatMap((row, rowIndex) =>
    [...row].flatMap((shadeCode, columnIndex) => (shadeCode === KNOT_SHADE_CODE ? [{ x: columnIndex, y: rowIndex }] : [])),
  )
  if (knotCells.length !== 1) {
    const foundAt = knotCells.map((cell) => `row ${cell.y} column ${cell.x}`).join(', ') || 'no cell'
    throw new Error(`The bow needs exactly one "${KNOT_SHADE_CODE}" knot cell in its shades, found ${foundAt}`)
  }
  return knotCells[0]
}

const RIBBON_SHADE_BY_CODE: Record<string, RibbonShade> = { K: 'knot', L: 'light', M: 'mid', D: 'dark' }

export type BowCell = GridPoint & {
  char: string
  shade: RibbonShade | null
  /** Distance from the knot in row units, with columns counted at half width. */
  distanceFromKnot: number
}

function resolveBow(): BowCell[] {
  const knot = findBowKnot()
  const cells: BowCell[] = []
  BOW_ROWS.forEach((row, rowIndex) => {
    for (let columnIndex = 0; columnIndex < row.length; columnIndex += 1) {
      const char = row[columnIndex]
      if (char === ' ') continue
      const shadeCode = BOW_SHADES[rowIndex][columnIndex]
      const isMask = char === '~'
      const shade = RIBBON_SHADE_BY_CODE[shadeCode]
      if (!isMask && !shade) {
        throw new Error(
          `Bow row ${rowIndex} column ${columnIndex} holds "${char}" but its shade code is "${shadeCode}" (expected K, L, M or D)`,
        )
      }
      const columnOffset = columnIndex - knot.x
      const rowOffset = rowIndex - knot.y
      cells.push({
        x: TIE_POINT.x + columnOffset,
        y: TIE_POINT.y + rowOffset,
        char: isMask ? ' ' : char,
        shade: isMask ? null : shade,
        distanceFromKnot: Math.hypot(columnOffset * 0.5, rowOffset),
      })
    }
  })
  return cells.sort((first, second) => first.distanceFromKnot - second.distanceFromKnot)
}

/** Bow cells ordered from the knot outwards, so drawing a prefix ties the bow. */
export const BOW_CELLS: readonly BowCell[] = resolveBow()

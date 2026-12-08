import type { GridPoint } from './grid'
import type { RibbonShade, TulipColorName } from './palettes'
import { traceLeafBlade, traceStem, type Shade, type ShadedCell, type StemCell, type TulipSize } from './tulip'

/** Where every stem is gathered and tied, in 100 x 64 scene coordinates. */
export const TIE_POINT: GridPoint = { x: 50, y: 52 }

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
  { headX: 50, headBottomY: 10, size: 'regular', color: 'red', bend: 0 },
  { headX: 36, headBottomY: 13, size: 'regular', color: 'yellow', bend: 0 },
  { headX: 64, headBottomY: 14, size: 'regular', color: 'purple', bend: 0 },
  { headX: 23, headBottomY: 18, size: 'regular', color: 'pink', bend: 2 },
  { headX: 77, headBottomY: 19, size: 'regular', color: 'orange', bend: -2 },
  { headX: 11, headBottomY: 26, size: 'regular', color: 'lilac', bend: 3 },
  { headX: 89, headBottomY: 27, size: 'regular', color: 'rembrandt', bend: -3 },
  { headX: 43, headBottomY: 20, size: 'small', color: 'magenta', bend: 0 },
  { headX: 57, headBottomY: 21, size: 'small', color: 'apricot', bend: 0 },
  { headX: 30, headBottomY: 26, size: 'regular', color: 'blush', bend: 0 },
  { headX: 71, headBottomY: 27, size: 'regular', color: 'cream', bend: 0 },
  { headX: 19, headBottomY: 34, size: 'small', color: 'orange', bend: 2 },
  { headX: 81, headBottomY: 35, size: 'small', color: 'magenta', bend: -2 },
  { headX: 37, headBottomY: 33, size: 'small', color: 'red', bend: 0 },
  { headX: 63, headBottomY: 33, size: 'small', color: 'yellow', bend: 0 },
  { headX: 50, headBottomY: 29, size: 'regular', color: 'pink', bend: 0 },
]

export type BouquetTulip = {
  index: number
  head: GridPoint
  size: TulipSize
  color: TulipColorName
  stemCells: readonly StemCell[]
  /** 0 for the centre stem, 1 for the outermost; drives the centre-to-sides stagger. */
  spreadRank: number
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
  }
})

type LeafPlacement = { base: GridPoint; tip: GridPoint; bend: number; maxHalfWidth: number }

const LEAF_PLACEMENTS: readonly LeafPlacement[] = [
  { base: { x: 47, y: 50 }, tip: { x: 5, y: 36 }, bend: -6, maxHalfWidth: 3 },
  { base: { x: 53, y: 50 }, tip: { x: 95, y: 37 }, bend: 6, maxHalfWidth: 3 },
  { base: { x: 48, y: 50 }, tip: { x: 27, y: 36 }, bend: 3, maxHalfWidth: 2.5 },
  { base: { x: 52, y: 50 }, tip: { x: 72, y: 37 }, bend: -3, maxHalfWidth: 2.5 },
]

export type BouquetLeaf = { base: GridPoint; cells: readonly ShadedCell[]; spreadRank: number }

export const BOUQUET_LEAVES: readonly BouquetLeaf[] = LEAF_PLACEMENTS.map((placement) => ({
  base: placement.base,
  cells: traceLeafBlade(placement),
  spreadRank: Math.abs(placement.tip.x - TIE_POINT.x) / MAXIMUM_HEAD_DISTANCE,
}))

/**
 * Cut stem ends fanning down below the bow, hand drawn so the short lines
 * stay clean. The middle column sits under the knot; shade codes as for heads.
 */
const STEM_END_ROWS: readonly string[] = [
  '   |||   ',
  '  /|||\\  ',
  ' / ||| \\ ',
  '/  | |  \\',
  "   ' '   ",
]

const STEM_END_SHADES: readonly string[] = [
  '   LMD   ',
  '  MLMDM  ',
  ' D LMD M ',
  'M  L D  D',
  '   L D   ',
]

const STEM_END_FIRST_ROW = TIE_POINT.y + 1

const STEM_SHADE_BY_CODE: Record<string, Shade> = { L: 'light', M: 'mid', D: 'dark' }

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
 * The ribbon bow, centred on the tie point. `o` is the knot. Shade codes:
 * K knot, L light, M mid, D dark, and `~` masks the stems behind a loop.
 */
const BOW_ROWS: readonly string[] = [
  '.--.   .--.',
  '(~~>(o)<~~)',
  "'--'/ \\'--'",
  '  _/   \\_  ',
]

const BOW_SHADES: readonly string[] = [
  'LLMM   MMMD',
  'L~~MLKMM~~D',
  'MMDDM MDDDD',
  '  MM   DD  ',
]

const BOW_KNOT_ROW = 1

const RIBBON_SHADE_BY_CODE: Record<string, RibbonShade> = { K: 'knot', L: 'light', M: 'mid', D: 'dark' }

export type BowCell = GridPoint & {
  char: string
  shade: RibbonShade | null
  /** Distance from the knot in row units, with columns counted at half width. */
  distanceFromKnot: number
}

function resolveBow(): BowCell[] {
  const knotColumn = BOW_ROWS[BOW_KNOT_ROW].indexOf('o')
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
      const columnOffset = columnIndex - knotColumn
      const rowOffset = rowIndex - BOW_KNOT_ROW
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

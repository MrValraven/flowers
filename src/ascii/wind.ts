import { BOUQUET_LEAVES, BOUQUET_TULIPS, TIE_POINT } from './bouquet'
import { hashToUnit, smoothStep } from './motion'

/**
 * A soft breeze through the finished bouquet. Every value here is a
 * translation in cells: stems flex by shifting their cells more the higher
 * they are, heads lead and dip a little at the ends of their swing, leaves
 * trail behind, and nothing is ever rotated.
 */

/** Sway of the tallest head at the strongest moment of a gust, in cells; shorter tulips sway in proportion to their stem. */
const TALLEST_HEAD_SWAY_CELLS = 3
/** Even the shortest stems keep this share of the tallest sway, so every flower visibly moves. */
const SHORTEST_SWAY_SHARE = 0.55
/** The swing is two slow sines, so it never repeats exactly. */
const MAIN_SWING_PERIOD_MS = 5200
const SECOND_SWING_PERIOD_MS = 3700
const MAIN_SWING_SHARE = 0.6
const SECOND_SWING_PHASE = 1.3
/** The breeze strengthens and settles over this period. */
const GUST_PERIOD_MS = 13000
/** Strength of the breeze between gusts, as a share of its strongest. */
const GUST_FLOOR = 0.6
/** Share of the sway that leans with the breeze (to the right); the rest swings both ways. */
const LEAN_SHARE = 0.2
/** How long the breeze takes to cross from the leftmost head to the rightmost. */
const BREEZE_CROSSING_MS = 1400
/** Extra lag per tulip, so neighbouring flowers never move exactly together. */
const TULIP_LAG_JITTER_MS = 500
/**
 * The head catches the air first; the lower stem follows this much later, so
 * a stem flexes into a soft curve instead of moving as one stiff line.
 */
const STEM_FOLLOW_MS = 220
/** Leaves are heavy and low, so they trail the flower they follow by this much. */
const LEAF_FOLLOW_MS = 420
/** How far a head dips at the far ends of its swing, in rows, like a pendulum. */
const HEAD_DIP_ROWS = 0.15
/** The breeze grows in over this long once the bouquet has finished, from rest and with no kink. */
const WIND_RAMP_MS = 3200
/** Leaves sway this share of the nearest tulip. */
const LEAF_SWAY_SHARE = 0.5
/** Columns count half as much as rows when measuring distances, matching the cell shape. */
const CELL_WIDTH_TO_HEIGHT = 0.5
const LAG_SALT = 7451

const FULL_TURN = Math.PI * 2

const tulipHeadXs = BOUQUET_TULIPS.map((tulip) => tulip.head.x)
const leftmostHeadX = Math.min(...tulipHeadXs)
const headXSpan = Math.max(1, Math.max(...tulipHeadXs) - leftmostHeadX)
const longestStemRows = Math.max(...BOUQUET_TULIPS.map((tulip) => TIE_POINT.y - tulip.head.y))

/** Per tulip: how far behind the leftmost head the breeze reaches it. */
const TULIP_LAGS_MS = BOUQUET_TULIPS.map(
  (tulip) =>
    ((tulip.head.x - leftmostHeadX) / headXSpan) * BREEZE_CROSSING_MS +
    hashToUnit(tulip.index, 0, LAG_SALT) * TULIP_LAG_JITTER_MS,
)

/** Per tulip: its head sway at full strength, in cells. */
const TULIP_SWAY_AMPLITUDES = BOUQUET_TULIPS.map(
  (tulip) =>
    TALLEST_HEAD_SWAY_CELLS *
    (SHORTEST_SWAY_SHARE + (1 - SHORTEST_SWAY_SHARE) * ((TIE_POINT.y - tulip.head.y) / longestStemRows)),
)

/** Per stem cell: its height above the tie as a share of the stem, 0 at the tie and 1 under the head. */
const STEM_HEIGHT_SHARES: readonly Float32Array[] = BOUQUET_TULIPS.map((tulip) => {
  const stemTopRow = tulip.head.y + 1
  const stemRows = Math.max(1, TIE_POINT.y - stemTopRow)
  return Float32Array.from(tulip.stemCells, (cell) => Math.min(1, (TIE_POINT.y - cell.y) / stemRows))
})

function distanceFromBase(cellX: number, cellY: number, baseX: number, baseY: number): number {
  return Math.hypot((cellX - baseX) * CELL_WIDTH_TO_HEIGHT, cellY - baseY)
}

type LeafSwaySource = { nearestTulipIndex: number; cellWeights: Float32Array }

/** Per leaf: the tulip it follows (the one nearest its tip) and each cell's share of that sway. */
const LEAF_SWAY_SOURCES: readonly LeafSwaySource[] = BOUQUET_LEAVES.map((leaf) => {
  const distances = leaf.cells.map((cell) => distanceFromBase(cell.x, cell.y, leaf.base.x, leaf.base.y))
  const tipDistance = Math.max(1, ...distances)
  const tip = leaf.cells[distances.indexOf(Math.max(...distances))] ?? leaf.base
  let nearestTulipIndex = 0
  let nearestDistance = Number.POSITIVE_INFINITY
  for (const tulip of BOUQUET_TULIPS) {
    const distance = distanceFromBase(tulip.head.x, tulip.head.y, tip.x, tip.y)
    if (distance < nearestDistance) {
      nearestDistance = distance
      nearestTulipIndex = tulip.index
    }
  }
  return {
    nearestTulipIndex,
    cellWeights: Float32Array.from(distances, (distance) => LEAF_SWAY_SHARE * (distance / tipDistance) ** 2),
  }
})

/** Per frame state, refilled by `updateWind` so drawing allocates nothing. */
const headSways = new Float32Array(BOUQUET_TULIPS.length)
const stemBodySways = new Float32Array(BOUQUET_TULIPS.length)
const headDips = new Float32Array(BOUQUET_TULIPS.length)
const leafSways = new Float32Array(BOUQUET_LEAVES.length)

/** The breeze's shape over time before amplitude and ramp: 1 is a full lean right, about -0.4 a light swing back. */
function breezeAt(breezeMs: number): number {
  const gust = GUST_FLOOR + (1 - GUST_FLOOR) * (0.5 - 0.5 * Math.cos((breezeMs / GUST_PERIOD_MS) * FULL_TURN))
  const swing =
    MAIN_SWING_SHARE * Math.sin((breezeMs / MAIN_SWING_PERIOD_MS) * FULL_TURN) +
    (1 - MAIN_SWING_SHARE) * Math.sin((breezeMs / SECOND_SWING_PERIOD_MS) * FULL_TURN + SECOND_SWING_PHASE)
  return gust * (LEAN_SHARE + (1 - LEAN_SHARE) * swing)
}

/** A tulip's head sway at `ambientMs`, in cells, including the ease in from rest. */
function tulipSwayAt(tulipIndex: number, ambientMs: number): number {
  const ramp = smoothStep(ambientMs / WIND_RAMP_MS)
  if (ramp === 0) return 0
  return ramp * TULIP_SWAY_AMPLITUDES[tulipIndex] * breezeAt(ambientMs - TULIP_LAGS_MS[tulipIndex])
}

/**
 * Works out every sway for a moment after the bouquet finished. `ambientMs`
 * is the time since it finished; at 0 or below everything is still, and the
 * breeze eases in from there with zero speed, so the hand-off has no snap.
 */
export function updateWind(ambientMs: number): void {
  for (let tulipIndex = 0; tulipIndex < headSways.length; tulipIndex += 1) {
    const sway = tulipSwayAt(tulipIndex, ambientMs)
    const swingShare = sway / TULIP_SWAY_AMPLITUDES[tulipIndex]
    headSways[tulipIndex] = sway
    stemBodySways[tulipIndex] = tulipSwayAt(tulipIndex, ambientMs - STEM_FOLLOW_MS)
    headDips[tulipIndex] = HEAD_DIP_ROWS * Math.min(1, swingShare * swingShare)
  }
  for (let leafIndex = 0; leafIndex < leafSways.length; leafIndex += 1) {
    leafSways[leafIndex] = tulipSwayAt(LEAF_SWAY_SOURCES[leafIndex].nearestTulipIndex, ambientMs - LEAF_FOLLOW_MS)
  }
}

/** Sideways offset of a tulip's head, in cells. */
export function headSway(tulipIndex: number): number {
  return headSways[tulipIndex]
}

/** How far a tulip's head dips with its swing, in rows (down is positive). */
export function headDip(tulipIndex: number): number {
  return headDips[tulipIndex]
}

/**
 * Sideways offset of one stem cell, in cells: 0 at the tie and the head's
 * sway at the top. It bends with the square of the height, and the lower
 * stem follows the head a moment late, so the stem curves as it flexes.
 */
export function stemCellSway(tulipIndex: number, cellIndex: number): number {
  const heightShare = STEM_HEIGHT_SHARES[tulipIndex][cellIndex]
  const followed = stemBodySways[tulipIndex] + (headSways[tulipIndex] - stemBodySways[tulipIndex]) * heightShare
  return followed * heightShare * heightShare
}

/** Vertical offset of one stem cell, in rows: the top of the stem dips with its head, the rest stays put. */
export function stemCellDip(tulipIndex: number, cellIndex: number): number {
  const heightShare = STEM_HEIGHT_SHARES[tulipIndex][cellIndex]
  return headDips[tulipIndex] * heightShare ** 6
}

/** Sideways offset of one leaf cell, in cells; 0 at the base, growing towards the tip. */
export function leafCellSway(leafIndex: number, cellIndex: number): number {
  return leafSways[leafIndex] * LEAF_SWAY_SOURCES[leafIndex].cellWeights[cellIndex]
}

import type { Grid, GridPoint } from './grid'
import { hashToUnit, lifetimeEnvelope } from './motion'
import { RIBBON_COLORS, TULIP_PALETTES } from './palettes'

/**
 * Love in the air: a few faint motes, like loose pollen or petal flecks, that
 * drift with the breeze and a little upwards, and now and then a small `<3`
 * rising from between the flowers. They are drawn before the stars and the
 * bouquet, so they pass behind anything solid instead of dimming it.
 * Positions are fractional and use the grid's sub-cell offsets, so motes glide.
 */

const FULL_TURN = Math.PI * 2

/** Motes live in slots; each slot shows one mote at a time, then rests before the next. */
const MOTE_SLOT_COUNT = 5
const MOTE_FIRST_DELAY_MS = 2600
const MOTE_SLOT_STAGGER_MS = 1900
const MOTE_MINIMUM_CYCLE_MS = 11000
const MOTE_CYCLE_SPREAD_MS = 4000
const MOTE_MINIMUM_LIFETIME_MS = 6500
const MOTE_LIFETIME_SPREAD_MS = 2500
const MOTE_FADE_IN_MS = 2200
const MOTE_FADE_OUT_MS = 2600
const MOTE_MINIMUM_PEAK_OPACITY = 0.35
const MOTE_PEAK_OPACITY_SPREAD = 0.2
/** Where motes appear, in scene cells: the sky over and between the flower heads. */
const MOTE_AREA_LEFT = 6
const MOTE_AREA_WIDTH = 80
const MOTE_AREA_TOP = 4
const MOTE_AREA_HEIGHT = 32
/** Drift to the right with the breeze, in cells per second. */
const MOTE_MINIMUM_DRIFT = 0.45
const MOTE_DRIFT_SPREAD = 0.4
/** Upward drift, in rows per second. */
const MOTE_MINIMUM_RISE = 0.12
const MOTE_RISE_SPREAD = 0.16
/** A slow sideways and vertical wander on top of the drift. */
const MOTE_WANDER_CELLS = 0.6
const MOTE_WANDER_PERIOD_MS = 4300
const MOTE_BOB_ROWS = 0.25
const MOTE_BOB_PERIOD_MS = 5600
const MOTE_CHARACTERS = ['.', '.', '.', "'", '`', ','] as const
const MOTE_COLORS = [
  TULIP_PALETTES.pink.light,
  TULIP_PALETTES.cream.light,
  TULIP_PALETTES.apricot.light,
  TULIP_PALETTES.lilac.light,
  TULIP_PALETTES.yellow.light,
] as const

/** One heart at most, starting roughly every 8 to 12 seconds. */
const HEART_FIRST_DELAY_MS = 5000
const HEART_CYCLE_MS = 10000
const HEART_START_SPREAD_MS = 2000
const HEART_LIFETIME_MS = 4600
const HEART_FADE_IN_MS = 1400
const HEART_FADE_OUT_MS = 2200
const HEART_RISE_ROWS_PER_SECOND = 0.55
const HEART_DRIFT_CELLS_PER_SECOND = 0.12
const HEART_PEAK_OPACITY = 0.45
/** The soft pink of the bow's ribbon. */
const HEART_COLOR = RIBBON_COLORS.light
/**
 * Gaps between the finished flower heads, in scene cells (the `<` cell), where
 * a heart has clear sky for its whole rise.
 */
const HEART_SPAWN_POINTS: readonly GridPoint[] = [
  { x: 21, y: 10 },
  { x: 69, y: 11 },
  { x: 8, y: 15 },
  { x: 41, y: 14 },
  { x: 49, y: 15 },
  { x: 82, y: 16 },
  { x: 28, y: 18 },
  { x: 62, y: 19 },
  { x: 17, y: 25 },
  { x: 23, y: 33 },
  { x: 67, y: 34 },
]

const SLOT_SALT = 9001
const MOTE_SALT = 9101
const HEART_SALT = 9203

/** Draws one character at a fractional position: the nearest cell holds it and the offset carries the rest. */
function putGliding(
  grid: Grid,
  columnPosition: number,
  rowPosition: number,
  char: string,
  color: string,
  opacity: number,
): void {
  const column = Math.round(columnPosition)
  const row = Math.round(rowPosition)
  grid.put(column, row, char, color, opacity, columnPosition - column, rowPosition - row)
}

function drawPollen(grid: Grid, origin: GridPoint, ambientMs: number): void {
  for (let slotIndex = 0; slotIndex < MOTE_SLOT_COUNT; slotIndex += 1) {
    const localMs = ambientMs - MOTE_FIRST_DELAY_MS - slotIndex * MOTE_SLOT_STAGGER_MS
    if (localMs <= 0) continue
    const cycleMs = MOTE_MINIMUM_CYCLE_MS + hashToUnit(slotIndex, 0, SLOT_SALT) * MOTE_CYCLE_SPREAD_MS
    const cycleIndex = Math.floor(localMs / cycleMs)
    const timeMs = localMs - cycleIndex * cycleMs
    const lifetimeMs = MOTE_MINIMUM_LIFETIME_MS + hashToUnit(slotIndex, cycleIndex, MOTE_SALT) * MOTE_LIFETIME_SPREAD_MS
    const envelope = lifetimeEnvelope(timeMs, lifetimeMs, MOTE_FADE_IN_MS, MOTE_FADE_OUT_MS)
    if (envelope <= 0) continue

    const seconds = timeMs / 1000
    const wanderPhase = hashToUnit(slotIndex, cycleIndex, MOTE_SALT + 1) * FULL_TURN
    const startX = MOTE_AREA_LEFT + hashToUnit(slotIndex, cycleIndex, MOTE_SALT + 2) * MOTE_AREA_WIDTH
    const startY = MOTE_AREA_TOP + hashToUnit(slotIndex, cycleIndex, MOTE_SALT + 3) * MOTE_AREA_HEIGHT
    const drift = MOTE_MINIMUM_DRIFT + hashToUnit(slotIndex, cycleIndex, MOTE_SALT + 4) * MOTE_DRIFT_SPREAD
    const rise = MOTE_MINIMUM_RISE + hashToUnit(slotIndex, cycleIndex, MOTE_SALT + 5) * MOTE_RISE_SPREAD
    const columnPosition =
      origin.x +
      startX +
      drift * seconds +
      MOTE_WANDER_CELLS * Math.sin((timeMs / MOTE_WANDER_PERIOD_MS) * FULL_TURN + wanderPhase)
    const rowPosition =
      origin.y +
      startY -
      rise * seconds +
      MOTE_BOB_ROWS * Math.sin((timeMs / MOTE_BOB_PERIOD_MS) * FULL_TURN + wanderPhase * 2)
    const char = MOTE_CHARACTERS[Math.floor(hashToUnit(slotIndex, cycleIndex, MOTE_SALT + 6) * MOTE_CHARACTERS.length)]
    const color = MOTE_COLORS[Math.floor(hashToUnit(slotIndex, cycleIndex, MOTE_SALT + 7) * MOTE_COLORS.length)]
    const peakOpacity =
      MOTE_MINIMUM_PEAK_OPACITY + hashToUnit(slotIndex, cycleIndex, MOTE_SALT + 8) * MOTE_PEAK_OPACITY_SPREAD
    putGliding(grid, columnPosition, rowPosition, char, color, peakOpacity * envelope)
  }
}

function drawHeart(grid: Grid, origin: GridPoint, ambientMs: number): void {
  const localMs = ambientMs - HEART_FIRST_DELAY_MS
  if (localMs <= 0) return
  const cycleIndex = Math.floor(localMs / HEART_CYCLE_MS)
  const startMs = hashToUnit(cycleIndex, 0, HEART_SALT) * HEART_START_SPREAD_MS
  const timeMs = localMs - cycleIndex * HEART_CYCLE_MS - startMs
  const envelope = lifetimeEnvelope(timeMs, HEART_LIFETIME_MS, HEART_FADE_IN_MS, HEART_FADE_OUT_MS)
  if (envelope <= 0) return

  const seconds = timeMs / 1000
  const spawnPoint =
    HEART_SPAWN_POINTS[Math.floor(hashToUnit(cycleIndex, 0, HEART_SALT + 1) * HEART_SPAWN_POINTS.length)]
  const columnPosition = origin.x + spawnPoint.x + HEART_DRIFT_CELLS_PER_SECOND * seconds
  const rowPosition = origin.y + spawnPoint.y - HEART_RISE_ROWS_PER_SECOND * seconds
  const opacity = HEART_PEAK_OPACITY * envelope
  putGliding(grid, columnPosition, rowPosition, '<', HEART_COLOR, opacity)
  putGliding(grid, columnPosition + 1, rowPosition, '3', HEART_COLOR, opacity)
}

/**
 * Draws the motes for `ambientMs` after the bouquet finished; nothing at 0 or
 * before. `origin` is the scene's top left cell on the grid.
 */
export function drawMotes(grid: Grid, origin: GridPoint, ambientMs: number): void {
  if (ambientMs <= 0) return
  drawPollen(grid, origin, ambientMs)
  drawHeart(grid, origin, ambientMs)
}

import { mixHexColors } from './color'
import { BOUQUET_FOOTPRINT, createSceneMask, isMaskSet, type SceneMask } from './footprint'
import type { Grid, GridPoint } from './grid'
import { clampUnit, hashToUnit, lifetimeEnvelope, smoothStep } from './motion'
import { NIGHT_COLOR } from './palettes'

/**
 * The night sky, in two depths: many tiny, dim far stars (always `.`) and a
 * few brighter near ones. Every star keeps one character for good and
 * breathes on its own slow sine, so the sky stays calm. No star sits on or
 * next to the bouquet, even at the widest sway of the breeze, and no near
 * star has a neighbour close enough to read as a typed pair. Once the bouquet
 * has finished, a faint shooting star now and then crosses a small patch of
 * the upper sky.
 */

type StarLayer = {
  /** On average one star per this many cells, where the sky is fully open. */
  cellsPerStar: number
  salt: number
  /** The layer fades in over this window of the opening. */
  fadeInStartMs: number
  fadeInEndMs: number
  minimumPeriodMs: number
  maximumPeriodMs: number
  minimumPeak: number
  maximumPeak: number
  /** Share of its peak a star keeps at its dimmest, so no star ever drops out of sight. */
  restingShare: number
  /** Picks a star's character; the brighter its peak, the bolder the character. */
  characterFor: (peakIntensity: number) => string
  /** Near stars stand alone: one with any other star close by is left out. */
  isNear: boolean
}

const FAR_LAYER: StarLayer = {
  cellsPerStar: 85,
  salt: 20261208,
  fadeInStartMs: 0,
  fadeInEndMs: 1200,
  minimumPeriodMs: 6500,
  maximumPeriodMs: 13000,
  minimumPeak: 0.24,
  maximumPeak: 0.52,
  restingShare: 0.6,
  characterFor: () => '.',
  isNear: false,
}

/** Near stars above this peak are drawn as `*`, the rest as `+`. */
const BRIGHTEST_NEAR_PEAK = 0.86

const NEAR_LAYER: StarLayer = {
  cellsPerStar: 900,
  salt: 20261214,
  fadeInStartMs: 350,
  fadeInEndMs: 1600,
  minimumPeriodMs: 4200,
  maximumPeriodMs: 8500,
  minimumPeak: 0.66,
  maximumPeak: 0.96,
  restingShare: 0.5,
  characterFor: (peakIntensity) => (peakIntensity >= BRIGHTEST_NEAR_PEAK ? '*' : '+'),
  isNear: true,
}

const STAR_LAYERS: readonly StarLayer[] = [FAR_LAYER, NEAR_LAYER]

/** Colour steps per hue; fine enough that a slow sine never visibly steps. */
const BRIGHTNESS_LEVEL_COUNT = 20

/** The sky behind the bouquet holds fewer stars, so the flowers stand clear. */
const CLEAR_REGION_HALF_WIDTH = 44
const CLEAR_REGION_HALF_HEIGHT = 30
const CLEAR_REGION_ROW_OFFSET = 4
const CLEAR_REGION_INNER_DISTANCE = 0.8
const CLEAR_REGION_FADE_DISTANCE = 0.5
const CLEAR_REGION_DENSITY = 0.35

/** No star within this many columns and rows of anything the bouquet can draw. */
const BOUQUET_CLEARANCE_COLUMNS = 3
const BOUQUET_CLEARANCE_ROWS = 2
/** A near star is dropped when another star sits within this many columns on its own or an adjacent row. */
const NEAR_STAR_NEIGHBOUR_COLUMNS = 3
const NEAR_STAR_NEIGHBOUR_ROWS = 1

type StarHue = { color: string; weight: number; maximumMix: number }

const STAR_HUES: readonly StarHue[] = [
  { color: '#e4ebf7', weight: 0.45, maximumMix: 0.78 },
  { color: '#a9c1ff', weight: 0.27, maximumMix: 0.75 },
  { color: '#c9b8f2', weight: 0.22, maximumMix: 0.75 },
  { color: '#f2d9a0', weight: 0.06, maximumMix: 0.68 },
]

type Star = {
  column: number
  row: number
  hueIndex: number
  periodMs: number
  phase: number
  peakIntensity: number
  restingShare: number
  character: string
  fadeInStartMs: number
  fadeInEndMs: number
  isNear: boolean
}

type StarField = { columns: number; rows: number; originX: number; originY: number; stars: readonly Star[] }

let cachedStarField: StarField | null = null

const colorsByHueAndLevel: readonly (readonly string[])[] = STAR_HUES.map((hue) => {
  const colors: string[] = []
  for (let level = 0; level <= BRIGHTNESS_LEVEL_COUNT; level += 1) {
    colors.push(mixHexColors(NIGHT_COLOR, hue.color, (level / BRIGHTNESS_LEVEL_COUNT) * hue.maximumMix))
  }
  return colors
})

function densityAt(column: number, row: number, columns: number, rows: number): number {
  const horizontalDistance = (column - columns / 2) / CLEAR_REGION_HALF_WIDTH
  const verticalDistance = (row - (rows / 2 + CLEAR_REGION_ROW_OFFSET)) / CLEAR_REGION_HALF_HEIGHT
  const distance = Math.hypot(horizontalDistance, verticalDistance)
  const clearness = 1 - clampUnit((distance - CLEAR_REGION_INNER_DISTANCE) / CLEAR_REGION_FADE_DISTANCE)
  return 1 - clearness * (1 - CLEAR_REGION_DENSITY)
}

/**
 * The bouquet's footprint grown by the clearance, with every row then filled
 * from its leftmost to its rightmost set cell, so the gaps between leaves,
 * stems and heads count as bouquet too. Scene coordinates.
 */
const STAR_FREE_MASK: SceneMask = (() => {
  const mask = createSceneMask(
    BOUQUET_FOOTPRINT.firstColumn - BOUQUET_CLEARANCE_COLUMNS,
    BOUQUET_FOOTPRINT.firstRow - BOUQUET_CLEARANCE_ROWS,
    BOUQUET_FOOTPRINT.columns + BOUQUET_CLEARANCE_COLUMNS * 2,
    BOUQUET_FOOTPRINT.rows + BOUQUET_CLEARANCE_ROWS * 2,
  )
  for (let row = 0; row < mask.rows; row += 1) {
    let leftmostColumn = mask.columns
    let rightmostColumn = -1
    for (let column = 0; column < mask.columns; column += 1) {
      const sceneColumn = column + mask.firstColumn
      const sceneRow = row + mask.firstRow
      let isNearBouquet = false
      for (
        let rowShift = -BOUQUET_CLEARANCE_ROWS;
        rowShift <= BOUQUET_CLEARANCE_ROWS && !isNearBouquet;
        rowShift += 1
      ) {
        for (let columnShift = -BOUQUET_CLEARANCE_COLUMNS; columnShift <= BOUQUET_CLEARANCE_COLUMNS; columnShift += 1) {
          if (isMaskSet(BOUQUET_FOOTPRINT, sceneColumn + columnShift, sceneRow + rowShift)) {
            isNearBouquet = true
            break
          }
        }
      }
      if (!isNearBouquet) continue
      leftmostColumn = Math.min(leftmostColumn, column)
      rightmostColumn = Math.max(rightmostColumn, column)
    }
    for (let column = leftmostColumn; column <= rightmostColumn; column += 1) mask.cells[row * mask.columns + column] = 1
  }
  return mask
})()

function pickHueIndex(roll: number): number {
  let cumulativeWeight = 0
  for (let hueIndex = 0; hueIndex < STAR_HUES.length; hueIndex += 1) {
    cumulativeWeight += STAR_HUES[hueIndex].weight
    if (roll < cumulativeWeight) return hueIndex
  }
  return 0
}

/** True when any star other than the one at (column, row) is within the near star neighbourhood. */
function hasNeighbourStar(isTaken: Uint8Array, columns: number, rows: number, column: number, row: number): boolean {
  for (let neighbourRow = row - NEAR_STAR_NEIGHBOUR_ROWS; neighbourRow <= row + NEAR_STAR_NEIGHBOUR_ROWS; neighbourRow += 1) {
    if (neighbourRow < 0 || neighbourRow >= rows) continue
    for (
      let neighbourColumn = column - NEAR_STAR_NEIGHBOUR_COLUMNS;
      neighbourColumn <= column + NEAR_STAR_NEIGHBOUR_COLUMNS;
      neighbourColumn += 1
    ) {
      if (neighbourColumn < 0 || neighbourColumn >= columns) continue
      if (neighbourColumn === column && neighbourRow === row) continue
      if (isTaken[neighbourRow * columns + neighbourColumn] === 1) return true
    }
  }
  return false
}

function buildStarField(columns: number, rows: number, origin: GridPoint): StarField {
  const stars: Star[] = []
  const isTaken = new Uint8Array(columns * rows)
  // Near stars first, so a far star never lands on a near one.
  for (const layer of [...STAR_LAYERS].reverse()) {
    const sizeSalt = layer.salt ^ Math.imul(columns, 7919) ^ Math.imul(rows, 104729)
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const placementRoll = hashToUnit(column, row, sizeSalt)
        if (placementRoll >= densityAt(column, row, columns, rows) / layer.cellsPerStar) continue
        if (isTaken[row * columns + column] === 1) continue
        if (isMaskSet(STAR_FREE_MASK, column - origin.x, row - origin.y)) continue
        isTaken[row * columns + column] = 1
        const peakRoll = hashToUnit(column, row, sizeSalt + 4) ** 2
        const peakIntensity = layer.minimumPeak + peakRoll * (layer.maximumPeak - layer.minimumPeak)
        stars.push({
          column,
          row,
          hueIndex: pickHueIndex(hashToUnit(column, row, sizeSalt + 1)),
          periodMs:
            layer.minimumPeriodMs + hashToUnit(column, row, sizeSalt + 2) * (layer.maximumPeriodMs - layer.minimumPeriodMs),
          phase: hashToUnit(column, row, sizeSalt + 3),
          peakIntensity,
          restingShare: layer.restingShare,
          character: layer.characterFor(peakIntensity),
          fadeInStartMs: layer.fadeInStartMs,
          fadeInEndMs: layer.fadeInEndMs,
          isNear: layer.isNear,
        })
      }
    }
  }
  const standaloneStars = stars.filter(
    (star) => !star.isNear || !hasNeighbourStar(isTaken, columns, rows, star.column, star.row),
  )
  return { columns, rows, originX: origin.x, originY: origin.y, stars: standaloneStars }
}

function starFieldFor(grid: Grid, origin: GridPoint): StarField {
  if (
    !cachedStarField ||
    cachedStarField.columns !== grid.columns ||
    cachedStarField.rows !== grid.rows ||
    cachedStarField.originX !== origin.x ||
    cachedStarField.originY !== origin.y
  ) {
    cachedStarField = buildStarField(grid.columns, grid.rows, origin)
  }
  return cachedStarField
}

function drawStarField(grid: Grid, origin: GridPoint, elapsedMs: number): void {
  for (const star of starFieldFor(grid, origin).stars) {
    const fadeIn = smoothStep((elapsedMs - star.fadeInStartMs) / (star.fadeInEndMs - star.fadeInStartMs))
    if (fadeIn === 0) continue
    const cyclePosition = elapsedMs / star.periodMs + star.phase
    const breath = 0.5 - 0.5 * Math.cos(cyclePosition * Math.PI * 2)
    const intensity = star.peakIntensity * (star.restingShare + (1 - star.restingShare) * breath) * fadeIn
    const level = Math.round(intensity * BRIGHTNESS_LEVEL_COUNT)
    if (level === 0) continue
    grid.put(star.column, star.row, star.character, colorsByHueAndLevel[star.hueIndex][level])
  }
}

/**
 * Shooting stars: one slot every `SHOOTING_STAR_SLOT_MS`, the streak starting
 * somewhere in the first `SHOOTING_STAR_START_SPREAD_MS` of it, so one crosses
 * every 20 to 40 seconds. It is short, faint and quick, high in the sky, and
 * never passes over the bouquet.
 */
const SHOOTING_STAR_FIRST_DELAY_MS = 9000
const SHOOTING_STAR_SLOT_MS = 30000
const SHOOTING_STAR_START_SPREAD_MS = 10000
const SHOOTING_STAR_LIFETIME_MS = 850
const SHOOTING_STAR_FADE_IN_MS = 140
const SHOOTING_STAR_FADE_OUT_MS = 360
/** Columns the head travels over its life, and rows it drops per column (cells are twice as tall as wide). */
const SHOOTING_STAR_TRAVEL_COLUMNS = 15
const SHOOTING_STAR_DROP_PER_COLUMN = 0.24
const SHOOTING_STAR_TRAIL_CHARACTERS = ['*', '-', '-', '-', '.', '.', '.'] as const
const SHOOTING_STAR_PEAK_OPACITY = 0.8
/** Each trail cell behind the head keeps this share of the one before it. */
const SHOOTING_STAR_TRAIL_FALLOFF = 0.72
const SHOOTING_STAR_COLOR = '#e9efff'
/** Streaks stay within this many rows below the scene's top edge (and inside the grid). */
const SHOOTING_STAR_LOWEST_SCENE_ROW = 14
/** Paths tried per slot before that slot stays empty. */
const SHOOTING_STAR_PATH_ATTEMPTS = 6
const SHOOTING_STAR_SALT = 6607

/**
 * Per column of `STAR_FREE_MASK`: its first set row in scene rows, the
 * highest a streak may not reach, so a streak never passes over the bouquet
 * or dips between two heads. Columns the mask never sets keep no limit.
 */
const UNLIMITED_SKYLINE_ROW = 0x7fff

const SKYLINE_BY_MASK_COLUMN = (() => {
  const skyline = new Int16Array(STAR_FREE_MASK.columns).fill(UNLIMITED_SKYLINE_ROW)
  for (let column = 0; column < STAR_FREE_MASK.columns; column += 1) {
    for (let row = 0; row < STAR_FREE_MASK.rows; row += 1) {
      if (STAR_FREE_MASK.cells[row * STAR_FREE_MASK.columns + column] === 0) continue
      skyline[column] = row + STAR_FREE_MASK.firstRow
      break
    }
  }
  return skyline
})()

function isOpenSky(grid: Grid, origin: GridPoint, column: number, row: number): boolean {
  if (column < 0 || column >= grid.columns || row < 1) return false
  const sceneRow = row - origin.y
  if (sceneRow > SHOOTING_STAR_LOWEST_SCENE_ROW) return false
  const maskColumn = column - origin.x - STAR_FREE_MASK.firstColumn
  if (maskColumn < 0 || maskColumn >= STAR_FREE_MASK.columns) return true
  return sceneRow < SKYLINE_BY_MASK_COLUMN[maskColumn]
}

function drawShootingStar(grid: Grid, origin: GridPoint, ambientMs: number): void {
  const localMs = ambientMs - SHOOTING_STAR_FIRST_DELAY_MS
  if (localMs <= 0) return
  const slotIndex = Math.floor(localMs / SHOOTING_STAR_SLOT_MS)
  const startMs = hashToUnit(slotIndex, 0, SHOOTING_STAR_SALT) * SHOOTING_STAR_START_SPREAD_MS
  const timeMs = localMs - slotIndex * SHOOTING_STAR_SLOT_MS - startMs
  const envelope = lifetimeEnvelope(timeMs, SHOOTING_STAR_LIFETIME_MS, SHOOTING_STAR_FADE_IN_MS, SHOOTING_STAR_FADE_OUT_MS)
  if (envelope <= 0) return

  const lowestRow = Math.min(grid.rows - 1, origin.y + SHOOTING_STAR_LOWEST_SCENE_ROW)
  for (let attempt = 0; attempt < SHOOTING_STAR_PATH_ATTEMPTS; attempt += 1) {
    const direction = hashToUnit(slotIndex, attempt, SHOOTING_STAR_SALT + 1) < 0.5 ? -1 : 1
    const startColumn = Math.floor(hashToUnit(slotIndex, attempt, SHOOTING_STAR_SALT + 2) * grid.columns)
    const startRow = 1 + Math.floor(hashToUnit(slotIndex, attempt, SHOOTING_STAR_SALT + 3) * Math.max(1, lowestRow * 0.6))
    let isPathClear = true
    for (let step = 0; step <= SHOOTING_STAR_TRAVEL_COLUMNS && isPathClear; step += 1) {
      const column = startColumn + direction * step
      const row = Math.round(startRow + step * SHOOTING_STAR_DROP_PER_COLUMN)
      isPathClear = isOpenSky(grid, origin, column, row)
    }
    if (!isPathClear) continue

    const headStep = (timeMs / SHOOTING_STAR_LIFETIME_MS) * SHOOTING_STAR_TRAVEL_COLUMNS
    let opacity = SHOOTING_STAR_PEAK_OPACITY * envelope
    for (let trailIndex = 0; trailIndex < SHOOTING_STAR_TRAIL_CHARACTERS.length; trailIndex += 1) {
      const step = headStep - trailIndex
      if (step < 0) break
      const columnPosition = startColumn + direction * step
      const rowPosition = startRow + step * SHOOTING_STAR_DROP_PER_COLUMN
      const column = Math.round(columnPosition)
      const row = Math.round(rowPosition)
      grid.put(
        column,
        row,
        SHOOTING_STAR_TRAIL_CHARACTERS[trailIndex],
        SHOOTING_STAR_COLOR,
        opacity,
        columnPosition - column,
        rowPosition - row,
      )
      opacity *= SHOOTING_STAR_TRAIL_FALLOFF
    }
    return
  }
}

/**
 * Draws the sky for `elapsedMs` since the start (`ambientMs` since the
 * bouquet finished). `origin` is the scene's top left cell on the grid.
 */
export function drawStars(grid: Grid, origin: GridPoint, elapsedMs: number, ambientMs: number): void {
  drawStarField(grid, origin, Math.max(0, elapsedMs))
  drawShootingStar(grid, origin, ambientMs)
}

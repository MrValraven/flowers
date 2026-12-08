import type { Grid } from './grid'
import { clampUnit } from './motion'
import { BACKGROUND_COLOR } from './renderer'

const CELLS_PER_STAR = 115
const FIELD_SEED = 20261208

const FADE_IN_MS = 800
const MINIMUM_PERIOD_MS = 2000
const MAXIMUM_PERIOD_MS = 6000
const MINIMUM_PEAK_INTENSITY = 0.45
const RESTING_INTENSITY = 0.2
const TWINKLE_SHARPNESS = 1.6

const DIM_CHARACTER_THRESHOLD = 0.5
const BRIGHTEST_CHARACTER_THRESHOLD = 0.82
const MEDIUM_CHARACTER = '+'
const BRIGHTEST_CHARACTER = '*'
const DIM_CHARACTERS = ['.', '.', '.', "'"] as const

const BRIGHTNESS_LEVEL_COUNT = 6

const CLEAR_REGION_HALF_WIDTH = 44
const CLEAR_REGION_HALF_HEIGHT = 30
const CLEAR_REGION_ROW_OFFSET = 4
const CLEAR_REGION_INNER_DISTANCE = 0.8
const CLEAR_REGION_FADE_DISTANCE = 0.5
const CLEAR_REGION_DENSITY = 0.35

type StarHue = { color: string; weight: number; maximumMix: number }

const STAR_HUES: readonly StarHue[] = [
  { color: '#e4ebf7', weight: 0.45, maximumMix: 0.72 },
  { color: '#a9c1ff', weight: 0.27, maximumMix: 0.7 },
  { color: '#c9b8f2', weight: 0.22, maximumMix: 0.7 },
  { color: '#f2d9a0', weight: 0.06, maximumMix: 0.62 },
]

type Star = {
  column: number
  row: number
  hueIndex: number
  periodMs: number
  phase: number
  peakIntensity: number
  dimCharacter: string
}

type StarField = { columns: number; rows: number; stars: readonly Star[] }

let cachedStarField: StarField | null = null

const colorsByHueAndLevel: readonly (readonly string[])[] = STAR_HUES.map((hue) => {
  const colors: string[] = []
  for (let level = 0; level <= BRIGHTNESS_LEVEL_COUNT; level += 1) {
    colors.push(mixHexColors(BACKGROUND_COLOR, hue.color, (level / BRIGHTNESS_LEVEL_COUNT) * hue.maximumMix))
  }
  return colors
})

function parseHexColor(hexColor: string): [number, number, number] {
  const digits = hexColor.replace('#', '')
  const expanded = digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits
  return [
    Number.parseInt(expanded.slice(0, 2), 16),
    Number.parseInt(expanded.slice(2, 4), 16),
    Number.parseInt(expanded.slice(4, 6), 16),
  ]
}

function mixHexColors(fromColor: string, toColor: string, amount: number): string {
  const fromChannels = parseHexColor(fromColor)
  const toChannels = parseHexColor(toColor)
  const mixedChannels = fromChannels.map((fromChannel, channelIndex) =>
    Math.round(fromChannel + (toChannels[channelIndex] - fromChannel) * amount),
  )
  return `#${mixedChannels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}

function hashToUnit(column: number, row: number, salt: number): number {
  let value = Math.imul(column + 1, 374761393) ^ Math.imul(row + 1, 668265263) ^ Math.imul(salt, 1274126177)
  value = Math.imul(value ^ (value >>> 13), 1103515245)
  value ^= value >>> 16
  value = Math.imul(value, 2246822519)
  value ^= value >>> 13
  return (value >>> 0) / 4294967296
}

function densityAt(column: number, row: number, columns: number, rows: number): number {
  const horizontalDistance = (column - columns / 2) / CLEAR_REGION_HALF_WIDTH
  const verticalDistance = (row - (rows / 2 + CLEAR_REGION_ROW_OFFSET)) / CLEAR_REGION_HALF_HEIGHT
  const distance = Math.hypot(horizontalDistance, verticalDistance)
  const clearness = 1 - clampUnit((distance - CLEAR_REGION_INNER_DISTANCE) / CLEAR_REGION_FADE_DISTANCE)
  return 1 - clearness * (1 - CLEAR_REGION_DENSITY)
}

function pickHueIndex(roll: number): number {
  let cumulativeWeight = 0
  for (let hueIndex = 0; hueIndex < STAR_HUES.length; hueIndex += 1) {
    cumulativeWeight += STAR_HUES[hueIndex].weight
    if (roll < cumulativeWeight) return hueIndex
  }
  return 0
}

function buildStarField(columns: number, rows: number): StarField {
  const sizeSalt = FIELD_SEED ^ Math.imul(columns, 7919) ^ Math.imul(rows, 104729)
  const stars: Star[] = []
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const placementRoll = hashToUnit(column, row, sizeSalt)
      if (placementRoll >= densityAt(column, row, columns, rows) / CELLS_PER_STAR) continue
      stars.push({
        column,
        row,
        hueIndex: pickHueIndex(hashToUnit(column, row, sizeSalt + 1)),
        periodMs: MINIMUM_PERIOD_MS + hashToUnit(column, row, sizeSalt + 2) * (MAXIMUM_PERIOD_MS - MINIMUM_PERIOD_MS),
        phase: hashToUnit(column, row, sizeSalt + 3),
        peakIntensity: MINIMUM_PEAK_INTENSITY + hashToUnit(column, row, sizeSalt + 4) * (1 - MINIMUM_PEAK_INTENSITY),
        dimCharacter: DIM_CHARACTERS[Math.floor(hashToUnit(column, row, sizeSalt + 5) * DIM_CHARACTERS.length)],
      })
    }
  }
  return { columns, rows, stars }
}

function starFieldFor(grid: Grid): StarField {
  if (!cachedStarField || cachedStarField.columns !== grid.columns || cachedStarField.rows !== grid.rows) {
    cachedStarField = buildStarField(grid.columns, grid.rows)
  }
  return cachedStarField
}

function characterFor(star: Star, intensity: number): string {
  if (intensity < DIM_CHARACTER_THRESHOLD) return star.dimCharacter
  if (intensity < BRIGHTEST_CHARACTER_THRESHOLD) return MEDIUM_CHARACTER
  return BRIGHTEST_CHARACTER
}

export function drawStars(grid: Grid, elapsedMs: number): void {
  const safeElapsedMs = Math.max(0, elapsedMs)
  const fadeProgress = clampUnit(safeElapsedMs / FADE_IN_MS)
  const fadeIn = fadeProgress * fadeProgress * (3 - 2 * fadeProgress)
  if (fadeIn === 0) return

  for (const star of starFieldFor(grid).stars) {
    const cyclePosition = safeElapsedMs / star.periodMs + star.phase
    const twinkle = (0.5 - 0.5 * Math.cos(cyclePosition * Math.PI * 2)) ** TWINKLE_SHARPNESS
    const intensity = star.peakIntensity * (RESTING_INTENSITY + (1 - RESTING_INTENSITY) * twinkle) * fadeIn
    const level = Math.round(intensity * BRIGHTNESS_LEVEL_COUNT)
    if (level === 0) continue
    grid.put(star.column, star.row, characterFor(star, intensity), colorsByHueAndLevel[star.hueIndex][level])
  }
}

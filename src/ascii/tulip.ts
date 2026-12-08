import { colorSteps, mixHexColors } from './color'
import type { Grid } from './grid'
import {
  clampUnit,
  easeInOutCubic,
  easeOutCubic,
  growthFrontPosition,
  growthGlow,
  growthOpacity,
  hashToUnit,
  inverseEaseInOutCubic,
  smoothStep,
} from './motion'
import { TONES_BY_BRIGHTNESS, type PetalTones, type Tone, type TulipPalette } from './palettes'

/**
 * Tulip heads drawn from hand-made stencils. Every stencil pairs its
 * characters with a tone map, so a head is lit like a cupped flower: a soft
 * key light from the upper left, a rim of light along the right edge, and
 * deep tone at the cup base and in the creases between petals. Character
 * density is a second tonal channel: dense glyphs fill the lit body, light
 * glyphs draw rims, tips and creases, so silhouettes stay clean.
 */

export type TulipSize = 'regular' | 'small'

/** Characters and tones of one stage; tone codes are H highlight, L light, M mid, S shade, D deep. */
type StencilSource = { rows: readonly string[]; tones: readonly string[] }

type StencilCell = {
  offsetX: number
  offsetY: number
  char: string
  tone: Tone
  isEdge: boolean
  isFlame: boolean
}

type ResolvedStencil = { cells: readonly StencilCell[] }

const TONE_BY_CODE: Record<string, Tone> = { H: 'highlight', L: 'light', M: 'mid', S: 'shade', D: 'deep' }

const BUD_SOURCE: StencilSource = {
  rows: [
    ' /@\\ ',
    '(@#%)',
    " \\%/ ",
  ],
  tones: [
    ' LHM ',
    'LHMSL',
    ' SDS ',
  ],
}

const OPENING_SOURCE: StencilSource = {
  rows: [
    '   /@\\   ',
    ' /\\@#&/\\ ',
    '(@#@#8%&)',
    ' \\@&#%%/ ',
    "  '\\%/'  ",
  ],
  tones: [
    '   LHM   ',
    ' LMHLMSML',
    'LHLMLMSSL',
    ' MLMSSSL ',
    '  SSDSS  ',
  ],
}

/**
 * Open heads: three petal tips, an outer petal on each side wrapping a centre
 * petal, and a cup that tapers to the stem so it reads as a tulip, not a box.
 */
const SMALL_BLOOM_SOURCE: StencilSource = {
  rows: [
    ' /\\ /@\\ /\\ ',
    '(@@\\@#8/%&)',
    '(@#(@#8)&%)',
    ' \\&(@#8)%/ ',
    '  \\&\\8/%/  ',
    "   '\\_/'   ",
  ],
  tones: [
    ' LM LHM ML ',
    'LHLSHLMSMSL',
    'LHLSHLMSMSL',
    ' LMDLMSDSL ',
    '  MSDSDSL  ',
    '   SSDSS   ',
  ],
}

const REGULAR_BLOOM_SOURCE: StencilSource = {
  rows: [
    ' /\\  /@\\  /\\ ',
    '(@@\\/@#@\\/&%)',
    '(@#@(@#8)&%%)',
    '(@#&(@#8)%&%)',
    ' \\#&\\@#8/%&/ ',
    '  \\&%\\8/%%/  ',
    "   '\\_#_/'   ",
  ],
  tones: [
    ' LM  LHM  ML ',
    'LHHSSHLMSSMSL',
    'LHLMSHLMSMSSL',
    'LLMSDLLMDSMSL',
    ' LMSDLMSDSSL ',
    '  MSSDSDSSL  ',
    '   SSDSDSS   ',
  ],
}

/** Rembrandt flames: feathered stripes two and six columns out from the centre, plus a central streak from the base. */
function isFlameCell(columnOffset: number, rowIndex: number, height: number): boolean {
  const distance = Math.abs(columnOffset)
  const isStripe = distance % 4 === 2
  const isFeather = distance % 4 === 3 && rowIndex % 2 === 1
  const isCentralStreak = distance === 0 && rowIndex >= height - 3
  return isStripe || isFeather || isCentralStreak
}

function resolveStencil(source: StencilSource): ResolvedStencil {
  const height = source.rows.length
  const width = Math.max(...source.rows.map((row) => row.length))
  const centerColumn = Math.floor(width / 2)
  const isFilled = (columnIndex: number, rowIndex: number): boolean => {
    const row = source.rows[rowIndex]
    return row !== undefined && columnIndex >= 0 && columnIndex < row.length && row[columnIndex] !== ' '
  }

  const cells: StencilCell[] = []
  source.rows.forEach((row, rowIndex) => {
    for (let columnIndex = 0; columnIndex < row.length; columnIndex += 1) {
      const char = row[columnIndex]
      if (char === ' ') continue
      const toneCode = source.tones[rowIndex]?.[columnIndex] ?? ' '
      const tone = TONE_BY_CODE[toneCode]
      if (!tone) {
        throw new Error(
          `Tulip stencil row ${rowIndex} column ${columnIndex} holds "${char}" but its tone code is "${toneCode}" (expected H, L, M, S or D)`,
        )
      }
      const isEdge =
        !isFilled(columnIndex - 1, rowIndex) ||
        !isFilled(columnIndex + 1, rowIndex) ||
        !isFilled(columnIndex, rowIndex - 1) ||
        !isFilled(columnIndex, rowIndex + 1)
      const columnOffset = columnIndex - centerColumn
      cells.push({
        offsetX: columnOffset,
        offsetY: rowIndex - (height - 1),
        char,
        tone,
        isEdge,
        isFlame: !isEdge && isFlameCell(columnOffset, rowIndex, height),
      })
    }
  })
  return { cells }
}

const BUD = resolveStencil(BUD_SOURCE)
const OPENING = resolveStencil(OPENING_SOURCE)
const BLOOM_BY_SIZE: Record<TulipSize, ResolvedStencil> = {
  regular: resolveStencil(REGULAR_BLOOM_SOURCE),
  small: resolveStencil(SMALL_BLOOM_SOURCE),
}

/**
 * Every head gets its own glyph texture: dense glyphs swap with dense ones and
 * medium glyphs with medium ones, so tone and silhouette hold while no two
 * heads look stamped from the same plate. Outline glyphs never change.
 */
const GLYPHS_BY_DENSITY: readonly (readonly string[])[] = [
  ['@', '8', '#'],
  ['&', '%'],
]
const DENSITY_CLASS_BY_GLYPH = new Map<string, readonly string[]>(
  GLYPHS_BY_DENSITY.flatMap((densityClass) => densityClass.map((glyph) => [glyph, densityClass] as const)),
)
/** One texture per flower of the bouquet; a head's variant index picks its texture. */
const HEAD_VARIANT_COUNT = 16
const GLYPH_VARIANT_SALT = 7211
/** Fits every stencil offset into one non-negative integer for hashing. */
const POSITION_HASH_STRIDE = 64
const POSITION_HASH_BIAS = 32

/**
 * The glyph a head with `variantIndex` draws in place of `char`. It depends on
 * the position only, so the same spot keeps its glyph through bud, opening
 * and bloom and an unchanged spot never flickers during a stage change.
 */
function variantGlyph(char: string, variantIndex: number, offsetX: number, offsetY: number): string {
  const densityClass = DENSITY_CLASS_BY_GLYPH.get(char)
  if (!densityClass) return char
  const positionKey = (offsetY + POSITION_HASH_BIAS) * POSITION_HASH_STRIDE + offsetX + POSITION_HASH_BIAS
  const roll = hashToUnit(variantIndex, positionKey, GLYPH_VARIANT_SALT)
  return densityClass[Math.floor(roll * densityClass.length)]
}

function stencilVariant(stencil: ResolvedStencil, variantIndex: number): ResolvedStencil {
  return {
    cells: stencil.cells.map((cell) => ({
      ...cell,
      char: variantGlyph(cell.char, variantIndex, cell.offsetX, cell.offsetY),
    })),
  }
}

/** One grid position during a stage change: the cell leaving, the cell arriving, or both. */
type BlendCell = {
  offsetX: number
  offsetY: number
  outgoing: StencilCell | null
  incoming: StencilCell | null
  /**
   * 0 at the base row, 1 at the top row; the incoming stage is revealed in
   * this order. Every cell of a row shares its key, so a row arrives whole
   * with its outline and never shows petal body without its brackets.
   */
  revealKey: number
}

/**
 * Width of the reveal front, as a share of the whole head. Kept narrow so a
 * head mid-change is a clean shape: the new stage below the front, the old
 * one above it, and only a thin band where single-stage cells fade.
 */
const HEAD_REVEAL_SOFTNESS = 0.2
/** Behind the front, cells stay lifted towards a brighter tone for this share of the head, like the stems drawn with light. */
const HEAD_FRONT_GLOW_LENGTH = 0.35
/** How far a cell right at the reveal front gets towards its brighter tone. */
const HEAD_FRONT_LIFT_STRENGTH = 0.6
/** A position drawn in both stages swaps glyphs, at full opacity, once its arrival passes this. */
const HANDOVER_ARRIVAL = 0.5

/**
 * When each stage is complete, in head progress. The scene eases head
 * progress in and out (`easeInOutCubic`), so these are eased values. The bud
 * fades in as one piece over a fixed share of the bloom time, measured in
 * time: about 250 ms of a 1800 ms bloom. Then the bud opens and the opening
 * becomes the full bloom.
 */
const BUD_FADE_IN_SHARE = 0.14
const BUD_APPEARS_BY = easeInOutCubic(BUD_FADE_IN_SHARE)
const OPENING_ARRIVES_BY = 0.6

/**
 * Pairs every position of the outgoing stage with the incoming one. Both
 * stencils share the head's base centre as origin.
 */
function blendStages(outgoing: ResolvedStencil, incoming: ResolvedStencil): BlendCell[] {
  const cellByPosition = new Map<string, BlendCell>()
  const cellAt = (stencilCell: StencilCell): BlendCell => {
    const positionKey = `${stencilCell.offsetX},${stencilCell.offsetY}`
    let blendCell = cellByPosition.get(positionKey)
    if (!blendCell) {
      blendCell = {
        offsetX: stencilCell.offsetX,
        offsetY: stencilCell.offsetY,
        outgoing: null,
        incoming: null,
        revealKey: -stencilCell.offsetY,
      }
      cellByPosition.set(positionKey, blendCell)
    }
    return blendCell
  }
  for (const stencilCell of outgoing.cells) cellAt(stencilCell).outgoing = stencilCell
  for (const stencilCell of incoming.cells) cellAt(stencilCell).incoming = stencilCell

  const blendCells = [...cellByPosition.values()]
  const farthestKey = Math.max(...blendCells.map((blendCell) => blendCell.revealKey))
  for (const blendCell of blendCells) blendCell.revealKey = farthestKey > 0 ? blendCell.revealKey / farthestKey : 0
  return blendCells
}

/** Every stage of one head's texture, with the stage changes paired up ahead of time. */
type HeadForms = {
  bud: ResolvedStencil
  bloom: ResolvedStencil
  budToOpening: readonly BlendCell[]
  openingToBloom: readonly BlendCell[]
}

function headFormsFor(size: TulipSize, variantIndex: number): HeadForms {
  const bud = stencilVariant(BUD, variantIndex)
  const opening = stencilVariant(OPENING, variantIndex)
  const bloom = stencilVariant(BLOOM_BY_SIZE[size], variantIndex)
  return { bud, bloom, budToOpening: blendStages(bud, opening), openingToBloom: blendStages(opening, bloom) }
}

function headFormsForEveryVariant(size: TulipSize): readonly HeadForms[] {
  return Array.from({ length: HEAD_VARIANT_COUNT }, (_, variantIndex) => headFormsFor(size, variantIndex))
}

const HEAD_FORMS_BY_SIZE: Record<TulipSize, readonly HeadForms[]> = {
  regular: headFormsForEveryVariant('regular'),
  small: headFormsForEveryVariant('small'),
}

/** Heads drawn without a variant index pick one from their grid position, so they still differ from each other. */
const POSITION_VARIANT_SALT = 7219

function headFormsForOptions(options: TulipOptions): HeadForms {
  const variantIndex =
    options.variantIndex ?? Math.floor(hashToUnit(options.x, options.y, POSITION_VARIANT_SALT) * HEAD_VARIANT_COUNT)
  const forms = HEAD_FORMS_BY_SIZE[options.size]
  return forms[((Math.round(variantIndex) % forms.length) + forms.length) % forms.length]
}

/**
 * Light on a petal (a glint on one cell, or the swell of a whole head as it
 * finishes opening) lifts a cell's tone towards its next brighter tone. The
 * brightest tone has no brighter neighbour, so it lifts towards white. Every
 * step is precomputed, so a frame mixes no colours.
 */
const BRIGHTEN_STEP_COUNT = 16
/** How much a highlight cell, which has no brighter tone, lifts towards white at full brightening. */
const HIGHLIGHT_WHITE_MIX = 0.55
/** How far a glinting cell gets towards its brighter tone at the top of its swell. */
const GLINT_STRENGTH = 0.8
/** How far every cell of a head gets towards its brighter tone at the top of the arrival swell. */
const ARRIVAL_SWELL_STRENGTH = 0.75

type BrightenSteps = Record<Tone, readonly string[]>

function buildBrightenSteps(tones: PetalTones): BrightenSteps {
  const steps = {} as Record<Tone, readonly string[]>
  TONES_BY_BRIGHTNESS.forEach((tone, brightnessIndex) => {
    const brighterTone = TONES_BY_BRIGHTNESS[brightnessIndex + 1]
    const targetColor = brighterTone ? tones[brighterTone] : mixHexColors(tones[tone], '#ffffff', HIGHLIGHT_WHITE_MIX)
    steps[tone] = colorSteps(tones[tone], targetColor, BRIGHTEN_STEP_COUNT)
  })
  return steps
}

const brightenStepsByTones = new Map<PetalTones, BrightenSteps>()

function brightenStepsFor(tones: PetalTones): BrightenSteps {
  let steps = brightenStepsByTones.get(tones)
  if (!steps) {
    steps = buildBrightenSteps(tones)
    brightenStepsByTones.set(tones, steps)
  }
  return steps
}

/** The colour of `tone` lifted by `amount` (0 is the tone itself, 1 is all the way to its brighter tone). */
function brightenedColor(tones: PetalTones, tone: Tone, amount: number): string {
  if (amount <= 0) return tones[tone]
  return brightenStepsFor(tones)[tone][Math.round(clampUnit(amount) * BRIGHTEN_STEP_COUNT)]
}

function tonesFor(palette: TulipPalette, cell: StencilCell): PetalTones {
  const secondary = palette.secondary
  if (!secondary) return palette
  const isSecondaryCell =
    (palette.twoToneRule === 'edge' && cell.isEdge) || (palette.twoToneRule === 'flame' && cell.isFlame)
  return isSecondaryCell ? secondary : palette
}


export type TulipOptions = {
  /** Grid column of the head's centre. */
  x: number
  /** Grid row of the head's lowest row, just above the stem top. */
  y: number
  /** 0 is nothing yet, then a bud that opens; 1 is fully open. Eased in and out by the caller. */
  progress: number
  palette: TulipPalette
  size: TulipSize
  /** Sideways sway of the whole head, in cells (fractional). It only translates the head. */
  offsetX: number
  /** Vertical bob of the whole head, in rows (fractional, down is positive). It only translates the head. */
  offsetY: number
  /** 0 to 1, how luminous the whole head is: the short swell as it finishes opening. */
  swellAmount: number
  /** 0 to 1, picks which cell of a fully open head glints. */
  glintCellRoll: number
  /** 0 to 1, how far that cell has swelled towards its glint; 0 keeps the head still. */
  glintAmount: number
  /**
   * Picks the head's glyph texture; pass the flower's index so no two heads
   * share one. Without it the texture follows the head's grid position.
   */
  variantIndex?: number
}

function putStencilCell(grid: Grid, options: TulipOptions, cell: StencilCell, brightening: number, opacity: number): void {
  const color = brightenedColor(tonesFor(options.palette, cell), cell.tone, brightening)
  grid.put(options.x + cell.offsetX, options.y + cell.offsetY, cell.char, color, opacity, options.offsetX, options.offsetY)
}

function drawOpenHead(grid: Grid, options: TulipOptions, stencil: ResolvedStencil): void {
  const cells = stencil.cells
  const swellBrightening = options.swellAmount * ARRIVAL_SWELL_STRENGTH
  const glintBrightening = options.glintAmount * GLINT_STRENGTH
  const glintCellIndex =
    glintBrightening > 0 ? Math.min(cells.length - 1, Math.floor(clampUnit(options.glintCellRoll) * cells.length)) : -1
  for (let cellIndex = 0; cellIndex < cells.length; cellIndex += 1) {
    const brightening = cellIndex === glintCellIndex ? Math.max(swellBrightening, glintBrightening) : swellBrightening
    putStencilCell(grid, options, cells[cellIndex], brightening, 1)
  }
}

/**
 * The bud arrives as one whole piece: every cell fades in together, starting
 * lifted towards a brighter tone and settling to its own as it lands.
 */
function drawBudFadeIn(grid: Grid, options: TulipOptions, bud: ResolvedStencil, fadeProgress: number): void {
  const opacity = easeOutCubic(fadeProgress)
  const brightening = Math.max(
    options.swellAmount * ARRIVAL_SWELL_STRENGTH,
    (1 - smoothStep(fadeProgress)) * HEAD_FRONT_LIFT_STRENGTH,
  )
  for (const cell of bud.cells) putStencilCell(grid, options, cell, brightening, opacity)
}

/**
 * Changes one stage into the next behind a narrow front rising from the base.
 * A position drawn in both stages swaps its glyph at full opacity as the front
 * passes, so the head never dims into a ghost; only cells that belong to one
 * stage fade. Cells just behind the front are lifted towards a brighter tone,
 * so the new stage is drawn with light, and settle as the front moves on. At
 * the end of the change the front has passed every cell by its whole glow.
 */
function drawStageChange(grid: Grid, options: TulipOptions, cells: readonly BlendCell[], changeProgress: number): void {
  const swellBrightening = options.swellAmount * ARRIVAL_SWELL_STRENGTH
  const frontPosition = growthFrontPosition(changeProgress, 1, HEAD_REVEAL_SOFTNESS, HEAD_FRONT_GLOW_LENGTH)
  for (const blendCell of cells) {
    const distanceBehindFront = frontPosition - blendCell.revealKey
    const arrival = growthOpacity(distanceBehindFront, HEAD_REVEAL_SOFTNESS)
    const frontLift =
      distanceBehindFront > 0 ? growthGlow(distanceBehindFront, HEAD_FRONT_GLOW_LENGTH) * HEAD_FRONT_LIFT_STRENGTH : 0
    const brightening = Math.max(swellBrightening, frontLift)
    const { outgoing, incoming } = blendCell
    if (outgoing && incoming) {
      putStencilCell(grid, options, arrival >= HANDOVER_ARRIVAL ? incoming : outgoing, brightening, 1)
    } else if (outgoing) {
      putStencilCell(grid, options, outgoing, brightening, 1 - arrival)
    } else if (incoming) {
      putStencilCell(grid, options, incoming, brightening, arrival)
    }
  }
}

export function drawTulip(grid: Grid, options: TulipOptions): void {
  const progress = options.progress
  if (progress <= 0) return
  const forms = headFormsForOptions(options)
  if (progress >= 1) {
    drawOpenHead(grid, options, forms.bloom)
    return
  }
  if (progress < BUD_APPEARS_BY) {
    drawBudFadeIn(grid, options, forms.bud, inverseEaseInOutCubic(progress) / BUD_FADE_IN_SHARE)
    return
  }
  if (progress < OPENING_ARRIVES_BY) {
    drawStageChange(grid, options, forms.budToOpening, (progress - BUD_APPEARS_BY) / (OPENING_ARRIVES_BY - BUD_APPEARS_BY))
    return
  }
  drawStageChange(grid, options, forms.openingToBloom, (progress - OPENING_ARRIVES_BY) / (1 - OPENING_ARRIVES_BY))
}

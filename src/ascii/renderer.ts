import type { Grid } from './grid'
import { LEAF_GREENS, STEM_GREENS } from './palettes'

/** JetBrains Mono is bundled (see main.tsx), so every device draws the same glyphs; the system stack is the fallback. */
export const FONT_FAMILY = '"JetBrains Mono Variable", ui-monospace, "SF Mono", Menlo, Consolas, monospace'
/**
 * The night sky colour at the screen edges. Other modules mix faint colours
 * toward it, and the page background in index.css matches it, so the canvas
 * edge never shows a seam against the page or the iPhone safe areas.
 */
export const BACKGROUND_COLOR = '#0b0d14'
export const LINE_HEIGHT_RATIO = 1.2
/** Small phone sizes get the heavier weight so thin strokes stay legible; larger sizes read cleaner at 500. */
export const FONT_WEIGHT = 600
const LARGE_TEXT_FONT_WEIGHT = 500
const LARGE_TEXT_MINIMUM_FONT_SIZE = 10

const MEASURE_FONT_SIZE = 100
const DEFAULT_MARGIN_RATIO = 0.06
const MINIMUM_FONT_SIZE = 4
/** iPhones report 3, but a 2x backing store already looks sharp and costs less than half the pixels. */
const MAXIMUM_PIXEL_RATIO = 3
/** At or above this ratio, glyph positions (offsets included) are rounded to device pixels. */
const FULL_SNAP_MINIMUM_PIXEL_RATIO = 2

/**
 * Opacity steps a cell is drawn at; each colour and step pair is one batch with
 * one `globalAlpha`. Fine enough that a slow fade of a faint mote glides
 * instead of stepping visibly.
 */
const OPACITY_LEVEL_COUNT = 24
/** Distinct colours kept as reusable batches before the pool is rebuilt. */
const BATCH_POOL_COLOR_LIMIT = 1024

/*
 * Bloom. Every glowing cell is drawn as a soft light blob into a small glow
 * buffer (one texel is half a cell tall), which is halved twice into wider
 * levels. The levels are added back up from the widest, each upscale being a
 * smooth bilinear step, and the result is added under the crisp text with
 * 'lighter'. Sizes follow the cell, so the glow looks the same on a phone and
 * on a large screen. Nothing here uses ctx.filter or shadowBlur.
 */
/** Glow texel size in cells (of the cell height). */
const GLOW_TEXEL_CELL_HEIGHT_SHARE = 0.5
/** A glyph's light blob, as a share of the cell, centred on the glyph's ink. */
const GLOW_BLOB_WIDTH_SHARE = 0.8
const GLOW_BLOB_HEIGHT_SHARE = 0.6
/**
 * Glow brightness is half luminance, half the brightest channel, so saturated
 * purples and reds bloom like the greens do. Below the start a colour does not
 * glow, at the full mark it glows fully: deep tones and faint stars stay dark.
 */
const GLOW_BRIGHTNESS_START = 0.3
const GLOW_BRIGHTNESS_FULL = 0.98
/** Ink coverage of a dense glyph, as a share of its cell; glyphs with this much ink or more glow fully. */
const GLOW_FULL_INK_DENSITY = 0.2
/** Below 1, so a sparse glyph like `.` keeps some light instead of vanishing from the bloom. */
const GLOW_INK_EXPONENT = 0.75
/** Cells whose blob would be fainter than this are skipped. */
const GLOW_MINIMUM_ALPHA = 0.01
/** How much of the tight one-cell core is kept in the sum. */
const GLOW_CORE_WEIGHT = 0.6
/** The two-cell level, added onto the core. */
const GLOW_MIDDLE_WEIGHT = 1
/** The four-cell halo, added onto the middle level. Above 1, so it is added twice. */
const GLOW_WIDE_WEIGHT = 1.25
/** The whole bloom's strength when it is added under the text. */
const BLOOM_STRENGTH = 0.22
/**
 * Stems and leaves bloom at this share of a petal's glow, so the flowers stay
 * the brightest thing on the page. Every stem and leaf green gets it exactly;
 * other greenish colours get it by how saturated they are, so the pale front
 * of a growing stem (a mix towards its glow colour) still lights up as it
 * grows, then settles to the damped glow.
 */
const GREEN_GLOW_SHARE = 0.5
/** Hues (in degrees) counted as plant green. Yellow petals sit below, at about 50. */
const GREEN_HUE_START_DEGREES = 70
const GREEN_HUE_END_DEGREES = 170
/** Chroma (brightest minus darkest channel, 0 to 1) where a greenish colour starts and finishes being damped. */
const GREEN_DAMPING_CHROMA_START = 0.22
const GREEN_DAMPING_CHROMA_FULL = 0.32
const PLANT_GREENS: ReadonlySet<string> = new Set(
  [...Object.values(STEM_GREENS), ...Object.values(LEAF_GREENS)].map((color) => color.toLowerCase()),
)
/** Glow buffers are sized in multiples of this, so every halving is exact. */
const GLOW_SIZE_MULTIPLE = 4

/*
 * The sky. A barely-there warm violet lift behind the bouquet and a gentle
 * fall-off to the edge colour, computed once per resize with a little dither
 * noise so the dark gradient never bands.
 */
const SKY_PLATEAU_LIFT: readonly [number, number, number] = [2, 2, 4]
const SKY_GLOW_LIFT: readonly [number, number, number] = [7, 4, 11]
/** Centre of the warm glow, as a share of the bouquet box, from its top. */
const SKY_GLOW_CENTER_HEIGHT_SHARE = 0.4
/** Radius of the warm glow, as a share of the larger side of the bouquet box. */
const SKY_GLOW_RADIUS_SHARE = 0.62
const SKY_GLOW_FALLOFF = 2.4
/**
 * The lift fades along an ellipse inscribed in the screen: full inside this
 * share of its radius, gone at the ellipse itself, so every edge is exactly
 * the edge colour and the fade has no corners.
 */
const SKY_LIFT_FULL_RADIUS_SHARE = 0.15
/** Peak to peak dither noise, in 8-bit levels. */
const SKY_DITHER_LEVELS = 1.2

/**
 * Cells sharing one colour and opacity level. The arrays keep their length
 * between frames and only `count` is reset, so batching allocates nothing once
 * the pool has warmed up. Positions are in cells and include each cell's
 * sub-cell offset, so they can be fractional.
 */
type DrawBatch = {
  color: string
  opacityLevel: number
  /** How strongly this colour blooms at full opacity, from 0 to 1. */
  glowWeight: number
  count: number
  characters: string[]
  columnPositions: number[]
  rowPositions: number[]
  glyphInks: GlyphInk[]
}

/** Where a glyph's ink sits in its cell and how much of it there is, measured once per character. */
type GlyphInk = {
  /** From 0 to 1, how strongly the glyph blooms for its amount of ink. */
  glowWeight: number
  /** Ink centroid relative to the cell centre, in cell widths and cell heights. */
  centerColumnShift: number
  centerRowShift: number
}

/** One level of the glow pyramid: an opaque black canvas the bloom light is added into. */
type GlowLevel = {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
}

export type ViewportFit = {
  width: number
  height: number
  pixelRatio: number
  minimumColumns: number
  minimumRows: number
  marginRatio?: number
}

export type GridLayout = {
  fontSize: number
  cellWidth: number
  cellHeight: number
  columns: number
  rows: number
  offsetX: number
  offsetY: number
}

/** The backing store ratio the renderer uses for a device pixel ratio. */
export function effectivePixelRatio(devicePixelRatio: number): number {
  return Math.min(MAXIMUM_PIXEL_RATIO, Math.max(1, devicePixelRatio || 1))
}

function fontWeightFor(fontSize: number): number {
  return fontSize >= LARGE_TEXT_MINIMUM_FONT_SIZE ? LARGE_TEXT_FONT_WEIGHT : FONT_WEIGHT
}

function fontFor(fontSize: number, fontWeight = fontWeightFor(fontSize)): string {
  return `${fontWeight} ${fontSize}px ${FONT_FAMILY}`
}

/** Resolves once the bundled font can draw the scene's characters (or the browser gave up on it). */
export function loadRendererFont(): Promise<void> {
  if (!('fonts' in document)) return Promise.resolve()
  const sample = 'M|/\\.*'
  return Promise.all([
    document.fonts.load(fontFor(MEASURE_FONT_SIZE, FONT_WEIGHT), sample),
    document.fonts.load(fontFor(MEASURE_FONT_SIZE, LARGE_TEXT_FONT_WEIGHT), sample),
  ]).then(
    () => undefined,
    () => undefined,
  )
}

function smoothstep(edgeStart: number, edgeEnd: number, value: number): number {
  const progress = Math.min(1, Math.max(0, (value - edgeStart) / (edgeEnd - edgeStart)))
  return progress * progress * (3 - 2 * progress)
}

function parseColorChannels(color: string): [number, number, number, number] | null {
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())
  if (hexMatch) {
    const digits = hexMatch[1]
    const expanded = digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits
    return [
      Number.parseInt(expanded.slice(0, 2), 16),
      Number.parseInt(expanded.slice(2, 4), 16),
      Number.parseInt(expanded.slice(4, 6), 16),
      1,
    ]
  }
  const functionalMatch = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(color.trim())
  if (functionalMatch) {
    const alphaText = functionalMatch[4]
    const alpha =
      alphaText === undefined ? 1 : alphaText.endsWith('%') ? Number.parseFloat(alphaText) / 100 : Number(alphaText)
    return [Number(functionalMatch[1]), Number(functionalMatch[2]), Number(functionalMatch[3]), alpha]
  }
  return null
}

/** Hue in degrees (0 to 360) of 0 to 255 channels, or -1 for a grey. */
function hueDegrees(red: number, green: number, blue: number): number {
  const brightest = Math.max(red, green, blue)
  const chroma = brightest - Math.min(red, green, blue)
  if (chroma === 0) return -1
  const sector =
    brightest === red ? ((green - blue) / chroma + 6) % 6 : brightest === green ? (blue - red) / chroma + 2 : (red - green) / chroma + 4
  return sector * 60
}

/** The share of its glow a colour keeps: 1 for petals and sky, `GREEN_GLOW_SHARE` for settled plant greens. */
function greenGlowShare(color: string, red: number, green: number, blue: number): number {
  if (PLANT_GREENS.has(color.trim().toLowerCase())) return GREEN_GLOW_SHARE
  const hue = hueDegrees(red, green, blue)
  if (hue < GREEN_HUE_START_DEGREES || hue > GREEN_HUE_END_DEGREES) return 1
  const chroma = (Math.max(red, green, blue) - Math.min(red, green, blue)) / 255
  const damping = smoothstep(GREEN_DAMPING_CHROMA_START, GREEN_DAMPING_CHROMA_FULL, chroma)
  return 1 - damping * (1 - GREEN_GLOW_SHARE)
}

/** How strongly a colour blooms, with a soft knee, so highlights glow and deep tones do not. */
function colorGlowWeight(color: string): number {
  const channels = parseColorChannels(color)
  if (!channels) return 0.5
  const [red, green, blue, alpha] = channels
  const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255
  const brightestChannel = Math.max(red, green, blue) / 255
  const brightness = ((luminance + brightestChannel) / 2) * alpha
  return smoothstep(GLOW_BRIGHTNESS_START, GLOW_BRIGHTNESS_FULL, brightness) * greenGlowShare(color, red, green, blue)
}

function createGlowLevel(): GlowLevel {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) {
    throw new Error('This browser refused a second 2D canvas for the glow buffer, so the bloom cannot be drawn')
  }
  return { canvas, context }
}

function resizeGlowLevel(level: GlowLevel, width: number, height: number): void {
  if (level.canvas.width !== width) level.canvas.width = width
  if (level.canvas.height !== height) level.canvas.height = height
  level.context.setTransform(1, 0, 0, 1, 0, 0)
  level.context.imageSmoothingEnabled = true
}

/** Scales an opaque level's light by `keptShare` by laying black over it. */
function dimGlowLevel(level: GlowLevel, keptShare: number): void {
  if (keptShare >= 1) return
  const context = level.context
  context.globalCompositeOperation = 'source-over'
  context.globalAlpha = 1 - Math.max(0, keptShare)
  context.fillStyle = '#000'
  context.fillRect(0, 0, level.canvas.width, level.canvas.height)
  context.globalAlpha = 1
}

/** Adds `source` stretched over the whole of `target`, `gain` times (above 1 means repeated additions). */
function addGlowLevel(target: GlowLevel, source: GlowLevel, gain: number): void {
  const context = target.context
  context.globalCompositeOperation = 'lighter'
  for (let remainingGain = gain; remainingGain > 0.001; remainingGain -= 1) {
    context.globalAlpha = Math.min(1, remainingGain)
    context.drawImage(source.canvas, 0, 0, target.canvas.width, target.canvas.height)
  }
  context.globalAlpha = 1
  context.globalCompositeOperation = 'source-over'
}

/** Replaces `target` with `source` scaled to its size; an exact halving averages each 2x2 block. */
function copyGlowLevel(target: GlowLevel, source: GlowLevel): void {
  const context = target.context
  context.globalCompositeOperation = 'copy'
  context.drawImage(source.canvas, 0, 0, target.canvas.width, target.canvas.height)
  context.globalCompositeOperation = 'source-over'
}

export class CanvasGridRenderer {
  private readonly canvas: HTMLCanvasElement
  private readonly context: CanvasRenderingContext2D
  private layout: GridLayout | null = null
  private viewportWidth = 0
  private viewportHeight = 0
  private pixelRatio = 1
  private minimumColumns = 0
  private minimumRows = 0
  /** The canvas font for the current layout, built once per resize. */
  private layoutFont = ''
  /** From a cell's centre line to the alphabetic baseline, snapped to device pixels, in CSS pixels. */
  private baselineFromCellTop = 0
  private shouldSnapToDevicePixels = false
  private characterWidthRatio = 0.6

  /** The sky, drawn once per resize at CSS pixel resolution and stretched over the canvas each frame. */
  private readonly skyCanvas = document.createElement('canvas')
  private hasSky = false

  private readonly glowCore = createGlowLevel()
  private readonly glowMiddle = createGlowLevel()
  private readonly glowWide = createGlowLevel()
  /** Glow texels per CSS pixel for the core level. */
  private glowScale = 0

  /** Ink measurements per character for the current font, filled lazily. */
  private readonly glyphInkByCharacter = new Map<string, GlyphInk>()
  private inkContext: CanvasRenderingContext2D | null = null

  /** Batches by colour, each holding one slot per opacity level, reused every frame. */
  private readonly batchesByColor = new Map<string, Array<DrawBatch | undefined>>()
  /** Batches filled this frame, in the order they were first used. */
  private readonly activeBatches: DrawBatch[] = []
  private readonly collectCell = (
    column: number,
    row: number,
    char: string,
    color: string,
    opacity: number,
    offsetX: number,
    offsetY: number,
  ): void => {
    // A cell without a colour (a scene bug mid-edit) is skipped so one bad cell never stops the whole frame.
    if (char === ' ' || !color) return
    const opacityLevel = Math.round(opacity * OPACITY_LEVEL_COUNT)
    if (opacityLevel <= 0) return
    const batch = this.batchFor(color, Math.min(OPACITY_LEVEL_COUNT, opacityLevel))
    if (batch.count === 0) this.activeBatches.push(batch)
    batch.characters[batch.count] = char
    batch.columnPositions[batch.count] = column + offsetX
    batch.rowPositions[batch.count] = row + offsetY
    batch.glyphInks[batch.count] = this.glyphInkFor(char)
    batch.count += 1
  }

  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) {
      throw new Error('This browser cannot create a 2D canvas context, so the ASCII stage cannot be drawn')
    }
    this.canvas = canvas
    this.context = context
  }

  measureCharacterWidthRatio(): number {
    this.context.font = fontFor(MEASURE_FONT_SIZE)
    const widthRatio = this.context.measureText('M').width / MEASURE_FONT_SIZE
    if (this.layoutFont) this.context.font = this.layoutFont
    return widthRatio
  }

  /** The cell size for a whole number of device pixels per cell width, snapped exactly as the layout will be. */
  private cellSizeFor(cellDevicePixels: number, widthRatio: number, pixelRatio: number) {
    const fontSize = Math.max(MINIMUM_FONT_SIZE, cellDevicePixels / pixelRatio / widthRatio)
    return {
      fontSize,
      cellWidth: Math.max(1, Math.round(fontSize * widthRatio * pixelRatio)) / pixelRatio,
      cellHeight: Math.max(1, Math.round(fontSize * LINE_HEIGHT_RATIO * pixelRatio)) / pixelRatio,
    }
  }

  fitToViewport(fit: ViewportFit): GridLayout {
    const pixelRatio = effectivePixelRatio(fit.pixelRatio)
    const marginRatio = fit.marginRatio ?? DEFAULT_MARGIN_RATIO
    const usableWidth = fit.width * (1 - marginRatio)
    const usableHeight = fit.height * (1 - marginRatio)
    const widthRatio = this.measureCharacterWidthRatio()
    const fittedFontSize = Math.max(
      MINIMUM_FONT_SIZE,
      Math.min(
        usableWidth / (fit.minimumColumns * widthRatio),
        usableHeight / (fit.minimumRows * LINE_HEIGHT_RATIO),
      ),
    )

    // A whole number of device pixels per cell gives every glyph the same pixel phase, so all render equally crisp.
    // Rounding up is kept only while the scene still fits inside half the margin.
    const fittedCellDevicePixels = fittedFontSize * widthRatio * pixelRatio
    const roundedCell = this.cellSizeFor(Math.max(1, Math.round(fittedCellDevicePixels)), widthRatio, pixelRatio)
    const doesRoundedCellFit =
      roundedCell.cellWidth * fit.minimumColumns <= fit.width * (1 - marginRatio / 2) &&
      roundedCell.cellHeight * fit.minimumRows <= fit.height * (1 - marginRatio / 2)
    const { fontSize, cellWidth, cellHeight } = doesRoundedCellFit
      ? roundedCell
      : this.cellSizeFor(Math.max(1, Math.floor(fittedCellDevicePixels)), widthRatio, pixelRatio)

    this.layoutFont = fontFor(fontSize)
    this.characterWidthRatio = widthRatio
    const columns = Math.max(1, Math.floor(fit.width / cellWidth))
    const rows = Math.max(1, Math.floor(fit.height / cellHeight))

    const backingWidth = Math.max(1, Math.round(fit.width * pixelRatio))
    const backingHeight = Math.max(1, Math.round(fit.height * pixelRatio))
    if (this.canvas.width !== backingWidth) this.canvas.width = backingWidth
    if (this.canvas.height !== backingHeight) this.canvas.height = backingHeight
    this.context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    this.context.font = this.layoutFont
    this.context.textAlign = 'left'
    this.context.textBaseline = 'alphabetic'
    this.context.imageSmoothingEnabled = true

    this.baselineFromCellTop = this.snapToDevicePixels(cellHeight / 2 + this.middleToBaselineDistance(), pixelRatio)
    this.viewportWidth = fit.width
    this.viewportHeight = fit.height
    this.pixelRatio = pixelRatio
    this.shouldSnapToDevicePixels = pixelRatio >= FULL_SNAP_MINIMUM_PIXEL_RATIO
    this.minimumColumns = fit.minimumColumns
    this.minimumRows = fit.minimumRows
    this.layout = {
      fontSize,
      cellWidth,
      cellHeight,
      columns,
      rows,
      offsetX: this.snapToDevicePixels((fit.width - columns * cellWidth) / 2, pixelRatio),
      offsetY: this.snapToDevicePixels((fit.height - rows * cellHeight) / 2, pixelRatio),
    }

    this.glyphInkByCharacter.clear()
    this.resizeGlowLevels(this.layout)
    this.hasSky = false
    return this.layout
  }

  /**
   * Redraws the cached sky on the next frame. Call it when the page comes back
   * into view, because iOS may drop offscreen canvas contents in the background.
   */
  refreshCaches(): void {
    this.hasSky = false
  }

  private snapToDevicePixels(value: number, pixelRatio: number): number {
    return Math.round(value * pixelRatio) / pixelRatio
  }

  /** The distance from the em-box middle to the alphabetic baseline, so text drawn on the baseline sits where 'middle' put it. */
  private middleToBaselineDistance(): number {
    const context = this.context
    context.textBaseline = 'middle'
    const middleAscent = context.measureText('M').actualBoundingBoxAscent
    context.textBaseline = 'alphabetic'
    const baselineAscent = context.measureText('M').actualBoundingBoxAscent
    const distance = baselineAscent - middleAscent
    return Number.isFinite(distance) ? distance : 0
  }

  private resizeGlowLevels(layout: GridLayout): void {
    this.glowScale = 1 / (layout.cellHeight * GLOW_TEXEL_CELL_HEIGHT_SHARE)
    const coreWidth = Math.ceil((this.viewportWidth * this.glowScale) / GLOW_SIZE_MULTIPLE) * GLOW_SIZE_MULTIPLE
    const coreHeight = Math.ceil((this.viewportHeight * this.glowScale) / GLOW_SIZE_MULTIPLE) * GLOW_SIZE_MULTIPLE
    resizeGlowLevel(this.glowCore, Math.max(GLOW_SIZE_MULTIPLE, coreWidth), Math.max(GLOW_SIZE_MULTIPLE, coreHeight))
    resizeGlowLevel(this.glowMiddle, this.glowCore.canvas.width / 2, this.glowCore.canvas.height / 2)
    resizeGlowLevel(this.glowWide, this.glowCore.canvas.width / 4, this.glowCore.canvas.height / 4)
  }

  private batchFor(color: string, opacityLevel: number): DrawBatch {
    let levels = this.batchesByColor.get(color)
    if (!levels) {
      if (this.batchesByColor.size >= BATCH_POOL_COLOR_LIMIT) this.batchesByColor.clear()
      levels = new Array<DrawBatch | undefined>(OPACITY_LEVEL_COUNT + 1)
      this.batchesByColor.set(color, levels)
    }
    let batch = levels[opacityLevel]
    if (!batch) {
      batch = {
        color,
        opacityLevel,
        glowWeight: colorGlowWeight(color),
        count: 0,
        characters: [],
        columnPositions: [],
        rowPositions: [],
        glyphInks: [],
      }
      levels[opacityLevel] = batch
    }
    return batch
  }

  private glyphInkFor(char: string): GlyphInk {
    const cachedInk = this.glyphInkByCharacter.get(char)
    if (cachedInk) return cachedInk
    const ink = this.measureGlyphInk(char)
    this.glyphInkByCharacter.set(char, ink)
    return ink
  }

  /** Draws the glyph once on a small scratch canvas and reads back how much ink it has and where. */
  private measureGlyphInk(char: string): GlyphInk {
    const cellWidth = Math.round(MEASURE_FONT_SIZE * this.characterWidthRatio)
    const cellHeight = Math.round(MEASURE_FONT_SIZE * LINE_HEIGHT_RATIO)
    const padding = Math.round(MEASURE_FONT_SIZE * 0.2)
    const scratchWidth = cellWidth + padding * 2
    const scratchHeight = cellHeight + padding * 2
    if (!this.inkContext) {
      const scratchCanvas = document.createElement('canvas')
      this.inkContext = scratchCanvas.getContext('2d', { willReadFrequently: true })
    }
    const context = this.inkContext
    const fallbackInk: GlyphInk = { glowWeight: 0.5, centerColumnShift: 0, centerRowShift: 0 }
    if (!context) return fallbackInk
    if (context.canvas.width !== scratchWidth) context.canvas.width = scratchWidth
    if (context.canvas.height !== scratchHeight) context.canvas.height = scratchHeight

    const layoutFontSize = this.layout?.fontSize ?? MEASURE_FONT_SIZE
    context.clearRect(0, 0, scratchWidth, scratchHeight)
    context.font = fontFor(MEASURE_FONT_SIZE, fontWeightFor(layoutFontSize))
    context.textAlign = 'left'
    context.textBaseline = 'middle'
    context.fillStyle = '#fff'
    const cellCenterX = padding + cellWidth / 2
    const cellCenterY = padding + cellHeight / 2
    context.fillText(char, padding, cellCenterY)

    const pixels = context.getImageData(0, 0, scratchWidth, scratchHeight).data
    let inkTotal = 0
    let weightedX = 0
    let weightedY = 0
    for (let pixelY = 0; pixelY < scratchHeight; pixelY += 1) {
      for (let pixelX = 0; pixelX < scratchWidth; pixelX += 1) {
        const coverage = pixels[(pixelY * scratchWidth + pixelX) * 4 + 3] / 255
        if (coverage === 0) continue
        inkTotal += coverage
        weightedX += coverage * pixelX
        weightedY += coverage * pixelY
      }
    }
    if (inkTotal === 0) return { glowWeight: 0, centerColumnShift: 0, centerRowShift: 0 }
    const density = inkTotal / (cellWidth * cellHeight)
    return {
      glowWeight: Math.min(1, (density / GLOW_FULL_INK_DENSITY) ** GLOW_INK_EXPONENT),
      centerColumnShift: (weightedX / inkTotal - cellCenterX) / cellWidth,
      centerRowShift: (weightedY / inkTotal - cellCenterY) / cellHeight,
    }
  }

  /** Paints the sky once into its cache: edge colour at the borders, a faint lift inside, a warm glow behind the bouquet. */
  private paintSky(layout: GridLayout): void {
    const width = Math.max(1, Math.ceil(this.viewportWidth))
    const height = Math.max(1, Math.ceil(this.viewportHeight))
    if (this.skyCanvas.width !== width) this.skyCanvas.width = width
    if (this.skyCanvas.height !== height) this.skyCanvas.height = height
    const context = this.skyCanvas.getContext('2d')
    if (!context) return

    const baseRed = Number.parseInt(BACKGROUND_COLOR.slice(1, 3), 16)
    const baseGreen = Number.parseInt(BACKGROUND_COLOR.slice(3, 5), 16)
    const baseBlue = Number.parseInt(BACKGROUND_COLOR.slice(5, 7), 16)
    const bouquetWidth = Math.min(width, this.minimumColumns * layout.cellWidth)
    const bouquetHeight = Math.min(height, this.minimumRows * layout.cellHeight)
    const glowCenterX = width / 2
    const glowCenterY = (height - bouquetHeight) / 2 + bouquetHeight * SKY_GLOW_CENTER_HEIGHT_SHARE
    const glowRadius = Math.max(1, Math.max(bouquetWidth, bouquetHeight) * SKY_GLOW_RADIUS_SHARE)
    const halfWidth = width / 2
    const halfHeight = height / 2

    const image = context.createImageData(width, height)
    const pixels = image.data
    let ditherSeed = 0x9e3779b9
    const nextDither = (): number => {
      // A small xorshift: two uniform values make triangular noise, which hides banding without visible grain.
      ditherSeed ^= ditherSeed << 13
      ditherSeed ^= ditherSeed >>> 17
      ditherSeed ^= ditherSeed << 5
      return (ditherSeed >>> 0) / 4294967296
    }
    for (let pixelY = 0; pixelY < height; pixelY += 1) {
      const ellipseDistanceY = (pixelY + 0.5 - halfHeight) / halfHeight
      const glowDistanceY = (pixelY + 0.5 - glowCenterY) / glowRadius
      for (let pixelX = 0; pixelX < width; pixelX += 1) {
        const ellipseDistanceX = (pixelX + 0.5 - halfWidth) / halfWidth
        const ellipseRadius = Math.sqrt(ellipseDistanceX * ellipseDistanceX + ellipseDistanceY * ellipseDistanceY)
        const insideness = 1 - smoothstep(SKY_LIFT_FULL_RADIUS_SHARE, 1, ellipseRadius)
        const glowDistanceX = (pixelX + 0.5 - glowCenterX) / glowRadius
        const glow = Math.exp(-SKY_GLOW_FALLOFF * (glowDistanceX * glowDistanceX + glowDistanceY * glowDistanceY))
        const glowShare = insideness * glow
        // Only the lifted inside gets dither, so the edges stay exactly the page colour.
        const dither = (nextDither() - nextDither()) * SKY_DITHER_LEVELS * insideness
        const index = (pixelY * width + pixelX) * 4
        // The clamped array rounds to the nearest level on assignment.
        pixels[index] = baseRed + SKY_PLATEAU_LIFT[0] * insideness + SKY_GLOW_LIFT[0] * glowShare + dither
        pixels[index + 1] = baseGreen + SKY_PLATEAU_LIFT[1] * insideness + SKY_GLOW_LIFT[1] * glowShare + dither
        pixels[index + 2] = baseBlue + SKY_PLATEAU_LIFT[2] * insideness + SKY_GLOW_LIFT[2] * glowShare + dither
        pixels[index + 3] = 255
      }
    }
    context.putImageData(image, 0, 0)
    this.hasSky = true
  }

  private cellX(layout: GridLayout, columnPosition: number): number {
    const x = layout.offsetX + columnPosition * layout.cellWidth
    return this.shouldSnapToDevicePixels ? Math.round(x * this.pixelRatio) / this.pixelRatio : x
  }

  private cellBaselineY(layout: GridLayout, rowPosition: number): number {
    const y = layout.offsetY + rowPosition * layout.cellHeight + this.baselineFromCellTop
    return this.shouldSnapToDevicePixels ? Math.round(y * this.pixelRatio) / this.pixelRatio : y
  }

  /** Draws every glowing cell as a soft blob into the core level, then builds and sums the wider levels. */
  private renderGlow(layout: GridLayout): boolean {
    const core = this.glowCore.context
    core.globalCompositeOperation = 'source-over'
    core.globalAlpha = 1
    core.fillStyle = '#000'
    core.fillRect(0, 0, this.glowCore.canvas.width, this.glowCore.canvas.height)
    core.setTransform(this.glowScale, 0, 0, this.glowScale, 0, 0)

    const blobWidth = layout.cellWidth * GLOW_BLOB_WIDTH_SHARE
    const blobHeight = layout.cellHeight * GLOW_BLOB_HEIGHT_SHARE
    let hasGlow = false
    for (const batch of this.activeBatches) {
      const batchGlow = batch.glowWeight * (batch.opacityLevel / OPACITY_LEVEL_COUNT)
      if (batchGlow < GLOW_MINIMUM_ALPHA) continue
      core.fillStyle = batch.color
      for (let cellIndex = 0; cellIndex < batch.count; cellIndex += 1) {
        const ink = batch.glyphInks[cellIndex]
        const blobAlpha = batchGlow * ink.glowWeight
        if (blobAlpha < GLOW_MINIMUM_ALPHA) continue
        hasGlow = true
        core.globalAlpha = blobAlpha
        const centerX = layout.offsetX + (batch.columnPositions[cellIndex] + 0.5 + ink.centerColumnShift) * layout.cellWidth
        const centerY = layout.offsetY + (batch.rowPositions[cellIndex] + 0.5 + ink.centerRowShift) * layout.cellHeight
        core.fillRect(centerX - blobWidth / 2, centerY - blobHeight / 2, blobWidth, blobHeight)
      }
    }
    core.globalAlpha = 1
    core.setTransform(1, 0, 0, 1, 0, 0)
    if (!hasGlow) return false

    copyGlowLevel(this.glowMiddle, this.glowCore)
    copyGlowLevel(this.glowWide, this.glowMiddle)
    addGlowLevel(this.glowMiddle, this.glowWide, GLOW_WIDE_WEIGHT)
    dimGlowLevel(this.glowCore, GLOW_CORE_WEIGHT)
    addGlowLevel(this.glowCore, this.glowMiddle, GLOW_MIDDLE_WEIGHT)
    return true
  }

  render(grid: Grid): void {
    const context = this.context
    const layout = this.layout
    context.globalCompositeOperation = 'source-over'
    context.globalAlpha = 1
    if (!layout) {
      context.fillStyle = BACKGROUND_COLOR
      context.fillRect(0, 0, this.viewportWidth, this.viewportHeight)
      return
    }

    if (!this.hasSky) this.paintSky(layout)
    context.drawImage(this.skyCanvas, 0, 0, this.viewportWidth, this.viewportHeight)

    grid.forEachCell(this.collectCell)

    if (this.renderGlow(layout)) {
      context.globalCompositeOperation = 'lighter'
      context.globalAlpha = BLOOM_STRENGTH
      context.drawImage(
        this.glowCore.canvas,
        0,
        0,
        this.glowCore.canvas.width / this.glowScale,
        this.glowCore.canvas.height / this.glowScale,
      )
      context.globalCompositeOperation = 'source-over'
    }

    // Crisp text on top: the bloom sits underneath, so each glyph keeps its exact colour and edge.
    for (const batch of this.activeBatches) {
      context.globalAlpha = batch.opacityLevel / OPACITY_LEVEL_COUNT
      context.fillStyle = batch.color
      for (let cellIndex = 0; cellIndex < batch.count; cellIndex += 1) {
        context.fillText(
          batch.characters[cellIndex],
          this.cellX(layout, batch.columnPositions[cellIndex]),
          this.cellBaselineY(layout, batch.rowPositions[cellIndex]),
        )
      }
      batch.count = 0
    }
    this.activeBatches.length = 0
    context.globalAlpha = 1
  }
}

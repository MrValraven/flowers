import type { Grid } from './grid'

export const FONT_FAMILY = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'
export const BACKGROUND_COLOR = '#0b0d14'
export const LINE_HEIGHT_RATIO = 1.2
export const FONT_WEIGHT = 600

const MEASURE_FONT_SIZE = 100
const DEFAULT_MARGIN_RATIO = 0.06
const MINIMUM_FONT_SIZE = 4

const GLOW_BLUR_RATIO = 0.42
const GLOW_MINIMUM_BRIGHTNESS = 0.38
const BRIGHTNESS_CACHE_LIMIT = 512

/** Opacity steps a cell is drawn at; each colour and step pair is one batch with one `globalAlpha`. */
const OPACITY_LEVEL_COUNT = 10
/** Distinct colours kept as reusable batches before the pool is rebuilt. */
const BATCH_POOL_COLOR_LIMIT = 1024

/**
 * Cells sharing one colour and opacity level. The arrays keep their length
 * between frames and only `count` is reset, so batching allocates nothing once
 * the pool has warmed up.
 */
type DrawBatch = {
  color: string
  opacityLevel: number
  count: number
  characters: string[]
  columns: number[]
  rows: number[]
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

function fontFor(fontSize: number): string {
  return `${FONT_WEIGHT} ${fontSize}px ${FONT_FAMILY}`
}

const brightnessByColor = new Map<string, number>()

function parseColorBrightness(color: string): number {
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())
  if (hexMatch) {
    const digits = hexMatch[1]
    const expanded = digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits
    const channels = [0, 2, 4].map((start) => Number.parseInt(expanded.slice(start, start + 2), 16))
    return Math.max(...channels) / 255
  }
  const functionalMatch = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(color.trim())
  if (functionalMatch) {
    const channels = functionalMatch.slice(1, 4).map(Number)
    const alphaText = functionalMatch[4]
    const alpha =
      alphaText === undefined ? 1 : alphaText.endsWith('%') ? Number.parseFloat(alphaText) / 100 : Number(alphaText)
    return (Math.max(...channels) / 255) * alpha
  }
  return 1
}

function colorBrightness(color: string): number {
  const cachedBrightness = brightnessByColor.get(color)
  if (cachedBrightness !== undefined) return cachedBrightness
  if (brightnessByColor.size >= BRIGHTNESS_CACHE_LIMIT) brightnessByColor.clear()
  const brightness = parseColorBrightness(color)
  brightnessByColor.set(color, brightness)
  return brightness
}

export class CanvasGridRenderer {
  private readonly canvas: HTMLCanvasElement
  private readonly context: CanvasRenderingContext2D
  private layout: GridLayout | null = null
  private viewportWidth = 0
  private viewportHeight = 0
  private pixelRatio = 1
  /** The canvas font for the current layout, built once per resize. */
  private layoutFont = ''
  /** Batches by colour, each holding one slot per opacity level, reused every frame. */
  private readonly batchesByColor = new Map<string, Array<DrawBatch | undefined>>()
  /** Batches filled this frame, in the order they were first used. */
  private readonly activeBatches: DrawBatch[] = []
  private readonly collectCell = (column: number, row: number, char: string, color: string, opacity: number): void => {
    if (char === ' ') return
    const opacityLevel = Math.round(opacity * OPACITY_LEVEL_COUNT)
    if (opacityLevel <= 0) return
    const batch = this.batchFor(color, Math.min(OPACITY_LEVEL_COUNT, opacityLevel))
    if (batch.count === 0) this.activeBatches.push(batch)
    batch.characters[batch.count] = char
    batch.columns[batch.count] = column
    batch.rows[batch.count] = row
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
    return this.context.measureText('M').width / MEASURE_FONT_SIZE
  }

  fitToViewport(fit: ViewportFit): GridLayout {
    const marginRatio = fit.marginRatio ?? DEFAULT_MARGIN_RATIO
    const usableWidth = fit.width * (1 - marginRatio)
    const usableHeight = fit.height * (1 - marginRatio)
    const widthRatio = this.measureCharacterWidthRatio()
    const fontSize = Math.max(
      MINIMUM_FONT_SIZE,
      Math.min(
        usableWidth / (fit.minimumColumns * widthRatio),
        usableHeight / (fit.minimumRows * LINE_HEIGHT_RATIO),
      ),
    )

    this.layoutFont = fontFor(fontSize)
    this.context.font = this.layoutFont
    const cellWidth = this.context.measureText('M').width
    const cellHeight = fontSize * LINE_HEIGHT_RATIO
    const columns = Math.max(1, Math.floor(fit.width / cellWidth))
    const rows = Math.max(1, Math.floor(fit.height / cellHeight))

    this.canvas.width = Math.max(1, Math.round(fit.width * fit.pixelRatio))
    this.canvas.height = Math.max(1, Math.round(fit.height * fit.pixelRatio))
    this.context.setTransform(fit.pixelRatio, 0, 0, fit.pixelRatio, 0, 0)

    this.viewportWidth = fit.width
    this.viewportHeight = fit.height
    this.pixelRatio = fit.pixelRatio
    this.layout = {
      fontSize,
      cellWidth,
      cellHeight,
      columns,
      rows,
      offsetX: (fit.width - columns * cellWidth) / 2,
      offsetY: (fit.height - rows * cellHeight) / 2,
    }
    return this.layout
  }

  private batchFor(color: string, opacityLevel: number): DrawBatch {
    let levels = this.batchesByColor.get(color)
    if (!levels) {
      levels = new Array<DrawBatch | undefined>(OPACITY_LEVEL_COUNT + 1)
      this.batchesByColor.set(color, levels)
    }
    let batch = levels[opacityLevel]
    if (!batch) {
      batch = { color, opacityLevel, count: 0, characters: [], columns: [], rows: [] }
      levels[opacityLevel] = batch
    }
    return batch
  }

  render(grid: Grid): void {
    const context = this.context
    context.shadowBlur = 0
    context.shadowColor = 'transparent'
    context.fillStyle = BACKGROUND_COLOR
    context.fillRect(0, 0, this.viewportWidth, this.viewportHeight)

    const layout = this.layout
    if (!layout) return

    context.font = this.layoutFont
    context.textAlign = 'left'
    context.textBaseline = 'middle'

    if (this.batchesByColor.size >= BATCH_POOL_COLOR_LIMIT) this.batchesByColor.clear()
    grid.forEachCell(this.collectCell)

    // globalAlpha scales the glyph and its shadow together, so a fading cell's glow fades with it.
    const glowBlur = layout.fontSize * GLOW_BLUR_RATIO * this.pixelRatio
    for (const batch of this.activeBatches) {
      const shouldGlow = colorBrightness(batch.color) >= GLOW_MINIMUM_BRIGHTNESS
      context.globalAlpha = batch.opacityLevel / OPACITY_LEVEL_COUNT
      context.shadowBlur = shouldGlow ? glowBlur : 0
      context.shadowColor = shouldGlow ? batch.color : 'transparent'
      context.fillStyle = batch.color
      for (let cellIndex = 0; cellIndex < batch.count; cellIndex += 1) {
        context.fillText(
          batch.characters[cellIndex],
          layout.offsetX + batch.columns[cellIndex] * layout.cellWidth,
          layout.offsetY + (batch.rows[cellIndex] + 0.5) * layout.cellHeight,
        )
      }
      batch.count = 0
    }
    this.activeBatches.length = 0
    context.globalAlpha = 1
    context.shadowBlur = 0
    context.shadowColor = 'transparent'
  }
}

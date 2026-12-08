import type { Grid, GridPoint } from './grid'
import { clampUnit, softRevealOpacity } from './motion'
import type { PetalShades, TulipPalette } from './palettes'

export type Shade = keyof PetalShades

export type TulipSize = 'regular' | 'small'

type StencilSource = { rows: readonly string[]; shades: readonly string[] }

type StencilCell = {
  offsetX: number
  offsetY: number
  char: string
  shade: Shade
  isEdge: boolean
  isFlame: boolean
}

type ResolvedStencil = { cells: readonly StencilCell[] }

const SHADE_BY_CODE: Record<string, Shade> = { L: 'light', M: 'mid', D: 'dark' }

const BUD_SOURCE: StencilSource = {
  rows: [
    ' /@\\ ',
    '(@#@)',
    ' \\%/ ',
  ],
  shades: [
    ' MLM ',
    'DLLMD',
    ' DMD ',
  ],
}

const OPENING_SOURCE: StencilSource = {
  rows: [
    '   /@\\   ',
    ' /\\@#@/\\ ',
    '(@&@#@%@)',
    ' \\@%#%@/ ',
    "  '\\#/'  ",
  ],
  shades: [
    '   MLM   ',
    ' LMLLLMD ',
    'DLLMLMMDD',
    ' DLMLMDD ',
    '  DDMDD  ',
  ],
}

const SMALL_BLOOM_SOURCE: StencilSource = {
  rows: [
    ' /\\ /@\\ /\\ ',
    '(@@\\@#@/@@)',
    '(@&)@#@(&@)',
    '(@%@&#&@%@)',
    ' \\@%@#@%@/ ',
    "  '\\_#_/'  ",
  ],
  shades: [
    ' LM MLM MD ',
    'DLLMLLLMMDD',
    'DLLDLLLDMDD',
    'DLMMMLMMMDD',
    ' DLMMLMMDD ',
    '  DDDMDDD  ',
  ],
}

const REGULAR_BLOOM_SOURCE: StencilSource = {
  rows: [
    ' /\\  /@\\  /\\ ',
    '(@@\\/@#@\\/%@)',
    '(@&@)@#@(@&@)',
    '(@&%@@#@0%&@)',
    '(%@&@8#8@&@%)',
    ' \\%@&@#@&%@/ ',
    "  '\\_%#%_/'  ",
  ],
  shades: [
    ' LM  MLM  MD ',
    'DLLMMLLLMMMDD',
    'DLLMDLLLDMMDD',
    'DLMMMLLLMMMDD',
    'DMLMMMLMMMMDD',
    ' DMMMMLMMMDD ',
    '  DDDDMDDDD  ',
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
      const shadeCode = source.shades[rowIndex]?.[columnIndex] ?? ' '
      const shade = SHADE_BY_CODE[shadeCode]
      if (!shade) {
        throw new Error(
          `Tulip stencil row ${rowIndex} column ${columnIndex} holds "${char}" but its shade code is "${shadeCode}" (expected L, M or D)`,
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
        shade,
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

/** One grid position during a stage change: the cell leaving, the cell arriving, or both. */
type BlendCell = {
  offsetX: number
  offsetY: number
  outgoing: StencilCell | null
  incoming: StencilCell | null
  /** 0 at the base centre, 1 at the farthest tip; the incoming stage is revealed in this order. */
  revealKey: number
}

type StageSegment = {
  /** Head progress at which this change is complete. */
  endsAt: number
  cells: readonly BlendCell[]
}

/** How much farther from the centre a column counts compared with a row up, so the reveal front is a dome. */
const HORIZONTAL_REVEAL_WEIGHT = 0.35
/** Width of the soft reveal front, as a share of the whole head. */
const HEAD_REVEAL_SOFTNESS = 0.45
/**
 * Head progress, already eased in and out by the caller, at which each stage
 * change completes. With that easing these give the bud about a third of the
 * bloom time, the opening a quarter and the full bloom the rest.
 */
const BUD_APPEARS_BY = 0.12
const OPENING_ARRIVES_BY = 0.6

/**
 * Pairs every position of the outgoing stage with the incoming one so the
 * change can crossfade. Both stencils share the head's base centre as origin.
 */
function blendStages(outgoing: ResolvedStencil | null, incoming: ResolvedStencil): BlendCell[] {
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
        revealKey: -stencilCell.offsetY + Math.abs(stencilCell.offsetX) * HORIZONTAL_REVEAL_WEIGHT,
      }
      cellByPosition.set(positionKey, blendCell)
    }
    return blendCell
  }
  for (const stencilCell of outgoing?.cells ?? []) cellAt(stencilCell).outgoing = stencilCell
  for (const stencilCell of incoming.cells) cellAt(stencilCell).incoming = stencilCell

  const blendCells = [...cellByPosition.values()]
  const farthestKey = Math.max(...blendCells.map((blendCell) => blendCell.revealKey))
  for (const blendCell of blendCells) blendCell.revealKey = farthestKey > 0 ? blendCell.revealKey / farthestKey : 0
  return blendCells
}

function stageSegmentsFor(size: TulipSize): readonly StageSegment[] {
  return [
    { endsAt: BUD_APPEARS_BY, cells: blendStages(null, BUD) },
    { endsAt: OPENING_ARRIVES_BY, cells: blendStages(BUD, OPENING) },
    { endsAt: 1, cells: blendStages(OPENING, BLOOM_BY_SIZE[size]) },
  ]
}

const STAGE_SEGMENTS_BY_SIZE: Record<TulipSize, readonly StageSegment[]> = {
  regular: stageSegmentsFor('regular'),
  small: stageSegmentsFor('small'),
}

const SHIMMER_SIBLING: Record<string, string> = {
  '@': '&',
  '&': '@',
  '#': '%',
  '%': '#',
  '8': '0',
  '0': '8',
}
const BRIGHTER_SHADE: Record<Shade, Shade> = { dark: 'mid', mid: 'light', light: 'mid' }
const SHIMMER_CELLS_PER_TICK = 3

function hashInteger(value: number): number {
  let hashed = value | 0
  hashed = Math.imul(hashed ^ (hashed >>> 16), 0x45d9f3b)
  hashed = Math.imul(hashed ^ (hashed >>> 16), 0x45d9f3b)
  return (hashed ^ (hashed >>> 16)) >>> 0
}

function isShimmerCell(cellIndex: number, cellCount: number, shimmerTick: number | undefined, seed: number): boolean {
  if (shimmerTick === undefined) return false
  for (let slotIndex = 0; slotIndex < SHIMMER_CELLS_PER_TICK; slotIndex += 1) {
    const shimmerIndex = hashInteger(shimmerTick * 7919 + seed * 104729 + slotIndex * 15485863) % cellCount
    if (shimmerIndex === cellIndex) return true
  }
  return false
}

function colorFor(palette: TulipPalette, cell: StencilCell, shade: Shade): string {
  const secondary = palette.secondary
  if (!secondary) return palette[shade]
  const isSecondaryCell =
    (palette.twoToneRule === 'edge' && cell.isEdge) || (palette.twoToneRule === 'flame' && cell.isFlame)
  return isSecondaryCell ? secondary[shade] : palette[shade]
}

export type TulipOptions = {
  /** Grid column of the head's centre. */
  x: number
  /** Grid row of the head's lowest row, just above the stem top. */
  y: number
  /** 0 is nothing yet, then a bud that opens; 1 is fully open. */
  progress: number
  palette: TulipPalette
  size?: TulipSize
  /** Picks the cells that shimmer on a fully open head; leave out to keep the head still. */
  shimmerTick?: number
  /** The tick that shimmered just before `shimmerTick`; leave out if the head was still then. */
  previousShimmerTick?: number
  /** 0 right as `shimmerTick` begins, 1 once the cells have crossfaded from the previous tick. */
  shimmerFade?: number
  /** Distinguishes flowers so they do not shimmer in lockstep. */
  seed?: number
}

function putStencilCell(
  grid: Grid,
  options: TulipOptions,
  cell: StencilCell,
  isShimmering: boolean,
  opacity: number,
): void {
  let char = cell.char
  let shade = cell.shade
  if (isShimmering) {
    const sibling = SHIMMER_SIBLING[char]
    if (sibling) char = sibling
    else shade = BRIGHTER_SHADE[shade]
  }
  grid.put(options.x + cell.offsetX, options.y + cell.offsetY, char, colorFor(options.palette, cell, shade), opacity)
}

function drawOpenHead(grid: Grid, options: TulipOptions, stencil: ResolvedStencil): void {
  const seed = options.seed ?? 0
  const shimmerFade = clampUnit(options.shimmerFade ?? 1)
  const cellCount = stencil.cells.length
  stencil.cells.forEach((cell, cellIndex) => {
    const isShimmering = isShimmerCell(cellIndex, cellCount, options.shimmerTick, seed)
    const wasShimmering = shimmerFade < 1 && isShimmerCell(cellIndex, cellCount, options.previousShimmerTick, seed)
    if (shimmerFade >= 1 || isShimmering === wasShimmering) {
      putStencilCell(grid, options, cell, isShimmering, 1)
      return
    }
    putStencilCell(grid, options, cell, wasShimmering, 1 - shimmerFade)
    putStencilCell(grid, options, cell, isShimmering, shimmerFade)
  })
}

/**
 * Crossfades one stage into the next. A soft front rises from the base: behind
 * it the incoming stage is solid, ahead of it the outgoing stage still shows,
 * and positions that look the same in both stages never flicker.
 */
function drawStageChange(grid: Grid, options: TulipOptions, cells: readonly BlendCell[], changeProgress: number): void {
  for (const blendCell of cells) {
    const arrival = softRevealOpacity(blendCell.revealKey, 1, HEAD_REVEAL_SOFTNESS, changeProgress)
    const { outgoing, incoming } = blendCell
    if (
      outgoing &&
      incoming &&
      outgoing.char === incoming.char &&
      colorFor(options.palette, outgoing, outgoing.shade) === colorFor(options.palette, incoming, incoming.shade)
    ) {
      putStencilCell(grid, options, incoming, false, 1)
      continue
    }
    if (outgoing) putStencilCell(grid, options, outgoing, false, 1 - arrival)
    if (incoming) putStencilCell(grid, options, incoming, false, arrival)
  }
}

export function drawTulip(grid: Grid, options: TulipOptions): void {
  const size = options.size ?? 'regular'
  const progress = options.progress
  if (progress <= 0) return
  if (progress >= 1) {
    drawOpenHead(grid, options, BLOOM_BY_SIZE[size])
    return
  }
  let segmentStart = 0
  for (const segment of STAGE_SEGMENTS_BY_SIZE[size]) {
    if (progress < segment.endsAt) {
      const changeProgress = (progress - segmentStart) / (segment.endsAt - segmentStart)
      drawStageChange(grid, options, segment.cells, changeProgress)
      return
    }
    segmentStart = segment.endsAt
  }
}

export type StemCell = GridPoint & { char: string }

const CELL_ASPECT = 0.5
const STEEP_SLOPE = Math.tan(Math.PI / 8)

function slantFor(horizontal: number, vertical: number): string {
  return horizontal * vertical < 0 ? '/' : '\\'
}

function charForTangent(tangentX: number, tangentY: number, columnShift: number): string {
  const visualX = tangentX * CELL_ASPECT
  const visualY = tangentY
  if (Math.abs(visualY) <= STEEP_SLOPE * Math.abs(visualX)) return '-'
  const isSteep = Math.abs(visualX) <= STEEP_SLOPE * Math.abs(visualY)
  if (isSteep && columnShift === 0) return '|'
  return slantFor(columnShift !== 0 ? columnShift : tangentX, visualY)
}

function quadraticAt(start: number, control: number, end: number, progress: number): number {
  return (1 - progress) * (1 - progress) * start + 2 * (1 - progress) * progress * control + progress * progress * end
}

/**
 * Walks a path that has one column per row and turns it into characters,
 * filling the horizontal gaps when the path moves more than one column
 * between rows. `tangentAt` is the column change per row step at a step.
 */
function traceColumnPath(
  fromRow: number,
  rowStep: number,
  columnFloats: readonly number[],
  tangentAt: (stepIndex: number) => number,
): StemCell[] {
  const rowCount = columnFloats.length
  const columnByStep = columnFloats.map((columnFloat) => Math.round(columnFloat))
  const cells: StemCell[] = []
  for (let stepIndex = 0; stepIndex < rowCount; stepIndex += 1) {
    const row = fromRow + rowStep * stepIndex
    const column = columnByStep[stepIndex]
    const nextColumn = columnByStep[Math.min(stepIndex + 1, rowCount - 1)]
    const horizontalGap = nextColumn - column
    cells.push({ x: column, y: row, char: charForTangent(tangentAt(stepIndex), rowStep, horizontalGap) })

    const fillDirection = Math.sign(horizontalGap)
    for (let fillOffset = 1; fillOffset < Math.abs(horizontalGap); fillOffset += 1) {
      cells.push({ x: column + fillDirection * fillOffset, y: row, char: slantFor(horizontalGap, rowStep) })
    }
  }
  return cells
}

function finiteTangent(columnFloats: readonly number[]): (stepIndex: number) => number {
  const lastIndex = columnFloats.length - 1
  return (stepIndex) => {
    const before = columnFloats[Math.max(0, stepIndex - 1)]
    const after = columnFloats[Math.min(lastIndex, stepIndex + 1)]
    const span = Math.min(lastIndex, stepIndex + 1) - Math.max(0, stepIndex - 1)
    return span === 0 ? 0 : (after - before) / span
  }
}

/** Cells of a curved stem from `from` to `to`, ordered from `from`, one or more per row. */
export function traceStem(from: GridPoint, to: GridPoint, bend = 0): StemCell[] {
  const controlX = (from.x + to.x) / 2 + bend
  const rowSpan = to.y - from.y

  if (rowSpan === 0) {
    const direction = Math.sign(to.x - from.x) || 1
    const length = Math.abs(to.x - from.x) + 1
    return Array.from({ length }, (_, stepIndex) => ({ x: from.x + direction * stepIndex, y: from.y, char: '-' }))
  }

  const rowCount = Math.abs(rowSpan) + 1
  const lastStep = rowCount - 1
  const columnFloats = Array.from({ length: rowCount }, (_, stepIndex) =>
    quadraticAt(from.x, controlX, to.x, stepIndex / lastStep),
  )
  const tangentAt = (stepIndex: number): number => {
    const progress = stepIndex / lastStep
    return (2 * (1 - progress) * (controlX - from.x) + 2 * progress * (to.x - controlX)) / lastStep
  }
  return traceColumnPath(from.y, Math.sign(rowSpan), columnFloats, tangentAt)
}

export type ShadedCell = GridPoint & { char: string; shade: Shade }

export type LeafBladeOptions = {
  base: GridPoint
  tip: GridPoint
  /** Pushes the blade's curve sideways, in columns. */
  bend: number
  /** Half of the blade's widest point, in columns. */
  maxHalfWidth: number
}

/** Shapes the width along the blade so it is broad low down and tapers long towards the tip. */
const LEAF_WIDTH_EXPONENT = 0.6

const LEAF_FILL_CHAR = ':'

/**
 * A long, broad tulip leaf: two outline edges, a light midrib and a dark
 * textured fill, ordered from the base to the tip so a prefix grows it.
 */
export function traceLeafBlade(options: LeafBladeOptions): ShadedCell[] {
  const { base, tip, bend, maxHalfWidth } = options
  const rowSpan = tip.y - base.y
  const rowStep = Math.sign(rowSpan) || -1
  const rowCount = Math.abs(rowSpan) + 1
  const lastStep = Math.max(1, rowCount - 1)
  const controlX = (base.x + tip.x) / 2 + bend

  const centerFloats: number[] = []
  const leftFloats: number[] = []
  const rightFloats: number[] = []
  for (let stepIndex = 0; stepIndex < rowCount; stepIndex += 1) {
    const progress = stepIndex / lastStep
    const centerX = quadraticAt(base.x, controlX, tip.x, progress)
    const halfWidth = maxHalfWidth * Math.sin(Math.PI * progress ** LEAF_WIDTH_EXPONENT)
    centerFloats.push(centerX)
    leftFloats.push(centerX - halfWidth)
    rightFloats.push(centerX + halfWidth)
  }

  const leftEdge = traceColumnPath(base.y, rowStep, leftFloats, finiteTangent(leftFloats))
  const rightEdge = traceColumnPath(base.y, rowStep, rightFloats, finiteTangent(rightFloats))
  const midrib = traceColumnPath(base.y, rowStep, centerFloats, finiteTangent(centerFloats))

  const cellByPosition = new Map<string, ShadedCell>()
  const place = (cell: ShadedCell): void => {
    cellByPosition.set(`${cell.x},${cell.y}`, cell)
  }

  const outline = [...leftEdge, ...rightEdge]
  for (let stepIndex = 0; stepIndex < rowCount; stepIndex += 1) {
    const row = base.y + rowStep * stepIndex
    const rowColumns = outline.filter((cell) => cell.y === row).map((cell) => cell.x)
    const outerLeft = Math.min(...rowColumns)
    const outerRight = Math.max(...rowColumns)
    const leftChar = leftEdge.find((cell) => cell.y === row && cell.x === outerLeft)?.char
    const rightChar = rightEdge.find((cell) => cell.y === row && cell.x === outerRight)?.char
    for (let column = outerLeft + 1; column < outerRight; column += 1) {
      place({ x: column, y: row, char: LEAF_FILL_CHAR, shade: 'dark' })
    }
    place({ x: outerLeft, y: row, char: leftChar ?? '|', shade: 'mid' })
    place({ x: outerRight, y: row, char: rightChar ?? '|', shade: 'mid' })
  }
  const midribTangent = finiteTangent(centerFloats)
  for (let stepIndex = 0; stepIndex < rowCount; stepIndex += 1) {
    if (Math.abs(midribTangent(stepIndex)) > 1) continue
    const position = { x: Math.round(centerFloats[stepIndex]), y: base.y + rowStep * stepIndex }
    const midribCell = midrib.find((cell) => cell.x === position.x && cell.y === position.y)
    const existing = cellByPosition.get(`${position.x},${position.y}`)
    if (midribCell && existing?.char === LEAF_FILL_CHAR) place({ ...midribCell, shade: 'light' })
  }

  return [...cellByPosition.values()].sort(
    (first, second) => Math.abs(first.y - base.y) - Math.abs(second.y - base.y),
  )
}

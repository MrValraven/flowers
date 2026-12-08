import type { GridPoint } from './grid'
import type { GreenShade } from './palettes'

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

export type ShadedCell = GridPoint & { char: string; shade: GreenShade }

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

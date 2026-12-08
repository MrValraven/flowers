import { interpolate } from './motion'

/**
 * One drawn cell. `offsetX` and `offsetY` nudge where it is drawn, in cells,
 * so something can glide between cells or sway by less than a cell while it
 * still occupies one grid slot. They only ever translate; nothing is rotated.
 */
export type Cell = { char: string; color: string; opacity: number; offsetX: number; offsetY: number }

export type GridPoint = { x: number; y: number }

export type CellVisitor = (
  column: number,
  row: number,
  char: string,
  color: string,
  opacity: number,
  offsetX: number,
  offsetY: number,
) => void

/** Below this a cell is invisible, so it is dropped instead of stored. */
const INVISIBLE_OPACITY = 0.001

/**
 * How dim both characters get at the moment a fading cell hands its place to
 * another character. A cell holds one character, so a partly faded character
 * landing on a different one dims the old one first, then takes over; this is
 * the lowest point of that dip, relative to the old cell's opacity.
 */
const HANDOVER_DIP = 0.3

/**
 * A character grid stored in flat parallel arrays, so clearing and redrawing
 * it every frame allocates nothing.
 */
export class Grid {
  readonly columns: number
  readonly rows: number
  private readonly characters: Array<string | null>
  private readonly colors: string[]
  private readonly opacities: Float32Array
  private readonly offsetsX: Float32Array
  private readonly offsetsY: Float32Array

  constructor(columns: number, rows: number) {
    this.columns = Math.max(0, Math.floor(columns))
    this.rows = Math.max(0, Math.floor(rows))
    const cellCount = this.columns * this.rows
    this.characters = new Array<string | null>(cellCount).fill(null)
    this.colors = new Array<string>(cellCount).fill('')
    this.opacities = new Float32Array(cellCount)
    this.offsetsX = new Float32Array(cellCount)
    this.offsetsY = new Float32Array(cellCount)
  }

  get centerX(): number {
    return Math.floor(this.columns / 2)
  }

  get centerY(): number {
    return Math.floor(this.rows / 2)
  }

  clear(): void {
    this.characters.fill(null)
  }

  isInBounds(x: number, y: number): boolean {
    return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < this.columns && y < this.rows
  }

  private indexAt(x: number, y: number): number {
    const column = Math.round(x)
    const row = Math.round(y)
    return this.isInBounds(column, row) ? row * this.columns + column : -1
  }

  /**
   * Draws a character with an opacity from 0 to 1. An opaque character simply
   * replaces whatever was there. A partly faded one blends with what it lands on:
   * the same character and colour add up, and a different one takes the cell
   * over through a short dip, so neither character pops in or out. The
   * offsets shift where the cell is drawn, in cells (see `Cell`).
   */
  put(x: number, y: number, char: string, color: string, opacity = 1, offsetX = 0, offsetY = 0): void {
    const index = this.indexAt(x, y)
    if (index < 0 || opacity <= INVISIBLE_OPACITY) return
    const existingChar = this.characters[index]
    const incomingOpacity = Math.min(1, opacity)

    if (existingChar === null || incomingOpacity >= 1) {
      this.store(index, char, color, incomingOpacity, offsetX, offsetY)
      return
    }

    const existingOpacity = this.opacities[index]
    if (existingChar === char && this.colors[index] === color) {
      this.opacities[index] = 1 - (1 - existingOpacity) * (1 - incomingOpacity)
      return
    }

    const handoverPoint = existingOpacity / 2
    if (incomingOpacity < handoverPoint) {
      this.opacities[index] = existingOpacity * interpolate(1, HANDOVER_DIP, incomingOpacity / handoverPoint)
      return
    }
    const takeoverProgress = (incomingOpacity - handoverPoint) / (1 - handoverPoint)
    this.store(index, char, color, interpolate(existingOpacity * HANDOVER_DIP, 1, takeoverProgress), offsetX, offsetY)
  }

  /** Multiplies an existing cell's opacity by `remaining`, removing it once nothing is left. */
  fade(x: number, y: number, remaining: number): void {
    const index = this.indexAt(x, y)
    if (index < 0 || this.characters[index] === null) return
    const fadedOpacity = this.opacities[index] * Math.max(0, remaining)
    if (fadedOpacity <= INVISIBLE_OPACITY) this.characters[index] = null
    else this.opacities[index] = fadedOpacity
  }

  erase(x: number, y: number): void {
    const index = this.indexAt(x, y)
    if (index >= 0) this.characters[index] = null
  }

  get(x: number, y: number): Cell | null {
    if (!this.isInBounds(x, y)) return null
    const index = y * this.columns + x
    const char = this.characters[index]
    if (char === null) return null
    return {
      char,
      color: this.colors[index],
      opacity: this.opacities[index],
      offsetX: this.offsetsX[index],
      offsetY: this.offsetsY[index],
    }
  }

  /** Visits every drawn cell row by row without allocating. */
  forEachCell(visitor: CellVisitor): void {
    for (let rowIndex = 0; rowIndex < this.rows; rowIndex += 1) {
      const rowStart = rowIndex * this.columns
      for (let columnIndex = 0; columnIndex < this.columns; columnIndex += 1) {
        const index = rowStart + columnIndex
        const char = this.characters[index]
        if (char === null) continue
        visitor(
          columnIndex,
          rowIndex,
          char,
          this.colors[index],
          this.opacities[index],
          this.offsetsX[index],
          this.offsetsY[index],
        )
      }
    }
  }

  private store(index: number, char: string, color: string, opacity: number, offsetX: number, offsetY: number): void {
    this.characters[index] = char
    this.colors[index] = color
    this.opacities[index] = opacity
    this.offsetsX[index] = offsetX
    this.offsetsY[index] = offsetY
  }
}

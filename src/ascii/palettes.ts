export type PetalShades = { light: string; mid: string; dark: string }

/**
 * How a two-tone tulip picks its second colour per cell:
 * - `edge`: outline cells (petal rims and tips) use the secondary shades
 * - `flame`: feathered stripes rising through the petal body use the secondary shades
 */
export type TwoToneRule = 'edge' | 'flame'

export type TulipPalette = PetalShades & {
  secondary?: PetalShades
  twoToneRule?: TwoToneRule
}

const PINK: PetalShades = { light: '#ffc2dc', mid: '#ff7eb8', dark: '#e2559a' }
const RED: PetalShades = { light: '#ff9a9a', mid: '#ff4459', dark: '#e0263f' }
const YELLOW: PetalShades = { light: '#fff7a8', mid: '#ffe34d', dark: '#f0b92a' }
const CREAM: PetalShades = { light: '#fffdf5', mid: '#fff0d4', dark: '#e9d4b0' }

/** Every colour is bright and saturated so it glows against the `#0b0d14` night background. */
export const TULIP_PALETTES = {
  red: RED,
  pink: PINK,
  magenta: { light: '#ff8ff0', mid: '#ff3ad6', dark: '#d81fb0' },
  yellow: YELLOW,
  orange: { light: '#ffc98a', mid: '#ff9a3c', dark: '#f0741e' },
  purple: { light: '#dcadff', mid: '#b872ff', dark: '#9b52f0' },
  lilac: { light: '#f3e3ff', mid: '#d9b8ff', dark: '#b896f0' },
  cream: CREAM,
  apricot: { light: '#ffdcc0', mid: '#ffb48c', dark: '#f58f6c' },
  blush: { ...CREAM, secondary: PINK, twoToneRule: 'edge' },
  rembrandt: { ...YELLOW, secondary: RED, twoToneRule: 'flame' },
} as const satisfies Record<string, TulipPalette>

export type TulipColorName = keyof typeof TULIP_PALETTES

export const STEM_GREENS: PetalShades = { light: '#8fe07a', mid: '#5cc066', dark: '#3e9a50' }

export const LEAF_GREENS: PetalShades = { light: '#a6ea86', mid: '#4fb860', dark: '#2f8a48' }

export const RIBBON_COLORS = {
  light: '#ffb0c4',
  mid: '#ff5577',
  dark: '#d63558',
  knot: '#ffd6e0',
} as const

export type RibbonShade = keyof typeof RIBBON_COLORS

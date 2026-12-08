/**
 * Every colour the scene draws. Petals use a five step tonal ramp so a head
 * can be lit like a cupped flower: a soft key light from the upper left, a
 * rim of light on the right edge, and deep tone at the cup base and between
 * petals. Brighter colours bloom more in the renderer, so the ramp doubles as
 * a glow scale.
 */

import { mixHexColors } from './color'

/** The night sky the scene is drawn on; faint things (stars) fade from it. */
export const NIGHT_COLOR = '#0b0d14'

export type PetalTones = {
  /** Where the key light hits squarely: the brightest, almost white. */
  highlight: string
  light: string
  mid: string
  shade: string
  /** Cup base and the creases between petals. */
  deep: string
}

export type Tone = keyof PetalTones

/** Tones from darkest to brightest; a tone's brighter neighbour is the next entry. */
export const TONES_BY_BRIGHTNESS: readonly Tone[] = ['deep', 'shade', 'mid', 'light', 'highlight']

/**
 * How a two-tone tulip picks its second colour per cell:
 * - `edge`: outline cells (petal rims and tips) use the secondary tones
 * - `flame`: feathered stripes rising through the petal body use the secondary tones
 */
export type TwoToneRule = 'edge' | 'flame'

export type TulipPalette = PetalTones & {
  secondary?: PetalTones
  twoToneRule?: TwoToneRule
}

const PINK: PetalTones = { highlight: '#ffe2ef', light: '#ffc2dc', mid: '#ff7eb8', shade: '#e2559a', deep: '#a8356f' }
const RED: PetalTones = { highlight: '#ffcaca', light: '#ff9a9a', mid: '#ff4459', shade: '#e0263f', deep: '#a3152c' }
const YELLOW: PetalTones = { highlight: '#fffde2', light: '#fff7a8', mid: '#ffe34d', shade: '#f0b92a', deep: '#c98019' }
const CREAM: PetalTones = { highlight: '#ffffff', light: '#fffdf5', mid: '#fff0d4', shade: '#e9d4b0', deep: '#bea37c' }

/** Every colour is bright and saturated so it glows against the night sky. */
export const TULIP_PALETTES = {
  red: RED,
  pink: PINK,
  magenta: { highlight: '#ffcaf7', light: '#ff8ff0', mid: '#ff3ad6', shade: '#d81fb0', deep: '#99157f' },
  yellow: YELLOW,
  orange: { highlight: '#ffe5c6', light: '#ffc98a', mid: '#ff9a3c', shade: '#f0741e', deep: '#b74c12' },
  purple: { highlight: '#efd9ff', light: '#dcadff', mid: '#b872ff', shade: '#9b52f0', deep: '#6c34b8' },
  lilac: { highlight: '#f1e6ff', light: '#e0c6ff', mid: '#c49bff', shade: '#a07ae6', deep: '#7653b8' },
  cream: CREAM,
  apricot: { highlight: '#fff0e2', light: '#ffdcc0', mid: '#ffb48c', shade: '#f58f6c', deep: '#bf614a' },
  blush: { ...CREAM, secondary: PINK, twoToneRule: 'edge' },
  rembrandt: { ...YELLOW, secondary: RED, twoToneRule: 'flame' },
} as const satisfies Record<string, TulipPalette>

export type TulipColorName = keyof typeof TULIP_PALETTES

/** How far the back arch's tones sink towards the night sky, so the front heads stand forward. */
const BACK_ARCH_NIGHT_MIX = 0.11

function tonesTowardsNight(tones: PetalTones): PetalTones {
  return {
    highlight: mixHexColors(tones.highlight, NIGHT_COLOR, BACK_ARCH_NIGHT_MIX),
    light: mixHexColors(tones.light, NIGHT_COLOR, BACK_ARCH_NIGHT_MIX),
    mid: mixHexColors(tones.mid, NIGHT_COLOR, BACK_ARCH_NIGHT_MIX),
    shade: mixHexColors(tones.shade, NIGHT_COLOR, BACK_ARCH_NIGHT_MIX),
    deep: mixHexColors(tones.deep, NIGHT_COLOR, BACK_ARCH_NIGHT_MIX),
  }
}

function paletteTowardsNight(palette: TulipPalette): TulipPalette {
  const dimmed: TulipPalette = tonesTowardsNight(palette)
  if (palette.secondary) dimmed.secondary = tonesTowardsNight(palette.secondary)
  if (palette.twoToneRule) dimmed.twoToneRule = palette.twoToneRule
  return dimmed
}

/** Every palette a touch darker, for the heads at the back of the bouquet; built once. */
export const BACK_ARCH_PALETTES = Object.fromEntries(
  Object.entries(TULIP_PALETTES).map(([colorName, palette]) => [colorName, paletteTowardsNight(palette)]),
) as Record<TulipColorName, TulipPalette>

/**
 * Stems, leaves and stem ends use three greens, kept deep so the foliage
 * frames the flowers and the heads carry the colour.
 */
export type GreenShades = { light: string; mid: string; dark: string }

export type GreenShade = keyof GreenShades

export const STEM_GREENS: GreenShades = { light: '#7cc96c', mid: '#52ad5e', dark: '#378a48' }

/** Leaf outlines are `mid`, the midrib `light` and the textured fill `dark`. */
export const LEAF_GREENS: GreenShades = { light: '#8ccf78', mid: '#43a156', dark: '#28683a' }

/**
 * The colour a growing stem or leaf front glows with: a brighter, slightly
 * warmer green that cools to the plant's own colour behind the front, so the
 * plant looks drawn with light.
 */
export const GROWTH_GLOW_COLOR = '#efffcc'

/** A deeper, cooler rose than the pink and red heads, so the bow reads apart from them. */
export const RIBBON_COLORS = {
  light: '#f59ab8',
  mid: '#e8436a',
  dark: '#b82a4c',
  knot: '#fbc3d6',
} as const

export type RibbonShade = keyof typeof RIBBON_COLORS

/** The light a ribbon front glows with while the bow is tied. */
export const RIBBON_GLOW_COLOR = '#ffe8ef'

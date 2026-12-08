import { BOUQUET_LEAVES, BOUQUET_TULIPS } from './bouquet'
import { hashToUnit } from './motion'

/**
 * When everything grows, worked out once at module load. The beats:
 * 1. The night sky breathes in alone (stars, see `stars.ts`).
 * 2. The cut stem ends slide down out of the tie as the first stems rise.
 * 3. The inner stems leave the tie almost together, then the stagger widens
 *    outwards, each stem with its own seeded nudge in start and pace so it
 *    feels grown.
 * 4. Each bud fades in as its stem tip arrives, opens, and swells
 *    with light for a moment as it finishes, so the bouquet sparkles into
 *    being from the centre outwards. Leaves unfurl alongside.
 * 5. The bow ties last, from the knot outwards, and its knot catches the light.
 * 6. Then the breeze eases in from rest (see `wind.ts`).
 */

/**
 * The bouquet waits this long for the stars, then the first stem leaves the
 * tie; the others follow by their distance from the centre.
 */
const FIRST_STEM_START_MS = 850
/** The cut stem ends slide out of the tie together with the first stem. */
const STEM_ENDS_START_MS = FIRST_STEM_START_MS
const STEM_ENDS_GROWTH_MS = 1000
/** Delay between the centre stem and the outermost stem starting to grow. */
const STEM_STAGGER_MS = 1200
/**
 * Stagger by spread rank raised to this. Above 1 the small ranks shrink most,
 * so the inner stems leave the tie almost together and the outer ones follow
 * at a widening pace.
 */
const STEM_STAGGER_EXPONENT = 1.4
/** Each stem's start is nudged later by up to this much, so the stagger never looks mechanical. */
const STEM_START_JITTER_MS = 260
/** A stem takes this long plus a little per row, so tall stems travel at a believable pace. */
const STEM_BASE_GROWTH_MS = 1050
const STEM_GROWTH_MS_PER_ROW = 22
/** Each stem's pace varies by up to this share either way. */
const STEM_PACE_JITTER = 0.08
/** Share of its stem's growth after which a bud starts to appear; the stem eases out, so by then its tip has arrived. */
const HEAD_STARTS_AT_STEM_SHARE = 0.8
const BLOOM_MS = 1800
const BLOOM_PACE_JITTER = 0.06
/** The arrival swell starts this long before a head is fully open and lasts this long. */
export const ARRIVAL_SWELL_LEAD_MS = 140
export const ARRIVAL_SWELL_MS = 680
/** Share of the swell spent brightening; the rest settles. */
export const ARRIVAL_SWELL_RISE_SHARE = 0.36
const LEAF_FIRST_START_MS = 950
const LEAF_STAGGER_MS = 1250
const LEAF_START_JITTER_MS = 120
const LEAF_GROWTH_MS = 1900
/** The bow starts tying this long before the last flower is fully open, so the two overlap. */
const BOW_OVERLAP_MS = 650
const BOW_DRAW_MS = 1250
/** Once the ribbon is tied, the knot catches the light for this long. */
export const KNOT_SWELL_MS = 700
/** The finish time is rounded up to this, so it stays a tidy number. */
const FINISH_ROUNDING_MS = 100

const STEM_START_SALT = 5101
const STEM_PACE_SALT = 5107
const BLOOM_PACE_SALT = 5113
const LEAF_START_SALT = 5119

/** A seeded number from -1 to 1. */
function signedJitter(index: number, salt: number): number {
  return hashToUnit(index, 0, salt) * 2 - 1
}

export type TulipTiming = {
  stemStartMs: number
  stemGrowthMs: number
  headStartMs: number
  bloomMs: number
  /** The moment the head is fully open. */
  bloomEndMs: number
}

export const TULIP_TIMINGS: readonly TulipTiming[] = BOUQUET_TULIPS.map((tulip) => {
  const stemStartMs =
    FIRST_STEM_START_MS +
    tulip.spreadRank ** STEM_STAGGER_EXPONENT * STEM_STAGGER_MS +
    hashToUnit(tulip.index, 0, STEM_START_SALT) * STEM_START_JITTER_MS
  const stemRows = tulip.stemCells.length
  const stemGrowthMs =
    (STEM_BASE_GROWTH_MS + stemRows * STEM_GROWTH_MS_PER_ROW) *
    (1 + signedJitter(tulip.index, STEM_PACE_SALT) * STEM_PACE_JITTER)
  const headStartMs = stemStartMs + stemGrowthMs * HEAD_STARTS_AT_STEM_SHARE
  const bloomMs = BLOOM_MS * (1 + signedJitter(tulip.index, BLOOM_PACE_SALT) * BLOOM_PACE_JITTER)
  return { stemStartMs, stemGrowthMs, headStartMs, bloomMs, bloomEndMs: headStartMs + bloomMs }
})

export type GrowthTiming = { startMs: number; growthMs: number }

export const STEM_ENDS_TIMING: GrowthTiming = { startMs: STEM_ENDS_START_MS, growthMs: STEM_ENDS_GROWTH_MS }

export const LEAF_TIMINGS: readonly GrowthTiming[] = BOUQUET_LEAVES.map((leaf, leafIndex) => ({
  startMs:
    LEAF_FIRST_START_MS + leaf.spreadRank * LEAF_STAGGER_MS + signedJitter(leafIndex, LEAF_START_SALT) * LEAF_START_JITTER_MS,
  growthMs: LEAF_GROWTH_MS,
}))

const LAST_BLOOM_END_MS = Math.max(...TULIP_TIMINGS.map((timing) => timing.bloomEndMs))
const LAST_SWELL_END_MS = LAST_BLOOM_END_MS - ARRIVAL_SWELL_LEAD_MS + ARRIVAL_SWELL_MS

export const BOW_TIMING: GrowthTiming = { startMs: LAST_BLOOM_END_MS - BOW_OVERLAP_MS, growthMs: BOW_DRAW_MS }

/** The knot's swell starts as the ribbon finishes tying. */
export const KNOT_SWELL_START_MS = BOW_TIMING.startMs + BOW_TIMING.growthMs * 0.8

/**
 * The first moment everything has grown and every swell has settled, so the
 * frame is fully opaque and at rest. The ambient motion (breeze, petal
 * glints, motes, shooting stars) eases in from rest here, which makes the frame
 * at this moment the still picture shown for reduced motion.
 */
export const SCENE_FINISHED_MS =
  Math.ceil(
    Math.max(LAST_SWELL_END_MS, BOW_TIMING.startMs + BOW_TIMING.growthMs, KNOT_SWELL_START_MS + KNOT_SWELL_MS) /
      FINISH_ROUNDING_MS,
  ) * FINISH_ROUNDING_MS

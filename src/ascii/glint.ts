import { hashToUnit, lifetimeEnvelope } from './motion'

/**
 * When a finished flower glints: now and then one petal cell slowly brightens
 * and settles back. Each flower keeps its own unhurried rhythm, so across the
 * bouquet only a soft change or two happens per second.
 */

/** Each flower glints once per interval, somewhere inside it; intervals differ per flower. */
const MINIMUM_INTERVAL_MS = 11000
const INTERVAL_SPREAD_MS = 5000
/** No glint starts this soon after the bouquet finishes. */
const FIRST_GLINT_DELAY_MS = 1500
const RISE_MS = 900
const HOLD_MS = 1300
const FALL_MS = 900
const LIFETIME_MS = RISE_MS + HOLD_MS + FALL_MS

const INTERVAL_SALT = 3301
const DELAY_SALT = 3307
const START_SALT = 3313
const CELL_SALT = 3319

/** One flower's glint for a frame; reused so drawing a frame allocates nothing. */
export type PetalGlint = {
  /** 0 to 1, picks the glinting cell. */
  cellRoll: number
  /** 0 when nothing glints, up to 1 at the top of the swell. */
  amount: number
}

/** Fills `glint` for flower `flowerSeed` at `ambientMs` after the bouquet finished. */
export function petalGlintAt(flowerSeed: number, ambientMs: number, glint: PetalGlint): void {
  glint.amount = 0
  const intervalMs = MINIMUM_INTERVAL_MS + hashToUnit(flowerSeed, 0, INTERVAL_SALT) * INTERVAL_SPREAD_MS
  const localMs = ambientMs - FIRST_GLINT_DELAY_MS - hashToUnit(flowerSeed, 0, DELAY_SALT) * intervalMs
  if (localMs <= 0) return
  const intervalIndex = Math.floor(localMs / intervalMs)
  const startMs = hashToUnit(flowerSeed, intervalIndex, START_SALT) * (intervalMs - LIFETIME_MS)
  const timeIntoGlintMs = localMs - intervalIndex * intervalMs - startMs
  glint.amount = lifetimeEnvelope(timeIntoGlintMs, LIFETIME_MS, RISE_MS, FALL_MS)
  glint.cellRoll = hashToUnit(flowerSeed, intervalIndex, CELL_SALT)
}

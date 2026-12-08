/** Shared timing helpers. Every function is pure so a frame depends only on elapsed time. */

export function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value))
}

export function interpolate(from: number, to: number, amount: number): number {
  return from + (to - from) * amount
}

export function easeOutCubic(progress: number): number {
  return 1 - (1 - progress) ** 3
}

export function easeInOutCubic(progress: number): number {
  return progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2
}

/** The linear progress that `easeInOutCubic` turns into `easedProgress`, so eased time can be read back as time. */
export function inverseEaseInOutCubic(easedProgress: number): number {
  const clamped = clampUnit(easedProgress)
  return clamped < 0.5 ? Math.cbrt(clamped / 4) : 1 - Math.cbrt(2 * (1 - clamped)) / 2
}

/** Linear progress through a phase, 0 before it starts and 1 once it is over. */
export function phaseProgress(elapsedMs: number, startMs: number, durationMs: number): number {
  return clampUnit((elapsedMs - startMs) / durationMs)
}

/**
 * Opacity of one element of a soft wipe. Elements are ordered by `revealKey`
 * (0 is revealed first, `lastKey` last). As `progress` goes from 0 to 1 a
 * front sweeps past every key; each element ramps from 0 to 1 over the last
 * `softness` keys behind the front, so the leading edge glides instead of
 * popping. Every element is 0 at progress 0 and 1 at progress 1.
 */
export function softRevealOpacity(revealKey: number, lastKey: number, softness: number, progress: number): number {
  const frontPosition = progress * (lastKey + softness)
  return clampUnit((frontPosition - revealKey) / softness)
}

/** Eases 0 to 1 with zero speed at both ends, so a fade or swell starts and settles without a kink. */
export function smoothStep(progress: number): number {
  const clamped = clampUnit(progress)
  return clamped * clamped * (3 - 2 * clamped)
}

/**
 * Brightness of something that lives for `lifetimeMs`: it eases in over
 * `fadeInMs`, holds, and eases out over the last `fadeOutMs`. 0 outside its life.
 */
export function lifetimeEnvelope(timeMs: number, lifetimeMs: number, fadeInMs: number, fadeOutMs: number): number {
  if (timeMs <= 0 || timeMs >= lifetimeMs) return 0
  return Math.min(smoothStep(timeMs / fadeInMs), smoothStep((lifetimeMs - timeMs) / fadeOutMs))
}

/** A repeatable number from 0 (inclusive) to 1 (exclusive) for three integers; the frame path's stand-in for randomness. */
export function hashToUnit(first: number, second: number, salt: number): number {
  let value = Math.imul(first + 1, 374761393) ^ Math.imul(second + 1, 668265263) ^ Math.imul(salt, 1274126177)
  value = Math.imul(value ^ (value >>> 13), 1103515245)
  value ^= value >>> 16
  value = Math.imul(value, 2246822519)
  value ^= value >>> 13
  return (value >>> 0) / 4294967296
}

/**
 * A short luminous swell: 0 before `timeMs` reaches 0, eases up to 1 over the
 * first `riseShare` of `durationMs`, then settles back to 0 more slowly. Both
 * ends have zero speed, so the swell never kinks.
 */
export function swellEnvelope(timeMs: number, durationMs: number, riseShare: number): number {
  if (timeMs <= 0 || timeMs >= durationMs) return 0
  const progress = timeMs / durationMs
  return progress < riseShare ? smoothStep(progress / riseShare) : smoothStep((1 - progress) / (1 - riseShare))
}

/**
 * Where a growing shape stands at `progress`, for a shape whose cells are
 * ordered by a reveal key from 0 to `lastKey`. A soft front reveals the cells
 * (each ramps in over `softness` keys) and a glow trails `glowLength` keys
 * behind it; at progress 1 the front has passed every cell by the whole glow,
 * so the finished shape shows no glow.
 */
export function growthFrontPosition(progress: number, lastKey: number, softness: number, glowLength: number): number {
  return progress * (lastKey + softness + glowLength)
}

/** Opacity of a cell `distanceBehindFront` keys behind a growth front (negative means the front has not reached it). */
export function growthOpacity(distanceBehindFront: number, softness: number): number {
  return clampUnit(distanceBehindFront / softness)
}

/** Glow of a cell behind a growth front: 1 right at the front, cooling to 0 `glowLength` keys behind it. */
export function growthGlow(distanceBehindFront: number, glowLength: number): number {
  if (distanceBehindFront <= 0) return 1
  return 1 - smoothStep(distanceBehindFront / glowLength)
}

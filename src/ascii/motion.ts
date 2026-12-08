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

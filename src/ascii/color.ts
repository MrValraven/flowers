/** Hex colour helpers, used to precompute colour steps once instead of mixing colours every frame. */

export function parseHexColor(hexColor: string): [number, number, number] {
  const digits = hexColor.replace('#', '')
  const expanded = digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits
  return [
    Number.parseInt(expanded.slice(0, 2), 16),
    Number.parseInt(expanded.slice(2, 4), 16),
    Number.parseInt(expanded.slice(4, 6), 16),
  ]
}

/** The colour `amount` of the way from `fromColor` to `toColor`, as `#rrggbb`. */
export function mixHexColors(fromColor: string, toColor: string, amount: number): string {
  const fromChannels = parseHexColor(fromColor)
  const toChannels = parseHexColor(toColor)
  const mixedChannels = fromChannels.map((fromChannel, channelIndex) =>
    Math.round(fromChannel + (toChannels[channelIndex] - fromChannel) * amount),
  )
  return `#${mixedChannels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}

/**
 * `stepCount + 1` colours evenly spaced from `fromColor` to `toColor`, both
 * ends included. Built once so a frame can pick a step instead of mixing.
 */
export function colorSteps(fromColor: string, toColor: string, stepCount: number): string[] {
  const steps: string[] = []
  for (let step = 0; step <= stepCount; step += 1) steps.push(mixHexColors(fromColor, toColor, step / stepCount))
  return steps
}

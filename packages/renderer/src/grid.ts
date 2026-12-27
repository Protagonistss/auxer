/** Smallest "nice" step (1, 2 or 5 times a power of ten) that is at least `minimum`. */
export const niceStep = (minimum: number): number => {
  const power = 10 ** Math.floor(Math.log10(minimum))
  for (const multiple of [1, 2, 5, 10]) {
    if (multiple * power >= minimum) return multiple * power
  }
  return 10 * power
}

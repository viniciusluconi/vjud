const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]
const MAX_STEPS = 4

/**
 * axisOf chooses the numbers beside a chart that counts things: a few whole ones, from zero to the first that
 * covers the highest value, with grid lines at them and halfway.
 */
export function axisOf(highest: number) {
  const step = STEPS.find((value) => highest <= value * MAX_STEPS) ?? Math.ceil(highest / MAX_STEPS)
  const top = Math.max(1, Math.ceil(highest / step)) * step
  const every = (size: number) => Array.from({ length: top / size + 1 }, (_, index) => index * size)
  return { top, labels: every(step), lines: every(step % 2 ? step : step / 2) }
}

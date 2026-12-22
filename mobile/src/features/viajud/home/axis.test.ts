import { axisOf } from './axis'

test('counts are read against a few whole numbers, with lines halfway', () => {
  expect(axisOf(6)).toEqual({ top: 6, labels: [0, 2, 4, 6], lines: [0, 1, 2, 3, 4, 5, 6] })
  expect(axisOf(17)).toEqual({ top: 20, labels: [0, 5, 10, 15, 20], lines: [0, 5, 10, 15, 20] })
})

test('the highest value always fits, and nothing is a fraction', () => {
  for (const highest of [0, 1, 3, 4, 5, 9, 41, 99, 1234, 98765]) {
    const { top, labels, lines } = axisOf(highest)
    expect(top).toBeGreaterThanOrEqual(Math.max(1, highest))
    expect(labels.length).toBeLessThanOrEqual(5)
    expect([...labels, ...lines].every(Number.isInteger)).toBe(true)
  }
})

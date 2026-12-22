import { barsOf, levelOf } from './levels'

test('silence is flat, speech goes up and nothing passes the top', () => {
  expect(levelOf(undefined)).toBe(0)
  expect(levelOf(-160)).toBeCloseTo(0, 2)
  expect(levelOf(-30)).toBeGreaterThan(0.2)
  expect(levelOf(0)).toBe(1)
})

test('the bars cover the whole recording and keep its loudest moments', () => {
  const levels = [0.1, 0.9, 0.2, 0.3, 0.4, 0.5]
  expect(barsOf(levels, 3)).toEqual([0.9, 0.3, 0.5])
  expect(barsOf([0.7], 3)).toEqual([0.7, 0.7, 0.7])
  expect(barsOf([], 2)).toEqual([0, 0])
})

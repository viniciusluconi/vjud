import { beforeEach, expect, it, vi } from 'vitest'
import { clickBeside } from './clickBeside'

const area = {}
const file = {}
const onClick = vi.fn()
let handlers

const event = (target, { x = 10, y = 10, detail = 1 } = {}) => ({
  target,
  currentTarget: area,
  clientX: x,
  clientY: y,
  detail
})

beforeEach(() => {
  onClick.mockClear()
  handlers = clickBeside(onClick)
})

it('answers a click beside the file and not one on it', () => {
  handlers.pointerdown(event(file))
  handlers.click(event(file))
  expect(onClick).not.toHaveBeenCalled()

  handlers.pointerdown(event(area))
  handlers.click(event(area, { x: 12 }))
  expect(onClick).toHaveBeenCalledTimes(1)
})

it('leaves alone a selection that starts in the file or ends in it', () => {
  // The browser gives such a click to the area holding both ends.
  handlers.pointerdown(event(file))
  handlers.click(event(area, { x: 300 }))
  handlers.pointerdown(event(area))
  handlers.click(event(area, { y: 300 }))
  expect(onClick).not.toHaveBeenCalled()
})

it('leaves alone the second half of the double click that opened the file', () => {
  handlers.pointerdown(event(area))
  handlers.click(event(area, { detail: 2 }))
  expect(onClick).not.toHaveBeenCalled()
})

it('leaves alone a click whose press it never saw', () => {
  handlers.click(event(area))
  expect(onClick).not.toHaveBeenCalled()
})

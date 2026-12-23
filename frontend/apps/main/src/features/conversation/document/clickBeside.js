// How far the pointer may slip between the press and the release of one click, in pixels.
const SLIP = 5

/**
 * clickBeside gives the area around a file the listeners that tell a click beside the file, which
 * closes its viewer, from whatever else ends there: a selection that began in the text, a drag, or the
 * second half of a double click, such as the one that opened the file.
 *
 * @param {() => void} onClick
 * @param {(event: MouseEvent) => boolean} isBeside by default, on the area itself and nothing in it
 */
export function clickBeside(onClick, isBeside = (event) => event.target === event.currentTarget) {
  let press = null
  return {
    pointerdown(event) {
      press = isBeside(event) ? { x: event.clientX, y: event.clientY } : null
    },
    click(event) {
      const start = press
      press = null
      if (!start || event.detail > 1 || !isBeside(event)) return
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) <= SLIP) onClick()
    }
  }
}

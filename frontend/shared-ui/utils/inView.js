import { nextTick } from 'vue'

const scrollerOf = (el) => {
  let node = el.parentElement
  while (node && !/auto|scroll/.test(getComputedStyle(node).overflowY)) node = node.parentElement
  return node || document.scrollingElement
}

/**
 * Makes a change to the page and keeps an element where it was on screen. Opening a section closes the one before it:
 * when that one was above, the title just clicked would leave the screen along with what it held.
 */
export const keepInPlace = async (el, change) => {
  const before = el?.getBoundingClientRect().top
  change()
  await nextTick()
  if (el) scrollerOf(el).scrollTop += el.getBoundingClientRect().top - before
}

/**
 * For handleSubmit, when the form has errors: its button is often far below the field, so the first field with an error
 * comes into view and takes the keyboard.
 */
export const revealFormError = async ({ evt } = {}) => {
  await nextTick()
  const form = evt?.target?.closest?.('form') || document
  const field = [...form.querySelectorAll('[aria-invalid="true"], p[role="alert"]')].find(
    (el) => el.getClientRects().length
  )
  field?.focus({ preventScroll: true })
  field?.scrollIntoView({ block: 'center' })
}

import { onBeforeUnmount, ref } from 'vue'

// The date fades this long after the scrolling stops, as in WhatsApp.
const IDLE_MS = 1500
// Where the date floats, from the top of the view, and how tall a day chip is.
const ZONE_PX = 32
const DAY_CHIP_PX = 24

/**
 * The day of the messages at the top of a conversation, while someone scrolls it. The rows say when
 * they were written in data-created-at, and the first one of a day also has data-day-start. The
 * content must be what the rows are positioned in.
 * @returns the date to show, '' for none, what to call when the conversation is scrolled, and what to call when it is
 * exchanged for another one.
 */
export function useFloatingDate (scrollEl, contentEl) {
  const floatingDate = ref('')
  let timer = 0
  let frame = 0

  const hideFloatingDate = () => {
    clearTimeout(timer)
    floatingDate.value = ''
  }

  const update = () => {
    frame = 0
    const view = scrollEl.value
    const rows = contentEl.value?.querySelectorAll('[data-created-at]')
    if (!view || !rows?.length) return hideFloatingDate()

    // Rows are in order, so find the first one still showing under the date.
    const zoneBottom = view.scrollTop + ZONE_PX
    let lo = 0
    let hi = rows.length - 1
    let top = null
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (rows[mid].offsetTop + rows[mid].offsetHeight > zoneBottom) {
        top = rows[mid]
        hi = mid - 1
      } else {
        lo = mid + 1
      }
    }
    // The day's own chip is in view up there already.
    if (!top || (top.dataset.dayStart !== undefined && top.offsetTop > view.scrollTop - DAY_CHIP_PX)) return hideFloatingDate()

    floatingDate.value = top.dataset.createdAt
    clearTimeout(timer)
    timer = setTimeout(hideFloatingDate, IDLE_MS)
  }

  const showFloatingDate = () => {
    if (!frame) frame = requestAnimationFrame(update)
  }

  onBeforeUnmount(() => {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
  })

  return { floatingDate, showFloatingDate, hideFloatingDate }
}

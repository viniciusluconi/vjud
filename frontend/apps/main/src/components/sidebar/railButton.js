// WhatsApp Web's navigation rail: 40px round buttons with 24px icons. The current page has a light circle and shows
// the filled version of its Material Symbol in the text's own colour; the others are softer.
export const RAIL_BUTTON_CLASS =
  'relative flex size-10 shrink-0 items-center justify-center rounded-full transition-[color,background-color,transform] duration-150 ease-press motion-safe:[&:active:not(:focus-visible)]:scale-[0.92] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&>svg]:size-6'

/** WhatsApp's green count. */
export const COUNT_BADGE_CLASS =
  'inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold leading-none text-primary-foreground'

/** The count over a rail button, with a ring of the rail's own colour around it. */
export const RAIL_BADGE_CLASS = `${COUNT_BADGE_CLASS} absolute -right-1 -top-1 ring-2 ring-rail`

export const railButtonClass = (active) => [
  RAIL_BUTTON_CLASS,
  active
    ? 'bg-[var(--chat-selected)] text-foreground'
    : 'text-muted-foreground can-hover:hover:bg-[var(--chat-hover)]'
]

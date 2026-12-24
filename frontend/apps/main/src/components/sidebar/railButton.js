// WhatsApp Web's navigation rail: 40px round buttons with 24px icons. The current page keeps the selected tone
// and shows the filled version of its Material Symbol.
export const RAIL_BUTTON_CLASS =
  'relative flex size-10 shrink-0 items-center justify-center rounded-full text-sidebar-foreground transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring [&>svg]:size-6'

export const railButtonClass = (active) => [
  RAIL_BUTTON_CLASS,
  active
    ? 'bg-sidebar-accent text-sidebar-accent-foreground'
    : 'can-hover:hover:bg-sidebar-accent/60'
]

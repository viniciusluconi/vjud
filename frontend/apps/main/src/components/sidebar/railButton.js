// WhatsApp Web's navigation rail: 40px round buttons with 24px icons. The current page keeps the selected tone.
export const RAIL_BUTTON_CLASS =
  'relative flex size-10 shrink-0 items-center justify-center rounded-full text-sidebar-foreground transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring [&_svg]:size-6'

export const railButtonClass = (active) => [
  RAIL_BUTTON_CLASS,
  active
    ? 'bg-sidebar-accent text-sidebar-accent-foreground'
    : 'can-hover:hover:bg-sidebar-accent/60'
]

// Current items get a heavier stroke under their filled shapes.
export const railIconStroke = (active) => (active ? 2.25 : 1.75)

// WhatsApp fills the current item's icon. Lucide only draws outlines, so each icon fills its body
// and draws its inner details in the button's tone, which reads as cut out of the filled shape.
// The selectors follow the element order of lucide-vue-next's drawings. Class names stay written out for Tailwind.
export const RAIL_FILLED_ICON_CLASS = {
  // MessageSquareText: the bubble, then its two text lines.
  inboxes: '[&_path:first-child]:fill-current [&_path:not(:first-child)]:stroke-sidebar-accent',
  // UsersRound: the front person's shoulders and head, a thin gap between them; the one behind stays an outline.
  contacts: '[&_path:first-child]:fill-current [&_circle]:fill-current [&_circle]:stroke-sidebar-accent [&_circle]:[stroke-width:1.5]',
  // ChartNoAxesColumn: bars have no inside, so they turn into solid rounded bars.
  reports: '[&_line]:[stroke-width:3.25]',
  // Settings: the gear, with its middle hole in the button's tone.
  admin: '[&_path]:fill-current [&_circle]:fill-sidebar-accent [&_circle]:stroke-sidebar-accent [&_circle]:[stroke-width:1]',
  // Bell: the bell's body; the clapper stays a stroke.
  notifications: '[&_path:last-child]:fill-current'
}

export const railIconClass = (key, active) => (active ? RAIL_FILLED_ICON_CLASS[key] || '' : '')

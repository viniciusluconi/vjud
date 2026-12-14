// The contact panel drawn as WhatsApp Web's contact info: rows inset from the panel's edges with
// rounded corners, 48px tall, a 20px grey icon and 16px text; grey headings over sections; thin
// dividers between sections, inset 16px.
export const PANEL_ROW_CLASS =
  'flex min-h-12 w-full items-center gap-4 rounded-xl px-4 py-2 text-left text-base leading-5 outline-none can-hover:hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
export const PANEL_ICON_CLASS = 'size-5 shrink-0 text-muted-foreground'
export const PANEL_HEADING_CLASS = 'px-6 pb-1.5 pt-3 text-sm text-muted-foreground'
export const PANEL_DIVIDER_CLASS = 'mx-4 h-px bg-border'
// The same round buttons as the conversation header.
export const PANEL_HEADER_BUTTON_CLASS =
  'size-11 shrink-0 rounded-full p-0 text-foreground hover:bg-[var(--chat-hover)] hover:text-foreground lg:size-10 [&_svg]:size-5'

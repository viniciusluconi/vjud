// The contact panel drawn as WhatsApp Web's contact info: rows inset from the panel's edges with
// rounded corners, 58px tall, a 24px grey icon and 16px text; grey headings over sections; thin
// dividers between sections, inset 20px.
export const PANEL_ROW_CLASS =
  'flex min-h-[58px] w-full items-center gap-[22px] rounded-xl py-2 pl-7 pr-5 text-left text-base leading-6 outline-none can-hover:hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
export const PANEL_ICON_CLASS = 'size-6 shrink-0 text-muted-foreground'
export const PANEL_HEADING_CLASS = 'px-5 pb-2 pt-4 text-sm font-semibold text-muted-foreground'
export const PANEL_DIVIDER_CLASS = 'mx-5 h-px bg-border'
// The same round buttons as the conversation header.
export const PANEL_HEADER_BUTTON_CLASS =
  'max-lg:size-11 shrink-0 text-foreground hover:bg-[var(--chat-hover)] hover:text-foreground'

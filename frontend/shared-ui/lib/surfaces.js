// What WhatsApp Web's floating surfaces and fields have in common, so that every component draws them the same way.

/** A menu, a list of options or a popover. */
export const MENU_SURFACE =
  'z-50 max-w-[calc(100vw-2rem)] rounded-2xl border bg-popover text-popover-foreground shadow-menu outline-none'

/** They drop into place (or rise, above their button) with a slight overshoot, and fade out. */
export const MENU_MOTION =
  'data-[side=top]:[--menu-shift:8px] data-[state=open]:animate-menu-in data-[state=closed]:animate-menu-out'

/** One of their rows: 36px, with an 18px icon centred in the first 40px. */
export const MENU_ROW =
  'relative flex min-h-9 select-none items-center gap-[11px] rounded-lg py-1.5 pl-[11px] pr-3 text-sm tracking-label outline-none [&>svg]:mr-0 [&>svg]:size-[18px] [&>svg]:shrink-0 data-[disabled]:pointer-events-none data-[disabled]:text-disabled-foreground'

/** What dims the page behind a dialog or a side sheet. */
export const DIMMER =
  'fixed inset-0 z-50 bg-dimmer data-[state=open]:animate-dimmer-in data-[state=closed]:animate-dimmer-out'

/** A dialog. It grows from its centre while what it holds fades in, and fades out whole. */
export const DIALOG_SURFACE =
  'z-50 grid w-[calc(100%-2rem)] max-w-[500px] gap-5 rounded-[18px] bg-popover px-6 pb-5 pt-[22px] text-popover-foreground shadow-dialog data-[state=open]:animate-dialog-in data-[state=closed]:animate-dialog-out data-[state=open]:[&>*]:animate-dialog-content-in'

/** A field to type or choose in: its line turns green while it is in use. */
export const FIELD_SURFACE =
  'rounded-lg border border-input bg-transparent text-base sm:text-sm transition-[border-color,box-shadow] duration-150 aria-[invalid=true]:border-destructive disabled:cursor-not-allowed disabled:border-disabled disabled:text-disabled-foreground'

/** The green line: 1.6px, as in WhatsApp's search field. */
export const FIELD_FOCUS =
  'focus-visible:border-primary focus-visible:shadow-field focus-visible:outline-none aria-[invalid=true]:focus-visible:border-destructive aria-[invalid=true]:focus-visible:shadow-none'

/** A search field: filled and without a line until it is in use. Goes over FIELD_SURFACE and FIELD_FOCUS. */
export const SEARCH_FIELD =
  'border-transparent bg-[var(--chat-hover)] can-hover:[&:hover:not(:focus)]:bg-[var(--chat-hover-strong)] focus:bg-background'

/** A key of the keyboard, in the list of shortcuts and in the command palette. */
export const KEY_CAP =
  'inline-flex h-5 min-w-5 items-center justify-center rounded-[4px] bg-[var(--chat-hover-strong)] px-1.5 text-xs text-muted-foreground'

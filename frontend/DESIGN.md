# libredesk Design System

Update this guide only for verified shared styles and component usage. Keep screen decisions in PRs or audit notes.

Styling and component usage for the agent dashboard and shared widget UI.

## Sources

Read these files before changing shared styles:

- [Theme tokens and typography](shared-ui/assets/styles/main.scss)
- [Tailwind mappings](tailwind.config.cjs)
- [UI primitives](shared-ui/components/ui/)

Keep token values in their source files. Use the classes and components below when building UI.

## Colors and surfaces

Use semantic theme tokens for dashboard controls. The shared stylesheet provides light and dark values.
Pair background tokens with their foreground tokens, such as `bg-primary text-primary-foreground`.
Opacity modifiers such as `bg-success/10` work with these classes.

| Token | Use |
| --- | --- |
| `canvas` | Tint mixed into the chat wallpaper |
| `background` / `foreground` | Main surfaces and primary text |
| `card` / `card-foreground` | Cards and raised panels |
| `popover` / `popover-foreground` | Menus, popovers, and dropdowns |
| `primary` / `primary-foreground` | Primary actions and active states |
| `secondary` / `secondary-foreground` | Secondary controls and surfaces |
| `muted` / `muted-foreground` | Subtle surfaces, descriptions, and metadata |
| `accent` / `accent-foreground` | Hover and selected surfaces |
| `--chat-hover` | Rows, menu items, and icon buttons under the pointer |
| `--chat-selected` | The open conversation and other selected rows |
| `foreground-lighter` | Idle sidebar navigation text |
| `destructive` / `destructive-foreground` | Errors, removal, and breached targets |
| `success` / `success-foreground` | Successful, verified, or connected states |
| `warning` / `warning-foreground` | Warning backgrounds |
| `warning-600` | Warning text and icons |
| `link` | Links inside rendered content |
| `border` | Borders and dividers |
| `input` | Field borders |
| `ring` | Keyboard focus indicators |
| `private` | Private content tint |

Use `warning-600` for readable warning text in light mode.
Use `foreground` or `muted-foreground` for neutral counts and timestamps.
Pair small status colors with text, an icon, or a shape.

Use `sidebar-*` tokens for navigation surfaces and states.
Charts inherit `primary`, `success`, and `muted-foreground` through the shared Unovis variables.

Keep customer branding within customer surfaces and their previews.
Preserve authored colors in rendered email content. Use `.email-light-canvas` for a light email surface.

## Typography

Geist is the shared font. Use typography classes for these roles:

| Role | Class | Size | Weight | Line height |
| --- | --- | --- | --- | --- |
| Page, card, sidebar, and form section headings | `ui-heading` | 16px | 600 | 24px |
| Nested headings and compact item titles | `ui-subheading` | 14px | 600 | 20px |
| Descriptions and form hints | `ui-description` | 14px | 400 | 20px |
| Dialog and sheet titles | `ui-dialog-heading` | 18px | 600 | 28px |
| Large introductory headings | `ui-display-heading` | 24px | 600 | 32px |

Keep heading levels semantic when applying these classes.
`CardTitle`, `DialogTitle`, `SheetTitle`, and shared description components provide their default styles.
Use `tabular-nums` for metrics and numeric columns. Use 12px text for compact metadata.

## Spacing and layout

Use a 4px spacing rhythm. Common group spacing is 16px, 24px, or 32px.
Leave 16px between section headings and controls, with 24px or 32px between form sections.
Keep icon and value pairs together, with larger gaps between separate groups.

Follow WhatsApp Web's layout. Panels meet edge to edge and are split by 1px `border` lines, with no gutters.
The desktop rail is 64px wide, with 40px round buttons and 24px icons. Pages sit at the top.
As in WhatsApp, the current item's icon is filled (the Material Symbol's filled version); the others stay outlines.
Notifications, admin, and the agent's menu sit at the bottom.
Page and list headers are 56px high with 20px bold titles. List rows are 72px high with 12px corners.
The list, conversation, contact panel and search headers use the `icon` button: 40px round with 24px icons, the same as the rail.
A conversation's tags show in its row as WhatsApp Business shows labels: a filled `primary` tag, two stacked for more than one, with the names on hover.

Show phone numbers with `formatPhoneNumber`: "+55 11 91234 5678" for mobiles and "+55 11 3456 7890" for landlines.

Use [FormGrid](shared-ui/components/FormGrid.vue) for responsive form fields.
Pass `compact` for narrower fields. Use container queries when columns need stable widths.
Keep short fields compact and preserve room for names, URLs, and translated labels.
Group conditional controls with their related fields.

Use [AdminSplitLayout](apps/main/src/layouts/admin/AdminSplitLayout.vue) for forms with help or a preview.
Put the form in `#content` and supporting content in `#help`.
Pass `fixedHelp` for the preview layout. The component manages responsive columns.

Use [AdminToolbar](apps/main/src/layouts/admin/AdminToolbar.vue) for list controls.
Put tabs in `#left` and actions in `#actions`.
Pass `searchable` and bind `v-model:search` for search controls.

## Radius and elevation

Use named Tailwind classes. The shared `--radius` value (12px) defines the radius scale.

| Radius class | Use |
| --- | --- |
| `rounded-sm` | Small insets (8px) |
| `rounded-md` | Small controls and tooltips (10px) |
| `rounded-lg` | Fields, cards, containers, and list rows (12px) |
| `rounded-xl` | Large surfaces (16px) |
| `rounded-2xl` | Widget frames |
| `rounded-[18px]` | Menus, selects, and popovers |
| `rounded-[24px]` | Dialogs |
| `rounded-[7.5px]` | Chat bubbles and the chips in the thread |
| `rounded-full` | Buttons, tabs, badges, avatars, dots, and pills |

Controls and cards are flat. Menus, selects, and popovers share one soft shadow.
Dialogs and widget windows use `shadow-lg`.

## Buttons and indicators

Use the shared `Button` component for styled actions.
Reserve `default` for primary actions. Use `outline`, `secondary`, or `ghost` for supporting actions.
Use `destructive` for removal and `link` for text actions.

Buttons are pills.

| Button size | Dimensions | Use |
| --- | --- | --- |
| `default` | 40px high | Standard controls |
| `sm` | 32px high | Dense controls with 12px text |
| `xs` | 28px high | Compact controls |
| `lg` | 44px high | Prominent actions |
| `icon-lg` | 48px round, 24px icon | Floating send and forward |
| `icon` | 40px round, 24px icon | Headers, the composer, viewers, and actions beside 40px fields |
| `icon-sm` | 32px round, 18px icon | Row, form, table, pagination, and editor toolbar actions |
| `icon-xs` | 28px round, 16px icon | Inline actions such as copy, menus in notes, and reordering |

Text buttons of every size use 16px icons. The Button sets every icon size: never size an icon inside a button,
and pick the size that fits instead. `Toggle` has `icon-sm` too. Raw buttons that look like icon actions use
`buttonVariants({ variant, size })`. Keep icons within a group consistent in size, fill, and color.
Icons are Material Symbols, Rounded style at weight 400, imported one per file as components:
`import IconDelete from '~icons/material-symbols/delete-outline-rounded'`. Use the `-outline-rounded`
version, or `-rounded` when the symbol has no outline; use the filled `-rounded` version (named `Icon…Filled`)
only where WhatsApp shows a solid icon, such as the current rail item, play and pause, pins and labels.
Size icons with classes (`size-4`); they are 24px otherwise. Give icon actions an accessible label and hide decorative icons with `aria-hidden="true"`.
Inside forms, give every supporting button `type="button"` and submit buttons `type="submit"`.

Use `Badge` variants: `default`, `secondary`, `destructive`, `success`, or `outline`.
Use `AlertDialogAction` with `variant="destructive"` for removal confirmations.
Use the shared `Tooltip` for its inverted surface, 12px text, and `rounded-md` corners.
Menus, context menus, selects, comboboxes, and the composer's lists follow WhatsApp Web: the surface has 6px padding, and rows are 36px with `rounded-xl` corners, 10px side padding, and 20px icons.
The row under the pointer or keyboard gets `--chat-hover`, inset from the surface's edges, so row text sits 16px from the edge. Separators stop 8px short of the edges.
Tabs are pills inside a pill track. Checkboxes are 18px squares with 4px corners.

A chat row's right-click menu, and its chevron menu, follow WhatsApp's order: pin or unpin, mark as unread,
the label, agent and team submenus, select, then a separator and the destructive "Apagar conversa", which asks first.
Pinned chats come first, up to three for each agent, with a 16px pin turned 45° before the unread badge.

## Avatars

A missing photo shows WhatsApp Web's placeholder, never initials: `AvatarFallback` with `name` (the full name) picks
one of WhatsApp's eleven colours from it, the same for that name everywhere.
The circle takes the colour's `--avatar-<colour>-surface` and its icon `--avatar-<colour>-content`, inside a
1px `--avatar-outline` ring. The light and dark values are WhatsApp's.
Contacts and users always show Material Symbols' filled `person`, never a letter, at 66.7% of the width (32px on 48px).
Pass `group` for a team: it shows the filled `group` icon instead.

## Fields and interaction states

Use shared `Input`, `Select`, combobox, and `TimeField` components to inherit control styles.
Standard fields use 40px height and 12px corners, with 16px text below `sm` and 14px above it.
Use visible labels. Placeholders provide examples or format guidance.
Use `text-muted-foreground` for empty prompts and 14px left padding for select and combobox text.

Keep focus rings visible. Reveal hover actions on keyboard focus and keep touch actions visible.
Use the existing `can-hover` variant for styles requiring a mouse or fine pointer.
Use shared component transitions and preserve their reduced motion behavior.

Use `LoadingOverlay` for page loading and `Spinner` for inline feedback.
Pass `reserve-height` when a page needs space for a centered loading indicator.

## Files in a chat

Follow WhatsApp Web for files sent in a chat.

Files dragged over a conversation show the drop mask. The conversation fades to `bg-background/60`.
A box with 30px margins, 30px corners, a 2px dashed `primary` border, and a `--chat-bubble-out` fill asks for the files in 22px muted text.

Staged files open the send screen over the conversation, below its header. It has four parts:

- The selected file, in a 60px header with the close button.
- The caption, in a 650px `bg-muted` box with 8px corners and 17px text. The composer's editor moves into it.
- The thumbnails, in a 99px bar with a top border. They are 54px with 5px corners, and the selected one is 58px with a 3px `primary` border.
- The send button, a 60px `primary` circle 16px from the right. It carries a white count badge when more than one file is staged.

Closing the send screen asks "Deseja descartar a seleção?" in a 280px dialog with 28px corners and full-width pill buttons.
A PDF on the send screen shows its first page, with a 1px border, 8px corners and a soft shadow, and "N páginas" under its name.
Files that cannot be drawn show "Prévia indisponível" in a `bg-muted` card with 10px corners.

A document in a bubble is a 330px card with a 26 by 30px icon, the name on up to two lines, and "N páginas • PDF • size" in 11px muted text.
A PDF card shows the top of its first page in a 100px strip above the name. The time sits under the card.

PDFs and Word files open in the full-screen viewer. Other files download.
The viewer has a 61px header with the sender, file and date, and 40px round actions: go to the message, react, forward, download, and close.
Its pages are white on `bg-muted`, at most 1090px wide, with a hairline and a soft shadow. Their text can be selected and found.
A PDF has a floating pill at the bottom right with the page number, "/ N", the previous and next page, and zoom in and out.
A file that cannot be read shows "Prévia indisponível" with a download button.
Escape closes the viewer, and so does a click on the grey beside the pages. The header and the pill never close it.

PDF.js draws PDFs, and docx-preview draws Word files inside a frame that runs no script and loads nothing from outside.

With nothing typed or attached, the composer's send button gives way to a 40px microphone, as in WhatsApp.
Recording replaces the bar's contents, aligned right: delete, a 10px `destructive` dot with the time in 16px text,
the live waveform (196 by 28px, 2px bars 2px apart, filling from the right, silence as dots), a `destructive` pause,
and the round `primary` send button.
Paused, it shows delete, play, a 138px slider over the recording's waveform with a 12px `primary` thumb, the time,
a `destructive` microphone to carry on recording, and send.
The recording goes out alone as an Ogg Opus file, so WhatsApp shows it as a voice message.

Photos and videos open in WhatsApp's media viewer, over the whole window on `bg-background`.
It shares the document viewer's 61px header: the sender, "hoje às 14:50", and go to the message, zoom, react, forward, download and close.
On phones the header drops go to the message and zoom, so the name keeps its room.
The photo sits between 44px round arrows on `bg-popover` with a soft shadow, and its caption is under it in 14px text with WhatsApp's formatting.
Clicking the photo zooms in where it was clicked and the photo follows the pointer; clicking again zooms out.
An 88px strip under a hairline holds every photo and video of the conversation, oldest first, as 60px tiles; the open one shrinks inside a 3px `primary` ring.
The strip shows no scrollbar: `icon-sm` arrows at its ends slide it while there is more that way.
The arrow keys page through the strip. Escape closes the viewer, and so does a click beside the photo, but not one on the header or the strip.
Stickers, private notes and deleted messages are left out.

## Contact panel

Follow WhatsApp Web's contact info for the panel beside a conversation. It has no tabs.

Its 56px header matches the conversation header. It holds a 40px round close button and "Dados do contato" in 16px text.
A list opened from the panel replaces the close button with a back arrow.
On the right, a pencil opens "Editar contato" for agents who can change contacts: a centered dialog with the contact's fields.

The contact sits in the middle: a 96px photo, the name in 20px medium text, and the number in 15px muted text.
Under them are 48px round actions with a hairline border and a 12px label: Juno, and Contato when the agent can open contacts.

Sections are separated by 1px dividers, inset 16px.
Rows are inset 8px from the panel and are 48px tall with `rounded-xl` corners. They have 16px side padding, a 20px muted icon, a 16px gap, and 16px text.
Rows that open something get `--chat-hover`.
Assignment rows show the setting with its value under it in 14px muted text, and a chevron.
Section headings are 14px muted text, 24px from the edge.

"Mídia, links e docs" shows its count and a chevron, then a strip of the newest files.
The strip has three to six square tiles with 8px corners and 8px gaps, as many as fit at 80px or wider.
The list has three tabs, Mídia, Documentos and Links, with a 3px `primary` underline on the open one.
Items are newest first and grouped under "Este mês", "Mês passado", then the month and year.
Media is a grid of square tiles at least 88px wide, with 4px gaps.
Documents use the bubble's document card. Links use a card with the site and address over the message's text.
Each document and link shows the sender in `primary` above it, the date under it, and "Ir para a mensagem" on hover.
Pictures and videos open in the media viewer, PDFs and Word files in the document viewer, and other files download.
On narrow screens the panel is a drawer, and it closes before a file opens.
The lists include no private notes, voice messages, audio files or stickers, and no inline email images.

## Shared utilities

| Utility | Style |
| --- | --- |
| `.box` | Border and large radius |
| `.sidebar-section-label` | 12px muted uppercase text with wider tracking |
| `.link-style` | Muted underlined text with foreground hover color |

Use these utilities when their shared style fits the control.

## Admin tables

Show timestamps as `28 Aug 2026, 3:46 AM`. Keep seconds and the timezone in the full timestamp on hover.

Align headers and cells left. Let data columns share available width naturally, keep statuses and dates on one line, and keep action columns compact.
Wrap long text to three lines and expose the full value through its title. Keep horizontal overflow inside the table.
Measure rendered rows so wrapping and resizing preserve virtual scrolling.
Use compact sorting controls without hover backgrounds. Show unsorted arrows on hover or keyboard focus, and keep the active sort direction visible.

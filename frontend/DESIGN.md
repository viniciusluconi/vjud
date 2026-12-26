# libredesk Design System

Update this guide only for verified shared styles and component usage. Keep screen decisions in PRs or audit notes.

Styling and component usage for the agent dashboard and shared widget UI.

The panel follows WhatsApp Web: its palette, measures, motion and way of doing things, read from the page in December 2026.
When a new screen needs something this guide does not cover, look at how WhatsApp Web does it first.
Icons keep their Material Symbols names. Where WhatsApp Business Web has a drawing of its own, the build uses it, by decision
of the project's owner on 2026-12-26: `shared-ui/assets/icons/whatsapp-names.json` says which one each name is. The drawings are
Meta's. The messenger on the customer's site does not have them.

## Sources

Read these files before changing shared styles:

- [Theme tokens and typography](shared-ui/assets/styles/main.scss)
- [Tailwind mappings](tailwind.config.cjs)
- [What menus, dialogs and fields share](shared-ui/lib/surfaces.js)
- [UI primitives](shared-ui/components/ui/)

Keep token values in their source files. Use the classes and components below when building UI.

## Colors and surfaces

Use semantic theme tokens for dashboard controls. The shared stylesheet provides light and dark values.
Pair background tokens with their foreground tokens, such as `bg-primary text-primary-foreground`.
Opacity modifiers such as `bg-success/10` work with these classes.

| Token | Use |
| --- | --- |
| `background` / `foreground` | Main surfaces and primary text |
| `card` / `card-foreground` | Cards and raised panels |
| `popover` / `popover-foreground` | Menus, popovers, and dialogs |
| `primary` / `primary-foreground` | Nearly black, white in the dark: main actions, what is ticked |
| `text-primary` | The darker green of links and text buttons, readable on white |
| `brand` | WhatsApp's green: the app's name, the time of what is unread, a switch that is on, drawings |
| `unread` / `unread-foreground` | The count of what was not read |
| `chat-accent` / `chat-accent-foreground` | The conversation's blue: the button that sends (`variant="send"`) |
| `tonal` / `tonal-foreground` | Warm grey: the chosen filter, an inviting button, an icon's circle |
| `secondary`, `muted` / `muted-foreground` | Subtle surfaces, descriptions, and metadata |
| `accent` / `accent-foreground` | Selected surfaces |
| `disabled` / `disabled-foreground` | What cannot be used now. It turns grey; it does not fade |
| `rail` | The column with the icons, and the page behind the login card |
| `inverse` / `inverse-foreground` | Tooltips |
| `--chat-hover` | Rows, menu items, and icon buttons under the pointer |
| `--chat-hover-strong` | The same over something already filled, and key caps |
| `--chat-selected` | The open conversation and other selected rows |
| `destructive` | WhatsApp's red: removal, errors, and breached targets |
| `success`, `warning` | Connected or done, and what asks for care |
| `destructive-soft`, `success-soft`, `warning-soft` | The surface of a notice, under text of the same name |
| `border` | Lines between rows and around panels |
| `input` | The line of a field |
| `outline` | The line of a pill or a chip |
| `ring` | Keyboard focus indicators |
| `private` | Private notes |
| `canvas` | The plain background of a conversation |

Inside `.chat-bubble-out` the theme changes: everything is white over the blue. Use the usual names there.

`bg-`, `border-`, `ring-` and `fill-` take the fill's shade of `primary`, `success`, `warning` and `destructive`.
`text-` takes the shade that can be read on white, so `text-warning` needs no other name.
Use `foreground` or `muted-foreground` for neutral counts and timestamps.
Pair small status colors with text, an icon, or a shape.
Notices sit on a `-soft` surface with 12px corners and no border.

The colours of the attach menu are `--attach-purple`, `-blue`, `-pink`, `-orange`, `-sky`, `-yellow` and `-teal`, one for each kind of thing.

Use `sidebar-*` tokens for navigation surfaces and states.
Charts inherit `primary`, `success`, and `muted-foreground` through the shared Unovis variables.

Keep customer branding within customer surfaces and their previews.
Preserve authored colors in rendered email content. Use `.email-light-canvas` for a light email surface.

## Typography

Roboto is the shared font, as in WhatsApp Web. Use typography classes for these roles:

| Role | Class | Size | Weight | Line height |
| --- | --- | --- | --- | --- |
| Card and form section headings | `ui-heading` | 16px | 600 | 24px |
| Nested headings and compact item titles | `ui-subheading` | 14px | 600 | 20px |
| Descriptions and form hints | `ui-description` | 14px | 400 | 20px |
| Dialog and sheet titles | `ui-dialog-heading` | 20px | 400 | 25px |
| Large introductory headings | `ui-display-heading` | 24px | 600 | 32px |

Labels, buttons and tabs are 14px semibold with `tracking-label` (0.16px). Labels stand over their field, in `muted-foreground`.
The text beside a checkbox, radio or switch is regular and in `foreground`, and answers to clicks: `Label` and `FormLabel` do both by themselves.
The title over a second column is 22px semibold; the conversation list's is 22px bold in `text-brand`.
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
Juno comes after a divider, where WhatsApp has Meta AI. Mídia, notifications, admin, and the agent's menu sit at the bottom.
Every header is 64px high: a page's title is 16px regular text. List rows are 72px high with 12px corners, 48px avatars and 4px between them.
The list, conversation, contact panel and search headers use the `icon` button: 40px round with 24px icons, the same as the rail.
The rail's chats icon carries a green count of the unread conversations, and the tab's title starts with it.

Over the conversation list, a row of chips filters it, one at a time: "Tudo", "Não lidas" with its number, one for each inbox, and the list
chosen in the round menu that ends the row, which holds the agent's own, mentions, what nobody took, teams and saved views.
Chips are the Button's `chip` variant with `aria-pressed`. The open conversation stays under "Não lidas" after it is read.

Typing in the list's search puts the results in the list itself, under "Conversas" and "Mensagens" (`ListSectionTitle`): people are found by name,
e-mail or phone, and a message opens where it is in its conversation. A found message has no picture. What matched is `brand`, in bold, through
`HighlightedText`; case and accents do not count. `usePagedSearch` asks the server, a page at a time.

Before the text of the last message come its signs, from `lastLine.js`: 18px ticks (`chat-tick-read` once read), a clock while it is on its way or a red
warning when it did not go, then the outline icon of its file. Only a voice message's microphone is filled and green. A private note has a lock instead of ticks.
A conversation's tags show in its row as WhatsApp Business shows labels: a filled `primary` tag, two stacked for more than one, with the names on hover.

Show phone numbers with `formatPhoneNumber`: "+55 11 91234 5678" for mobiles and "+55 11 3456 7890" for landlines.

Use [FormGrid](shared-ui/components/FormGrid.vue) for responsive form fields.
Pass `compact` for narrower fields. Use container queries when columns need stable widths.
Keep short fields compact and preserve room for names, URLs, and translated labels.
A short field joins the grid of the ones beside it; one that stands alone takes the whole row. No field has a width of its own.
A list inside a form (aliases, holidays) has a `ui-heading` title at the left and an `outline` `sm` button to add at the right.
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
| `rounded-[4px]` | Tooltips, key caps, and checkboxes |
| `rounded-sm` | Small insets (8px) |
| `rounded-md` | Small controls (10px) |
| `rounded-lg` | Fields, cards, containers, list and menu rows (12px) |
| `rounded-2xl` | Menus, selects, popovers, and floating panels (16px) |
| `rounded-[18px]` | Dialogs |
| `rounded-[7.5px]` | Chat bubbles, quotes, and the chips in the thread |
| `rounded-full` | Buttons, chips, badges, avatars, dots, and pills |

Controls and cards are flat. What floats has a named shadow: `shadow-menu`, `shadow-dialog`, `shadow-panel` (emoji, calendar) and
`shadow-tooltip`; in a conversation, `shadow-header`, `shadow-bubble`, `shadow-composer` and `shadow-float`.

## Motion

Use the names in the Tailwind config, which are WhatsApp Web's own curves and times. Arbitrary `duration-[…]` and `ease-[…]` generate no CSS.

| What | How |
| --- | --- |
| Menus and popovers | `MENU_MOTION`: they drop 8px and overshoot in 300ms, and fade out in 150ms |
| Dialogs | `DIALOG_SURFACE`: the box grows in 200ms, its contents fade in, the page dims in 300ms |
| Buttons | They shrink to 92% while pressed, with `ease-press` |
| The panel at the right | It slides in over 200ms with `ease-panel`, and closes at once |
| A screen over another | 300ms with `ease-push` |
| Loading | `Spinner` and `SpinnerRing`, WhatsApp's turning arc |

`prefers-reduced-motion` keeps the fades and stops everything that moves.

## Buttons and indicators

Use the shared `Button` component for styled actions.
Buttons are pills with 14px semibold labels.

| Variant | Use |
| --- | --- |
| `default` | The one main action, nearly black |
| `secondary` | An inviting action that is not the main one, in warm grey |
| `send` | Sending a message, in the conversation's blue |
| `ghost` | The other actions of a dialog, as green text, and every icon button |
| `outline` | An action that stands alone on a page |
| `destructive` | The confirmation of a removal |
| `link` | A text action inside text |
| `chip` | One of a row of filters |
| `field` | It opens a list or a calendar to fill a field, and looks like one |

| Button size | Dimensions | Use |
| --- | --- | --- |
| `default` | 40px high | Standard controls |
| `sm` | 32px high | Dense controls and chips |
| `xs` | 28px high | Compact controls with 12px text |
| `lg` | 44px high | Prominent actions |
| `icon-lg` | 48px round, 24px icon | Floating send and forward |
| `icon` | 40px round, 24px icon | Headers, the composer, viewers, and actions beside 40px fields |
| `icon-sm` | 32px round, 20px icon | Row, form, table, pagination, and editor toolbar actions |
| `icon-xs` | 28px round, 18px icon | Inline actions such as copy, menus in notes, and reordering |

Text buttons have 20px icons, 18px in `sm` and 16px in `xs`. The Button sets every icon size: never size an icon inside a button,
and pick the size that fits instead. `Toggle` has `icon-sm` too. Raw buttons that look like icon actions use
`buttonVariants({ variant, size })`. Keep icons within a group consistent in size, fill, and color.
Icons are Material Symbols, Rounded style at weight 400, imported one per file as components:
`import IconDelete from '~icons/material-symbols/delete-outline-rounded'`. Use the `-outline-rounded`
version, or `-rounded` when the symbol has no outline; use the filled `-rounded` version (named `Icon…Filled`)
only where WhatsApp shows a solid icon, such as the current rail item, play and pause, pins and labels.
Size icons with classes (`size-4`); they are 24px otherwise. Give icon actions an accessible label and hide decorative icons with `aria-hidden="true"`.
Inside forms, give every supporting button `type="button"` and submit buttons `type="submit"`.

Use `Badge` variants: `default`, `secondary`, `destructive`, `outline`, for a state `success`, `warning`, or `danger`, and `info` (blue) for what is new.
Name what the server sends as a code (a template's state, who sees a macro) with a text of its own; never show the code.
A count is a 20px `primary` pill with 12px semibold text, "99+" at most.
Use `AlertDialogAction` with `variant="destructive"` for removal confirmations. The menu item that asks for a removal is not red, as in WhatsApp.
Tooltips are dark in the light theme and light in the dark one, with 12px text and 4px corners.
Menus, context menus, selects, comboboxes, and the composer's lists share `MENU_SURFACE` and `MENU_ROW`: 16px corners, 4px padding, and 36px rows
with 12px corners, an 18px icon and 14px text. The row under the pointer or keyboard gets `--chat-hover`.
`Tabs` are a line of titles with a 3px `primary` mark under the open one. `variant="track"` is a small switch between two looks or views.
Checkboxes are 18px, radios 20px and switches 40 by 24px. What turns a record or a setting on or off is a `SwitchField`; checkboxes choose items and extras of a form.

A chat row's right-click menu, and its chevron menu, follow WhatsApp's order: pin or unpin, mark as unread,
the label, agent and team submenus, select, then a separator and "Apagar conversa", which asks first.
Pinned chats come first, up to three for each agent, with a 20px upright pin before the unread badge.

## Avatars

A missing photo shows WhatsApp Web's placeholder, never initials: `AvatarFallback` with `name` (the full name) picks
one of WhatsApp's eleven colours from it, the same for that name everywhere.
The circle takes the colour's `--avatar-<colour>-surface` and its icon `--avatar-<colour>-content`, inside a
1px `--avatar-outline` ring. The light and dark values are WhatsApp's.
Contacts and users always show WhatsApp's person, never a letter: Material Symbols' `person-rounded` at 45% of the
width, in whole pixels (18px on 40px, 22px on 48px, 54px on 120px). Pass `group` for a team: it shows `group-rounded`.

## Fields and interaction states

Use shared `Input`, `Select`, combobox, and `TimeField` components to inherit control styles.
Standard fields use 40px height and 12px corners, with 16px text below `sm` and 14px above it. They have a line and no fill;
the line turns `primary` and thickens to 1.6px while the field is in use (`FIELD_SURFACE` and `FIELD_FOCUS`).
A search field is a 40px pill, filled and without a line until it is in use: use `SearchInput`.
Use visible labels. Placeholders provide examples or format guidance, in the language of the app: only addresses, hosts and codes are written in the template.
Use `text-muted-foreground` for empty prompts and 14px left padding for select and combobox text.

Keep focus rings visible. Reveal hover actions on keyboard focus and keep touch actions visible.
Use the existing `can-hover` variant for styles requiring a mouse or fine pointer.
Use shared component transitions and preserve their reduced motion behavior.

Notices (`SHOW_TOAST`) are dark, with 13px corners. One that offers something, such as "Tentar de novo", stays until it is answered.
Errors come from the server's own words through `handleHTTPError` or `useErrorToast`; what the network or the browser breaks has a text of its own.

Use `LoadingOverlay` for page loading and `Spinner` for inline feedback.
Pass `reserve-height` when a page needs space for a centered loading indicator.

## Files in a chat

Follow WhatsApp Web for files sent in a chat.

Files dragged over a conversation show the drop mask. The conversation fades to `bg-background/60`.
A box with 30px margins, 30px corners, a 2px dashed `primary` border, and a `--chat-bubble-out` fill asks for the files in 22px muted text.

Staged files open the send screen over the conversation, below its header. It has four parts:

- The selected file, in a 64px header with the close button.
- The caption, in a pill like the composer's on `--chat-hover`, at most 650px wide. The composer's editor moves into it.
- The thumbnails, in a 99px bar with a top border. They are 54px with 12px corners, and the selected one is 58px with a 3px `primary` border.
- The send button, a 60px `primary` circle 16px from the right. It carries an `inverse` count when more than one file is staged.

Closing the send screen asks "Deseja descartar a seleção?" first.
A PDF on the send screen shows its first page, with a 1px border, 12px corners and a soft shadow, and "N páginas" under its name.
Files that cannot be drawn show "Prévia indisponível" in a `bg-muted` card with 16px corners.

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

## Conversation

The conversation sits on `chat-wallpaper`, a plain colour. Its 64px header has `shadow-header`.
Bubbles have 7.5px corners, no shadow, 14px text, and a tail on the first of a run. Notices and dates are chips over the wallpaper. While someone scrolls, the day of the messages at the top floats over them (`FloatingDate` with `useFloatingDate`) and fades 1.5s after the scrolling stops; every conversation uses it, Juno's too.
The composer is a white pill, 52px high with 26px corners, floating 12px from the edges. It grows with the text.
On a computer Enter sends and Shift+Enter breaks the line in every chat; e-mail and the full screen editor keep Ctrl+Enter.
Messages leave in the order they were written, in the background: each shows a clock until it is out, and comes back to the draft if it cannot go.

## Contact panel

Follow WhatsApp Web's contact info for the panel beside a conversation. It has no tabs. The agent drags its edge to change its width.

Its 64px header matches the conversation header. It holds a 40px round close button and "Dados do contato" in 16px text.
A list opened from the panel replaces the close button with a back arrow.
On the right, a pencil opens "Editar contato" for agents who can change contacts: a centered dialog with the contact's fields.

The contact sits in the middle: a 120px photo, the name in 24px text, and the number in 16px muted text.
Under them are 60 by 48px pills on `--chat-hover` over a 12px label: Juno, and Contato when the agent can open contacts.

The classes are in [panelStyles.js](apps/main/src/features/conversation/sidebar/panelStyles.js).
Sections are separated by 1px dividers, inset 20px.
Rows are 58px tall with 12px corners, a 24px muted icon, a 22px gap, and 16px text.
Rows that open something get `--chat-hover`. A removal row is red.
Assignment rows show the setting with its value under it in 14px muted text, and a chevron.
Section headings are 14px semibold muted text, 20px from the edge.

"Mídia, links e docs" shows its count and a chevron, then a strip of the newest files.
The strip has three to six square tiles with 12px corners and 8px gaps, as many as fit at 80px or wider.
The list has three tabs, Mídia, Documentos and Links, with a 3px `primary` underline on the open one.
Items are newest first and grouped under "Este mês", "Mês passado", then the month and year.
Media is a grid of square tiles at least 88px wide, with 4px gaps.
Documents use the bubble's document card. Links use a card with the site and address over the message's text.
Each document and link shows the sender above it, the date under it, and "Ir para a mensagem" on hover.
Pictures and videos open in the media viewer, PDFs and Word files in the document viewer, and other files download.
On narrow screens the panel is a drawer, and it closes before a file opens.
The lists include no private notes, voice messages, audio files or stickers, and no inline email images.

## Mídia window

The rail's Mídia opens the photos, videos, documents and links of every conversation the agent can read, as WhatsApp Web's does.
The window takes 80% of the width and height with 18px corners, over the dimmed page; on phones it fills the screen.
Its 64px header has the title and what is listed, three 133px tabs with a 2px `primary` underline, and the `icon` buttons search, sort, select and close.
The search takes the tabs' place as a 40px pill.

Photos are square tiles about 242px wide, 2px apart in a row and 4px between rows, with the sender in white over a dark fade.
Documents and links are 72px rows in three columns, 1.5 to 1 to 1: the file, its caption, and who sent it and when.
Items are grouped by date, newest first, with a 16px title over the dates in 14px muted text. Today's group has no title.
Selecting shows 18px boxes on the items and a 64px bar with the total size, the count, download and the round `primary` forward.

## Juno

The conversation with Juno follows WhatsApp Web's Meta AI. Its texts, colours and marks are VJud's.

It is a row of the conversation list from its first message until "Apagar conversa", under the pinned ones and by the time of its last message.
It is in no inbox or other list, so their chips leave it out, and "Não lidas" shows it only with an answer not seen. The rail's button is always there, with a dot while an answer was not seen.

The header is 64px: a 40px avatar, the name in 16px text and WhatsApp's blue verified mark, with search and the menu on the right.
Bubbles are the conversation's, 12px apart and up to 65% of the column or 480px wide, whichever is more, but never over 92%.
There is no composer bar: a 52px pill floats over the wallpaper.
An empty conversation shows the notice and, over the composer, 37px suggestion chips with 14px corners.

While Juno works, its bubble shows three dots and, after half a second, what it is doing, with a light passing over the words. New words fade in over 250ms.
Blocks of an answer are 16px apart and paragraphs 8px. Tables and code have a hairline and 8px corners, and scroll sideways instead of wrapping.
What Juno sent or changed is listed above its text with a `success`, `destructive` or muted mark. "Mostrar detalhes" opens every step in a drawer.
What needs a yes shows a card inside the bubble with exactly what will be sent or changed, a `default` or `destructive` button, and "Não fazer".

The details, the contact page, the search and the files open in a drawer beside the conversation, at most 461px wide, or over it when the column is under 800px.
Choosing messages puts an 18px box at the left of each row, shades the chosen rows from edge to edge, and replaces the composer with a 62px bar.

## Emoji

Use `EmojiButton` in composers and `ReactionEmojiPicker` for reactions. Both show `EmojiPanel`, which follows WhatsApp Web.
The composer's panel is 560 by 450px, with twelve emoji in a row; the reactions' is 390 by 324px, with eight.
Tabs are 44px high with a 24 by 4px `primary` mark, and the recent ones come first. The search finds emoji by their Portuguese names.
A right-click or a long press on a hand or a person offers the skin tones, and the choice is remembered.

Emoji are drawn with Google's Noto Color Emoji, served by the panel, so they look the same on Windows, Linux and Android.
Apple devices draw their own. Text gets this from `font-sans`; use `font-emoji` where there are only emoji.
The website's chat widget keeps its own picker.

## Login

The sign-in page is a white card with 28px corners in the middle of `bg-rail`, with labels over 40px fields and the button at the end.

## Shared utilities

| Utility | Style |
| --- | --- |
| `.box` | Border and large radius |
| `.sidebar-section-label` | 12px muted uppercase text with wider tracking |
| `.link-style` | Green text, underlined under the pointer |
| `KEY_CAP` in `lib/surfaces.js` | A key of the keyboard: 20px, 4px corners |

Use these utilities when their shared style fits the control.

## Admin tables

A table sits in a 12px frame with a thin line. Its header is 48px high, without a fill, and pages are 32px round numbers under it.
An empty one shows the `search-off-outline-rounded` icon at 32px over a line of 14px muted text.
The button that creates a record names it: "Nova equipe", not only "Novo".

Show timestamps as `28 Aug 2026, 3:46 AM`. Keep seconds and the timezone in the full timestamp on hover.

Align headers and cells left. Let data columns share available width naturally, keep statuses and dates on one line, and keep action columns compact.
Wrap long text to three lines and expose the full value through its title. Keep horizontal overflow inside the table.
Measure rendered rows so wrapping and resizing preserve virtual scrolling.
Use compact sorting controls without hover backgrounds. Show unsorted arrows on hover or keyboard focus, and keep the active sort direction visible.

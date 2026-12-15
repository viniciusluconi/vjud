import { DOMParser as ProseMirrorDOMParser } from '@tiptap/pm/model'
import QuickReplyList from './QuickReplyList.vue'
import { createSuggestionRenderer, placeAtCaret } from './suggestionRenderer'

const editorHooks = (editor) => editor.options.editorProps || {}

// Inserted the way a paste is, so a one-paragraph reply joins the text around the shortcut.
// The HTML is parsed in an inert document, where nothing in it loads or runs.
export const insertQuickReply = (editor, html) => {
  const body = new window.DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body
  const slice = ProseMirrorDOMParser.fromSchema(editor.schema).parseSlice(body)
  const { from, to } = editor.state.selection
  editor.view.dispatch(editor.state.tr.replaceRange(from, to, slice).scrollIntoView())
  editor.commands.focus()
}

const MIN_ROOM_ABOVE = 176
const GAP = 8

// WhatsApp opens the list right above the composer and as wide as it. Without room there it opens at the caret.
const placeAboveComposer = (popup, props) => {
  const anchor = props.editor.view.dom.closest('[data-suggestion-anchor]')
  const rect = anchor?.getBoundingClientRect()
  if (!rect || rect.top < MIN_ROOM_ABOVE) {
    popup.style.bottom = ''
    popup.style.width = ''
    popup.style.removeProperty('--suggestion-room')
    placeAtCaret(popup, props.clientRect)
    return
  }
  popup.style.top = ''
  popup.style.left = `${rect.left}px`
  popup.style.width = `${rect.width}px`
  popup.style.bottom = `${window.innerHeight - rect.top + GAP}px`
  // The list caps its own height with this, so it scrolls instead of leaving the screen.
  popup.style.setProperty('--suggestion-room', `${rect.top - GAP * 2}px`)
}

export default {
  char: '/',
  allowSpaces: false,
  allow: ({ editor }) => editorHooks(editor).quickRepliesEnabled?.() ?? false,
  items: ({ query, editor }) => editorHooks(editor).getQuickReplies?.(query) ?? [],
  // The shortcut goes at once; the message follows when its content is in, which it usually already is.
  command: ({ editor, range, props: reply }) => {
    editor.chain().focus().deleteRange(range).run()
    Promise.resolve(editorHooks(editor).getQuickReplyContent?.(reply)).then((html) => {
      if (!html || editor.isDestroyed) return
      insertQuickReply(editor, html)
      editorHooks(editor).onQuickReplyPicked?.(reply)
    })
  },
  render: () => createSuggestionRenderer(QuickReplyList, { place: placeAboveComposer })
}

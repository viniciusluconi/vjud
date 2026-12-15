import { Extension, markInputRule, markPasteRule } from '@tiptap/vue-3'

// WhatsApp reads *bold*, _italic_ and ~strikethrough~, while the editor's own rules follow Markdown,
// where *text* is italic. In a WhatsApp reply these rules run first, so typing or pasting WhatsApp's
// marks formats the text the way the contact will see it; _italic_ is the same in both.
// Elsewhere they step aside and the Markdown rules apply.

const singleMark = (char) => {
  const c = `\\${char}`
  const body = `(${c}(?!\\s+${c})((?:[^${c}]+))${c}(?!\\s+${c}))`
  return { input: new RegExp(`(?:^|\\s)${body}$`), paste: new RegExp(`(?:^|\\s)${body}`, 'g') }
}

const BOLD = singleMark('*')
const STRIKE = singleMark('~')

export const WhatsAppMarks = Extension.create({
  name: 'whatsappMarks',

  // Ahead of the Markdown rules, which would otherwise turn *text* into italic first.
  priority: 1000,

  addOptions() {
    return { enabled: () => false }
  },

  addInputRules() {
    const { bold, strike } = this.editor.schema.marks
    const getAttributes = () => (this.options.enabled() ? {} : false)
    return [
      markInputRule({ find: BOLD.input, type: bold, getAttributes }),
      markInputRule({ find: STRIKE.input, type: strike, getAttributes })
    ]
  },

  addPasteRules() {
    const { bold, strike } = this.editor.schema.marks
    const getAttributes = () => (this.options.enabled() ? {} : false)
    return [
      markPasteRule({ find: BOLD.paste, type: bold, getAttributes }),
      markPasteRule({ find: STRIKE.paste, type: strike, getAttributes })
    ]
  },

  // WhatsApp has no underline: the shortcut would format text that arrives plain.
  addKeyboardShortcuts() {
    return { 'Mod-u': () => this.options.enabled() }
  }
})

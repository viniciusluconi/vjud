import { Extension } from '@tiptap/vue-3'

// The suggestion lists come first, as they take Enter while open.
export const SUGGESTION_PRIORITY = 110

// Enter sends and Shift+Enter breaks the line, as on WhatsApp Web. ProseMirror keeps the Enter that ends a composition,
// as in Japanese, to itself.
export const SendOnEnter = Extension.create({
  name: 'sendOnEnter',
  // Ahead of the keys that break the line, which have Tiptap's default of 100.
  priority: SUGGESTION_PRIORITY - 5,

  addOptions() {
    return { enabled: () => false, onSend: () => {} }
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        if (!this.options.enabled()) return false
        this.options.onSend()
        return true
      },
      // A list goes on to its next item and code to its next line; anywhere else the line break is Tiptap's own.
      'Shift-Enter': ({ editor }) => {
        if (!this.options.enabled()) return false
        if (editor.isActive('codeBlock')) return editor.commands.newlineInCode()
        if (!editor.isActive('listItem')) return false
        return editor.commands.first(({ commands }) => [
          () => commands.splitListItem('listItem'),
          () => commands.liftListItem('listItem')
        ])
      }
    }
  }
})

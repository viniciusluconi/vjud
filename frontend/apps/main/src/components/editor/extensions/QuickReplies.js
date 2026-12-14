import { Extension } from '@tiptap/vue-3'
import { PluginKey } from '@tiptap/pm/state'
import Suggestion from '@tiptap/suggestion'

// "/" followed by a shortcut lists the quick replies, as on WhatsApp Business.
export const QuickReplies = Extension.create({
  name: 'quickReplies',

  addOptions() {
    return { suggestion: {} }
  },

  addProseMirrorPlugins() {
    return [
      Suggestion({
        editor: this.editor,
        pluginKey: new PluginKey('quickReplies'),
        ...this.options.suggestion
      })
    ]
  }
})

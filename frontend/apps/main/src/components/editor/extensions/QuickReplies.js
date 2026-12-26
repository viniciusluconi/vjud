import { Extension } from '@tiptap/vue-3'
import { PluginKey } from '@tiptap/pm/state'
import Suggestion from '@tiptap/suggestion'
import { SUGGESTION_PRIORITY } from './SendOnEnter'

// "/" followed by a shortcut lists the quick replies, as on WhatsApp Business.
export const QuickReplies = Extension.create({
  name: 'quickReplies',
  priority: SUGGESTION_PRIORITY,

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

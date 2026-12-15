// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/vue-3'
import { buildConversationExtensions } from './editorExtensions'
import { insertQuickReply } from './quickReplySuggestion'

let editor

const editorWith = (content, cursor) => {
  editor = new Editor({ extensions: buildConversationExtensions({ getPlaceholder: () => '' }), content })
  editor.commands.setTextSelection(cursor)
  return editor
}

afterEach(() => editor?.destroy())

describe('insertQuickReply', () => {
  it('joins a one-paragraph reply to the text around the shortcut', () => {
    editorWith('<p>Oi, /bo</p>', 8)
    editor.commands.deleteRange({ from: 5, to: 8 })
    insertQuickReply(editor, '<p>segue o <strong>boleto</strong>.</p>')
    expect(editor.getHTML()).toBe('<p>Oi, segue o <strong>boleto</strong>.</p>')
  })

  it('keeps the paragraphs of a longer reply', () => {
    editorWith('<p></p>', 1)
    insertQuickReply(editor, '<p>Bom dia!</p><p>Segue o acordo.</p>')
    expect(editor.getHTML()).toBe('<p>Bom dia!</p><p>Segue o acordo.</p>')
  })
})

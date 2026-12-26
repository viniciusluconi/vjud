// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Editor } from '@tiptap/vue-3'
import { buildConversationExtensions } from '../editorExtensions'

vi.mock('@main/i18n', () => ({ getI18n: () => ({ global: { t: (key) => key } }) }))

let editor
let sends
let onSend
const press = (key, modifiers = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers })
  editor.view.dom.dispatchEvent(event)
  return event.defaultPrevented
}
const typed = (content) => {
  editor.commands.setContent(content)
  editor.commands.setTextSelection(editor.state.doc.content.size - 1)
}

beforeEach(() => {
  sends = true
  onSend = vi.fn()
  const element = document.createElement('div')
  document.body.append(element)
  editor = new Editor({
    element,
    extensions: buildConversationExtensions({ getPlaceholder: () => '', sendsOnEnter: () => sends, onSend })
  })
})

afterEach(() => {
  editor.destroy()
  document.body.innerHTML = ''
})

describe('SendOnEnter', () => {
  it('sends on Enter and leaves the text as it was', () => {
    typed('<p>oi</p>')
    expect(press('Enter')).toBe(true)
    expect(onSend).toHaveBeenCalledOnce()
    expect(editor.getHTML()).toBe('<p>oi</p>')
  })

  it('breaks the line on Shift+Enter', () => {
    typed('<p>oi</p>')
    press('Enter', { shiftKey: true })
    editor.commands.insertContent('tudo bem?')
    expect(onSend).not.toHaveBeenCalled()
    expect(editor.getHTML()).toBe('<p>oi<br>tudo bem?</p>')
  })

  it('goes on to the next item of a list on Shift+Enter, and out of it from an empty one', () => {
    typed('<ul><li><p>um</p></li></ul>')
    editor.commands.setTextSelection(5)
    press('Enter', { shiftKey: true })
    editor.commands.insertContent('dois')
    expect(editor.getHTML()).toContain('<li><p>um</p></li><li><p>dois</p></li>')
    press('Enter', { shiftKey: true })
    press('Enter', { shiftKey: true })
    editor.commands.insertContent('fora')
    expect(editor.getHTML()).toMatch(/<\/ul><p>fora<\/p>$/)
  })

  it('leaves Enter to the editor where sending has another key', () => {
    sends = false
    typed('<p>oi</p>')
    press('Enter')
    expect(onSend).not.toHaveBeenCalled()
    expect(editor.getHTML()).toBe('<p>oi</p><p></p>')
  })

  it('leaves the Enter that ends a composition', () => {
    typed('<p>oi</p>')
    editor.view.dom.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
    press('Enter')
    expect(onSend).not.toHaveBeenCalled()
  })
})

describe('mentions in a draft', () => {
  it('reads back who was mentioned', () => {
    const html = '<p><span data-type="agent" data-id="4" data-label="Bia Reis" class="mention">@Bia Reis</span> veja</p>'
    editor.commands.setContent(html)
    expect(editor.getHTML()).toContain('data-id="4"')
    expect(editor.getHTML()).toContain('data-type="agent"')
    expect(editor.getText()).toContain('Bia Reis')
  })
})

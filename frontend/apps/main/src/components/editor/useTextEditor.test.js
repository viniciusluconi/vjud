// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'
import { EditorContent } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import { useTextEditor } from './useTextEditor'

vi.mock('@main/composables/useInlineImageUpload', () => ({ useInlineImageUpload: () => ({}) }))

describe('useTextEditor focus', () => {
  let app
  let text
  let frames
  const nextFrame = () => frames.splice(0).forEach((callback) => callback())
  const editorEl = () => document.querySelector('.ProseMirror')

  beforeEach(async () => {
    frames = []
    vi.stubGlobal('requestAnimationFrame', (callback) => frames.push(callback))
    document.body.innerHTML = '<div id="app"></div><input id="bcc" /><button id="other"></button>'
    app = createApp({
      setup() {
        text = useTextEditor({
          extensions: [StarterKit],
          htmlContent: ref('<p>draft</p>'),
          textContent: ref(''),
          autoFocus: false
        })
        return () => h(EditorContent, { editor: text.editor.value })
      }
    })
    app.mount('#app')
    await nextTick()
    await nextTick()
    nextFrame()
  })

  afterEach(() => {
    app.unmount()
    vi.unstubAllGlobals()
  })

  it('takes the focus', () => {
    text.focus()
    nextFrame()
    nextFrame()
    expect(document.activeElement).toBe(editorEl())
  })

  it('leaves a field the agent clicked before the focus landed', () => {
    text.focus()
    document.querySelector('#bcc').focus()
    nextFrame()
    // Tiptap may schedule one more frame.
    nextFrame()
    expect(document.activeElement.id).toBe('bcc')
  })

  it('moves from the field or button that had the focus when it was asked', () => {
    for (const id of ['bcc', 'other']) {
      document.getElementById(id).focus()
      text.focus()
      nextFrame()
      nextFrame()
      expect(document.activeElement, id).toBe(editorEl())
    }
  })

  it('goes to the end of the text when asked', () => {
    text.focus('end')
    expect(text.editor.value.state.selection.from).toBe('draft'.length + 1)
  })
})

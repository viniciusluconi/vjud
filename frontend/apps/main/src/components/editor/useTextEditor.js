import { ref, watch, onUnmounted } from 'vue'
import { useEditor } from '@tiptap/vue-3'
import { Selection } from '@tiptap/pm/state'
import { useInlineImageUpload } from '@main/composables/useInlineImageUpload'

export function useTextEditor({
  extensions,
  htmlContent,
  textContent,
  autoFocus = true,
  editable = true,
  insertContent = () => '',
  isInlineEnabled = () => false,
  linkedModel = 'messages',
  getSuggestions = null,
  enableMentions = () => false,
  getConversationSuggestions = null,
  conversationReferencesEnabled = () => false,
  quickRepliesEnabled = () => false,
  getQuickReplies = null,
  getQuickReplyContent = null,
  onQuickReplyPicked = () => {},
  onSend = () => {},
  onToggleMessageType = null,
  onUpdate = () => {},
  onBlur = () => {},
  onOtherFiles = () => {}
}) {
  const isInternalUpdate = ref(false)

  const { handlePaste, handleDrop, insertImages } = useInlineImageUpload({
    getEditor: () => editor.value,
    isInlineEnabled,
    linkedModel,
    onOtherFiles
  })

  const extractMentions = () => {
    if (!editor.value) return []
    const mentions = []
    const json = editor.value.getJSON()

    const traverse = (node) => {
      if (node.type === 'mention' && node.attrs) {
        mentions.push({ id: node.attrs.id, type: node.attrs.type })
      }
      if (node.content) node.content.forEach(traverse)
    }

    if (json.content) json.content.forEach(traverse)
    return mentions
  }

  const editor = useEditor({
    extensions,
    autofocus: autoFocus,
    editable,
    content: htmlContent.value,
    editorProps: {
      attributes: { class: 'outline-none' },
      getSuggestions,
      enableMentions,
      getConversationSuggestions,
      conversationReferencesEnabled,
      quickRepliesEnabled,
      getQuickReplies,
      getQuickReplyContent,
      onQuickReplyPicked,
      handlePaste,
      handleDrop,
      handleKeyDown: (view, event) => {
        if (event.ctrlKey && event.key.toLowerCase() === 'b') {
          event.stopPropagation()
          return false
        }
        if (event.ctrlKey && event.key === 'Enter') {
          onSend()
          return true
        }
        if (
          onToggleMessageType &&
          (event.ctrlKey || event.metaKey) &&
          !event.shiftKey &&
          !event.altKey &&
          event.key.toLowerCase() === 'p'
        ) {
          event.preventDefault()
          onToggleMessageType()
          return true
        }
      }
    },
    onUpdate: ({ editor }) => {
      isInternalUpdate.value = true
      htmlContent.value = editor.getHTML()
      textContent.value = editor.getText()
      isInternalUpdate.value = false
      onUpdate()
    },
    onBlur
  })

  watch(
    htmlContent,
    (newContent) => {
      if (!isInternalUpdate.value && editor.value && newContent !== editor.value.getHTML()) {
        editor.value.commands.setContent(newContent || '', false)
        textContent.value = editor.value.getText()
      }
    },
    { immediate: true }
  )

  watch(insertContent, (val) => {
    if (val) editor.value?.commands.insertContent(val)
  })

  onUnmounted(() => {
    editor.value?.destroy()
  })

  // Tiptap's own focus command only acts on the next frame. If the agent clicked a recipient field
  // meanwhile, the rest of the address was typed into the message, so the field is checked in the
  // same moment the focus is taken.
  const focus = (position) => {
    if (position === 'end' && editor.value) {
      const { state, view } = editor.value
      view.dispatch(state.tr.setSelection(Selection.atEnd(state.doc)))
    }
    const focusedBefore = document.activeElement
    const takeFocus = () => {
      if (!editor.value || editor.value.isDestroyed) return
      const focused = document.activeElement
      if (focused !== focusedBefore && focused?.matches('input, textarea')) return
      editor.value.view.focus()
    }
    // A phone only opens its keyboard while it handles the tap.
    if (window.matchMedia?.('(pointer: coarse)').matches) takeFocus()
    requestAnimationFrame(takeFocus)
  }

  return { editor, insertImages, extractMentions, focus }
}

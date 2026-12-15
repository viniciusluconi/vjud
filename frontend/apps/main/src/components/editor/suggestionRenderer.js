import { VueRenderer } from '@tiptap/vue-3'

// Escapes that only closed a suggestion list. ProseMirror marks every Escape as handled,
// so handlers around the editor ask here before acting on one.
const listEscapes = new WeakSet()
export const closedSuggestionList = (event) => listEscapes.has(event)

// place(popup, props) positions the list; by default it opens under the caret.
export function createSuggestionRenderer(ListComponent, { place = (popup, props) => placeAtCaret(popup, props.clientRect) } = {}) {
  let component
  let popup
  let dismissed = false

  return {
    onStart: (props) => {
      dismissed = false
      component = new VueRenderer(ListComponent, {
        props: { ...props, query: props.query },
        editor: props.editor
      })
      if (!props.clientRect) return

      popup = document.createElement('div')
      popup.style.position = 'fixed'
      popup.style.zIndex = '9999'
      if (component.element) popup.appendChild(component.element)
      document.body.appendChild(popup)
      place(popup, props)
    },

    onUpdate: (props) => {
      component.updateProps({ ...props, query: props.query })
      if (!props.clientRect || !popup) return
      place(popup, props)
    },

    onKeyDown: (props) => {
      if (dismissed) return false
      if (props.event.key === 'Escape') {
        dismissed = true
        listEscapes.add(props.event)
        if (popup) popup.style.display = 'none'
        return true
      }
      return component?.ref?.onKeyDown(props) ?? false
    },

    onExit: () => {
      popup?.remove()
      component.destroy()
    }
  }
}

export function placeAtCaret(popup, clientRect) {
  const rect = clientRect()
  if (!rect) return

  popup.style.left = `${rect.left}px`
  popup.style.top = `${rect.bottom + 4}px`

  requestAnimationFrame(() => {
    const popupRect = popup.getBoundingClientRect()
    if (popupRect.right > window.innerWidth) {
      popup.style.left = `${window.innerWidth - popupRect.width - 8}px`
    }
    if (popupRect.bottom > window.innerHeight) {
      popup.style.top = `${rect.top - popupRect.height - 4}px`
    }
  })
}

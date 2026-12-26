import { computed, nextTick, ref, watch } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import api from '@main/api'
import { useJunoStore } from '@main/stores/juno'
import { commandOf, findTrigger, fold, matchCommands, mentionName, withCommand, withMention } from './composerMenu'

const SEARCH_MS = 150

/**
 * The list open over the box of a composer, if any: what it has, what is chosen in it and what picking does. `draft` is
 * the text of the box and `mentions` the conversations picked for it, both refs.
 */
export function useComposerMenu ({ inputEl, draft, mentions }) {
  const store = useJunoStore()
  const caret = ref(0)
  const focused = ref(false)
  const selected = ref(0)
  const found = ref([])
  // The search the list of conversations answers, or null before the first one.
  const answered = ref(null)
  // Closed with Escape, it does not come back for the same "/" or "@".
  const dismissed = ref('')

  const placeOf = (at) => (at ? `${at.kind}${at.from}` : '')
  const typed = computed(() => (focused.value ? findTrigger(draft.value, caret.value, mentions.value) : null))
  const trigger = computed(() => (placeOf(typed.value) === dismissed.value ? null : typed.value))
  const kind = computed(() => trigger.value?.kind || '')
  const query = computed(() => trigger.value?.query || '')
  const items = computed(() => {
    if (kind.value === 'command') return matchCommands(store.commands, query.value)
    return kind.value === 'mention' ? found.value : []
  })
  // An "@" that leads nowhere may just be part of the text, as in an e-mail address.
  const nothing = computed(() => kind.value === 'mention' && answered.value === query.value.trim() && !found.value.length && !/\s/.test(query.value))
  const open = computed(() => items.value.length > 0 || nothing.value)
  // What to write after the command that was picked.
  const hint = computed(() => {
    const written = !open.value && focused.value && commandOf(store.commands, draft.value)
    return written && written.alone && written.command.hint ? written.command : null
  })

  const follow = () => {
    caret.value = inputEl.value?.selectionStart ?? 0
  }
  const search = useDebounceFn(async () => {
    if (kind.value !== 'mention') return
    const term = query.value.trim()
    try {
      const { data } = await api.getJunoConversations(term)
      if (term !== query.value.trim()) return
      found.value = data.data || []
      answered.value = term
    } catch {
      // The text goes on without the list.
      found.value = []
    }
  }, SEARCH_MS)

  watch(typed, (now, before) => {
    if (placeOf(now) !== placeOf(before)) dismissed.value = ''
  })
  watch([kind, query], ([now], [before]) => {
    selected.value = 0
    if (now !== before) {
      found.value = []
      answered.value = null
    }
    if (now === 'command') store.loadCommands()
    if (now === 'mention') search()
  })
  watch(found, () => (selected.value = 0))

  const write = async ({ text, caret: at }) => {
    draft.value = text
    await nextTick()
    inputEl.value?.focus()
    inputEl.value?.setSelectionRange(at, at)
    follow()
  }
  const pick = (item) => {
    if (kind.value === 'command') return write(withCommand(draft.value, trigger.value, item))
    const name = mentionName(item, mentions.value)
    const next = withMention(draft.value, trigger.value, name)
    if (!mentions.value.some((mention) => mention.name === name)) {
      mentions.value = [...mentions.value, { name, uuid: item.uuid, number: item.number }]
    }
    return write(next)
  }

  const onKeydown = (event) => {
    if (!open.value || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    const item = items.value[selected.value]
    const count = items.value.length
    if (event.key === 'Escape') dismissed.value = placeOf(trigger.value)
    else if (!item) return
    else if (event.key === 'ArrowDown') selected.value = (selected.value + 1) % count
    else if (event.key === 'ArrowUp') selected.value = (selected.value + count - 1) % count
    else if (event.key === 'Tab') pick(item)
    else if (event.key === 'Enter') {
      // Written whole and asking for nothing else, the command is ready to go.
      if (kind.value === 'command' && !item.needs && fold(query.value) === fold(item.name)) return
      pick(item)
    } else return
    event.preventDefault()
    event.stopPropagation()
  }

  return { kind, items, selected, open, nothing, hint, focused, follow, pick, onKeydown, write }
}

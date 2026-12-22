import { reactive } from 'vue'

// What the agent is typing about a case: kept while the page updates itself or another case is open,
// and gone once it is sent.
const drafts = reactive({})

const empty = () => ({
  adendo: '',
  recoletar: false,
  salvar_regra: false,
  // null until the agent changes the saved text.
  orientacao: null,
  regra: null
})

export function caseDraft(id) {
  drafts[id] ??= empty()
  return drafts[id]
}

export const clearAdjustment = (id) =>
  Object.assign(caseDraft(id), { adendo: '', recoletar: false, salvar_regra: false })

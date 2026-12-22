import { reactive } from 'vue'

// The calculation being filled in, kept while the agent looks at a case and comes back.
export const calculation = reactive({ form: null, result: null, files: [] })

/** foldText drops accents and case, for searching. */
export const foldText = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()

/** Whether a text has what was typed in a search, accents and case aside. */
export const hasText = (text, typed) => foldText(text).includes(foldText(typed).trim())

import web from '@web/textos'

import app from './app.pt-BR.json'
import { compileText, formatText, type TextParams } from './format'

// The app speaks Brazilian Portuguese. A text the web already has comes from i18n/pt-BR.json; what only the
// app says is in app.pt-BR.json, and a test keeps the two from having the same key.
const texts: Record<string, string> = { ...web, ...app }
const compiled = new Map<string, ReturnType<typeof compileText>>()

export type TextKey = keyof typeof web | keyof typeof app

/**
 * t gives a text by its key: `t(key)`, `t(key, params)`, `t(key, count)` or `t(key, params, count)`, as in
 * the web.
 */
export function t(key: TextKey, params?: TextParams | number, count?: number): string {
  let choices = compiled.get(key)
  if (!choices) {
    const message = texts[key]
    if (message === undefined) return key
    choices = compileText(message)
    compiled.set(key, choices)
  }
  return typeof params === 'number'
    ? formatText(choices, {}, params)
    : formatText(choices, params, count)
}

/** hasText tells whether a key that came from the server, or from a shared rule, has a text. */
export const hasText = (key: string): key is TextKey => key in texts

/** tAny is `t` for a key known only at run time; it falls back to what is given. */
export const tAny = (
  key: string,
  params?: TextParams | number,
  count?: number,
  fallback = key
): string => (hasText(key) ? t(key, params, count) : fallback)

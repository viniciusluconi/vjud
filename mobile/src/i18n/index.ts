import web from '@web/textos'

import { compileText, formatText, type TextParams } from './format'
import arquivos from './textos/arquivos.json'
import base from './textos/base.json'
import busca from './textos/busca.json'
import calculo from './textos/calculo.json'
import compositor from './textos/compositor.json'
import conta from './textos/conta.json'
import contatos from './textos/contatos.json'
import conversa from './textos/conversa.json'
import conversas from './textos/conversas.json'
import nova from './textos/nova.json'
import processos from './textos/processos.json'
import tribunal from './textos/tribunal.json'
import viajud from './textos/viajud.json'

// The app speaks Brazilian Portuguese. A text the web already has comes from i18n/pt-BR.json; what only the
// app says is in `textos/`, by area, and a test keeps a key from having two texts.
const app = {
  ...arquivos,
  ...base,
  ...busca,
  ...calculo,
  ...compositor,
  ...conta,
  ...contatos,
  ...conversa,
  ...conversas,
  ...nova,
  ...processos,
  ...tribunal,
  ...viajud
}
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

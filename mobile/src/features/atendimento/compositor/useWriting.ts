import { useEffect, useState, type RefObject } from 'react'

import { queryClient } from '@/api/queries'
import type { MacroCompact } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { confirm } from '@/ui/menus'
import { toast } from '@/ui/toast'
import { contentFromHtml, type Content, type Place, type StagedMacro } from './content'
import { insert, type Edit, type Selection } from './editing'
import { chooseFiles, stageFiles, type FileSource } from './files'
import { macroTextQuery } from './macros'
import { chooseMacro } from './MacroSheet'
import type { FieldHandle } from './MessageField'
import type { Token } from './text'
import { useAI } from './useAI'

export type Writing = ReturnType<typeof useWriting>

/**
 * useWriting is what can be done to a message while it is written, the same in a conversation and in a new e-mail.
 * `content` is what the place has now, and `field` is where it is being written.
 */
export function useWriting(place: Place, content: Content, field: RefObject<FieldHandle | null>) {
  const [selection, setSelection] = useState<Selection>({ start: 0, end: 0 })
  // The field only takes a cursor for a text it already has.
  const [cursor, setCursor] = useState<Selection>()
  useEffect(() => {
    if (cursor) field.current?.select(cursor)
  }, [field, cursor])
  const [choosing, setChoosing] = useState(false)
  const ai = useAI(place)

  const change = (text: string, more?: Partial<Content>) =>
    place.change((now) => ({
      ...now,
      text,
      ...(text ? {} : { tokens: [], source: undefined }),
      ...more
    }))

  /** Puts a changed text in the field, with the cursor where the change left it. */
  const apply = ({ text, selection: next }: Edit, more?: Partial<Content>) => {
    change(text, more)
    setSelection(next)
    setCursor(next)
  }

  /**
   * Uses a macro: its message takes the place of a range of the text, or of all of it, and its actions wait
   * for the message.
   */
  const pickMacro = async (macro: MacroCompact, range?: Selection) => {
    try {
      const html = macro.has_message_content
        ? await queryClient.fetchQuery(macroTextQuery(macro.id))
        : ''
      if (html && !range && isTyped(place.read()) && !(await confirmReplacing())) return
      // The person may have gone on writing while the message came.
      const now = place.read()
      const staged = stagedMacro(now.macro, macro, range !== undefined)
      const written = contentFromHtml(html, place.rich)
      const others = range ? now.text.slice(0, range.start) + now.text.slice(range.end) : ''
      if (!html) place.change((before) => ({ ...before, macro: staged }))
      else if (range && others.trim()) {
        apply(insert(now.text, range, written.text), {
          tokens: [...now.tokens, ...written.tokens],
          macro: staged
        })
      } else {
        const end = written.text.length
        apply({ text: written.text, selection: { start: end, end } }, { ...written, macro: staged })
      }
    } catch (error) {
      toast.error(error)
    }
  }

  return {
    ...ai,
    place,
    content,
    selection,
    onSelect: setSelection,
    change,
    apply,
    insert: (piece: string, token?: Token, range: Selection = selection) =>
      apply(insert(content.text, range, piece), token && { tokens: [...content.tokens, token] }),

    pickMacro,
    /** Lets the person choose a macro, and uses it. */
    askMacro: async () => {
      const macro = await chooseMacro(place.macros)
      if (macro) await pickMacro(macro)
    },
    removeAction: (type: string) => {
      const { id = 0, actions = [] } = content.macro ?? {}
      const left = actions.filter((action) => action.type !== type)
      place.change((now) => ({ ...now, macro: { id, actions: left } }))
    },

    /** Opens the camera, the photos or the files. It gives the first file that can go. */
    choose: async (source: FileSource) => {
      const whatsApp = !place.rich
      setChoosing(true)
      try {
        return await stageFiles(place, await chooseFiles(source, whatsApp), whatsApp)
      } catch (error) {
        toast.error(error)
        return undefined
      } finally {
        setChoosing(false)
      }
    },
    choosing
  }
}

/** A quick reply without actions does not take the place of a macro already in use. */
const stagedMacro = (
  current: StagedMacro | undefined,
  { id, actions }: MacroCompact,
  quick: boolean
): StagedMacro => (quick && current?.id && !actions.length ? current : { id, actions })

/** isTyped tells whether the person wrote something, and not only brought it from a macro or from the AI. */
const isTyped = ({ text, source }: Content) => text.trim() !== '' && source?.text !== text

const confirmReplacing = () =>
  confirm({
    title: t('app.macro.replaceTitle'),
    description: t('app.macro.replaceDescription'),
    action: t('app.macro.replace')
  })

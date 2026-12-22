import { useEffect, useRef, useState } from 'react'
import { ScrollView, type TextInputProps } from 'react-native'

import { queryClient } from '@/api/queries'
import { t } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { showMenu } from '@/ui/menus'
import { toast } from '@/ui/toast'
import { promptLabel, promptsQuery, rewrite } from '../compositor/ai'
import { toggleList, toggleMark, type Edit, type Selection } from '../compositor/editing'
import { fromHtml, toHtml } from '../compositor/text'
import { editEmail, type EmailDraft } from './draft'

const NOTHING: Selection = { start: 0, end: 0 }

/**
 * useFormatting is what the web's floating bar does to the text of an e-mail. It gives the field what it needs, and
 * the buttons while something is selected.
 */
export function useFormatting({ text, tokens }: Pick<EmailDraft, 'text' | 'tokens'>) {
  const [selection, setSelection] = useState(NOTHING)
  /** Where an edit leaves the selection. The field takes it once, and is free again. */
  const [placed, setPlaced] = useState<Selection>()
  const [rewriting, setRewriting] = useState(false)
  const work = useRef<AbortController>(undefined)
  // A draft thrown away meanwhile must not come back to life.
  useEffect(() => () => work.current?.abort(), [])

  const apply = (edit: Edit) => {
    editEmail({ text: edit.text })
    setSelection(edit.selection)
    setPlaced(edit.selection)
  }

  const askAI = async (prompt: string) => {
    const { signal } = (work.current = new AbortController())
    setRewriting(true)
    try {
      const html = await rewrite(prompt, toHtml(text, tokens, { rich: true }), signal)
      if (signal.aborted) return
      const written = fromHtml(html, { rich: true })
      editEmail({ ...written, source: { html, text: written.text } })
    } catch (error) {
      toast.error(error)
    } finally {
      setRewriting(false)
    }
  }

  const field: Pick<TextInputProps, 'selection' | 'onSelectionChange' | 'onBlur'> = {
    selection: placed,
    onSelectionChange: ({ nativeEvent }) => {
      setSelection(nativeEvent.selection)
      setPlaced(undefined)
    },
    onBlur: () => setSelection(NOTHING)
  }
  return {
    field,
    rewriting,
    tools:
      rewriting || selection.start !== selection.end ? (
        <FormatTools
          rewriting={rewriting}
          onEdit={(change) => apply(change(text, selection))}
          onAskAI={(prompt) => void askAI(prompt)}
        />
      ) : null
  }
}

type Change = (text: string, selection: Selection) => Edit

const CHANGES: { icon: IconName; label: string; change: Change }[] = [
  {
    icon: 'format-bold-rounded',
    label: t('globals.terms.bold'),
    change: (text, range) => toggleMark(text, range, '*')
  },
  {
    icon: 'format-italic-rounded',
    label: t('globals.terms.italic'),
    change: (text, range) => toggleMark(text, range, '_')
  },
  {
    icon: 'format-strikethrough-rounded',
    label: t('editor.tooltip.strikethrough'),
    change: (text, range) => toggleMark(text, range, '~')
  },
  {
    icon: 'format-list-bulleted-rounded',
    label: t('editor.tooltip.bulletList'),
    change: (text, range) => toggleList(text, range, false)
  },
  {
    icon: 'format-list-numbered-rounded',
    label: t('editor.tooltip.orderedList'),
    change: (text, range) => toggleList(text, range, true)
  }
]

function FormatTools({
  rewriting,
  onEdit,
  onAskAI
}: {
  rewriting: boolean
  onEdit: (change: Change) => void
  onAskAI: (prompt: string) => void
}) {
  const styles = useStyles()
  const choosePrompt = async () => {
    try {
      const prompts = await queryClient.fetchQuery(promptsQuery)
      await showMenu({
        title: t('app.composer.rewrite'),
        items: prompts.map((prompt) => ({
          label: promptLabel(prompt),
          onPress: () => onAskAI(prompt.key)
        }))
      })
    } catch (error) {
      toast.error(error)
    }
  }
  return (
    <ScrollView
      horizontal
      keyboardShouldPersistTaps="always"
      showsHorizontalScrollIndicator={false}
      alwaysBounceHorizontal={false}
      contentContainerStyle={styles.tools}
    >
      {CHANGES.map(({ icon, label, change }) => (
        <IconButton
          key={icon}
          icon={icon}
          label={label}
          disabled={rewriting}
          onPress={() => onEdit(change)}
        />
      ))}
      <IconButton
        icon="smart-toy-outline-rounded"
        label={t('app.composer.rewrite')}
        loading={rewriting}
        onPress={() => void choosePrompt()}
      />
    </ScrollView>
  )
}

const useStyles = createStyles(() => ({ tools: { gap: space(1), paddingRight: space(2) } }))

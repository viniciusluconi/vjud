import { ScrollView } from 'react-native'

import { queryClient } from '@/api/queries'
import { t } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { showMenu } from '@/ui/menus'
import { toast } from '@/ui/toast'
import { promptLabel, promptsQuery } from './ai'
import { toggleList, toggleMark, type Mark } from './editing'
import type { Writing } from './useWriting'

const MARKS: { mark: Mark; icon: IconName; label: string }[] = [
  { mark: '*', icon: 'format-bold-rounded', label: t('globals.terms.bold') },
  { mark: '_', icon: 'format-italic-rounded', label: t('globals.terms.italic') },
  { mark: '~', icon: 'format-strikethrough-rounded', label: t('editor.tooltip.strikethrough') }
]

const LISTS: { ordered: boolean; icon: IconName; label: string }[] = [
  { ordered: false, icon: 'format-list-bulleted-rounded', label: t('editor.tooltip.bulletList') },
  { ordered: true, icon: 'format-list-numbered-rounded', label: t('editor.tooltip.orderedList') }
]

/** FormatBar formats what is selected. WhatsApp only has the three marks; the rest also has lists. */
export function FormatBar({ writing }: { writing: Writing }) {
  const styles = useStyles()
  const { content, selection, place, generating, apply, rewrite } = writing
  const { text } = content

  const askAI = async () => {
    try {
      const prompts = await queryClient.fetchQuery(promptsQuery)
      await showMenu({
        title: t('app.composer.rewrite'),
        items: prompts.map((prompt) => ({
          label: promptLabel(prompt),
          onPress: () => void rewrite(prompt.key)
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
      style={styles.bar}
      contentContainerStyle={styles.buttons}
    >
      {MARKS.map(({ mark, icon, label }) => (
        <IconButton
          key={mark}
          icon={icon}
          label={label}
          disabled={generating}
          onPress={() => apply(toggleMark(text, selection, mark))}
        />
      ))}
      {place.rich
        ? LISTS.map(({ ordered, icon, label }) => (
            <IconButton
              key={icon}
              icon={icon}
              label={label}
              disabled={generating}
              onPress={() => apply(toggleList(text, selection, ordered))}
            />
          ))
        : null}
      <IconButton
        icon="smart-toy-outline-rounded"
        label={t('app.composer.rewrite')}
        disabled={!text.trim()}
        loading={generating}
        onPress={() => void askAI()}
      />
    </ScrollView>
  )
}

const useStyles = createStyles(() => ({
  bar: { flexGrow: 0 },
  buttons: { gap: space(1) }
}))

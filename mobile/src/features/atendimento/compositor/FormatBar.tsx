import { ScrollView } from 'react-native'

import { queryClient } from '@/api/queries'
import { t } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { showMenu } from '@/ui/menus'
import { toast } from '@/ui/toast'
import { promptLabel, promptsQuery } from './ai'
import { toggleList, toggleMark, type Edit, type Mark } from './editing'
import type { Composer } from './useComposer'

const MARKS: { mark: Mark; icon: IconName; label: string }[] = [
  { mark: '*', icon: 'format-bold-rounded', label: t('globals.terms.bold') },
  { mark: '_', icon: 'format-italic-rounded', label: t('globals.terms.italic') },
  { mark: '~', icon: 'format-strikethrough-rounded', label: t('editor.tooltip.strikethrough') }
]

/** FormatBar formats what is selected. WhatsApp only has the three marks; the rest also has lists. */
export function FormatBar({ composer }: { composer: Composer }) {
  const styles = useStyles()
  const { content, selection, slot, generating } = composer
  const { text } = content

  const change = (edit: (text: string, selection: Composer['selection']) => Edit) =>
    composer.apply(edit(text, selection))

  const askAI = async () => {
    try {
      const prompts = await queryClient.fetchQuery(promptsQuery)
      await showMenu({
        title: t('app.composer.rewrite'),
        items: prompts.map((prompt) => ({
          label: promptLabel(prompt),
          onPress: () => void composer.rewrite(prompt.key)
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
          onPress={() => change((before, range) => toggleMark(before, range, mark))}
        />
      ))}
      {slot.rich ? (
        <>
          <IconButton
            icon="format-list-bulleted-rounded"
            label={t('editor.tooltip.bulletList')}
            onPress={() => change((before, range) => toggleList(before, range, false))}
          />
          <IconButton
            icon="format-list-numbered-rounded"
            label={t('editor.tooltip.orderedList')}
            onPress={() => change((before, range) => toggleList(before, range, true))}
          />
        </>
      ) : null}
      <IconButton
        icon="smart-toy-outline-rounded"
        label={t('app.composer.rewrite')}
        disabled={!text.trim() || generating}
        onPress={() => void askAI()}
      />
    </ScrollView>
  )
}

const useStyles = createStyles(() => ({
  bar: { flexGrow: 0 },
  buttons: { gap: space(1) }
}))

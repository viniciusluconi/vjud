import { useState } from 'react'
import { Pressable, View } from 'react-native'

import { api } from '@/api/client'
import { tellFailure } from '@/api/failure'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, greyFill, space } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import { Row } from '@/ui/rows'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { chooseTags, setTags } from '../actions'
import { AI_TIMEOUT } from '../compositor/ai'
import { conversationKeys } from '../queries'
import { TagIcon } from '../TagIcon'
import { useTagLooks } from '../tagLook'

interface Props {
  uuid: string
  tags: string[]
  canChange: boolean
}

/** Tags are the conversation's tags under their row, with what the AI suggests after them. */
export function Tags({ uuid, tags, canChange }: Props) {
  const styles = useStyles()
  const looks = useTagLooks()
  const [suggested, setSuggested] = useState<string[]>([])
  const [thinking, setThinking] = useState(false)

  const save = async (after: string[]) => {
    try {
      await setTags(uuid, after, { before: tags })
    } catch (error) {
      tellFailure(error, conversationKeys.detail(uuid))
    }
  }
  const choose = async () => {
    try {
      const chosen = await chooseTags(tags)
      if (chosen) await save(chosen)
    } catch (error) {
      toast.error(error)
    }
  }
  const suggest = async () => {
    setThinking(true)
    try {
      const found = await api.post<string[] | null>(
        '/api/v1/ai/suggest-tags',
        { conversation_uuid: uuid },
        { timeout: AI_TIMEOUT }
      )
      const fresh = (found ?? []).filter((tag) => !tags.includes(tag))
      setSuggested(fresh)
      if (!fresh.length) toast.info(t('conversation.sidebar.noTagSuggestions'))
    } catch (error) {
      toast.error(error)
    } finally {
      setThinking(false)
    }
  }

  return (
    <View>
      <Row
        icon="sell-outline-rounded"
        title={t('globals.terms.tag', 2)}
        trailing={
          canChange ? (
            <View style={styles.buttons}>
              <IconButton
                icon="auto-awesome-outline-rounded"
                color="primaryText"
                label={t('conversation.sidebar.suggestTags')}
                loading={thinking}
                onPress={() => void suggest()}
              />
              <IconButton
                icon="add-rounded"
                color="primaryText"
                label={t('placeholders.selectTags')}
                onPress={() => void choose()}
              />
            </View>
          ) : undefined
        }
      />
      {tags.length || suggested.length ? (
        <View style={styles.tags}>
          {tags.map((tag) => (
            <View key={tag} style={[styles.tag, canChange && styles.withButton]}>
              <TagIcon look={looks?.get(tag)} size={16} />
              <Text style={styles.name}>{tag}</Text>
              {canChange ? (
                <Pressable
                  onPress={() => void save(tags.filter((other) => other !== tag))}
                  hitSlop={5}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('globals.terms.remove')}: ${tag}`}
                  style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
                >
                  <Icon name="close-rounded" size={14} color="mutedForeground" />
                </Pressable>
              ) : null}
            </View>
          ))}
          {suggested.map((tag) => (
            <Button
              key={tag}
              size="sm"
              variant="secondary"
              icon="add-rounded"
              label={tag}
              onPress={() => {
                setSuggested(suggested.filter((other) => other !== tag))
                if (!tags.includes(tag)) void save([...tags, tag])
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  )
}

const HEIGHT = 34

const useStyles = createStyles((colors) => ({
  // The last one ends where the marks of the rows over it do.
  buttons: { flexDirection: 'row', gap: space(1), marginRight: -space(3) },
  // In line with the names of the rows, after their icons.
  tags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space(2),
    paddingLeft: 52,
    paddingRight: space(4),
    paddingBottom: space(4)
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    maxWidth: '100%',
    minHeight: HEIGHT,
    paddingHorizontal: space(3.5),
    borderRadius: HEIGHT / 2,
    backgroundColor: greyFill(colors)
  },
  withButton: { paddingRight: 0 },
  name: { flexShrink: 1, paddingVertical: space(1) },
  remove: { width: HEIGHT, height: HEIGHT, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.5 }
}))

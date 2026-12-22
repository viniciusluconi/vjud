import { useState } from 'react'
import { Pressable, View } from 'react-native'

import { api } from '@/api/client'
import type { Conversation } from '@/api/types/atendimento'
import { tellFailure } from '@/features/contatos/failure'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { useCan } from '@/session/store'
import { createStyles, radius, space } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { chooseTags, setTags } from '../actions'
import { conversationKeys } from '../queries'

const AI_TIMEOUT = 120_000

/** Tags are the conversation's tags in a box, with what the AI suggests under it. */
export function Tags({ conversation: { uuid, tags } }: { conversation: Conversation }) {
  const styles = useStyles()
  const canChange = useCan('conversations:update_tags')
  const [suggested, setSuggested] = useState<string[]>([])
  const [thinking, setThinking] = useState(false)
  const current = tags ?? []
  if (!canChange && !current.length) return null

  const save = async (after: string[]) => {
    try {
      await setTags(uuid, after, { before: current })
    } catch (error) {
      tellFailure(error, conversationKeys.detail(uuid))
    }
  }
  const choose = async () => {
    try {
      const chosen = await chooseTags(current)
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
      const fresh = (found ?? []).filter((tag) => !current.includes(tag))
      setSuggested(fresh)
      if (!fresh.length) toast.info(t('conversation.sidebar.noTagSuggestions'))
    } catch (error) {
      toast.error(error)
    } finally {
      setThinking(false)
    }
  }

  return (
    <View style={styles.line}>
      <Icon name="sell-outline-rounded" size={20} color="mutedForeground" style={styles.icon} />
      <View style={styles.content}>
        <View style={styles.box}>
          <View style={styles.tags}>
            {current.map((tag) => (
              <View key={tag} style={styles.tag}>
                <Text style={styles.shrink}>{tag}</Text>
                {canChange ? (
                  <Pressable
                    onPress={() => void save(current.filter((other) => other !== tag))}
                    hitSlop={{ top: 10, bottom: 10, left: 6, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel={`${t('globals.terms.remove')}: ${tag}`}
                  >
                    <Icon name="close-rounded" size={16} color="mutedForeground" />
                  </Pressable>
                ) : null}
              </View>
            ))}
            {canChange ? (
              current.length ? (
                <IconButton
                  size="icon-xs"
                  icon="add-rounded"
                  color="mutedForeground"
                  label={t('placeholders.selectTags')}
                  onPress={() => void choose()}
                />
              ) : (
                <Pressable
                  onPress={() => void choose()}
                  hitSlop={8}
                  accessibilityRole="button"
                  style={styles.placeholder}
                >
                  <Text color="mutedForeground">{t('placeholders.selectTags')}</Text>
                </Pressable>
              )
            ) : null}
          </View>
          {canChange ? (
            <IconButton
              size="icon-xs"
              icon="auto-awesome-outline-rounded"
              color="mutedForeground"
              label={t('conversation.sidebar.suggestTags')}
              loading={thinking}
              onPress={() => void suggest()}
            />
          ) : null}
        </View>
        {suggested.length ? (
          <View style={styles.tags}>
            {suggested.map((tag) => (
              <Button
                key={tag}
                size="sm"
                variant="secondary"
                icon="add-rounded"
                label={tag}
                onPress={() => {
                  setSuggested(suggested.filter((other) => other !== tag))
                  if (!current.includes(tag)) void save([...current, tag])
                }}
              />
            ))}
          </View>
        ) : null}
      </View>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  line: {
    flexDirection: 'row',
    gap: space(4),
    marginHorizontal: space(2),
    paddingHorizontal: space(4),
    paddingVertical: space(2)
  },
  icon: { marginTop: space(2.5) },
  content: { flex: 1, minWidth: 0, gap: space(2) },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1),
    minHeight: 40,
    paddingVertical: space(1),
    paddingHorizontal: space(2),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.input
  },
  tags: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(1.5) },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    minHeight: 28,
    maxWidth: '100%',
    paddingHorizontal: space(2.5),
    borderRadius: 999,
    backgroundColor: colors.secondary
  },
  shrink: { flexShrink: 1 },
  placeholder: { flex: 1, paddingHorizontal: space(1.5) }
}))

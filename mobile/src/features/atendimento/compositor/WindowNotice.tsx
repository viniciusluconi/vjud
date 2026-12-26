import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native'
import { useKeyboardState } from 'react-native-keyboard-controller'

import type { Conversation } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, space } from '@/theme'
import { shadows } from '@/theme/effects'
import { Text } from '@/ui/Text'
import { linkedBlock, linkedQuery, windowLeft, windowNotice } from './whatsapp'

const TICK = 60_000

function useNow() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK)
    return () => clearInterval(timer)
  }, [])
  return now
}

/**
 * WindowNotice tells how WhatsApp's 24 hours are: about to end, ended, or ended with a linked phone that still
 * sends, or that no longer does. Nothing while there is time.
 */
export function WindowNotice({
  conversation,
  onTemplate
}: {
  conversation: Conversation
  onTemplate: () => void
}) {
  const left = windowLeft(conversation, useNow())
  const { data: linked, isPending } = useQuery({
    ...linkedQuery(conversation.inbox_id),
    enabled: !left
  })

  if (left) {
    const time = windowNotice(left)
    return time ? <BarNotice title={t('conversation.whatsapp.windowClosing', { time })} /> : null
  }
  if (isPending) return null

  const blocked = linkedBlock(linked)
  if (blocked.length) {
    return (
      <BarNotice
        wrong="gpp-maybe-outline-rounded"
        title={t('conversation.whatsapp.linkedBlocked.title')}
        lines={blocked}
        onTemplate={onTemplate}
      />
    )
  }
  if (linked?.ready) {
    return (
      <BarNotice
        title={t('conversation.whatsapp.windowClosed.linkedDevice')}
        onTemplate={onTemplate}
      />
    )
  }
  return (
    <BarNotice
      wrong="warning-outline-rounded"
      title={t('conversation.whatsapp.windowClosed.title')}
      onTemplate={onTemplate}
    />
  )
}

/** BarNotice is WhatsApp's own, over the field: a small box in the middle, with what can be done at its end. */
export function BarNotice({
  wrong,
  title,
  lines,
  onTemplate
}: {
  /** What is written may not go: the sign that says so. */
  wrong?: IconName
  title: string
  lines?: string[]
  onTemplate?: () => void
}) {
  const styles = useStyles()
  const { height } = useWindowDimensions()
  // Read once, they give their place to what is being written.
  const isWriting = useKeyboardState(({ isVisible }) => isVisible)
  return (
    <View style={styles.notice} accessibilityRole={wrong ? 'alert' : undefined}>
      <View style={styles.title}>
        {wrong ? <Icon name={wrong} size={16} color="destructive" /> : null}
        <Text size="xs" weight={wrong ? 'semibold' : 'normal'} align="center" style={styles.shrink}>
          {title}
        </Text>
      </View>
      {lines && !isWriting ? (
        <ScrollView
          alwaysBounceVertical={false}
          style={[styles.lines, { maxHeight: height / 4 }]}
          contentContainerStyle={styles.between}
        >
          {lines.map((line) => (
            <Text key={line} size="xs" align="center" color="mutedForeground">
              {line}
            </Text>
          ))}
        </ScrollView>
      ) : null}
      {onTemplate ? (
        <Pressable
          onPress={onTemplate}
          hitSlop={{ top: 6, bottom: 12, left: 40, right: 40 }}
          accessibilityRole="button"
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Text size="xs" weight="semibold" color="primaryText">
            {t('globals.messages.sendTemplate')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  notice: {
    alignSelf: 'center',
    alignItems: 'center',
    gap: 2,
    maxWidth: 320,
    paddingHorizontal: space(3.5),
    paddingVertical: space(2.5),
    borderRadius: 16,
    borderCurve: 'continuous',
    backgroundColor: colors.chatBubbleIn,
    boxShadow: shadows.small
  },
  title: { flexDirection: 'row', gap: space(1.5) },
  lines: { flexGrow: 0 },
  between: { gap: 2 },
  shrink: { flexShrink: 1 },
  action: { minHeight: 26, justifyContent: 'center' },
  pressed: { opacity: 0.5 }
}))

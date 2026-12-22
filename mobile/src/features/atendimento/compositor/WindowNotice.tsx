import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { View } from 'react-native'

import type { Conversation } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, radius, space, withAlpha } from '@/theme'
import { Button } from '@/ui/Button'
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
  const styles = useStyles()
  const left = windowLeft(conversation, useNow())
  const { data: linked, isPending } = useQuery({
    ...linkedQuery(conversation.inbox_id),
    enabled: !left
  })

  if (left) {
    const time = windowNotice(left)
    if (!time) return null
    return (
      <View style={[styles.box, styles.closing]} accessibilityLiveRegion="polite">
        <Icon name="lightbulb-outline-rounded" size={16} color="mutedForeground" />
        <Text style={styles.text}>{t('conversation.whatsapp.windowClosing', { time })}</Text>
      </View>
    )
  }
  if (isPending) return null

  const blocked = linkedBlock(linked)
  if (blocked.length) {
    return (
      <Closed icon="gpp-maybe-outline-rounded" long onTemplate={onTemplate}>
        <Text weight="medium">{t('conversation.whatsapp.linkedBlocked.title')}</Text>
        {blocked.map((line) => (
          <Text key={line} color="mutedForeground">
            {line}
          </Text>
        ))}
      </Closed>
    )
  }
  if (linked?.ready) {
    return (
      <Closed icon="mobile-outline-rounded" quiet onTemplate={onTemplate}>
        <Text>{t('conversation.whatsapp.windowClosed.linkedDevice')}</Text>
      </Closed>
    )
  }
  return (
    <Closed icon="warning-outline-rounded" onTemplate={onTemplate}>
      <Text weight="medium">{t('conversation.whatsapp.windowClosed.title')}</Text>
    </Closed>
  )
}

function Closed({
  icon,
  quiet,
  long,
  onTemplate,
  children
}: {
  icon: IconName
  /** Nothing is wrong: the message still goes. */
  quiet?: boolean
  /** The text takes the whole width, with the button under it. */
  long?: boolean
  onTemplate: () => void
  children: ReactNode
}) {
  const styles = useStyles()
  const button = (
    <Button
      size="sm"
      variant="outline"
      label={t('globals.messages.sendTemplate')}
      onPress={onTemplate}
      style={long ? styles.under : styles.beside}
    />
  )
  return (
    <View
      style={[styles.box, !quiet && styles.wrong]}
      accessibilityRole={quiet ? undefined : 'alert'}
      accessibilityLiveRegion="polite"
    >
      <View style={styles.icon}>
        <Icon name={icon} size={16} color={quiet ? 'mutedForeground' : 'destructive'} />
      </View>
      <View style={styles.text}>
        {children}
        {long ? button : null}
      </View>
      {long ? null : button}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  box: {
    flexDirection: 'row',
    gap: space(2),
    margin: space(2),
    padding: space(3),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    borderCurve: 'continuous'
  },
  closing: { alignItems: 'center', paddingVertical: space(2) },
  wrong: { borderColor: withAlpha(colors.destructive, 0.4) },
  icon: { marginTop: 2 },
  text: { flex: 1, gap: 2 },
  beside: { alignSelf: 'center', marginLeft: space(1) },
  under: { alignSelf: 'flex-start', marginTop: space(2) }
}))

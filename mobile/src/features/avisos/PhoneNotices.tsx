import { router } from 'expo-router'
import { useState } from 'react'
import { Linking, Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { routes } from '@/navigation/routes'
import { MARGIN, createStyles, greyFill, space } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import { BLOCK_RADIUS, NoteBox } from '@/ui/Card'
import { Group, SwitchRow } from '@/ui/rows'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import {
  allowPush,
  answerInvitation,
  closeMissingPush,
  silencePush,
  useMissingPush,
  usePushInvitation,
  usePushStatus
} from './push'

function useChange() {
  const [busy, setBusy] = useState(false)
  const change = async (action: () => Promise<void>) => {
    setBusy(true)
    try {
      await action()
    } catch (error) {
      toast.error(error)
    }
    setBusy(false)
  }
  return { busy, change }
}

/** PhoneNotices turns on the notices of this iPhone, or says why they are not available. */
export function PhoneNotices() {
  const status = usePushStatus()
  const { busy, change } = useChange()
  const title = t('app.push.title')
  const isBlocked = status === 'blocked'
  if (isBlocked || status === 'unavailable') {
    return (
      <NoteBox tone={isBlocked ? 'warning' : 'info'}>
        <Text weight="semibold">{title}</Text>
        <Text>{t(isBlocked ? 'app.push.blocked' : 'app.push.unavailable')}</Text>
        {isBlocked ? (
          <Button
            variant="outline"
            label={t('app.action.openSettings')}
            onPress={() => void Linking.openSettings()}
          />
        ) : null}
      </NoteBox>
    )
  }
  const isOn = status === 'on'
  return (
    <Group
      footer={[t('app.push.description'), isOn && t('app.push.twice')].filter(Boolean).join('\n\n')}
    >
      <SwitchRow
        title={title}
        checked={isOn !== busy}
        disabled={busy}
        onChange={(on) => void change(on ? allowPush : silencePush)}
      />
    </Group>
  )
}

/** PushInvitation explains the notices to who was never asked, before the iPhone's own question. */
export function PushInvitation() {
  const styles = useStyles()
  const invited = usePushInvitation()
  const { busy, change } = useChange()
  if (!invited) return null
  return (
    <View style={styles.invitation}>
      <View style={styles.text}>
        <Text size="base" weight="semibold" accessibilityRole="header">
          {t('app.push.inviteTitle')}
        </Text>
        <Text color="mutedForeground">{t('app.push.description')}</Text>
      </View>
      <View style={styles.buttons}>
        <Button
          label={t('globals.messages.enable')}
          loading={busy}
          onPress={() => void change(allowPush)}
        />
        <Button
          variant="ghost"
          label={t('app.push.later')}
          disabled={busy}
          onPress={() => {
            answerInvitation()
            closeMissingPush()
          }}
        />
      </View>
    </View>
  )
}

/** MissingPush is WhatsApp's own notice over the conversations, while nothing arrives with the app closed. */
export function MissingPush() {
  const styles = useStyles()
  const missing = useMissingPush()
  const isBlocked = usePushStatus() === 'blocked'
  const { busy, change } = useChange()
  if (!missing) return null
  return (
    <View style={styles.missing}>
      <View style={styles.bell}>
        <Icon name="notifications-off-outline-rounded" size={28} color="primary" />
      </View>
      <View style={styles.told}>
        <Text size="base" weight="semibold" accessibilityRole="header" style={styles.title}>
          {t('notification.banner.title')}
        </Text>
        <Text>{t(isBlocked ? 'app.push.blocked' : 'app.push.off')}</Text>
        <View style={styles.links}>
          {isBlocked ? (
            <Link
              label={t('app.action.openSettings')}
              onPress={() => void Linking.openSettings()}
            />
          ) : (
            <>
              <Link
                label={t('notification.banner.turnOn')}
                disabled={busy}
                onPress={() => void change(allowPush)}
              />
              <Link
                label={t('notification.banner.settings')}
                onPress={() => router.navigate(routes.notificationSettings())}
              />
            </>
          )}
        </View>
      </View>
      <View style={styles.close}>
        <IconButton
          icon="close-rounded"
          label={t('globals.messages.close')}
          onPress={closeMissingPush}
        />
      </View>
    </View>
  )
}

const Link = ({
  label,
  disabled,
  onPress
}: {
  label: string
  disabled?: boolean
  onPress: () => void
}) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    hitSlop={{ top: 12, bottom: 12, left: 6, right: 6 }}
    accessibilityRole="button"
    accessibilityState={{ disabled: Boolean(disabled) }}
    style={({ pressed }) => (pressed || disabled) && { opacity: 0.6 }}
  >
    <Text weight="semibold" color="link">
      {label}
    </Text>
  </Pressable>
)

const useStyles = createStyles((colors) => ({
  invitation: {
    gap: space(4),
    marginHorizontal: space(4),
    marginTop: space(1),
    marginBottom: space(3),
    padding: space(4),
    borderRadius: BLOCK_RADIUS,
    borderCurve: 'continuous',
    backgroundColor: greyFill(colors)
  },
  text: { gap: space(1) },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  missing: {
    flexDirection: 'row',
    gap: space(3),
    marginHorizontal: MARGIN,
    marginTop: space(4),
    paddingLeft: space(4),
    paddingVertical: space(3),
    borderRadius: BLOCK_RADIUS,
    borderCurve: 'continuous',
    backgroundColor: colors.chatBubbleOut
  },
  bell: { justifyContent: 'center' },
  told: { flex: 1, minWidth: 0, gap: space(0.5), paddingRight: space(4) },
  // It ends before the button that closes.
  title: { paddingRight: space(7) },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: space(4), paddingTop: space(1) },
  close: { position: 'absolute', top: 0, right: 0 }
}))

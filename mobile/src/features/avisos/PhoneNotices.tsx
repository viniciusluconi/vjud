import { useState } from 'react'
import { Linking, View } from 'react-native'

import { t } from '@/i18n'
import { createStyles, greyFill, space } from '@/theme'
import { Button } from '@/ui/Button'
import { BLOCK_RADIUS, NoteBox } from '@/ui/Card'
import { Group, SwitchRow } from '@/ui/rows'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { allowPush, answerInvitation, silencePush, usePushInvitation, usePushStatus } from './push'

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
          onPress={answerInvitation}
        />
      </View>
    </View>
  )
}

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
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }
}))

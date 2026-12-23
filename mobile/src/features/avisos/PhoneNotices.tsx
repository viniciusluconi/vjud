import { useState } from 'react'
import { Linking, View } from 'react-native'

import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { Switch } from '@/ui/controls'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import {
  allowPush,
  answerInvitation,
  silencePush,
  usePushInvitation,
  usePushStatus,
  type PushStatus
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

const EXPLANATION = {
  unavailable: 'app.push.unavailable',
  blocked: 'app.push.blocked',
  off: 'app.push.description',
  on: 'app.push.description'
} as const satisfies Record<PushStatus, string>

/** PhoneNotices turns on the notices of this iPhone, or says why they are not available. */
export function PhoneNotices() {
  const styles = useStyles()
  const status = usePushStatus()
  const { busy, change } = useChange()
  const title = t('app.push.title')
  return (
    <Card>
      <View style={styles.line}>
        <View style={styles.text}>
          <Text size="base">{title}</Text>
          <Text color="mutedForeground">{t(EXPLANATION[status])}</Text>
          {status === 'on' ? (
            <Text size="xs" color="mutedForeground">
              {t('app.push.twice')}
            </Text>
          ) : null}
        </View>
        {status === 'on' || status === 'off' ? (
          <Switch
            label={title}
            checked={(status === 'on') !== busy}
            disabled={busy}
            onChange={(on) => void change(on ? allowPush : silencePush)}
          />
        ) : null}
      </View>
      {status === 'blocked' ? (
        <Button
          size="sm"
          variant="outline"
          label={t('app.action.openSettings')}
          onPress={() => void Linking.openSettings()}
          style={styles.button}
        />
      ) : null}
    </Card>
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
      <Card>
        <View style={styles.text}>
          <Text weight="semibold">{t('app.push.inviteTitle')}</Text>
          <Text color="mutedForeground">{t('app.push.description')}</Text>
        </View>
        <View style={styles.buttons}>
          <Button
            size="sm"
            label={t('globals.messages.enable')}
            loading={busy}
            onPress={() => void change(allowPush)}
          />
          <Button
            size="sm"
            variant="ghost"
            label={t('app.push.later')}
            disabled={busy}
            onPress={answerInvitation}
          />
        </View>
      </Card>
    </View>
  )
}

const useStyles = createStyles(() => ({
  line: { flexDirection: 'row', alignItems: 'center', gap: space(4) },
  text: { flex: 1, gap: space(1) },
  button: { alignSelf: 'flex-start', marginTop: space(3) },
  invitation: { padding: space(4) },
  buttons: { flexDirection: 'row', gap: space(2), marginTop: space(3) }
}))

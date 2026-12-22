import { useState } from 'react'
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated'

import { t } from '@/i18n'
import { createStyles, radius, space } from '@/theme'
import { shadows } from '@/theme/effects'
import { Button, IconButton } from '@/ui/Button'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { assignAgent } from '../actions'

/** AssignNotice offers to take a conversation that has nobody, after the person answers in it. */
export function AssignNotice({
  conversation,
  me,
  onClose
}: {
  conversation: string
  me: number
  onClose: () => void
}) {
  const styles = useStyles()
  const [busy, setBusy] = useState(false)
  const assign = async () => {
    setBusy(true)
    try {
      await assignAgent(conversation, me)
      onClose()
    } catch (error) {
      toast.error(error)
      setBusy(false)
    }
  }
  return (
    <Animated.View
      entering={FadeInDown.duration(200)}
      exiting={FadeOutDown.duration(150)}
      style={styles.notice}
    >
      <Text style={styles.text}>{t('conversation.assignSelfPrompt')}</Text>
      <Button
        size="sm"
        label={t('conversation.assignSelfAction')}
        loading={busy}
        onPress={() => void assign()}
      />
      <IconButton
        size="icon-xs"
        icon="close-rounded"
        color="mutedForeground"
        label={t('globals.messages.close')}
        onPress={onClose}
      />
    </Animated.View>
  )
}

const useStyles = createStyles((colors) => ({
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    marginHorizontal: space(2),
    marginTop: space(2),
    paddingLeft: space(3),
    paddingRight: space(1),
    paddingVertical: space(2),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    boxShadow: shadows.large
  },
  text: { flex: 1 }
}))

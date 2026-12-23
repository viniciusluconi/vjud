import { useState } from 'react'
import { View } from 'react-native'
import Animated, { ZoomIn, ZoomOut } from 'react-native-reanimated'

import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import { Glass, OnGlass } from '@/ui/Glass'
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
      entering={ZoomIn.duration(200)}
      exiting={ZoomOut.duration(150)}
      style={styles.place}
    >
      <Glass style={styles.notice}>
        <OnGlass value>
          <Text style={styles.text}>{t('conversation.assignSelfPrompt')}</Text>
          <View style={styles.actions}>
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
          </View>
        </OnGlass>
      </Glass>
    </Animated.View>
  )
}

const useStyles = createStyles(() => ({
  place: { paddingHorizontal: space(4), paddingBottom: space(2) },
  // With large letters the buttons go under the text.
  notice: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space(2.5),
    minHeight: 52,
    paddingLeft: space(4.5),
    paddingRight: space(3),
    paddingVertical: space(2),
    borderRadius: 26
  },
  text: { flexGrow: 1, flexShrink: 1, flexBasis: '40%' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space(2.5) }
}))

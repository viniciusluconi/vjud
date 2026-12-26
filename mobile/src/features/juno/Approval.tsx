import { useState } from 'react'
import { ScrollView, useWindowDimensions, View } from 'react-native'

import type { JunoApproval } from '@/api/types/juno'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { BubbleTheme, createStyles, space } from '@/theme'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { bubble } from '../atendimento/conversa/Bubble'
import { BubbleButton } from '../atendimento/conversa/BubbleButton'
import { WhatsAppText } from '../atendimento/conversa/WhatsAppText'
import { decide } from './chat'

/** Approval is what Juno only does once the person says yes, as it will go out. One answer is for all of it. */
export function Approval({ approval: { id, reason, items } }: { approval: JunoApproval }) {
  const styles = useStyles()
  const { height } = useWindowDimensions()
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null)
  const deletes = reason === 'delete'

  const answer = async (approved: boolean) => {
    setBusy(approved ? 'yes' : 'no')
    try {
      await decide(id, approved)
      haptics.success()
    } catch (error) {
      setBusy(null)
      toast.error(error)
    }
  }

  return (
    <View>
      <View style={styles.title}>
        <Icon
          name={deletes ? 'delete-outline-rounded' : 'shield-question-outline-rounded'}
          size={20}
          color="mutedForeground"
        />
        <Text size="base" weight="semibold" accessibilityRole="header" style={styles.shrink}>
          {t(`juno.approval.${reason}`)}
        </Text>
      </View>
      {/* What goes to many people does not take the buttons out of the screen. */}
      <ScrollView
        nestedScrollEnabled
        alwaysBounceVertical={false}
        style={{ maxHeight: height / 2 }}
        contentContainerStyle={styles.items}
      >
        {items.map(({ title, text, fields }, index) => (
          <View key={index} style={styles.item}>
            <Text weight="medium">{title}</Text>
            {fields?.map(({ label, value }, position) => (
              <Text key={position}>
                <Text color="mutedForeground">{label}:</Text> {value}
              </Text>
            ))}
            {text ? (
              <View style={styles.message}>
                <BubbleTheme side="out">
                  <WhatsAppText text={text} size="sm" />
                </BubbleTheme>
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>
      <View style={styles.choices}>
        <BubbleButton
          strong
          destructive={deletes}
          label={t(deletes ? 'juno.approval.confirmDelete' : 'juno.approval.confirm')}
          loading={busy === 'yes'}
          disabled={busy !== null}
          onPress={() => void answer(true)}
        />
        <BubbleButton
          last
          label={t('juno.approval.decline')}
          loading={busy === 'no'}
          disabled={busy !== null}
          onPress={() => void answer(false)}
        />
      </View>
    </View>
  )
}

const { paddingHorizontal, paddingVertical, cardRadius } = bubble

const useStyles = createStyles((colors) => ({
  title: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  shrink: { flexShrink: 1 },
  items: { gap: space(3), paddingVertical: space(2) },
  item: { gap: 2 },
  // As the bubble it will be.
  message: {
    alignSelf: 'flex-start',
    marginTop: space(1),
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: cardRadius,
    borderCurve: 'continuous',
    backgroundColor: colors.chatBubbleOut
  },
  // From side to side, down to the end of the bubble.
  choices: { marginHorizontal: -paddingHorizontal, marginBottom: -paddingVertical }
}))

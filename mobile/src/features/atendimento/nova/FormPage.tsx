import type { ReactNode, Ref } from 'react'
import { View } from 'react-native'
import {
  KeyboardAwareScrollView,
  KeyboardStickyView,
  type KeyboardAwareScrollViewRef
} from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { NoteBox } from '@/ui/Card'
import { Text } from '@/ui/Text'

interface Props {
  ref?: Ref<KeyboardAwareScrollViewRef>
  children: ReactNode
  /** Buttons at the start of the bar. */
  tools?: ReactNode
  /** The button that sends, when there is something to send. */
  final?: { label: string; disabled?: boolean; onPress: () => void }
  sending: boolean
  /** Looks for what was sent without an answer; without it, nothing is in doubt. */
  onCheck?: () => void
}

const BAR_HEIGHT = 60

/** FormPage scrolls a form over a bar that stays by the keyboard. */
export function FormPage({ ref, children, tools, final, sending, onCheck }: Props) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const bottom = Math.max(insets.bottom, space(2))
  return (
    <View style={styles.page}>
      <KeyboardAwareScrollView
        ref={ref}
        style={styles.page}
        contentContainerStyle={styles.content}
        bottomOffset={BAR_HEIGHT + space(4)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {onCheck ? (
          <NoteBox tone="warning" style={styles.note}>
            <Text>{t('app.newConversation.doubt')}</Text>
            <Button
              size="sm"
              variant="outline"
              label={t('app.newConversation.check')}
              disabled={sending}
              onPress={onCheck}
            />
          </NoteBox>
        ) : null}
        {children}
      </KeyboardAwareScrollView>
      <KeyboardStickyView offset={{ closed: 0, opened: bottom - space(2) }}>
        <View style={[styles.bar, { paddingBottom: bottom }]}>
          <View style={styles.tools}>{tools}</View>
          {final ? (
            <Button
              label={final.label}
              disabled={final.disabled}
              loading={sending}
              onPress={final.onPress}
            />
          ) : null}
        </View>
      </KeyboardStickyView>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  page: { flex: 1 },
  content: { flexGrow: 1, paddingBottom: space(4) },
  note: { margin: space(4) },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: BAR_HEIGHT,
    paddingTop: space(2),
    paddingHorizontal: space(4),
    backgroundColor: colors.background
  },
  tools: { flex: 1, flexDirection: 'row', gap: space(1) }
}))

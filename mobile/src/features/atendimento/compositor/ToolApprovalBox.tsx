import { ScrollView } from 'react-native'

import type { ToolApproval } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { createStyles, radius, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import type { OverlayProps } from '@/ui/overlay'
import { Text } from '@/ui/Text'

// Where the tool's name goes in the sentence, to write it in another weight.
const NAME = '\u0000'

function readable(text: string) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

/** ToolRequest says what the AI wants to do outside the conversation, with exactly what it would send. */
export function ToolRequest({ approval }: { approval: ToolApproval }) {
  const styles = useStyles()
  const [before, after] = t('ai.toolApprovalDescription', { tool: NAME }).split(NAME)
  return (
    <>
      <Text size="xs" color="mutedForeground">
        {before}
        <Text size="xs" weight="medium">
          {approval.tool_display_name}
        </Text>
        {after}
      </Text>
      <Text size="xs" weight="medium">
        {t('globals.terms.arguments')}
      </Text>
      <ScrollView style={styles.arguments} nestedScrollEnabled scrollsToTop={false}>
        <Text size="xs" style={styles.code}>
          {readable(approval.arguments)}
        </Text>
      </ScrollView>
    </>
  )
}

/** ToolApprovalBox asks whether the AI may do something outside the conversation, showing exactly what. */
export function ToolApprovalBox({
  approval,
  visible,
  close,
  onClosed
}: OverlayProps<boolean> & { approval: ToolApproval }) {
  return (
    <Dialog
      visible={visible}
      onRequestClose={() => close(false)}
      onClosed={onClosed}
      title={t('ai.toolApprovalTitle')}
      footer={
        <>
          <Button block label={t('globals.messages.approveAndRun')} onPress={() => close(true)} />
          <Button
            block
            variant="outline"
            label={t('globals.messages.reject')}
            onPress={() => close(false)}
          />
        </>
      }
    >
      <ToolRequest approval={approval} />
    </Dialog>
  )
}

const useStyles = createStyles((colors) => ({
  arguments: {
    maxHeight: 240,
    padding: space(3),
    borderRadius: radius.md,
    backgroundColor: colors.muted
  },
  code: { fontFamily: 'Menlo' }
}))

import { useEffect, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, greyFill, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import type { StagedMedia } from '../compositor/content'
import { takePdf } from '../compositor/files'
import { documentDetails } from '../conversa/attachments'
import { DocumentIcon } from '../conversa/DocumentCard'

/** TemplateDocument is the PDF over the text of a template. Each message carries its own. */
export function TemplateDocument({
  document,
  onChange
}: {
  document: StagedMedia | null
  onChange: (document: StagedMedia | null) => void
}) {
  const styles = useStyles()
  /** The name of the one that is going up. */
  const [sending, setSending] = useState<string>()
  const upload = useRef<AbortController>(undefined)
  useEffect(() => () => upload.current?.abort(), [])

  const attach = async () => {
    const controller = new AbortController()
    upload.current = controller
    const media = await takePdf(setSending, controller.signal)
    if (controller.signal.aborted) return
    setSending(undefined)
    if (media) onChange(media)
  }

  if (document) {
    const { filename: name, size } = document
    return (
      <Card flush>
        <View style={[styles.row, styles.attached]}>
          <DocumentIcon name={name} />
          <View style={styles.text}>
            <Text numberOfLines={2}>{name}</Text>
            <Text size="12" color="mutedForeground">
              {documentDetails({ name, size })}
            </Text>
          </View>
          <IconButton
            icon="close-rounded"
            label={`${t('globals.messages.removeAttachment')}: ${name}`}
            color="mutedForeground"
            onPress={() => onChange(null)}
          />
        </View>
      </Card>
    )
  }
  const label = `${t('globals.messages.attachFile')} (PDF)`
  return (
    <Card flush>
      <Pressable
        onPress={() => void attach()}
        disabled={sending !== undefined}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ busy: sending !== undefined, disabled: sending !== undefined }}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        {sending === undefined ? (
          <Icon name="attach-file-rounded" size={22} color="primary" />
        ) : (
          <Spinner size={22} />
        )}
        <Text size="base" color="primaryText" numberOfLines={1} style={styles.text}>
          {sending ?? label}
        </Text>
      </Pressable>
    </Card>
  )
}

const useStyles = createStyles((colors) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 48,
    paddingHorizontal: space(4),
    paddingVertical: space(2)
  },
  attached: { paddingRight: space(1) },
  pressed: { backgroundColor: greyFill(colors) },
  text: { flex: 1, minWidth: 0 }
}))

import { View } from 'react-native'

import type { WhatsAppTemplate } from '@/api/types/atendimento'
import { Icon, type IconName } from '@/icons/Icon'
import { hasDocumentHeader } from '@/shared/atendimento'
import { createStyles, space, withAlpha } from '@/theme'
import { Text } from '@/ui/Text'
import { templatePreview, type TemplateFill } from '../compositor/whatsapp'
import { Bubble, bubble } from '../conversa/Bubble'
import { DocumentIcon } from '../conversa/DocumentCard'
import { Wallpaper } from '../conversa/Wallpaper'
import { WhatsAppText } from '../conversa/WhatsAppText'

const BUTTONS: Record<string, IconName | undefined> = {
  QUICK_REPLY: 'reply-rounded',
  URL: 'open-in-new-outline-rounded',
  PHONE_NUMBER: 'call-outline-rounded'
}

/** TemplatePreview is the message as the contact will see it, with what was already filled in. */
export function TemplatePreview({
  template,
  fill: { values, document }
}: {
  template: WhatsAppTemplate
  fill: TemplateFill
}) {
  const styles = useStyles()
  const { header_content: header, body_content: body, footer_content: footer, buttons } = template
  return (
    <View style={styles.chat}>
      <Wallpaper />
      <Bubble tail tone="out" style={buttons?.length > 0 && styles.wide}>
        {hasDocumentHeader(template) ? (
          <View style={styles.document}>
            <DocumentIcon name={document?.filename ?? '.pdf'} />
            {document ? (
              <Text numberOfLines={2} style={styles.shrink}>
                {document.filename}
              </Text>
            ) : null}
          </View>
        ) : header ? (
          <Text size="base" weight="semibold" style={styles.header}>
            {templatePreview(header, values, 'header')}
          </Text>
        ) : null}
        <WhatsAppText text={templatePreview(body, values)} />
        {footer ? (
          <Text size="xs" color="mutedForeground" style={styles.footer}>
            {footer}
          </Text>
        ) : null}
        {buttons?.length ? (
          <View style={styles.buttons}>
            {buttons.map(({ type, text, url }, index) => {
              const icon = BUTTONS[type.toUpperCase()]
              return (
                <View key={index} style={styles.button}>
                  {icon ? <Icon name={icon} size={18} color="link" /> : null}
                  <Text size="base" color="link" numberOfLines={1} style={styles.shrink}>
                    {text || url}
                  </Text>
                </View>
              )
            })}
          </View>
        ) : null}
      </Bubble>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  chat: {
    alignItems: 'flex-end',
    paddingLeft: space(12),
    paddingRight: space(4),
    paddingVertical: space(4)
  },
  // One with buttons is as wide as it can be.
  wide: { alignSelf: 'stretch' },
  header: { marginBottom: space(1) },
  // As the card of a document in a conversation.
  document: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2.5),
    marginBottom: space(1.5),
    padding: space(2.5),
    borderRadius: bubble.cardRadius,
    backgroundColor: colors.chatQuote
  },
  footer: { marginTop: space(1) },
  // From side to side, down to the end of the bubble.
  buttons: {
    marginTop: space(2),
    marginHorizontal: -bubble.paddingHorizontal,
    marginBottom: -bubble.paddingVertical
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(2),
    minHeight: 44,
    paddingHorizontal: space(3),
    borderTopWidth: 0.5,
    borderTopColor: withAlpha(colors.foreground, 0.15)
  },
  shrink: { flexShrink: 1 }
}))

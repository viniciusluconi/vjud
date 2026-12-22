import type { UseQueryResult } from '@tanstack/react-query'
import { useState } from 'react'
import { Pressable, View } from 'react-native'

import type { WhatsAppTemplate } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { createStyles, radius, space } from '@/theme'
import { Badge } from '@/ui/Badge'
import { Button } from '@/ui/Button'
import { Field, Input, SearchField } from '@/ui/Input'
import { ErrorNote } from '@/ui/states'
import { Text } from '@/ui/Text'
import { templateFields, templatePreview } from '../compositor/whatsapp'

interface Props {
  query: UseQueryResult<WhatsAppTemplate[]>
  template: WhatsAppTemplate | undefined
  values: Record<string, string>
  onChoose: (template: WhatsAppTemplate | null) => void
  onValue: (key: string, value: string) => void
}

/** TemplateSection chooses the template that begins a WhatsApp conversation, and fills in its blanks. */
export function TemplateSection({ query, template, values, onChoose, onValue }: Props) {
  const styles = useStyles()
  const { data: templates, isError, error, refetch } = query
  return (
    <View style={styles.section}>
      <Text color="mutedForeground">{t('globals.terms.template')}</Text>
      {template ? (
        <Chosen template={template} values={values} onChoose={onChoose} onValue={onValue} />
      ) : templates?.length ? (
        <TemplateList templates={templates} onChoose={onChoose} />
      ) : isError ? (
        <ErrorNote error={error} onRetry={() => void refetch()} />
      ) : (
        <Text color="mutedForeground">
          {t(templates ? 'app.newConversation.noTemplates' : 'globals.terms.loading')}
        </Text>
      )}
    </View>
  )
}

function TemplateList({
  templates,
  onChoose
}: Pick<Props, 'onChoose'> & { templates: WhatsAppTemplate[] }) {
  const styles = useStyles()
  const [text, setText] = useState('')
  const term = text.trim().toLowerCase()
  const shown = templates.filter(({ name, body_content: body }) =>
    `${name}\n${body}`.toLowerCase().includes(term)
  )
  return (
    <>
      <SearchField value={text} onChangeText={setText} placeholder={t('globals.terms.search')} />
      {shown.map((template) => (
        <Pressable
          key={template.id}
          onPress={() => onChoose(template)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        >
          <View style={styles.title}>
            <Text style={styles.name}>{template.name}</Text>
            <Badge variant="outline" label={template.language} />
          </View>
          <Text size="xs" color="mutedForeground" numberOfLines={2}>
            {template.body_content}
          </Text>
        </Pressable>
      ))}
      {shown.length ? null : (
        <Text color="mutedForeground" align="center" style={styles.none}>
          {t('globals.messages.noResultsFound')}
        </Text>
      )}
    </>
  )
}

function Chosen({
  template,
  values,
  onChoose,
  onValue
}: Omit<Props, 'query' | 'template'> & { template: WhatsAppTemplate }) {
  const styles = useStyles()
  return (
    <>
      <View style={styles.card}>
        <View style={styles.title}>
          <Text style={styles.name}>{template.name}</Text>
          <Button
            size="sm"
            variant="ghost"
            label={t('globals.messages.back')}
            onPress={() => onChoose(null)}
          />
        </View>
        <Text color="mutedForeground">{templatePreview(template.body_content, values)}</Text>
      </View>
      {templateFields(template).map(({ key, label, part, placeholder }) => (
        <Field key={key} label={part ? `${label} ${part}` : label}>
          <Input
            value={values[key] ?? ''}
            placeholder={placeholder}
            onChangeText={(value) => onValue(key, value)}
          />
        </Field>
      ))}
    </>
  )
}

const useStyles = createStyles((colors) => ({
  section: { gap: space(3), paddingHorizontal: space(4), paddingTop: space(3) },
  card: {
    gap: space(1),
    padding: space(3),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card
  },
  pressed: { backgroundColor: colors.accent },
  title: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space(2)
  },
  name: { fontFamily: 'Menlo', flexShrink: 1 },
  none: { paddingVertical: space(6) }
}))

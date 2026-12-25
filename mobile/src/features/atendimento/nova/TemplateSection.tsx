import type { UseQueryResult } from '@tanstack/react-query'
import { Fragment, useState } from 'react'
import { Pressable, View } from 'react-native'

import type { WhatsAppTemplate } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { hasDocumentHeader } from '@/shared/atendimento'
import { createStyles, greyFill, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Card, Separator } from '@/ui/Card'
import { SearchField } from '@/ui/Input'
import { SectionLabel } from '@/ui/rows'
import { ErrorNote } from '@/ui/states'
import { Text } from '@/ui/Text'
import { templateFields, type TemplateFill } from '../compositor/whatsapp'
import { FormRow, RowInput } from './rows'
import { TemplateDocument } from './TemplateDocument'
import { TemplatePreview } from './TemplatePreview'

interface Props {
  query: UseQueryResult<WhatsAppTemplate[]>
  template: WhatsAppTemplate | undefined
  fill: TemplateFill
  onChoose: (template: WhatsAppTemplate | null) => void
  onFill: (change: Partial<TemplateFill>) => void
}

/** TemplateSection chooses the template that begins a WhatsApp conversation, and fills in its blanks. */
export function TemplateSection({ query, template, fill, onChoose, onFill }: Props) {
  const styles = useStyles()
  const { data: templates, isError, error, refetch } = query
  return (
    <View style={styles.section}>
      <SectionLabel>{t('globals.terms.template')}</SectionLabel>
      <View style={styles.content}>
        {template ? (
          <Chosen template={template} fill={fill} onChoose={onChoose} onFill={onFill} />
        ) : templates?.length ? (
          <TemplateList templates={templates} onChoose={onChoose} />
        ) : isError ? (
          <ErrorNote error={error} onRetry={() => void refetch()} />
        ) : (
          <Text color="mutedForeground" style={styles.quiet}>
            {t(templates ? 'app.newConversation.noTemplates' : 'globals.terms.loading')}
          </Text>
        )}
      </View>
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
      {shown.length ? (
        <Card flush>
          {shown.map((template, index) => (
            <Fragment key={template.id}>
              {index ? <Separator inset={space(4)} /> : null}
              <Pressable
                onPress={() => onChoose(template)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.template, pressed && styles.pressed]}
              >
                <View style={styles.line}>
                  <Text size="base" numberOfLines={1} style={styles.shrink}>
                    {template.name}
                  </Text>
                  <Text size="xs" color="mutedForeground">
                    {template.language}
                  </Text>
                </View>
                <Text color="mutedForeground" numberOfLines={2}>
                  {template.body_content}
                </Text>
              </Pressable>
            </Fragment>
          ))}
        </Card>
      ) : (
        <Text color="mutedForeground" align="center" style={styles.none}>
          {t('globals.messages.noResultsFound')}
        </Text>
      )}
    </>
  )
}

function Chosen({
  template,
  fill,
  onChoose,
  onFill
}: Omit<Props, 'query' | 'template'> & { template: WhatsAppTemplate }) {
  const styles = useStyles()
  const { values, document } = fill
  const fields = templateFields(template)
  return (
    <>
      <Card flush>
        <View style={[styles.line, styles.chosen]}>
          <Text size="base" numberOfLines={1} style={styles.shrink}>
            {template.name}
          </Text>
          <Button
            size="sm"
            variant="ghost"
            label={t('globals.messages.back')}
            onPress={() => onChoose(null)}
          />
        </View>
        <TemplatePreview template={template} fill={fill} />
      </Card>
      {hasDocumentHeader(template) ? (
        <TemplateDocument
          // One still going up is not for the template chosen after it.
          key={template.id}
          document={document}
          onChange={(chosen) => onFill({ document: chosen })}
        />
      ) : null}
      {fields.length ? (
        <Card flush>
          {fields.map(({ key, label, part, placeholder }, index) => {
            const name = part ? `${label} ${part}` : label
            return (
              <FormRow key={key} label={name} last={index === fields.length - 1}>
                <RowInput
                  label={name}
                  value={values[key] ?? ''}
                  placeholder={placeholder}
                  onChangeText={(value) => onFill({ values: { ...values, [key]: value } })}
                />
              </FormRow>
            )
          })}
        </Card>
      ) : null}
    </>
  )
}

const useStyles = createStyles((colors) => ({
  section: { paddingHorizontal: space(4) },
  content: { gap: space(3) },
  quiet: { paddingHorizontal: space(4) },
  none: { paddingVertical: space(6) },
  template: { gap: space(0.5), paddingHorizontal: space(4), paddingVertical: space(3) },
  pressed: { backgroundColor: greyFill(colors) },
  line: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space(3)
  },
  shrink: { flexShrink: 1 },
  chosen: {
    alignItems: 'center',
    minHeight: 48,
    paddingLeft: space(4),
    paddingRight: space(0.5)
  }
}))

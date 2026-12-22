import { useState } from 'react'
import { Pressable, View } from 'react-native'

import type { CustomAttribute } from '@/api/types/atendimento'
import { tellFailure } from '@/features/contatos/failure'
import { t } from '@/i18n'
import { openLink } from '@/navigation/links'
import { createStyles, space, withAlpha } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Checkbox } from '@/ui/controls'
import { pickOne } from '@/ui/menus'
import { present } from '@/ui/overlay'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { conversationKeys } from '../queries'
import {
  linkOf,
  saveAttribute,
  showValue,
  type AttributeValue,
  type AttributeValues
} from './attributes'
import { AttributeSheet } from './AttributeSheet'

/** askValue asks for another value. Undefined when the person gives up; null takes the value off. */
async function askValue(
  attribute: CustomAttribute,
  value: unknown
): Promise<AttributeValue | undefined> {
  const { data_type: type, name, description, values } = attribute
  const current = showValue(attribute, value)
  if (type === 'list') {
    const options = values.map((option) => ({ value: option as string | null, label: option }))
    return pickOne({
      title: name,
      description,
      options: current ? [{ value: null, label: t('globals.terms.none') }, ...options] : options,
      selected: current
    })
  }
  return present<AttributeValue>((overlay) => (
    <AttributeSheet {...overlay} attribute={attribute} current={value} />
  ))
}

interface Props {
  /** The conversation where they are being seen. */
  uuid: string
  attributes: CustomAttribute[]
  values: AttributeValues | null
}

/** Attributes are the fields the office added, each with its value or the way to give it one. */
export function Attributes({ uuid, attributes, values }: Props) {
  return attributes.map((attribute) => (
    <AttributeRow
      key={attribute.id}
      uuid={uuid}
      attribute={attribute}
      value={values?.[attribute.key]}
    />
  ))
}

function AttributeRow({
  uuid,
  attribute,
  value
}: {
  uuid: string
  attribute: CustomAttribute
  value: unknown
}) {
  const styles = useStyles()
  const [busy, setBusy] = useState(false)
  const { name, data_type: type } = attribute
  const shown = showValue(attribute, value)
  const link = linkOf(attribute, value)

  const save = async (after: AttributeValue | undefined) => {
    if (after === undefined || after === value) return
    setBusy(true)
    try {
      await saveAttribute(uuid, attribute, after)
      toast.success(t('globals.messages.savedSuccessfully'))
    } catch (error) {
      tellFailure(error, conversationKeys.detail(uuid))
    } finally {
      setBusy(false)
    }
  }
  const edit = async () => save(await askValue(attribute, value))

  return (
    <View style={styles.row}>
      <Text color="mutedForeground" style={styles.label}>
        {name}
      </Text>
      <View style={styles.value}>
        {type === 'checkbox' ? (
          <Checkbox
            label={name}
            checked={value === true}
            disabled={busy}
            onChange={(checked) => void save(checked)}
          />
        ) : (
          <Pressable
            onPress={() => void (link ? openLink(link) : edit())}
            disabled={busy}
            hitSlop={{ top: 12, bottom: 12, left: 24 }}
            accessibilityRole={link ? 'link' : 'button'}
            accessibilityLabel={
              link ? `${name}: ${shown}` : `${t('globals.messages.edit')}: ${name}`
            }
            accessibilityValue={link ? undefined : { text: shown || t('globals.messages.set') }}
            style={({ pressed }) => [styles.shrink, (pressed || busy) && styles.pressed]}
          >
            <Text
              align="right"
              numberOfLines={2}
              color={link ? 'link' : 'foreground'}
              style={!link && styles.editable}
            >
              {shown || t('globals.messages.set')}
            </Text>
          </Pressable>
        )}
        {link ? (
          <IconButton
            size="icon-xs"
            icon="edit-outline-rounded"
            color="mutedForeground"
            label={`${t('globals.messages.edit')}: ${name}`}
            disabled={busy}
            onPress={() => void edit()}
          />
        ) : null}
      </View>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  row: { flexDirection: 'row', gap: space(4), minHeight: 28, alignItems: 'center' },
  label: { flex: 2 },
  value: {
    flex: 3,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space(1)
  },
  shrink: { flexShrink: 1 },
  pressed: { opacity: 0.5 },
  // The web's dotted line under what can be changed.
  editable: {
    textDecorationLine: 'underline',
    textDecorationStyle: 'dotted',
    textDecorationColor: withAlpha(colors.mutedForeground, 0.4)
  }
}))

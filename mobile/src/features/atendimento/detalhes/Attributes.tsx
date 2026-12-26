import { useState } from 'react'

import type { CustomAttribute } from '@/api/types/atendimento'
import { tellFailure } from '@/api/failure'
import { DataRow } from '@/features/contatos/DataRow'
import { t } from '@/i18n'
import { openLink } from '@/navigation/links'
import { IconButton } from '@/ui/Button'
import { pickOne } from '@/ui/menus'
import { present } from '@/ui/overlay'
import { SwitchRow } from '@/ui/rows'
import { toast } from '@/ui/toast'
import { conversationKeys } from '../queries'
import { linkOf, saveAttribute, showValue, type AttributeValue } from './attributeValues'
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
  /** The conversation where it is being seen. */
  uuid: string
  attribute: CustomAttribute
  value: unknown
}

/** AttributeRow is a field the office added, with its value or the way to give it one. */
export function AttributeRow({ uuid, attribute, value }: Props) {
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
  const editing = `${t('globals.messages.edit')}: ${name}`

  if (type === 'checkbox') {
    return (
      <SwitchRow
        title={name}
        checked={value === true}
        disabled={busy}
        onChange={(checked) => void save(checked)}
      />
    )
  }
  if (link) {
    return (
      <DataRow
        label={name}
        color="link"
        isLink
        busy={busy}
        onPress={() => void openLink(link)}
        button={
          <IconButton
            size="icon-sm"
            icon="edit-outline-rounded"
            color="mutedForeground"
            label={editing}
            disabled={busy}
            onPress={() => void edit()}
          />
        }
      >
        {shown}
      </DataRow>
    )
  }
  return (
    <DataRow
      label={name}
      color={shown ? undefined : 'primaryText'}
      mark={type === 'list' ? 'unfold-more-rounded' : 'chevron-right-rounded'}
      busy={busy}
      onPress={() => void edit()}
      accessibilityLabel={editing}
      accessibilityValue={shown || t('globals.messages.set')}
    >
      {shown || t('globals.messages.set')}
    </DataRow>
  )
}

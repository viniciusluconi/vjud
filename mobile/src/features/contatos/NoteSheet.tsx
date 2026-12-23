import { useState } from 'react'
import { View } from 'react-native'

import { api } from '@/api/client'
import { isUncertain } from '@/api/errors'
import { queryClient } from '@/api/queries'
import type { ContactNote } from '@/api/types/atendimento'
import { toHtml } from '@/features/atendimento/compositor/text'
import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Input } from '@/ui/Input'
import { present, type OverlayProps } from '@/ui/overlay'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toast'
import { tellFailure } from '@/api/failure'
import { BASE, contactKeys, contactNotesQuery } from './queries'

/** writeNote opens the sheet where a note about a contact is written. It ends when the sheet is closed. */
export const writeNote = (contactId: number) =>
  present((overlay) => <NoteSheet {...overlay} contactId={contactId} />)

// What was typed waits half an hour with the contact: closing the sheet by accident loses nothing.
const draftKey = (contactId: number) => [...contactKeys.one(contactId), 'rascunho']

function NoteSheet({
  visible,
  close,
  onClosed,
  contactId
}: OverlayProps<void> & { contactId: number }) {
  const styles = useStyles()
  const [text, setText] = useState(
    () => queryClient.getQueryData<string>(draftKey(contactId)) ?? ''
  )
  const [busy, setBusy] = useState(false)

  const type = (typed: string) => {
    setText(typed)
    queryClient.setQueryData(draftKey(contactId), typed)
  }

  const save = async () => {
    setBusy(true)
    try {
      const note = await api.post<ContactNote>(`${BASE}/${contactId}/notes`, {
        note: toHtml(text, [], { rich: true })
      })
      queryClient.setQueryData(contactNotesQuery(contactId).queryKey, (notes) =>
        notes ? [note, ...notes] : notes
      )
      queryClient.removeQueries({ queryKey: draftKey(contactId) })
      close()
    } catch (error) {
      tellFailure(error, contactKeys.notes(contactId))
      // Sending it again could leave the same note twice.
      if (isUncertain(error)) toast.warning(t('app.contact.noteUncertain'))
    } finally {
      setBusy(false)
    }
  }

  const isBlank = !text.trim()
  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={t('contact.newNote')}
      action={
        <IconButton
          header
          variant={isBlank ? 'secondary' : 'default'}
          icon="check-rounded"
          label={t('contact.saveNote')}
          loading={busy}
          disabled={isBlank}
          onPress={() => void save()}
        />
      }
    >
      <View style={styles.content}>
        <Input
          multiline
          autoFocus
          value={text}
          onChangeText={type}
          disabled={busy}
          placeholder={t('app.contact.notePlaceholder')}
          accessibilityLabel={t('contact.newNote')}
          lines={6}
        />
      </View>
    </Sheet>
  )
}

const useStyles = createStyles(() => ({
  content: { paddingHorizontal: space(4), paddingTop: space(1) }
}))

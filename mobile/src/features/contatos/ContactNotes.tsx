import { formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { useState } from 'react'
import { View } from 'react-native'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { ContactNote } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { clockTime, longDay } from '@/lib/dates'
import { fullName } from '@/lib/text'
import { useAgent, useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { Button, IconButton } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { confirm, showMenu } from '@/ui/menus'
import { RichText } from '@/ui/RichText'
import { SectionLabel } from '@/ui/rows'
import { Spinner } from '@/ui/Spinner'
import { ErrorNote } from '@/ui/states'
import { Text } from '@/ui/Text'
import { tellFailure } from '@/api/failure'
import { writeNote } from './NoteSheet'
import { BASE, contactKeys, contactNotesQuery } from './queries'

const FIRST = 10

interface Props {
  contactId: number
  /** Inside a conversation's details: only the newest at first, and how long ago instead of the day. */
  compact?: boolean
}

/** ContactNotes is what the team wrote about a contact. It is for who has `contact_notes:read`. */
export function ContactNotes({ contactId, compact }: Props) {
  const styles = useStyles()
  const canWrite = useCan('contact_notes:write')
  const [all, setAll] = useState(!compact)
  const { data: notes, error, isError, refetch } = useScreenQuery(contactNotesQuery(contactId))
  const write = () => void writeNote(contactId)
  const shown = all ? notes : notes?.slice(0, FIRST)
  const hidden = (notes?.length ?? 0) - (shown?.length ?? 0)

  return (
    <View>
      <View style={styles.heading}>
        <SectionLabel style={styles.title}>{t('globals.terms.note', 2)}</SectionLabel>
        {canWrite && notes && (compact || notes.length > 0) ? (
          <Button
            variant="ghost"
            size="sm"
            icon="add-rounded"
            label={t('contact.newNote')}
            onPress={write}
          />
        ) : null}
      </View>
      <View style={styles.notes}>
        {isError ? <ErrorNote error={error} onRetry={() => void refetch()} /> : null}
        {!notes ? (
          isError ? null : (
            <Card>
              <View style={styles.loading}>
                <Spinner size={20} color="mutedForeground" />
              </View>
            </Card>
          )
        ) : notes.length === 0 ? (
          compact ? (
            <Card>
              <Text size="base" color="mutedForeground">
                {t('contact.notes.empty')}
              </Text>
            </Card>
          ) : (
            <NoNotes onWrite={canWrite ? write : undefined} />
          )
        ) : null}
        {shown?.map((note) => (
          <NoteCard key={note.id} note={note} compact={compact} />
        ))}
      </View>
      {hidden > 0 ? (
        <Button
          variant="ghost"
          size="sm"
          label={`${t('globals.terms.loadMore')} (${hidden})`}
          onPress={() => setAll(true)}
          style={styles.more}
        />
      ) : null}
    </View>
  )
}

function NoNotes({ onWrite }: { onWrite?: () => void }) {
  const styles = useStyles()
  return (
    <Card>
      <View style={styles.empty}>
        <Text size="base" weight="semibold" align="center">
          {t('contact.notes.empty')}
        </Text>
        <Text color="mutedForeground" align="center">
          {t('contact.notes.help')}
        </Text>
        {onWrite ? (
          <Button
            variant="outline"
            icon="add-rounded"
            label={t('contact.addNote')}
            onPress={onWrite}
            style={styles.add}
          />
        ) : null}
      </View>
    </Card>
  )
}

function NoteCard({ note, compact }: { note: ContactNote; compact?: boolean }) {
  const styles = useStyles()
  const author = fullName(note)
  return (
    <Card>
      <View style={styles.note}>
        <View style={styles.author}>
          <Avatar name={author} uri={note.avatar_url} size={36} />
          <View style={styles.names}>
            <Text weight="semibold" numberOfLines={1}>
              {author}
            </Text>
            <Text size="xs" color="mutedForeground">
              {compact
                ? formatDistanceToNow(note.created_at, { addSuffix: true, locale: ptBR })
                : `${longDay(note.created_at)} ${clockTime(note.created_at)}`}
            </Text>
          </View>
          <NoteMenu note={note} />
        </View>
        <RichText html={note.note} size="base" selectable />
      </View>
    </Card>
  )
}

/** Each one deletes their own notes, and an administrator deletes any. */
function NoteMenu({ note }: { note: ContactNote }) {
  const styles = useStyles()
  const agent = useAgent()
  const canDelete = useCan('contact_notes:delete')
  if (!canDelete || (note.user_id !== agent?.id && !agent?.roles.includes('Admin'))) return null
  return (
    <IconButton
      icon="more-horiz-rounded"
      label={t('globals.terms.openMenu')}
      size="icon-sm"
      color="mutedForeground"
      onPress={() =>
        void showMenu({
          items: [
            {
              label: t('contact.deleteNote'),
              icon: 'delete-outline-rounded',
              destructive: true,
              onPress: () => void deleteNote(note)
            }
          ]
        })
      }
      style={styles.menu}
    />
  )
}

async function deleteNote({ id, contact_id: contactId }: ContactNote) {
  const sure = await confirm({
    title: t('globals.messages.areYouAbsolutelySure'),
    description: t('contact.deleteNoteConfirmation'),
    action: t('globals.messages.delete'),
    variant: 'destructive'
  })
  if (!sure) return
  const { queryKey } = contactNotesQuery(contactId)
  try {
    await api.delete(`${BASE}/${contactId}/notes/${id}`)
    queryClient.setQueryData(queryKey, (notes) => notes?.filter((note) => note.id !== id))
  } catch (error) {
    tellFailure(error, contactKeys.notes(contactId))
  }
}

const useStyles = createStyles(() => ({
  // Taller than the other titles of the page, for the button, with its text where theirs would be.
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 34,
    marginTop: -7,
    marginBottom: 1
  },
  title: { paddingBottom: 0 },
  notes: { gap: space(3) },
  loading: { alignItems: 'center' },
  empty: { alignItems: 'center', gap: space(1), padding: space(2) },
  add: { marginTop: space(3) },
  note: { gap: space(2.5) },
  author: { flexDirection: 'row', alignItems: 'center', gap: space(2.5) },
  names: { flex: 1, minWidth: 0 },
  // Its drawing ends where the text does.
  menu: { marginRight: -space(2) },
  more: { alignSelf: 'center', marginTop: space(2) }
}))

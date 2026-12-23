import { formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { useState } from 'react'
import { View } from 'react-native'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { ContactNote } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { clockTime, longDay } from '@/lib/dates'
import { fullName } from '@/lib/text'
import { useAgent, useCan } from '@/session/store'
import { createStyles, radius, space, withAlpha } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { Button, IconButton } from '@/ui/Button'
import { confirm, showMenu } from '@/ui/menus'
import { RichText } from '@/ui/RichText'
import { Spinner } from '@/ui/Spinner'
import { ErrorNote } from '@/ui/states'
import { Text } from '@/ui/Text'
import { tellFailure } from '@/api/failure'
import { writeNote } from './NoteSheet'
import { BASE, contactKeys, contactNotesQuery } from './queries'

const FIRST = 10

interface Props {
  contactId: number
  /** Inside a conversation's details: a smaller title and cards, and only the newest at first. */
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
    <View style={compact ? styles.compact : styles.section}>
      <View style={styles.heading}>
        <Text
          size={compact ? 'sm' : 'base'}
          weight={compact ? 'normal' : 'semibold'}
          color={compact ? 'mutedForeground' : 'foreground'}
          accessibilityRole="header"
        >
          {t('globals.terms.note', 2)}
        </Text>
        {canWrite && notes && (compact || notes.length > 0) ? (
          <Button
            variant="outline"
            size="sm"
            icon="add-outline-rounded"
            label={t('contact.newNote')}
            onPress={write}
          />
        ) : null}
      </View>
      {isError ? <ErrorNote error={error} onRetry={() => void refetch()} /> : null}
      {!notes ? (
        isError ? null : (
          <View style={styles.loading}>
            <Spinner size={20} />
          </View>
        )
      ) : notes.length === 0 ? (
        compact ? (
          <Text color="mutedForeground" align="center" style={styles.none}>
            {t('contact.notes.empty')}
          </Text>
        ) : (
          <NoNotes onWrite={canWrite ? write : undefined} />
        )
      ) : null}
      {shown?.map((note) => (
        <NoteCard key={note.id} note={note} compact={compact} />
      ))}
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
          icon="add-outline-rounded"
          label={t('contact.addNote')}
          onPress={onWrite}
          style={styles.add}
        />
      ) : null}
    </View>
  )
}

function NoteCard({ note, compact }: { note: ContactNote; compact?: boolean }) {
  const styles = useStyles()
  const author = fullName(note)
  return (
    <View style={styles.card}>
      <View style={compact ? styles.compactHeader : styles.header}>
        <Avatar name={author} uri={note.avatar_url} size={compact ? 20 : 40} />
        {compact ? (
          <Text size="xs" color="mutedForeground" numberOfLines={1} style={styles.grow}>
            <Text size="xs" weight="medium">
              {author}
            </Text>
            {'  ·  '}
            {formatDistanceToNow(note.created_at, { addSuffix: true, locale: ptBR })}
          </Text>
        ) : (
          <View style={styles.grow}>
            <Text weight="medium">{author}</Text>
            <View style={styles.time}>
              <Icon name="schedule-outline-rounded" size={12} color="mutedForeground" />
              <Text size="xs" color="mutedForeground">
                {longDay(note.created_at)} {clockTime(note.created_at)}
              </Text>
            </View>
          </View>
        )}
        <NoteMenu note={note} />
      </View>
      <View style={compact ? styles.compactBody : styles.body}>
        <RichText html={note.note} selectable />
      </View>
    </View>
  )
}

/** Each one deletes their own notes, and an administrator deletes any. */
function NoteMenu({ note }: { note: ContactNote }) {
  const agent = useAgent()
  const canDelete = useCan('contact_notes:delete')
  if (!canDelete || (note.user_id !== agent?.id && !agent?.roles.includes('Admin'))) return null
  return (
    <IconButton
      icon="more-vert-outline-rounded"
      label={t('globals.terms.openMenu')}
      size="icon-xs"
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

const useStyles = createStyles((colors) => ({
  section: { gap: space(4) },
  compact: {
    gap: space(4),
    paddingHorizontal: space(6),
    paddingTop: space(2),
    paddingBottom: space(4)
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
    gap: space(2)
  },
  loading: { alignItems: 'center', paddingVertical: space(4) },
  none: { paddingVertical: space(4) },
  empty: {
    alignItems: 'center',
    gap: space(1),
    padding: space(10),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    backgroundColor: withAlpha(colors.muted, 0.5)
  },
  add: { marginTop: space(3) },
  card: {
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    overflow: 'hidden'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    padding: space(2),
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.background
  },
  compactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    padding: space(3),
    paddingBottom: space(2)
  },
  grow: { flex: 1, minWidth: 0 },
  time: { flexDirection: 'row', alignItems: 'center', gap: space(1) },
  body: { paddingHorizontal: space(6), paddingTop: space(4), paddingBottom: space(5) },
  compactBody: { paddingHorizontal: space(3), paddingBottom: space(3) },
  more: { alignSelf: 'center' }
}))

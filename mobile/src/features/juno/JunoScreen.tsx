import { useEffect, useEffectEvent, useRef, useState } from 'react'

import type { JunoMessage } from '@/api/types/juno'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { useToday } from '@/lib/clock'
import { dayName } from '@/lib/dates'
import { useNetwork } from '@/realtime/network'
import { createStyles, space } from '@/theme'
import { Card } from '@/ui/Card'
import { Screen } from '@/ui/Screen'
import { Centered, ErrorState } from '@/ui/states'
import { toast } from '@/ui/toast'
import {
  AssistantThread,
  NoteUnderHeader,
  type ThreadHandle
} from '../atendimento/assistente/AssistantThread'
import { layOut } from '../atendimento/assistente/thread'
import { DayChip, Notice } from '../atendimento/conversa/Bubble'
import { useInSight } from '../atendimento/conversa/live'
import { flash } from '../atendimento/conversa/ThreadRow'
import { ThreadSkeleton } from '../atendimento/conversa/ThreadSkeleton'
import { Wallpaper } from '../atendimento/conversa/Wallpaper'
import { chatQuery, loadOlder, reach, setInSight } from './chat'
import { JunoBar } from './JunoBar'
import { JunoBubble } from './JunoBubble'
import { JunoHeader } from './JunoHeader'
import { isActive } from './messages'
import { Selectable, SelectionBar, SelectionHeader } from './Selection'
import { forgetWanted, useWanted } from './wanted'

/** The list draws what arrived before it can go there. */
const DRAWN_MS = 50
const drawn = () => new Promise((resolve) => setTimeout(resolve, DRAWN_MS))

const NONE: JunoMessage[] = []

/** JunoScreen is the person's own conversation with Juno, who looks things up in the panel and does what they ask. */
export function JunoScreen() {
  const styles = useStyles()
  const today = useToday()
  const online = useNetwork((state) => state.online)
  const query = useScreenQuery(chatQuery)
  const { data: chat, error, isError } = query
  const messages = chat?.messages ?? NONE
  const empty = !messages.length
  const list = useRef<ThreadHandle>(null)
  const older = useOlder(chat?.hasMore ?? false)
  /** The messages marked, while something is to be done to several. */
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null)
  const selecting = selected !== null
  const chosen = messages.filter(({ uuid }) => selected?.has(uuid))
  const leaveSelection = () => setSelected(null)

  const inSight = useInSight()
  useEffect(() => {
    setInSight(inSight)
    return () => setInSight(false)
  }, [inSight])

  /** Goes to a message, however far back it is. */
  const goTo = async (uuid: string, kind: 'quoted' | 'found') => {
    try {
      if (!list.current?.show(uuid)) {
        if (!(await reach(uuid))) return toast.info(t('juno.messageGone'))
        await drawn()
        list.current?.show(uuid)
      }
      flash(uuid, kind)
    } catch (failure) {
      toast.error(failure)
    }
  }
  const showQuoted = (uuid: string) => void goTo(uuid, 'quoted')

  const wanted = useWanted((state) => state.uuid)
  const isRead = chat !== undefined
  const showWanted = useEffectEvent((uuid: string) => {
    forgetWanted()
    void goTo(uuid, 'found')
  })
  useEffect(() => {
    if (wanted && isRead) showWanted(wanted)
  }, [wanted, isRead])

  const toggle = (uuid: string) =>
    setSelected((before) => {
      const after = new Set(before)
      if (!after.delete(uuid)) after.add(uuid)
      return after
    })

  return (
    <Screen
      header={
        selecting ? (
          <SelectionHeader count={chosen.length} onLeave={leaveSelection} />
        ) : (
          <JunoHeader empty={empty} onSelect={() => setSelected(new Set())} />
        )
      }
    >
      <Wallpaper />
      {chat ? (
        <>
          <AssistantThread
            ref={list}
            rows={layOut(messages, (one, other) => one.role === other.role).reverse()}
            beginning={
              <>
                {empty ? <DayChip label={dayName(today, today)} /> : null}
                <Notice text={t('juno.notice')} />
              </>
            }
            older={older}
            renderBubble={({ message, last }) => (
              <Selectable
                message={message}
                selecting={selecting}
                selected={selected?.has(message.uuid) ?? false}
                onToggle={() => toggle(message.uuid)}
              >
                <JunoBubble
                  message={message}
                  last={last}
                  onShow={showQuoted}
                  onSelect={({ uuid }) => setSelected(new Set([uuid]))}
                />
              </Selectable>
            )}
            footer={
              selecting ? (
                <SelectionBar messages={chosen} onDone={leaveSelection} />
              ) : (
                <JunoBar
                  empty={empty}
                  working={messages.some(isActive)}
                  onShow={showQuoted}
                  onSent={() => void drawn().then(() => list.current?.scrollToEnd())}
                />
              )
            }
          />
          {/* Without a connection the screen says so by itself. */}
          {isError && online ? (
            <NoteUnderHeader error={error} onRetry={() => void query.refetch()} />
          ) : null}
        </>
      ) : isError ? (
        <Centered>
          <Card style={styles.state}>
            <ErrorState error={error} onRetry={() => void query.refetch()} />
          </Card>
        </Centered>
      ) : (
        <ThreadSkeleton />
      )}
    </Screen>
  )
}

/** useOlder brings the messages before the ones that are known, as the person gets to the first of them. */
function useOlder(has: boolean) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const load = () => {
    if (loading || !has) return
    setLoading(true)
    setError(null)
    loadOlder()
      .catch(setError)
      .finally(() => setLoading(false))
  }
  return { has, loading, error, load }
}

const useStyles = createStyles(() => ({
  state: { marginHorizontal: space(4) }
}))

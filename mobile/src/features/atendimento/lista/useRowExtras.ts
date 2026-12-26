import { teamsQuery } from '@/api/people'
import { useScreenQuery } from '@/api/useScreenQuery'
import { useToday } from '@/lib/clock'
import { useCan } from '@/session/store'
import { useDrafts } from '../compositor/drafts'
import { draftsQuery, settingsQuery } from '../queries'
import type { RowItem } from './listData'
import { marksIn, marksQuery } from './marks'
import { draftTexts } from './preview'

/** useRowExtras reads what a row shows besides its conversation: the day, the team, what was being written there. */
export function useRowExtras() {
  const today = useToday()
  const drafts = useScreenQuery(draftsQuery)
  const lastKinds = useDrafts((state) => state.last)
  const settings = useScreenQuery(settingsQuery)
  const teams = useScreenQuery(teamsQuery)
  const texts = draftTexts(drafts.data, lastKinds)
  const marks = useScreenQuery({ ...marksQuery, enabled: useCan('conversations:read') })
  const names = new Map(teams.data?.map(({ id, name }) => [id, name]))
  const showSubject = settings.data?.['app.show_conversation_subject'] !== false
  return {
    today,
    refetch: drafts.refetch,
    of: ({ uuid, assigned_team_id: team }: RowItem) => ({
      today,
      showSubject,
      team: names.get(team ?? 0),
      draft: texts.get(uuid),
      marks: marksIn(marks.data, uuid)
    })
  }
}

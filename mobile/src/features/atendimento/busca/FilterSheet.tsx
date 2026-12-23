import { useState } from 'react'

import { agentsQuery, teamsQuery } from '@/api/people'
import type { SearchSort } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { fullName } from '@/lib/text'
import { useAgent } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { Button, IconButton } from '@/ui/Button'
import { DayRow } from '@/ui/DateField'
import type { Option } from '@/ui/menus'
import { present, type OverlayProps } from '@/ui/overlay'
import { Group, PriorityIcon } from '@/ui/rows'
import { Sheet } from '@/ui/Sheet'
import { SheetScroll } from '@/ui/SheetFrame'
import { ChoiceRow, OfficeChoice, TagsChoice } from '../ChoiceRow'
import { agentLabel, priorityLabel, teamLabel } from '../labels'
import { inboxesQuery, prioritiesQuery } from '../queries'
import { SORTS } from './ActiveFilters'
import { countFilters, NO_FILTERS, UNASSIGNED, type SearchFilters } from './filters'

/**
 * chooseFilters opens the search's filters and its order, among `sorts`. Undefined when the person closes them without
 * applying.
 */
export const chooseFilters = (filters: SearchFilters, sorts: SearchSort[]) =>
  present<SearchFilters>((overlay) => <FilterSheet {...overlay} initial={filters} sorts={sorts} />)

const all: Option<null> = { value: null, label: t('globals.messages.all') }
const everyone: Option<null> = { value: null, label: t('globals.terms.everyone') }
const unassigned: Option<typeof UNASSIGNED> = {
  value: UNASSIGNED,
  label: t('globals.terms.unassigned')
}

function FilterSheet({
  visible,
  close,
  onClosed,
  initial,
  sorts
}: OverlayProps<SearchFilters> & { initial: SearchFilters; sorts: SearchSort[] }) {
  const styles = useStyles()
  const me = useAgent()
  const [filters, setFilters] = useState(initial)
  const set = (change: Partial<SearchFilters>) => setFilters({ ...filters, ...change })

  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={t('globals.terms.filter', 2)}
      action={
        <IconButton
          header
          variant="default"
          icon="check-rounded"
          label={t('globals.messages.apply')}
          onPress={() => close(filters)}
        />
      }
    >
      <SheetScroll contentContainerStyle={styles.page}>
        <Group filled>
          <ChoiceRow
            label={t('globals.messages.sortBy')}
            value={filters.sort}
            options={sorts.map((value) => ({ value, label: SORTS[value] }))}
            onChange={(sort) => set({ sort })}
          />
        </Group>
        <Group filled>
          <OfficeChoice
            label={t('globals.terms.inbox')}
            first={[all]}
            query={inboxesQuery}
            option={({ id, name }): Option<number | null> => ({ value: id, label: name })}
            value={filters.inbox}
            onChange={(inbox) => set({ inbox })}
          />
          <OfficeChoice
            label={t('globals.terms.assignee')}
            first={[everyone, unassigned]}
            query={agentsQuery}
            option={(agent): Option<SearchFilters['assignee']> => ({
              value: agent.id,
              label: agentLabel(agent, me?.id),
              leading: (
                <Avatar
                  name={fullName(agent)}
                  uri={agent.avatar_url}
                  size={28}
                  assistant={agent.type === 'ai_assistant'}
                />
              )
            })}
            value={filters.assignee}
            onChange={(assignee) => set({ assignee })}
          />
          <OfficeChoice
            label={t('globals.terms.team')}
            first={[all, unassigned]}
            query={teamsQuery}
            option={(team): Option<SearchFilters['team']> => ({
              value: team.id,
              label: teamLabel(team)
            })}
            value={filters.team}
            onChange={(team) => set({ team })}
          />
          <OfficeChoice
            label={t('globals.terms.priority')}
            first={[all]}
            query={prioritiesQuery}
            option={({ id, name }): Option<number | null> => ({
              value: id,
              label: priorityLabel(name),
              leading: <PriorityIcon name={name} />
            })}
            value={filters.priority}
            onChange={(priority) => set({ priority })}
          />
          <TagsChoice
            label={t('globals.terms.tag', 2)}
            placeholder={t('globals.messages.all')}
            value={filters.tags}
            onChange={(tags) => set({ tags })}
          />
        </Group>
        <Group filled title={t('globals.terms.conversationDate')}>
          <DayRow
            clearable
            label={t('globals.terms.from')}
            value={filters.from}
            onChange={(from) => set({ from })}
          />
          <DayRow
            clearable
            label={t('app.filter.until')}
            value={filters.until}
            onChange={(until) => set({ until })}
          />
        </Group>
        <Button
          block
          variant="outline"
          label={t('globals.messages.clearFilters')}
          disabled={!countFilters(filters)}
          onPress={() => setFilters(NO_FILTERS)}
        />
      </SheetScroll>
    </Sheet>
  )
}

const useStyles = createStyles(() => ({
  page: { gap: space(5), paddingHorizontal: space(4), paddingTop: space(2) }
}))

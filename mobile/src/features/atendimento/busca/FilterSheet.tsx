import { useState } from 'react'
import { ScrollView, View } from 'react-native'

import { agentsQuery, teamsQuery } from '@/api/people'
import { t } from '@/i18n'
import { fullName } from '@/lib/text'
import { useAgent } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { DateField } from '@/ui/DateField'
import { Field } from '@/ui/Input'
import type { Option } from '@/ui/menus'
import { present, type OverlayProps } from '@/ui/overlay'
import { PriorityIcon } from '@/ui/rows'
import { Sheet } from '@/ui/Sheet'
import { agentLabel, priorityLabel, teamLabel } from '../labels'
import { OfficeSelect, TagsSelect, type OfficeSelectProps } from '../OfficeSelect'
import { inboxesQuery, prioritiesQuery } from '../queries'
import { countFilters, NO_FILTERS, UNASSIGNED, type SearchFilters } from './filters'

/** chooseFilters opens the search's filters. Undefined when the person closes them without applying. */
export const chooseFilters = (filters: SearchFilters) =>
  present<SearchFilters>((overlay) => <FilterSheet {...overlay} initial={filters} />)

const unassigned: Option<typeof UNASSIGNED> = {
  value: UNASSIGNED,
  label: t('globals.terms.unassigned')
}

function FilterSheet({
  visible,
  close,
  onClosed,
  initial
}: OverlayProps<SearchFilters> & { initial: SearchFilters }) {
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
    >
      <ScrollView alwaysBounceVertical={false} contentContainerStyle={styles.fields}>
        <Choice
          label={t('globals.terms.inbox')}
          query={inboxesQuery}
          option={({ id, name }) => ({ value: id, label: name })}
          value={filters.inbox}
          onChange={(inbox) => set({ inbox })}
        />
        <Choice
          label={t('globals.terms.assignee')}
          all={t('globals.terms.everyone')}
          first={[unassigned]}
          query={agentsQuery}
          option={(agent) => ({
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
        <Choice
          label={t('globals.terms.priority')}
          query={prioritiesQuery}
          option={({ id, name }) => ({
            value: id,
            label: priorityLabel(name),
            leading: <PriorityIcon name={name} />
          })}
          value={filters.priority}
          onChange={(priority) => set({ priority })}
        />
        <Choice
          label={t('globals.terms.team')}
          first={[unassigned]}
          query={teamsQuery}
          option={(team) => ({ value: team.id, label: teamLabel(team) })}
          value={filters.team}
          onChange={(team) => set({ team })}
        />
        <Field label={t('globals.terms.tag', 2)}>
          <TagsSelect value={filters.tags} onChange={(tags) => set({ tags })} />
        </Field>
        <Field label={t('globals.terms.conversationDate')}>
          <View style={styles.dates}>
            <View style={styles.fill}>
              <DateField
                clearable
                title={t('globals.terms.from')}
                placeholder={t('globals.terms.from')}
                value={filters.from}
                onChange={(from) => set({ from })}
              />
            </View>
            <View style={styles.fill}>
              <DateField
                clearable
                title={t('app.filter.until')}
                placeholder={t('app.filter.until')}
                value={filters.until}
                onChange={(until) => set({ until })}
              />
            </View>
          </View>
        </Field>
      </ScrollView>
      <View style={styles.footer}>
        <Button block label={t('globals.messages.apply')} onPress={() => close(filters)} />
        <Button
          block
          variant="outline"
          label={t('globals.messages.clearFilters')}
          disabled={!countFilters(filters)}
          onPress={() => setFilters(NO_FILTERS)}
        />
      </View>
    </Sheet>
  )
}

/** Choice is a filter by one of what the office has registered. Null is having no filter. */
const Choice = <Item, T>({
  label,
  all = t('globals.messages.all'),
  first = [],
  ...props
}: Omit<OfficeSelectProps<Item, T | null>, 'title'> & {
  label: string
  /** What having no filter is called. */
  all?: string
}) => (
  <Field label={label}>
    <OfficeSelect title={label} first={[{ value: null, label: all }, ...first]} {...props} />
  </Field>
)

const useStyles = createStyles(() => ({
  fields: { paddingHorizontal: space(4), paddingTop: space(4), gap: space(4) },
  fill: { flex: 1 },
  dates: { flexDirection: 'row', gap: space(2) },
  footer: { paddingHorizontal: space(4), paddingTop: space(4), gap: space(2) }
}))

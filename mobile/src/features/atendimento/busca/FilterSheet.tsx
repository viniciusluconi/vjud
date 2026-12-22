import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'

import { agentsQuery, teamsQuery } from '@/api/people'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { fullName } from '@/lib/text'
import { useAgent } from '@/session/store'
import { createStyles, radius, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { DateField } from '@/ui/DateField'
import { Field } from '@/ui/Input'
import { pickMany, Select, type Option } from '@/ui/menus'
import { present, type OverlayProps } from '@/ui/overlay'
import { PriorityIcon } from '@/ui/rows'
import { Sheet } from '@/ui/Sheet'
import { Text } from '@/ui/Text'
import { priorityLabel } from '../labels'
import { inboxesQuery, prioritiesQuery, tagsQuery } from '../queries'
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
  const inboxes = useQuery(inboxesQuery).data
  const agents = useQuery(agentsQuery).data
  const priorities = useQuery(prioritiesQuery).data
  const teams = useQuery(teamsQuery).data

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
          value={filters.inbox}
          options={inboxes?.map(({ id, name }) => ({ value: id, label: name }))}
          onChange={(inbox) => set({ inbox })}
        />
        <Choice<number | typeof UNASSIGNED>
          label={t('globals.terms.assignee')}
          all={t('globals.terms.everyone')}
          value={filters.assignee}
          options={
            agents && [
              unassigned,
              ...agents.map((agent) => ({
                value: agent.id,
                label:
                  fullName(agent) + (agent.id === me?.id ? ` (${t('globals.terms.you')})` : ''),
                leading: (
                  <Avatar
                    name={fullName(agent)}
                    uri={agent.avatar_url}
                    size={28}
                    assistant={agent.type === 'ai_assistant'}
                  />
                )
              }))
            ]
          }
          onChange={(assignee) => set({ assignee })}
        />
        <Choice
          label={t('globals.terms.priority')}
          value={filters.priority}
          options={priorities?.map(({ id, name }) => ({
            value: id,
            label: priorityLabel(name),
            leading: <PriorityIcon name={name} />
          }))}
          onChange={(priority) => set({ priority })}
        />
        <Choice<number | typeof UNASSIGNED>
          label={t('globals.terms.team')}
          value={filters.team}
          options={
            teams && [
              unassigned,
              ...teams.map(({ id, emoji, name }) => ({
                value: id,
                label: [emoji, name].filter(Boolean).join(' ')
              }))
            ]
          }
          onChange={(team) => set({ team })}
        />
        <TagsChoice value={filters.tags} onChange={(tags) => set({ tags })} />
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
                title={t('app.search.until')}
                placeholder={t('app.search.until')}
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

interface ChoiceProps<T> {
  label: string
  value: T | null
  /** What having no filter is called. */
  all?: string
  /** Undefined while they load. */
  options: Option<T>[] | undefined
  onChange: (value: T | null) => void
}

const Choice = <T,>({
  label,
  value,
  all = t('globals.messages.all'),
  options,
  onChange
}: ChoiceProps<T>) => (
  <Field label={label}>
    <Select<T | null>
      title={label}
      value={value}
      placeholder={t('globals.terms.loading')}
      disabled={!options}
      options={options ? [{ value: null, label: all }, ...options] : []}
      onChange={onChange}
    />
  </Field>
)

function TagsChoice({ value, onChange }: { value: number[]; onChange: (tags: number[]) => void }) {
  const styles = useStyles()
  const { data: tags = [] } = useQuery(tagsQuery)
  const label = t('globals.terms.tag', 2)
  const chosen = tags.filter((tag) => value.includes(tag.id)).map((tag) => tag.name)
  return (
    <Field label={label}>
      <Pressable
        accessibilityRole="combobox"
        accessibilityLabel={label}
        accessibilityValue={{ text: chosen.join(', ') }}
        onPress={async () => {
          const marked = await pickMany({
            title: t('placeholders.selectTags'),
            options: tags.map(({ id, name }) => ({ value: id, label: name })),
            selected: value
          })
          if (marked) onChange(marked)
        }}
        style={({ pressed }) => [styles.tags, pressed && styles.pressed]}
      >
        <Text
          size="base"
          color={chosen.length ? 'foreground' : 'mutedForeground'}
          style={styles.fill}
        >
          {chosen.join(', ') || t('placeholders.selectTags')}
        </Text>
        <Icon name="unfold-more-rounded" size={16} color="mutedForeground" />
      </Pressable>
    </Field>
  )
}

const useStyles = createStyles((colors) => ({
  fields: { paddingHorizontal: space(4), paddingTop: space(4), gap: space(4) },
  fill: { flex: 1 },
  dates: { flexDirection: 'row', gap: space(2) },
  tags: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: 40,
    paddingHorizontal: space(3.5),
    paddingVertical: space(2),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.input
  },
  pressed: { backgroundColor: colors.chatHover },
  footer: { paddingHorizontal: space(4), paddingTop: space(4), gap: space(2) }
}))

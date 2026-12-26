import { useQuery, type UseQueryOptions } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, greyFill, space } from '@/theme'
import { touched } from '@/ui/anchor'
import { choose, pickMany, type Option } from '@/ui/menus'
import { ErrorNote } from '@/ui/states'
import { Text } from '@/ui/Text'
import { tagsQuery } from './queries'
import { TagIcon } from './TagIcon'

// Lines of a group that choose something. A list of the office that could not be read says so in the line's place, with
// a way to ask again, and is never taken for an empty one.

interface RowProps {
  /** What it is, at the start of the line. Without one, what is chosen takes its place. */
  label?: string
  /** Its name for who does not see the screen, and the title of the list. */
  title?: string
  placeholder?: string
  disabled?: boolean
  /** It has to be chosen, and was not: it turns red. */
  invalid?: boolean
}

function Line({
  label,
  title = label,
  placeholder,
  disabled,
  invalid,
  chosen,
  leading,
  onPress
}: RowProps & { chosen: string | undefined; leading?: ReactNode; onPress: () => void }) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={(event) => {
        touched(event)
        onPress()
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityValue={{ text: chosen ?? placeholder }}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.line, pressed && styles.pressed, disabled && styles.disabled]}
    >
      {label ? (
        <Text size="base" style={styles.label}>
          {label}
        </Text>
      ) : null}
      {leading}
      <Text
        size="base"
        color={invalid ? 'destructive' : chosen && !label ? 'foreground' : 'mutedForeground'}
        align={label ? 'right' : 'left'}
        style={label ? styles.chosen : styles.alone}
      >
        {chosen ?? placeholder}
      </Text>
      <Icon name="unfold-more-rounded" size={14} color="mutedForeground" />
    </Pressable>
  )
}

interface ChoiceProps<T> extends RowProps {
  value: T | null | undefined
  options: Option<T>[]
  onChange: (value: T) => void
}

/** ChoiceRow chooses one of a list. */
export function ChoiceRow<T>({ value, options, onChange, ...row }: ChoiceProps<T>) {
  const current = options.find((option) => option.value === value)
  return (
    <Line
      {...row}
      chosen={current?.label}
      leading={current?.leading}
      onPress={async () => {
        const title = row.title ?? row.label ?? ''
        const chosen = await choose({ title, options, selected: current?.value })
        if (chosen !== undefined) onChange(chosen)
      }}
    />
  )
}

interface OfficeProps<Item, T> extends Omit<ChoiceProps<T>, 'options'> {
  query: UseQueryOptions<Item[], Error, Item[], string[]>
  option: (item: Item) => Option<T>
  /** What is offered before them. */
  first?: Option<T>[]
}

/** OfficeChoice chooses one of what the office has registered: an inbox, an agent, a team. */
export function OfficeChoice<Item, T>({
  query,
  option,
  first = [],
  placeholder,
  ...row
}: OfficeProps<Item, T>) {
  const { data, isError, error, refetch } = useQuery(query)
  if (isError && !data) return <Failed error={error} onRetry={refetch} />
  return (
    <ChoiceRow
      {...row}
      placeholder={data ? placeholder : t('globals.terms.loading')}
      disabled={!data}
      options={data ? [...first, ...data.map(option)] : []}
    />
  )
}

/** TagsChoice chooses any number of tags, by id. */
export function TagsChoice({
  value,
  onChange,
  placeholder,
  ...row
}: RowProps & { value: number[]; onChange: (value: number[]) => void }) {
  const { data, isError, error, refetch } = useQuery(tagsQuery)
  if (isError && !data) return <Failed error={error} onRetry={refetch} />
  const names = data?.filter(({ id }) => value.includes(id)).map(({ name }) => name)
  return (
    <Line
      {...row}
      title={row.label ?? t('placeholders.selectTags')}
      placeholder={data ? placeholder : t('globals.terms.loading')}
      disabled={!data}
      chosen={names?.length ? names.join(', ') : undefined}
      onPress={async () => {
        const marked = await pickMany({
          title: t('placeholders.selectTags'),
          options: (data ?? []).map((tag) => ({
            value: tag.id,
            label: tag.name,
            leading: <TagIcon look={tag} />
          })),
          selected: value,
          empty: t('conversation.noLabels')
        })
        if (marked) onChange(marked)
      }}
    />
  )
}

function Failed({ error, onRetry }: { error: unknown; onRetry: () => unknown }) {
  const styles = useStyles()
  return (
    <View style={styles.failed}>
      <ErrorNote error={error} onRetry={() => void onRetry()} />
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: 52,
    paddingHorizontal: space(5),
    paddingVertical: space(1)
  },
  pressed: { backgroundColor: greyFill(colors) },
  disabled: { opacity: 0.4 },
  // The name of the line does not break because what is chosen is long.
  label: { flexShrink: 0, maxWidth: '60%' },
  chosen: { flex: 1 },
  alone: { flex: 1 },
  failed: { padding: space(3) }
}))

import { useQuery, type UseQueryOptions } from '@tanstack/react-query'

import { t } from '@/i18n'
import { type Option, Select, SelectMany } from '@/ui/menus'
import { ErrorNote } from '@/ui/states'
import { tagsQuery } from './queries'

// Fields to choose among what the office has registered: inboxes, agents, teams, tags. A list that could not be read
// says so in the field's place, with a way to ask again, and is never taken for an empty one.

interface FieldProps<T> {
  value: T
  onChange: (value: T) => void
  invalid?: boolean
}

export interface OfficeSelectProps<Item, T> extends FieldProps<T> {
  query: UseQueryOptions<Item[], Error, Item[], string[]>
  option: (item: Item) => Option<T>
  /** What is offered before them. */
  first?: Option<T>[]
  title: string
  placeholder?: string
}

/** OfficeSelect chooses one of them. */
export function OfficeSelect<Item, T>({
  query: options,
  option,
  first = [],
  placeholder,
  ...props
}: OfficeSelectProps<Item, T>) {
  const { data, isError, error, refetch } = useQuery(options)
  if (isError && !data) return <ErrorNote error={error} onRetry={() => void refetch()} />
  return (
    <Select
      {...props}
      placeholder={data ? placeholder : t('globals.terms.loading')}
      disabled={!data}
      options={data ? [...first, ...data.map(option)] : []}
    />
  )
}

/** TagsSelect chooses any number of tags, by id. */
export function TagsSelect(props: FieldProps<number[]>) {
  const { data, isError, error, refetch } = useQuery(tagsQuery)
  if (isError && !data) return <ErrorNote error={error} onRetry={() => void refetch()} />
  return (
    <SelectMany
      {...props}
      title={t(data ? 'placeholders.selectTags' : 'globals.terms.loading')}
      disabled={!data}
      options={data?.map(({ id, name }) => ({ value: id, label: name })) ?? []}
      empty={t('conversation.noLabels')}
    />
  )
}

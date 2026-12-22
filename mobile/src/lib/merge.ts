const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * merge puts what came from the server over what is known: objects are joined field by field, and lists and
 * nulls take the place of the old value. A field that did not come stays, because the server leaves out what
 * belongs to each person.
 */
export function merge<T>(known: T, news: unknown): T {
  if (!isPlain(known) || !isPlain(news)) return news === undefined ? known : (news as T)
  const joined: Record<string, unknown> = { ...known }
  for (const [name, value] of Object.entries(news)) {
    joined[name] = isPlain(joined[name]) && isPlain(value) ? merge(joined[name], value) : value
  }
  return joined as T
}

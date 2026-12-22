/** fullName joins a person's names. */
export const fullName = (
  person: { first_name?: string | null; last_name?: string | null } | null | undefined
) => [person?.first_name, person?.last_name].filter(Boolean).join(' ').trim()

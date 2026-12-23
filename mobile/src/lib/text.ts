/** fullName joins a person's names. */
export const fullName = (
  person: { first_name?: string | null; last_name?: string | null } | null | undefined
) => [person?.first_name, person?.last_name].filter(Boolean).join(' ').trim()

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** isEmail tells an address from a text that is still being written, or is something else. */
export const isEmail = (text: string) => EMAIL.test(text)

export const digitsOf = (text: string | null | undefined) => (text ?? '').replace(/\D/g, '')

/** oneLine takes the line breaks and the extra spaces out of a text. */
export const oneLine = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()

/** readQuery reads the parameters of an address. */
export const readQuery = (address: string): Record<string, string> =>
  Object.fromEntries(
    (address.split('#')[0]!.split('?')[1] ?? '')
      .split('&')
      .filter(Boolean)
      .map((pair) => pair.split('=').map(decodeURIComponent) as [string, string])
  )

import { useQuery } from '@tanstack/react-query'

import type { Tag } from '@/api/types/atendimento'
import type { IconName } from '@/icons/Icon'
import { tagsQuery } from './queries'

/** The icons a tag can have. The server accepts these same names (internal/tag/tag.go), and the web draws them too. */
const ICONS: Record<string, IconName> = {
  sell: 'sell-rounded',
  star: 'star-rounded',
  favorite: 'favorite-rounded',
  flag: 'flag-rounded',
  bookmark: 'bookmark-rounded',
  person: 'person-rounded',
  group: 'group-rounded',
  home: 'home-rounded',
  work: 'work-rounded',
  folder: 'folder-rounded',
  description: 'description-rounded',
  gavel: 'gavel-rounded',
  balance: 'balance-rounded',
  payments: 'payments-rounded',
  'receipt-long': 'receipt-long-rounded',
  handshake: 'handshake-rounded',
  call: 'call-rounded',
  mail: 'mail-rounded',
  chat: 'chat-rounded',
  'calendar-month': 'calendar-month-rounded',
  schedule: 'schedule-rounded',
  notifications: 'notifications-rounded',
  warning: 'warning-rounded',
  'check-circle': 'check-circle-rounded',
  block: 'block-rounded',
  lock: 'lock-rounded',
  key: 'key-rounded',
  visibility: 'visibility-rounded',
  'thumb-up': 'thumb-up-rounded',
  lightbulb: 'lightbulb-rounded',
  bolt: 'bolt-rounded',
  'directions-car': 'directions-car-rounded',
  'medical-services': 'medical-services-rounded',
  school: 'school-rounded',
  'location-on': 'location-on-rounded',
  pets: 'pets-rounded'
}

export type TagLook = Pick<Tag, 'color' | 'icon'>

/** iconOf gives the drawing of a tag's icon, the label for one that has none of its own. */
export const iconOf = (icon?: string): IconName => ICONS[icon ?? ''] ?? 'sell-rounded'

const looksByName = (tags: Tag[]) =>
  new Map<string, TagLook>(tags.map(({ name, color, icon }) => [name, { color, icon }]))

/** useTagLooks gives the color and the icon of each tag by its name, which is all a conversation brings. */
export const useTagLooks = () => useQuery({ ...tagsQuery, select: looksByName }).data

const channels = (color: string) =>
  [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)) as [number, number, number]

/** How bright a colour is to the eye, from 0 to 1 (WCAG's relative luminance). */
function luminance(color: string) {
  const [r, g, b] = channels(color).map((value) => {
    const part = value / 255
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** textOver gives the colour of a text over a tag's colour: the one of the two that stands out more. */
export function textOver(color: string, choices: [string, string]) {
  const contrast = (text: string) => {
    const [low, high] = [luminance(text), luminance(color)].sort((a, b) => a - b) as [
      number,
      number
    ]
    return (high + 0.05) / (low + 0.05)
  }
  return contrast(choices[0]) >= contrast(choices[1]) ? choices[0] : choices[1]
}

/** shownOver takes a colour too light for the white background, or too dark for the dark one, just enough towards it. */
export function shownOver(color: string, dark: boolean) {
  const target = dark ? 255 : 0
  for (let part = 0; ; part += 0.1) {
    const mixed = `#${channels(color)
      .map((value) => Math.round(value + (target - value) * part))
      .map((value) => value.toString(16).padStart(2, '0'))
      .join('')}`
    const light = luminance(mixed)
    if (dark ? light >= 0.12 : light <= 0.5) return mixed
  }
}

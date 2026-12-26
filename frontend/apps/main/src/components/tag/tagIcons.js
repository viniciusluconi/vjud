import IconBalance from '~icons/material-symbols/balance-rounded'
import IconBlock from '~icons/material-symbols/block-rounded'
import IconBolt from '~icons/material-symbols/bolt-rounded'
import IconBookmark from '~icons/material-symbols/bookmark-rounded'
import IconCalendarMonth from '~icons/material-symbols/calendar-month-rounded'
import IconCall from '~icons/material-symbols/call-rounded'
import IconChat from '~icons/material-symbols/chat-rounded'
import IconCheckCircle from '~icons/material-symbols/check-circle-rounded'
import IconDescription from '~icons/material-symbols/description-rounded'
import IconDirectionsCar from '~icons/material-symbols/directions-car-rounded'
import IconFavorite from '~icons/material-symbols/favorite-rounded'
import IconFlag from '~icons/material-symbols/flag-rounded'
import IconFolder from '~icons/material-symbols/folder-rounded'
import IconGavel from '~icons/material-symbols/gavel-rounded'
import IconGroup from '~icons/material-symbols/group-rounded'
import IconHandshake from '~icons/material-symbols/handshake-rounded'
import IconHome from '~icons/material-symbols/home-rounded'
import IconKey from '~icons/material-symbols/key-rounded'
import IconLightbulb from '~icons/material-symbols/lightbulb-rounded'
import IconLocationOn from '~icons/material-symbols/location-on-rounded'
import IconLock from '~icons/material-symbols/lock-rounded'
import IconMail from '~icons/material-symbols/mail-rounded'
import IconMedicalServices from '~icons/material-symbols/medical-services-rounded'
import IconNotifications from '~icons/material-symbols/notifications-rounded'
import IconPayments from '~icons/material-symbols/payments-rounded'
import IconPerson from '~icons/material-symbols/person-rounded'
import IconPets from '~icons/material-symbols/pets-rounded'
import IconReceiptLong from '~icons/material-symbols/receipt-long-rounded'
import IconSchedule from '~icons/material-symbols/schedule-rounded'
import IconSchool from '~icons/material-symbols/school-rounded'
import IconSell from '~icons/material-symbols/sell-rounded'
import IconStar from '~icons/material-symbols/star-rounded'
import IconThumbUp from '~icons/material-symbols/thumb-up-rounded'
import IconVisibility from '~icons/material-symbols/visibility-rounded'
import IconWarning from '~icons/material-symbols/warning-rounded'
import IconWork from '~icons/material-symbols/work-rounded'

// The icons a tag can have, in the order they are offered. The server accepts these same names (internal/tag/tag.go), and
// the phone app draws them too.
export const TAG_ICONS = {
  sell: IconSell,
  star: IconStar,
  favorite: IconFavorite,
  flag: IconFlag,
  bookmark: IconBookmark,
  person: IconPerson,
  group: IconGroup,
  home: IconHome,
  work: IconWork,
  folder: IconFolder,
  description: IconDescription,
  gavel: IconGavel,
  balance: IconBalance,
  payments: IconPayments,
  'receipt-long': IconReceiptLong,
  handshake: IconHandshake,
  call: IconCall,
  mail: IconMail,
  chat: IconChat,
  'calendar-month': IconCalendarMonth,
  schedule: IconSchedule,
  notifications: IconNotifications,
  warning: IconWarning,
  'check-circle': IconCheckCircle,
  block: IconBlock,
  lock: IconLock,
  key: IconKey,
  visibility: IconVisibility,
  'thumb-up': IconThumbUp,
  lightbulb: IconLightbulb,
  bolt: IconBolt,
  'directions-car': IconDirectionsCar,
  'medical-services': IconMedicalServices,
  school: IconSchool,
  'location-on': IconLocationOn,
  pets: IconPets
}

// The one of a tag that has none of its own.
export const DEFAULT_TAG_ICON = 'sell'

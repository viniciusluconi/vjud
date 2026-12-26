import IconMail from '~icons/material-symbols/mail-outline-rounded'
import IconWebsite from '~icons/material-symbols/language-rounded'
import WhatsAppIcon from '@main/components/icons/WhatsAppIcon.vue'

// Where the conversations of an inbox come from: the website's chat, WhatsApp or e-mail.
export const CHANNEL_ICONS = {
  livechat: IconWebsite,
  whatsapp: WhatsAppIcon,
  email: IconMail
}

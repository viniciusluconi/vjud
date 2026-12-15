// File extensions WhatsApp accepts as media, mirroring the backend allowlist in internal/inbox/channel/whatsapp/whatsapp.go.
const WHATSAPP_MEDIA_EXTENSIONS = [
  'jpg',
  'jpeg',
  'png',
  'mp4',
  '3gp',
  '3gpp',
  'aac',
  'm4a',
  'mp3',
  'amr',
  'ogg',
  'opus',
  'pdf',
  'txt',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx'
]

export const WHATSAPP_MEDIA_ACCEPT = WHATSAPP_MEDIA_EXTENSIONS.map((ext) => '.' + ext).join(',')

const accept = (extensions) => extensions.map((ext) => '.' + ext).join(',')

// What each entry of the composer's "+" menu lets the agent pick, as WhatsApp Web splits it.
// Documents take any file the channel allows; the other two narrow the picker to their kind.
export const ATTACH_KINDS = {
  document: { whatsapp: WHATSAPP_MEDIA_ACCEPT, other: undefined },
  media: { whatsapp: accept(['jpg', 'jpeg', 'png', 'mp4', '3gp', '3gpp']), other: 'image/*,video/*' },
  audio: { whatsapp: accept(['aac', 'm4a', 'mp3', 'amr', 'ogg', 'opus']), other: 'audio/*' }
}

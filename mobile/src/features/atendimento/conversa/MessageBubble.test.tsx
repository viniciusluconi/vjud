import { screen, userEvent } from '@testing-library/react-native'

import type { Conversation, Message } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { renderUi, signInAs } from '../../../../testes/render'
import { openConversation, ThreadContext, type ThreadActions } from './context'
import { MessageBubble } from './MessageBubble'
import { answer, attachment, conversation, ME, message } from './testMessages'

jest.mock('expo-audio', () => ({ createAudioPlayer: jest.fn(), setAudioModeAsync: jest.fn() }))
jest.mock('./videoPoster', () => ({ useVideoPoster: () => undefined }))

const actions = {
  showQuoted: jest.fn(),
  openFile: jest.fn(),
  openMenu: jest.fn(),
  openReactions: jest.fn(),
  forward: jest.fn(),
  openFailure: jest.fn(),
  reply: jest.fn()
} satisfies ThreadActions

const show = (
  of: Message,
  { first = true, ...fields }: { first?: boolean } & Partial<Conversation> = {}
) =>
  renderUi(
    <ThreadContext value={{ conversation: openConversation(conversation(fields)), actions }}>
      <MessageBubble message={of} first={first} last />
    </ThreadContext>
  )

const colleague = (fields: Partial<Message> = {}) =>
  answer({
    sender_id: 9,
    author: { ...answer().author, id: 9, first_name: 'Rafael', last_name: 'Moreira' },
    ...fields
  })
const press = (name: string) => userEvent.press(screen.getByRole('button', { name }))
const forward = () => screen.queryByRole('button', { name: 'Encaminhar' })

beforeEach(() => {
  jest.clearAllMocks()
  signInAs(ME.permissions)
})

describe('whose it is', () => {
  test('the person does not read their own name, and VoiceOver says that it is theirs', async () => {
    await show(answer())
    expect(screen.queryByText('Helena Duarte')).toBeNull()
    expect(screen.getByLabelText(/^Você, .*Enviada$/)).toBeOnTheScreen()
  })

  test('a colleague is named once, over the first of what they said', async () => {
    await show(colleague())
    expect(screen.getByText('Rafael Moreira')).toBeOnTheScreen()
    expect(screen.queryByLabelText(/^Você/)).toBeNull()
    await screen.unmount()
    await show(colleague(), { first: false })
    expect(screen.queryByText('Rafael Moreira')).toBeNull()
  })

  test('the contact is already named by the header', async () => {
    await show(message())
    expect(screen.queryByText('Marcos Antunes')).toBeNull()
  })
})

test('an emoji beside a picture pasted in the text does not hide it', async () => {
  const picture = '<img src="https://exemplo.invalid/a.png">'
  await show(answer({ content_type: 'html', content: `<p>👍</p>${picture}` }), {
    inbox_channel: 'email'
  })
  expect(screen.getByRole('imagebutton')).toBeOnTheScreen()
})

test('one that was not sent has a mark beside it, which opens what can be done', async () => {
  const failed = answer({ status: 'failed' })
  await show(failed)
  await press('Mensagem não enviada')
  expect(actions.openFailure).toHaveBeenCalledWith(failed, undefined)
})

describe('the shortcut to forward', () => {
  const photo = message({ content: '', attachments: [attachment()] })

  test('is beside a photo', async () => {
    await show(photo)
    await press('Encaminhar')
    expect(actions.forward).toHaveBeenCalledWith(photo)
  })

  test('is not there for who cannot send', async () => {
    signInAs(['messages:read'])
    await show(photo)
    expect(screen.getByRole('imagebutton', { name: 'Abrir foto, foto.jpg' })).toBeOnTheScreen()
    expect(forward()).toBeNull()
  })

  test('is neither beside a sticker, a text, nor an e-mail with a photo', async () => {
    const sticker = attachment({ name: 'figurinha.webp', content_type: 'image/webp' })
    await show(message({ content: '', attachments: [sticker] }))
    expect(forward()).toBeNull()
    await screen.unmount()
    await show(message())
    expect(forward()).toBeNull()
    await screen.unmount()
    await show(photo, { inbox_channel: 'email' })
    expect(forward()).toBeNull()
  })
})

test('the reactions are read together, and open who reacted', async () => {
  const reaction = (emoji: string, from: 'agent' | 'contact') => ({
    emoji,
    from,
    user_id: 7,
    name: 'Helena Duarte',
    at: '2026-12-22T10:00:00Z'
  })
  const reacted = message({
    meta: { reactions: [reaction('👍', 'contact'), reaction('❤️', 'agent')] }
  })
  await show(reacted)
  await press('2 reações: 👍 ❤️')
  expect(actions.openReactions).toHaveBeenCalledWith(reacted)
})

test('one WhatsApp did not deliver whole says so, and the office’s own says what it was', async () => {
  const meta = { wa_unsupported: true as const }
  await show(message({ content: '[poll]', meta }))
  expect(screen.queryByText('[poll]')).toBeNull()
  await screen.unmount()
  await show(answer({ content: 'Enquete enviada pelo celular', meta }))
  expect(screen.getByText('Enquete enviada pelo celular')).toBeOnTheScreen()
})

describe('one that whoever sent it changed afterwards', () => {
  const EDITED = '2026-12-22T17:00:00Z'
  const reactions = [{ emoji: '👍', from: 'contact' as const, name: 'Marcos Antunes', at: EDITED }]

  test('says that it was edited', async () => {
    await show(message({ meta: { edited_at: EDITED } }))
    expect(screen.getByText(/Editada/)).toBeOnTheScreen()
    await screen.unmount()
    await show(message())
    expect(screen.queryByText(/Editada/)).toBeNull()
  })

  test('deleted, it keeps neither that nor what others put on it', async () => {
    await show(message({ meta: { edited_at: EDITED, reactions } }))
    expect(screen.getByRole('button', { name: /👍/ })).toBeOnTheScreen()
    await screen.unmount()
    await show(message({ meta: { edited_at: EDITED, deleted_at: EDITED, reactions } }))
    expect(screen.queryByRole('button', { name: /👍/ })).toBeNull()
    expect(screen.queryByText(/Editada/)).toBeNull()
  })
})

describe('with a file that is not saved here', () => {
  const NOTICE = 'Arquivo não guardado. Veja no celular.'
  const missing = {
    type: 'document',
    filename: 'contrato.pdf',
    size: 120 * 1024 * 1024,
    reason: 'too_large'
  } as const

  test('says what it was and why, in the place of the notice', async () => {
    const meta = { wa_media_missing: { ...missing, notice: true } }
    await show(message({ content: NOTICE, meta }))
    expect(screen.getByText('contrato.pdf • 120 MB')).toBeOnTheScreen()
    expect(screen.getByText(/^Passa do limite de tamanho do app/)).toBeOnTheScreen()
    expect(screen.queryByText(NOTICE)).toBeNull()
  })

  test('without a name goes by its kind, and may still come', async () => {
    const meta = {
      wa_media_missing: { type: 'image', reason: 'pending', notice: true }
    } as const
    await show(message({ content: NOTICE, meta }))
    expect(screen.getByText(t('conversation.media.image'))).toBeOnTheScreen()
    expect(screen.getByText(/O app vai tentar de novo/)).toBeOnTheScreen()
  })

  test('keeps its caption, and once deleted says nothing of it', async () => {
    const meta = { wa_media_missing: missing }
    await show(message({ content: 'Segue o contrato', meta }))
    expect(screen.getByText(/Segue o contrato/)).toBeOnTheScreen()
    expect(screen.getByText(/^contrato\.pdf/)).toBeOnTheScreen()
    await screen.unmount()
    await show(message({ meta: { ...meta, deleted_at: '2026-12-22T17:00:00Z' } }))
    expect(screen.queryByText(/^contrato\.pdf/)).toBeNull()
  })
})

test('one that took long to arrive says when it was sent, with the day when it was another', async () => {
  const at = (day: number, hour: number, minute: number) =>
    new Date(2026, 11, day, hour, minute).toISOString()
  await show(message({ created_at: at(22, 18, 40), meta: { sent_at: at(22, 18, 5) } }))
  expect(screen.getByLabelText('18:05')).toBeOnTheScreen()
  await screen.unmount()
  await show(message({ created_at: at(22, 8, 0), meta: { sent_at: at(21, 23, 50) } }))
  expect(screen.getByLabelText('21/12, 23:50')).toBeOnTheScreen()
  expect(screen.getByText('21/12, 23:50')).toBeOnTheScreen()
})

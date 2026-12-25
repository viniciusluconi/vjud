import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'

import type { ContactNote } from '@/api/types/atendimento'
import { shareFile } from '@/features/arquivos/files'
import { routes } from '@/navigation/routes'
import { useToasts } from '@/ui/toast'
import { CONTACT_ID, contactRecord, fieldsOf } from '../../../testes/contatos'
import { openOptions, renderUi, signInAs } from '../../../testes/render'
import { openWith, router, stack } from '../../../testes/router'
import { Dropped, Refusal, serve } from '../../../testes/server'
import { ContactScreen } from './ContactScreen'

jest.mock('expo-router', () => jest.requireActual('../../../testes/router'))
jest.mock('@/features/arquivos/files', () => ({ shareFile: jest.fn(async () => undefined) }))

const PATH = `/api/v1/contacts/${CONTACT_ID}`

const note = (id: number, change: Partial<ContactNote> = {}): ContactNote => ({
  id,
  created_at: '2026-12-21T17:10:00Z',
  updated_at: '2026-12-21T17:10:00Z',
  contact_id: CONTACT_ID,
  note: `<p>Nota ${id}</p>`,
  user_id: 7,
  first_name: 'Helena',
  last_name: 'Duarte',
  avatar_url: null,
  ...change
})

async function open(
  permissions: string[],
  routes: Record<string, unknown> = {},
  roles = ['Agent']
) {
  signInAs(['contacts:read', ...permissions], { roles })
  useToasts.setState({ items: [] })
  openWith({ id: String(CONTACT_ID) })
  const asked = serve({ [`GET ${PATH}`]: contactRecord(), [`GET ${PATH}/notes`]: [], ...routes })
  await renderUi(<ContactScreen />)
  await screen.findByText('marcos@example.com')
  return asked
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) => fireEvent.press(button(name))
const choose = async (name: string) => {
  await press('Abrir menu')
  await fireEvent.press(await screen.findByRole('button', { name }))
}
const notices = () => useToasts.getState().items.map(({ tone, text }) => `${tone}: ${text}`)

test('who may only see contacts has nothing to change them with', async () => {
  const asked = await open([])
  expect(screen.getByText('Marcos Antunes')).toBeOnTheScreen()
  for (const name of ['Editar contato', 'Abrir menu', 'Mudar a foto', 'Nova nota'])
    expect(screen.queryByRole('button', { name })).toBeNull()
  // The notes are not even asked for.
  expect(screen.queryByText('Notas')).toBeNull()
  expect(asked.map(({ what }) => what)).toEqual([`GET ${PATH}`])
})

test('the menu only has what the person may do', async () => {
  await open(['contacts:block'])
  await press('Abrir menu')
  expect(openOptions()).toEqual(['Bloquear'])
})

test('blocking asks first, and then the page tells it', async () => {
  const asked = await open(['contacts:block'], {
    [`PUT ${PATH}/block`]: contactRecord({ enabled: false })
  })
  await choose('Bloquear')
  expect(await screen.findByText('Bloquear contato')).toBeOnTheScreen()
  expect(asked.map(({ what }) => what)).not.toContain(`PUT ${PATH}/block`)
  await press('Bloquear')
  await screen.findByText('Bloqueado')
  expect(asked.at(-1)).toMatchObject({ what: `PUT ${PATH}/block`, body: { enabled: false } })
  expect(notices()).toEqual(['success: Contato bloqueado com sucesso'])
})

test('a change whose answer did not arrive is said, and the contact is read again instead of changed twice', async () => {
  const asked = await open(['contacts:block'], {
    [`PUT ${PATH}/block`]: () => {
      throw new Dropped()
    }
  })
  await choose('Bloquear')
  await fireEvent.press(await screen.findByRole('button', { name: 'Bloquear' }))
  await waitFor(() => expect(notices()[0]).toMatch(/^error: Sem resposta do Vjud/))
  await waitFor(() => expect(asked.at(-1)?.what).toBe(`GET ${PATH}`))
  expect(asked.filter(({ what }) => what.startsWith('PUT'))).toHaveLength(1)
})

describe('writing to them', () => {
  const linked = (ready: object) => ({
    'GET /api/v1/inboxes': [{ id: 1, name: 'Escritório', channel: 'whatsapp', enabled: true }],
    'GET /api/v1/whatsapp/linked-device/1/ready': ready
  })
  const OPEN = `GET /api/v1/whatsapp/contacts/${CONTACT_ID}/open-conversation`

  test('goes straight to the conversation they have by the linked phone', async () => {
    await open(['conversations:write'], {
      ...linked({ ready: true, allowed: true }),
      [OPEN]: { exists: true, uuid: 'antiga' }
    })
    await press('Conversar')
    await waitFor(() => expect(router.navigate).toHaveBeenCalledWith(routes.conversation('antiga')))
  })

  test('without a linked phone opens the form, already for them', async () => {
    await open(['conversations:write'], linked({ ready: false, code: 'unlinked' }))
    await press('Conversar')
    await waitFor(() =>
      expect(router.navigate).toHaveBeenCalledWith(routes.newConversation(CONTACT_ID))
    )
  })
})

describe('deleting', () => {
  const remove = async () => {
    await choose('Excluir contato')
    await fireEvent.press(await screen.findByRole('button', { name: 'Excluir' }))
  }

  test('goes back, wherever the person came from', async () => {
    await open(['contacts:delete'], { [`DELETE ${PATH}`]: true })
    await remove()
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1))
    expect(router.navigate).not.toHaveBeenCalled()
    expect(notices()).toEqual(['success: Excluído com sucesso'])
  })

  test('leaves the conversation too, which was deleted with the contact', async () => {
    await open(['contacts:delete'], { [`DELETE ${PATH}`]: true })
    stack.push({ name: '(abas)' }, { name: 'conversa/[uuid]' }, { name: 'conversa/detalhes' })
    await remove()
    await waitFor(() => expect(router.dismissAll).toHaveBeenCalledTimes(1))
    expect(router.back).not.toHaveBeenCalled()
  })

  test('stays on the page when it is refused', async () => {
    await open(['contacts:delete'], {
      [`DELETE ${PATH}`]: () => {
        throw new Refusal(403, 'Permissão negada')
      }
    })
    await remove()
    await waitFor(() => expect(notices()).toEqual(['error: Permissão negada']))
    expect(router.back).not.toHaveBeenCalled()
  })
})

test('exporting opens the share sheet with a file named after the contact', async () => {
  await open(['contacts:export'])
  await choose('Exportar dados')
  await waitFor(() =>
    expect(shareFile).toHaveBeenCalledWith({
      name: 'Dados de Marcos Antunes.json',
      path: `${PATH}/export`
    })
  )
})

test('taking the photo off asks first and keeps the rest of the record', async () => {
  const asked = await open(['contacts:write'], {
    [`PUT ${PATH}`]: contactRecord({ avatar_url: null })
  })
  await press('Mudar a foto')
  await fireEvent.press(await screen.findByRole('button', { name: 'Remover foto' }))
  await fireEvent.press(await screen.findByRole('button', { name: 'Remover' }))
  await waitFor(() => expect(notices()).toEqual(['success: Foto removida']))
  expect(fieldsOf(asked.at(-1)?.form)).toMatchObject({
    first_name: 'Marcos',
    phone_number: '11900000101',
    avatar_url: ''
  })
})

test('a contact that is gone says so, with a way to try again', async () => {
  signInAs(['contacts:read'])
  openWith({ id: String(CONTACT_ID) })
  serve({
    [`GET ${PATH}`]: () => {
      throw new Refusal(404, 'Usuário não encontrado')
    }
  })
  await renderUi(<ContactScreen />)
  expect(await screen.findByText('Usuário não encontrado')).toBeOnTheScreen()
  expect(button('Tentar novamente')).toBeOnTheScreen()
})

describe('notes', () => {
  const NOTES = 'contact_notes:read'
  const notes = { [`GET ${PATH}/notes`]: [note(2), note(1, { user_id: 8, first_name: 'Rafael' })] }

  test('each one deletes only their own', async () => {
    await open([NOTES, 'contact_notes:delete'], notes)
    await screen.findByText('Nota 1')
    expect(screen.getAllByRole('button', { name: 'Abrir menu' })).toHaveLength(1)
  })

  test('an administrator deletes any', async () => {
    await open([NOTES, 'contact_notes:delete'], notes, ['Admin'])
    await screen.findByText('Nota 1')
    expect(screen.getAllByRole('button', { name: 'Abrir menu' })).toHaveLength(2)
  })

  test('deleting asks first and takes it out of the list', async () => {
    await open([NOTES, 'contact_notes:delete'], { ...notes, [`DELETE ${PATH}/notes/2`]: true })
    await screen.findByText('Nota 2')
    await choose('Excluir nota')
    expect(screen.getByText('Nota 2')).toBeOnTheScreen()
    await fireEvent.press(await screen.findByRole('button', { name: 'Excluir' }))
    await waitFor(() => expect(screen.queryByText('Nota 2')).toBeNull())
    expect(screen.getByText('Nota 1')).toBeOnTheScreen()
  })

  test('one is only saved with something written, and goes as text whatever it has', async () => {
    const asked = await open([NOTES, 'contact_notes:write'], {
      ...notes,
      [`POST ${PATH}/notes`]: note(3)
    })
    await screen.findByText('Nota 2')
    await press('Nova nota')
    const field = await screen.findByPlaceholderText(/^Escreva o que/)
    await fireEvent.changeText(field, '  \n ')
    expect(button('Salvar nota')).toBeDisabled()
    await fireEvent.changeText(field, 'Prefere <b>WhatsApp</b> & e-mail\nde manhã')
    await press('Salvar nota')
    expect(await screen.findByText('Nota 3')).toBeOnTheScreen()
    expect(asked.at(-1)).toMatchObject({
      what: `POST ${PATH}/notes`,
      body: { note: '<p>Prefere &lt;b&gt;WhatsApp&lt;/b&gt; &amp; e-mail<br>de manhã</p>' }
    })
  })

  test('what was typed is still there after the sheet closes, or after the server refuses it', async () => {
    await open([NOTES, 'contact_notes:write'], {
      ...notes,
      [`POST ${PATH}/notes`]: () => {
        throw new Refusal(500, 'Algo deu errado')
      }
    })
    await screen.findByText('Nota 2')
    await press('Nova nota')
    await fireEvent.changeText(await screen.findByPlaceholderText(/^Escreva o que/), 'Liga à tarde')
    await press('Salvar nota')
    await waitFor(() => expect(notices()).toEqual(['error: Algo deu errado']))
    expect(screen.getByDisplayValue('Liga à tarde')).toBeOnTheScreen()
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Fechar' })))
    await waitFor(() => expect(screen.queryByDisplayValue('Liga à tarde')).toBeNull())
    await press('Nova nota')
    expect(await screen.findByDisplayValue('Liga à tarde')).toBeOnTheScreen()
  })
})

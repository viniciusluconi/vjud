import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'

import { queryClient } from '@/api/queries'
import { useToasts } from '@/ui/toast'
import { CONTACT_ID, contactRecord, fieldsOf } from '../../../testes/contatos'
import { renderUi, signInAs } from '../../../testes/render'
import * as navigation from '../../../testes/router'
import { Dropped, Refusal, serve, type Asked } from '../../../testes/server'
import { EditContactScreen } from './EditContactScreen'
import { NewContactScreen } from './NewContactScreen'
import { contactQuery } from './queries'

jest.mock('expo-router', () => jest.requireActual('../../../testes/router'))
jest.mock('@/features/arquivos/files', () => ({ shareFile: jest.fn() }))

const { openWith, router } = navigation
const PATH = `/api/v1/contacts/${CONTACT_ID}`

beforeEach(() => {
  signInAs(['contacts:read', 'contacts:write'])
  useToasts.setState({ items: [] })
})

const type = (label: string, text: string) =>
  fireEvent.changeText(screen.getByLabelText(label), text)
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }))
const notices = () => useToasts.getState().items.map(({ tone, text }) => `${tone}: ${text}`)

describe('a new contact', () => {
  const open = async (routes: Record<string, unknown> = {}) => {
    openWith()
    const asked = serve(routes)
    await renderUi(<NewContactScreen />)
    return asked
  }

  test('is not sent while something is wrong, and each field says what', async () => {
    const asked = await open()
    await press('Criar')
    expect(screen.getByText('Obrigatório')).toBeOnTheScreen()
    expect(screen.getByText(/^Adicione um e-mail ou um número/)).toBeOnTheScreen()
    // From then on each one is told right as soon as it is.
    await type('Primeiro nome', 'Marcos')
    expect(screen.queryByText('Obrigatório')).toBeNull()
    await type('E-mail', 'marcos@')
    await press('Criar')
    expect(screen.getByText('Endereço de e-mail inválido')).toBeOnTheScreen()
    expect(asked).toEqual([])
  })

  test('is Brazilian until another country is chosen, and opens once it is created', async () => {
    const asked = await open({ 'POST /api/v1/contacts': contactRecord() })
    await type('Primeiro nome', 'Marcos')
    await type('Número de telefone', '11900000101')
    await press('Criar')
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/contatos/[id]',
        params: { id: String(CONTACT_ID) }
      })
    )
    expect(fieldsOf(asked[0]?.form)).toMatchObject({
      first_name: 'Marcos',
      phone_number: '11900000101',
      phone_number_country_code: 'BR',
      country: ''
    })
    expect(notices()).toEqual(['success: Alterações salvas'])
  })

  test('refused by the server stays on the screen as it was typed', async () => {
    await open({
      'POST /api/v1/contacts': () => {
        throw new Refusal(400, 'Já existe outro contato com o mesmo e-mail')
      }
    })
    await type('Primeiro nome', 'Marcos')
    await type('E-mail', 'marcos@example.com')
    await press('Criar')
    await waitFor(() =>
      expect(notices()).toEqual(['error: Já existe outro contato com o mesmo e-mail'])
    )
    expect(screen.getByDisplayValue('marcos@example.com')).toBeOnTheScreen()
    expect(router.replace).not.toHaveBeenCalled()
  })

  test('whose answer did not arrive is not created again by itself, and the person is told to look', async () => {
    const asked = await open({
      'POST /api/v1/contacts': () => {
        throw new Dropped()
      }
    })
    await type('Primeiro nome', 'Marcos')
    await type('E-mail', 'marcos@example.com')
    await press('Criar')
    await waitFor(() =>
      expect(notices().at(-1)).toBe(
        'warning: Veja na lista se o contato foi criado antes de tentar de novo.'
      )
    )
    expect(asked).toHaveLength(1)
  })

  test('asks before being closed with something typed, and only then', async () => {
    await open()
    expect(navigation.guard).toBeNull()
    await type('Primeiro nome', 'Marcos')
    const repeat = jest.fn()
    await act(async () => void navigation.guard?.({ repeat }))
    await fireEvent.press(await screen.findByRole('button', { name: 'Continuar escrevendo' }))
    await waitFor(() => expect(screen.queryByText(/^Descartar o que/)).toBeNull())
    expect(repeat).not.toHaveBeenCalled()
    await act(async () => void navigation.guard?.({ repeat }))
    await fireEvent.press(await screen.findByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(repeat).toHaveBeenCalledTimes(1))
  })
})

describe('changing a contact', () => {
  test('starts from what is in the server now, not from what the app remembered', async () => {
    openWith({ id: String(CONTACT_ID) })
    const stored = contactRecord({ phone_number: '11900000999' })
    const asked = serve({
      [`GET ${PATH}`]: stored,
      [`PUT ${PATH}`]: ({ form }: Asked) => ({ ...stored, last_name: fieldsOf(form).last_name })
    })
    queryClient.setQueryData(contactQuery(CONTACT_ID).queryKey, contactRecord(), {
      updatedAt: Date.now() - 1000
    })
    await renderUi(<EditContactScreen />)
    expect(screen.queryByDisplayValue('11900000101')).toBeNull()
    expect(await screen.findByDisplayValue('11900000999')).toBeOnTheScreen()

    await type('Sobrenome', 'Antunes Neto')
    await press('Salvar')
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1))
    expect(fieldsOf(asked.at(-1)?.form)).toEqual({
      first_name: 'Marcos',
      last_name: 'Antunes Neto',
      email: 'marcos@example.com',
      phone_number: '11900000999',
      phone_number_country_code: 'BR',
      country: 'BR',
      avatar_url: '/uploads/foto-de-agora'
    })
  })

  test('does not guess the country of a number kept without one', async () => {
    openWith({ id: String(CONTACT_ID) })
    const stored = contactRecord({
      phone_number: '351912345678',
      phone_number_country_code: null
    })
    const asked = serve({ [`GET ${PATH}`]: stored, [`PUT ${PATH}`]: stored })
    await renderUi(<EditContactScreen />)
    await screen.findByDisplayValue('351912345678')
    await type('Sobrenome', 'Lima')
    await press('Salvar')
    await waitFor(() => expect(router.back).toHaveBeenCalled())
    expect(fieldsOf(asked.at(-1)?.form)).toMatchObject({
      phone_number: '351912345678',
      phone_number_country_code: ''
    })
  })

  test('without being able to read the contact, says why instead of opening empty', async () => {
    openWith({ id: String(CONTACT_ID) })
    serve({
      [`GET ${PATH}`]: () => {
        throw new Refusal(403, 'Permissão negada')
      }
    })
    await renderUi(<EditContactScreen />)
    expect(await screen.findByText('Permissão negada')).toBeOnTheScreen()
    expect(screen.queryByLabelText('Primeiro nome')).toBeNull()
  })
})

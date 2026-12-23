import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native'

import { contactRecord } from '../../../testes/contatos'
import { renderUi, signInAs } from '../../../testes/render'
import { openWith, router } from '../../../testes/router'
import { Refusal, serve, type Asked } from '../../../testes/server'
import { ContactsScreen } from './ContactsScreen'

jest.mock('expo-router', () => jest.requireActual('../../../testes/router'))

const LIST = 'GET /api/v1/contacts'

const contact = (id: number, name: string) =>
  contactRecord({ id, first_name: name, last_name: '', email: `${name.toLowerCase()}@example.com` })

const people = [contact(1, 'Ana'), contact(2, 'Bia'), contact(3, 'Caio')]

/** One contact per page, as if the list were long. */
const inPages = ({ query }: Asked) => ({
  results: people.slice(Number(query.page) - 1, Number(query.page)),
  total: people.length,
  total_pages: people.length,
  page: Number(query.page),
  per_page: 1
})

const everyone = { results: people, total: 3, total_pages: 1, page: 1, per_page: 30 }

async function open(reply: unknown, permissions = ['contacts:read_all', 'contacts:read']) {
  signInAs(permissions)
  openWith()
  const asked = serve({ [LIST]: reply })
  await renderUi(<ContactsScreen />)
  return asked
}

const type = async (text: string) => {
  await fireEvent.changeText(screen.getByLabelText(/^Pesquisar por nome/), text)
}
const reachEnd = () =>
  act(async () => {
    screen.getByTestId('contatos').props.onEndReached()
  })

test('a touch opens the contact, for who may see them', async () => {
  await open(everyone)
  await fireEvent.press(await screen.findByText('Ana'))
  expect(router.navigate).toHaveBeenCalledWith({ pathname: '/contatos/[id]', params: { id: '1' } })
  expect(screen.queryByRole('button', { name: 'Novo contato' })).toBeNull()
})

test('the next pages come as the list ends, each contact once', async () => {
  const asked = await open((request: Asked) =>
    // Someone created a contact meanwhile, and the second page brings again the last of the first.
    request.query.page === '2'
      ? { ...inPages(request), results: [people[0], people[1]] }
      : inPages(request)
  )
  await screen.findByText('Ana')
  await reachEnd()
  await screen.findByText('Bia')
  await reachEnd()
  await screen.findByText('Caio')
  await reachEnd()
  expect(screen.getAllByText('Ana')).toHaveLength(1)
  expect(asked.map(({ query }) => query.page)).toEqual(['1', '2', '3'])
})

test('searching waits for three letters and looks in the name, the e-mail and the phone', async () => {
  const asked = await open(({ query }: Asked) =>
    query.filters ? { ...everyone, results: [people[1]], total: 1 } : everyone
  )
  await screen.findByText('Ana')
  await type('bi')
  expect(screen.getByText('Insira pelo menos 3 caracteres para pesquisar.')).toBeOnTheScreen()
  await type('bia ')
  await waitFor(() => expect(screen.queryByText('Ana')).toBeNull())
  expect(screen.getByText('Bia')).toBeOnTheScreen()
  expect(asked).toHaveLength(2)
  const { logic, rules } = JSON.parse(asked[1]!.query.filters!)
  expect(logic).toBe('OR')
  expect(rules.map(({ field, value }: Record<string, string>) => [field, value])).toEqual([
    ['email', 'bia'],
    ['phone_number', 'bia'],
    ['full_name', 'bia']
  ])
})

test('the order is chosen by field and by direction', async () => {
  const asked = await open(everyone)
  await screen.findByText('Ana')
  expect(asked[0]?.query).toMatchObject({ order_by: 'users.created_at', order: 'desc' })
  const choose = async (name: string) => {
    await fireEvent.press(screen.getByRole('button', { name: 'Ordenar por' }))
    await fireEvent.press(await screen.findByRole('button', { name }))
  }
  await choose('E-mail')
  await waitFor(() =>
    expect(asked.at(-1)?.query).toMatchObject({ order_by: 'users.email', order: 'desc' })
  )
  await choose('Crescente')
  await waitFor(() =>
    expect(asked.at(-1)?.query).toMatchObject({ order_by: 'users.email', order: 'asc' })
  )
})

test('the contacts come under the letter or the month they are in order of', async () => {
  const dated = (person: (typeof people)[number], created_at: string) => ({ ...person, created_at })
  const written = [
    dated(people[0]!, '2026-08-02T12:00:00Z'),
    { ...dated(people[1]!, '2026-08-01T12:00:00Z'), email: null },
    dated(people[2]!, '2026-05-10T12:00:00Z')
  ]
  await open({ ...everyone, results: written })
  await screen.findByText('Ana')
  const titles = () =>
    within(screen.getByTestId('contatos'))
      .getAllByRole('header')
      .map(({ props }) => props.children)
  expect(titles()).toEqual(['Agosto de 2026', 'Maio de 2026'])
  await fireEvent.press(screen.getByRole('button', { name: 'Ordenar por' }))
  await fireEvent.press(await screen.findByRole('button', { name: 'E-mail' }))
  // Who has no e-mail goes where the iPhone puts what does not begin with a letter.
  await waitFor(() => expect(titles()).toEqual(['A', '#', 'C']))
})

test('nobody found is said, and a refusal too, with a way to try again', async () => {
  await open({ results: [], total: 0, total_pages: 0, page: 1, per_page: 30 })
  expect(await screen.findByText('Nenhum contato encontrado')).toBeOnTheScreen()
})

test('a list that could not be read says why', async () => {
  await open(() => {
    throw new Refusal(403, 'Permissão negada')
  })
  expect(await screen.findByText('Permissão negada')).toBeOnTheScreen()
  expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeOnTheScreen()
})

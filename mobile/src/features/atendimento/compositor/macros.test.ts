import { queryClient } from '@/api/queries'
import type { MacroCompact } from '@/api/types/atendimento'
import { useToasts } from '@/ui/toast'
import { signInAs } from '../../../../testes/render'
import { Refusal, serve } from '../../../../testes/server'
import { applyMacro, describeAction, filterReplies, findReplies, macrosQuery } from './macros'

const macro = (id: number, name: string, change: Partial<MacroCompact> = {}) =>
  ({ id, name, actions: [], has_message_content: true, ...change }) as MacroCompact
const action = (type: string, value: string[], names: string[] = []) => ({
  type,
  value,
  display_value: names
})
const SEARCH = 'GET /api/v1/macros/search'
const toasts = () => useToasts.getState().items.map(({ text }) => text)

beforeEach(() => {
  jest.useFakeTimers()
  signInAs(['messages:write', 'conversations:update_tags'])
})
afterEach(() => {
  jest.clearAllTimers()
  jest.useRealTimers()
  useToasts.setState({ items: [] })
})

test('a macro only brings what the person may do, and disappears with nothing left', async () => {
  serve({
    [SEARCH]: [
      macro(1, 'Encerrar', {
        actions: [action('add_tags', ['acordo']), action('set_priority', ['High'])]
      }),
      macro(2, 'Só prioridade', {
        has_message_content: false,
        actions: [action('set_priority', ['High'])]
      }),
      // The server no longer changes the status of a conversation.
      macro(3, 'Só status', { has_message_content: false, actions: [action('set_status', ['2'])] })
    ]
  })
  const { macros } = await queryClient.fetchQuery(macrosQuery('reply'))
  expect(macros).toMatchObject([{ id: 1, actions: [{ type: 'add_tags' }] }])
  expect(macros[0]!.actions).toHaveLength(1)
})

test('quick replies are the macros with a message, for the kind being written', async () => {
  const asked = serve({
    [SEARCH]: [macro(1, '/Boas-vindas'), macro(2, 'Etiquetar', { has_message_content: false })]
  })
  expect((await findReplies('private_note', '')).map(({ id }) => id)).toEqual([1])
  expect((await findReplies('private_note', 'boas')).map(({ id }) => id)).toEqual([1])
  // The whole list was already known: typing asks nothing else.
  expect(asked.map(({ query }) => query)).toEqual([{ view: 'adding_private_note' }])
})

test('with more macros than the server sends at once, what is typed is searched there', async () => {
  const many = Array.from({ length: 30 }, (_, index) => macro(index, `Modelo ${index}`))
  const asked = serve({
    [SEARCH]: ({ query }: { query: Record<string, string> }) =>
      query.q ? [macro(99, 'Acordo parcelado')] : many
  })
  expect((await findReplies('reply', 'aco')).map(({ id }) => id)).toEqual([99])
  expect(asked.at(-1)!.query).toEqual({ view: 'replying', q: 'aco' })
})

test('what begins with the typed text comes first, without minding accents or the slash', () => {
  const names = (typed: string) =>
    filterReplies([macro(1, 'Novo acórdão'), macro(2, '/Acordo'), macro(3, 'Boleto')], typed).map(
      ({ name }) => name
    )
  expect(names('/ACO')).toEqual(['/Acordo', 'Novo acórdão'])
  expect(names('')).toHaveLength(3)
  expect(names('xyz')).toEqual([])
})

test('an action is written in Portuguese, with names in the place of numbers', () => {
  expect(describeAction(action('assign_team', ['3'], ['Cível'])).text).toBe(
    'Atribuir equipe: Cível'
  )
  expect(describeAction(action('set_priority', ['High'])).text).toMatch(/: Alta$/)
  expect(describeAction(action('add_tags', ['acordo', 'urgente'])).value).toBe('acordo, urgente')
})

describe('after the message', () => {
  const APPLY = 'POST /api/v1/conversations/c1/macros/5/apply'

  test('the actions left are asked for, even when there are none, to count the use', async () => {
    const asked = serve({ [APPLY]: true })
    expect(await applyMacro('c1', { id: 5, actions: [] })).toBe(true)
    expect(asked).toMatchObject([{ what: APPLY, body: [] }])
    expect(toasts()).toEqual([])
  })

  test('when only a part was done, or none, the person is told', async () => {
    serve({ [APPLY]: true })
    globalThis.fetch = async () => Response.json({ status: 'success', data: true }, { status: 207 })
    await applyMacro('c1', { id: 5, actions: [action('add_tags', ['a'])] })
    expect(toasts()).toEqual(['Macro parcialmente aplicada'])

    serve({
      [APPLY]: () => {
        throw new Refusal(403, 'Permissão negada para algumas ações de macro')
      }
    })
    expect(await applyMacro('c1', { id: 5, actions: [] })).toBe(false)
    expect(toasts()).toContain('Permissão negada para algumas ações de macro')
  })
})

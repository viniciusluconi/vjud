import { act, screen, waitFor } from '@testing-library/react-native'

import type { MessageMeta } from '@/api/types/atendimento'
import { useSession } from '@/session/store'
import { Text } from '@/ui/Text'
import { conversationRow, lastMessage } from '../../../../testes/conversas'
import { renderUi, signInAs } from '../../../../testes/render'
import { Refusal, serve, type Asked } from '../../../../testes/server'
import {
  askLastMessages,
  contactSaw,
  updateLastMessage,
  useLastMessage,
  watchLastMessages
} from './lastMessages'
import type { RowItem } from './listData'

const ROUTE = 'GET /api/v1/app/last-messages'
const offer = (last_messages: boolean) =>
  useSession.setState({ appInfo: { session: true, oidc: true, push: false, last_messages } })
const settle = () => act(async () => {})
const answer = ({ query }: Asked) => query.uuids!.split(',').map((uuid) => lastMessage(uuid))

/** What is known of the last message of a row, and whether there may be more to know. */
function Known({ row }: { row: RowItem }) {
  const { last, supported } = useLastMessage(row)
  const { status, provider_status: far, contact_last_seen_at: seen } = last ?? {}
  return <Text>{[supported, status, far, seen].join(' ')}</Text>
}
const show = (change: Partial<RowItem> = {}) =>
  renderUi(<Known row={{ ...conversationRow('a'), ...change }} />)

let stop: () => void
beforeEach(() => {
  signInAs(['messages:read'])
  offer(true)
  stop = watchLastMessages()
})
afterEach(() => {
  stop()
  useSession.setState({ appInfo: null })
})

test('what is asked at the same moment goes in one request, and no request asks for too many', async () => {
  const asked = serve({ [ROUTE]: answer })
  askLastMessages(['a', 'b'])
  askLastMessages(['b', 'c'])
  await waitFor(() => expect(asked).toHaveLength(1))
  expect(asked[0]!.query.uuids).toBe('a,b,c')
  await settle()
  askLastMessages(Array.from({ length: 70 }, (_, index) => `c${index}`))
  await waitFor(() => expect(asked).toHaveLength(3))
  expect(asked.slice(1).map(({ query }) => query.uuids!.split(',').length)).toEqual([50, 20])
})

test('a server that does not have it is not asked, and is asked once it says that it does', async () => {
  offer(false)
  const asked = serve({ [ROUTE]: answer })
  askLastMessages(['a'])
  await show()
  expect(screen.getByText(/^false/)).toBeOnTheScreen()
  expect(asked).toEqual([])
  await act(async () => offer(true))
  expect(await screen.findByText(/^true sent/)).toBeOnTheScreen()
  expect(asked).toHaveLength(1)
})

test('who may not read messages does not ask', async () => {
  signInAs(['conversations:read'])
  const asked = serve({ [ROUTE]: answer })
  askLastMessages(['a'])
  await show()
  expect(screen.getByText(/^false/)).toBeOnTheScreen()
  expect(asked).toEqual([])
})

test.each([403, 404])(
  'refused with %i, it is not asked again until the next session',
  async (status) => {
    let broken = true
    const asked = serve({
      [ROUTE]: (request: Asked) => {
        if (broken) throw new Refusal(status, 'Não')
        return answer(request)
      }
    })
    askLastMessages(['a'])
    await show()
    await waitFor(() => expect(screen.getByText(/^false/)).toBeOnTheScreen())
    askLastMessages(['b'])
    await settle()
    expect(asked).toHaveLength(1)

    broken = false
    await act(async () => stop())
    stop = watchLastMessages()
    askLastMessages(['a'])
    expect(await screen.findByText(/^true sent/)).toBeOnTheScreen()
  }
)

test('another failure asks again at the next reading', async () => {
  let broken = true
  const asked = serve({
    [ROUTE]: (request: Asked) => {
      if (broken) throw new Refusal(500, 'Algo deu errado')
      return answer(request)
    }
  })
  askLastMessages(['a'])
  await waitFor(() => expect(asked).toHaveLength(1))
  await settle()
  broken = false
  askLastMessages(['a'])
  await show()
  expect(await screen.findByText(/^true sent/)).toBeOnTheScreen()
})

test('an answer about an older message says nothing of the one the row shows', async () => {
  serve({ [ROUTE]: answer })
  askLastMessages(['a'])
  await show({ last_message_at: '2026-12-22T12:05:00Z' })
  await settle()
  await settle()
  expect(screen.getByText(/^true\s*$/)).toBeOnTheScreen()
})

test('follows what the server says of it afterwards, and nothing said of another message', async () => {
  serve({ [ROUTE]: answer })
  askLastMessages(['a'])
  await show()
  await screen.findByText(/^true sent/)
  const update = (uuid: string, meta: MessageMeta) =>
    act(async () => updateLastMessage({ conversation_uuid: 'a', uuid, meta }))
  await update('outra', { provider_status: 'read' })
  expect(screen.queryByText(/read/)).toBeNull()
  await update('ultima-a', { provider_status: 'delivered' })
  expect(screen.getByText(/^true sent delivered/)).toBeOnTheScreen()
  await act(async () =>
    updateLastMessage({ conversation_uuid: 'a', uuid: 'ultima-a', status: 'failed' })
  )
  // What it does not say stays.
  expect(screen.getByText(/^true failed delivered/)).toBeOnTheScreen()
  await act(async () => contactSaw('a', '2026-12-22T13:00:00Z'))
  expect(screen.getByText(/2026-12-22T13:00:00Z$/)).toBeOnTheScreen()
})

test('what is said while the server answers is newer than the answer', async () => {
  let reply = () => {}
  serve({
    [ROUTE]: (request: Asked) =>
      new Promise((resolve) => {
        reply = () => resolve(answer(request))
      })
  })
  askLastMessages(['a'])
  await show()
  updateLastMessage({
    conversation_uuid: 'a',
    uuid: 'ultima-a',
    meta: { provider_status: 'read' }
  })
  await act(async () => reply())
  expect(await screen.findByText(/^true sent read/)).toBeOnTheScreen()
})

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'

import { queryClient } from '@/api/queries'
import { events } from '@/realtime/events'
import { useToasts } from '@/ui/toast'
import { openOptions, renderUi, signInAs } from '../../../testes/render'
import { openWith, router } from '../../../testes/router'
import { Refusal, serve, type Asked } from '../../../testes/server'
import {
  lookOf,
  notificationsOf,
  notificationsQuery,
  targetOf,
  type AppNotification
} from './notifications'
import { NotificationsScreen } from './NotificationsScreen'
import { statsQuery, watchUnread } from './unread'

jest.mock('expo-router', () => jest.requireActual('../../../testes/router'))

const BASE = '/api/v1/notifications'

const notice = (id: number, fields: Partial<AppNotification> = {}): AppNotification => ({
  id,
  created_at: '2026-12-22T21:32:57.973Z',
  notification_type: 'mention',
  title: `Aviso ${id}`,
  body: 'O pedido está pronto.',
  is_read: false,
  conversation_uuid: `conversa-${id}`,
  message_uuid: '',
  meta: {},
  ...fields
})

/** open draws the list over a server that keeps these notifications, the newest first. */
async function open(kept: AppNotification[], routes: Record<string, unknown> = {}) {
  signInAs(['conversations:read', 'viajud:read'])
  useToasts.setState({ items: [] })
  openWith()
  const find = (id: number) => kept.findIndex((item) => item.id === id)
  const each = Object.fromEntries(
    kept.flatMap(({ id }) => [
      [
        `PUT ${BASE}/${id}/read`,
        (): unknown => {
          kept[find(id)] = { ...kept[find(id)]!, is_read: true }
          return true
        }
      ],
      [`DELETE ${BASE}/${id}`, (): unknown => kept.splice(find(id), 1)]
    ])
  )
  const asked = serve({
    [`GET ${BASE}`]: ({ query }: Asked) =>
      kept.slice(Number(query.offset), Number(query.offset) + Number(query.limit)),
    [`GET ${BASE}/stats`]: () => ({
      unread_count: kept.filter((item) => !item.is_read).length,
      total_count: kept.length
    }),
    [`PUT ${BASE}/read-all`]: () => {
      kept.forEach((item, index) => (kept[index] = { ...item, is_read: true }))
      return true
    },
    [`DELETE ${BASE}`]: () => {
      kept.length = 0
      return true
    },
    ...each,
    ...routes
  })
  await renderUi(<NotificationsScreen />)
  await waitFor(() => expect(queryClient.getQueryData(statsQuery.queryKey)).toBeTruthy())
  return asked
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const action = (element: ReturnType<typeof button>, actionName: string) =>
  fireEvent(element, 'accessibilityAction', { nativeEvent: { actionName } })
const unread = () => queryClient.getQueryData(statsQuery.queryKey)?.unread_count
const notices = () => useToasts.getState().items.map(({ text }) => text)

test('a touch marks as read and opens what it is about, at the message when there is one', async () => {
  const asked = await open([
    notice(3, { message_uuid: 'm1' }),
    notice(2, {
      notification_type: 'court_notice',
      conversation_uuid: null,
      // The reminder of the day's deadlines.
      title: '2 prazos vencem hoje e 1 amanhã',
      meta: { url: '/viajud/intimacoes/eproc' }
    })
  ])
  await fireEvent.press(await screen.findByRole('button', { name: /Aviso 3/ }))
  expect(router.navigate).toHaveBeenCalledWith({
    pathname: '/conversa/[uuid]',
    params: { uuid: 'conversa-3', mensagem: 'm1' }
  })
  expect(asked.map(({ what }) => what)).toContain(`PUT ${BASE}/3/read`)
  // The court's list is a tab: it is under this screen, which leaves.
  await fireEvent.press(button(/2 prazos vencem hoje e 1 amanhã/))
  expect(router.dismissTo).toHaveBeenCalledWith({
    pathname: '/intimacoes',
    params: { tribunal: 'eproc', filtro: undefined }
  })
  await waitFor(() => expect(unread()).toBe(0))
})

test('one that is about nothing the app has is only marked as read', () => {
  expect(targetOf(notice(1, { notification_type: 'automation', conversation_uuid: '' }))).toBeNull()
  expect(
    targetOf(notice(1, { notification_type: 'court_notice', meta: { url: '/reports/overview' } }))
  ).toBeNull()
})

test('marking one as read lowers the count at once', async () => {
  await open([notice(2), notice(1, { is_read: true })])
  const row = await screen.findByRole('button', { name: /^Não lida\. Aviso 2/ })
  await action(row, 'read')
  expect(await screen.findByRole('button', { name: /^Aviso 2/ })).toBeOnTheScreen()
  expect(unread()).toBe(0)
  expect(screen.queryByRole('button', { name: 'Marcar todas como lidas' })).toBeNull()
})

test('what the server refuses comes back, with the reason', async () => {
  await open([notice(1)], {
    [`DELETE ${BASE}/1`]: () => {
      throw new Refusal(500, 'Algo deu errado')
    }
  })
  await action(await screen.findByRole('button', { name: /Aviso 1/ }), 'erase')
  expect(notices()).toEqual(['Algo deu errado'])
  expect(await screen.findByRole('button', { name: /Aviso 1/ })).toBeOnTheScreen()
  expect(unread()).toBe(1)
})

test('deleting everything asks first, and leaves only the way to the settings', async () => {
  const asked = await open([notice(1), notice(2)])
  await screen.findByText('Aviso 1')
  await act(async () => void fireEvent.press(button('Mais ações')))
  expect(openOptions()).toEqual(['Configurações de notificação', 'Excluir tudo'])
  await act(async () => void fireEvent.press(button('Excluir tudo')))
  expect(await screen.findByText('Excluir todas as notificações?')).toBeOnTheScreen()
  expect(asked.map(({ what }) => what)).not.toContain(`DELETE ${BASE}`)
  await fireEvent.press(button('Excluir tudo'))
  expect(await screen.findByText('Nenhuma notificação encontrada')).toBeOnTheScreen()
  expect(unread()).toBe(0)
  expect(screen.queryByRole('button', { name: 'Mais ações' })).toBeNull()
  await fireEvent.press(button('Configurações de notificação'))
  expect(router.navigate).toHaveBeenCalledWith('/conta/avisos')
})

test('a new one arrives by itself, on top, and reading the conversation elsewhere takes it as read', async () => {
  const kept = [notice(1, { is_read: true })]
  await open(kept)
  await screen.findByText('Aviso 1')
  const stop = watchUnread()
  kept.unshift(notice(2))
  events.emit('new_notification', undefined as never)
  expect(await screen.findByRole('button', { name: /^Não lida\. Aviso 2/ })).toBeOnTheScreen()
  expect(screen.getAllByText(/^Aviso \d$/).map(({ props }) => props.children)).toEqual([
    'Aviso 2',
    'Aviso 1'
  ])
  await waitFor(() => expect(unread()).toBe(1))

  kept[0] = notice(2, { is_read: true })
  events.emit('conversation_read', undefined as never)
  await waitFor(() => expect(unread()).toBe(0))
  stop()
})

test('all are marked as read together', async () => {
  await open([notice(2), notice(1)])
  await screen.findByText('Aviso 1')
  await fireEvent.press(button('Marcar todas como lidas'))
  await waitFor(() => expect(screen.queryByRole('button', { name: /Não lida/ })).toBeNull())
  expect(unread()).toBe(0)
})

test('the end of the list brings the next ones, without skipping any after a deletion', async () => {
  await open(Array.from({ length: 45 }, (_, index) => notice(45 - index)))
  let list = await screen.findByText('Aviso 44')
  while (list.type !== 'RCTScrollView') list = list.parent!
  await action(button(/Aviso 45/), 'erase')
  await fireEvent(list, 'endReached')
  const loaded = () => notificationsOf(queryClient.getQueryData(notificationsQuery.queryKey))
  await waitFor(() => expect(loaded()).toHaveLength(44))
  expect(loaded().map(({ id }) => id)).toEqual(Array.from({ length: 44 }, (_, index) => 44 - index))
})

test('each kind has the drawing of the web', () => {
  expect(lookOf('court_notice')).toEqual({ icon: 'gavel-rounded', color: 'primary' })
  expect(lookOf('sla_resolution_breach').icon).toBe('error-outline-rounded')
  expect(lookOf('sla_resolution_warning').icon).toBe('warning-outline-rounded')
  expect(lookOf('something new').icon).toBe('notifications-outline-rounded')
})

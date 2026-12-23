import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'

import { useSession } from '@/session'
import { useToasts } from '@/ui/toast'
import { renderUi, signInAs } from '../../../testes/render'
import { openWith } from '../../../testes/router'
import { Refusal, serve } from '../../../testes/server'
import { NotificationSettingsScreen } from './NotificationSettingsScreen'
import { usePush } from './push'

jest.mock('expo-router', () => jest.requireActual('../../../testes/router'))

const PATH = '/api/v1/notifications/preferences'
const CHANNELS = ['in_app', 'email', 'push']

async function open({
  email = true,
  push = true,
  permissions = ['conversations:read', 'viajud:read'],
  put = true as unknown
} = {}) {
  signInAs(permissions)
  useSession.setState({ appInfo: { session: true, oidc: true, push } })
  usePush.setState({ permission: 'granted', registered: true })
  useToasts.setState({ items: [] })
  openWith()
  const asked = serve({
    [`GET ${PATH}`]: {
      email_enabled: email,
      preferences: ['court_notice', 'mention', 'new_reply'].flatMap((kind) =>
        CHANNELS.map((channel) => ({
          notification_type: kind,
          channel,
          enabled: kind !== 'new_reply'
        }))
      )
    },
    [`PUT ${PATH}`]: put
  })
  await renderUi(<NotificationSettingsScreen />)
  await screen.findByText('Notificações neste iPhone')
  return asked
}

const row = (name: RegExp) => screen.getByRole('button', { name })
const start = (element: Parameters<typeof fireEvent.press>[0]) =>
  act(async () => void fireEvent.press(element))
const toggle = (channel: string) =>
  screen.getByRole('switch', { name: new RegExp(`^Notificações por ${channel} para`) })
const turn = (channel: string, on: boolean) => fireEvent(toggle(channel), 'valueChange', on)

test('each kind says where it arrives', async () => {
  await open()
  expect(row(/^Novas intimações/)).toHaveAccessibleName(
    'Novas intimações dos tribunais, No aplicativo · iPhone e navegador · E-mail'
  )
  expect(row(/^Nova resposta em uma conversa atribuída/)).toHaveAccessibleName(/Desativada$/)
})

test('on a server that does not reach phones the channel is only of browsers, and it says so', async () => {
  await open({ push: false, email: false })
  expect(screen.getByText(/ainda não envia notificações para o iPhone/)).toBeOnTheScreen()
  expect(screen.queryByRole('switch')).toBeNull()
  expect(row(/^Novas intimações/)).toHaveAccessibleName(/No aplicativo · Navegador$/)
  expect(screen.getByText(/notificações por e-mail estão desativadas/)).toBeOnTheScreen()
})

test('nobody sees the kinds that never reach them', async () => {
  await open({ permissions: ['viajud:read'] })
  expect(row(/^Novas intimações/)).toBeOnTheScreen()
  expect(screen.queryByText('Menção em uma conversa')).toBeNull()
  await screen.unmount()
  await open({ permissions: ['conversations:read'] })
  expect(screen.queryByText('Novas intimações dos tribunais')).toBeNull()
})

test('a channel is saved as soon as it is touched', async () => {
  const asked = await open()
  await start(row(/^Menção/))
  await turn('iPhone e navegador', false)
  expect(asked.find(({ what }) => what === `PUT ${PATH}`)?.body).toEqual([
    { notification_type: 'mention', channel: 'push', enabled: false }
  ])
  expect(toggle('iPhone e navegador')).not.toBeChecked()
  expect(useToasts.getState().items[0]?.text).toBe('Alterações salvas')
})

test('a channel the server refuses goes back', async () => {
  await open({
    put: () => {
      throw new Refusal(500, 'Algo deu errado')
    }
  })
  await start(row(/^Menção/))
  await turn('No aplicativo', false)
  await waitFor(() => expect(toggle('No aplicativo')).toBeChecked())
  expect(useToasts.getState().items[0]?.text).toBe('Algo deu errado')
})

test('e-mail cannot be chosen when the office does not have it', async () => {
  await open({ email: false })
  await start(row(/^Menção/))
  expect(toggle('E-mail')).toBeDisabled()
  expect(toggle('E-mail')).not.toBeChecked()
})

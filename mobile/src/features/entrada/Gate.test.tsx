import { act, fireEvent, screen } from '@testing-library/react-native'

import * as session from '@/session'
import { useLock } from '@/session/lock'
import { useSession } from '@/session/store'
import { renderUi } from '../../../testes/render'
import { Gate, LockCover } from './Gate'

jest.mock('expo-local-authentication', () => ({
  AuthenticationType: { FINGERPRINT: 1, FACIAL_RECOGNITION: 2 },
  isEnrolledAsync: async () => true,
  supportedAuthenticationTypesAsync: async () => [2],
  authenticateAsync: jest.fn(async () => ({ success: true }))
}))

const restore = jest.spyOn(session, 'restoreSession')
const retry = jest.spyOn(session, 'retryRestore')
const signOut = jest.spyOn(session, 'signOut')

beforeEach(() => {
  restore.mockReset().mockResolvedValue(undefined)
  retry.mockReset().mockResolvedValue(undefined)
  signOut.mockReset().mockResolvedValue(undefined)
})

test('a locked app asks for Face ID again', async () => {
  useSession.setState({ status: 'locked', notice: '' })
  await renderUi(<Gate />)
  expect(await screen.findByText('Use o Face ID para continuar.')).toBeTruthy()
  await fireEvent.press(screen.getByRole('button', { name: 'Desbloquear' }))
  expect(restore).toHaveBeenCalledTimes(1)
})

test('without an answer from the server it says why, and tries again only when asked', async () => {
  useSession.setState({ status: 'loading', notice: 'O servidor não respondeu.' })
  await renderUi(<Gate />)
  expect(screen.getByText('O servidor não respondeu.')).toBeTruthy()
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }))
  expect(retry).toHaveBeenCalledTimes(1)
})

test('leaving the account from here asks first', async () => {
  useSession.setState({ status: 'locked', notice: '' })
  await renderUi(<Gate />)
  await fireEvent.press(screen.getByRole('button', { name: 'Sair desta conta' }))
  expect(signOut).not.toHaveBeenCalled()
  await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }))
  expect(signOut).not.toHaveBeenCalled()
})

test('coming back after a while covers the app until Face ID agrees', async () => {
  await renderUi(<LockCover />)
  expect(screen.queryByText('Vjud bloqueado')).toBeNull()
  await act(async () => useLock.setState({ locked: true }))
  await fireEvent.press(screen.getByRole('button', { name: 'Desbloquear' }))
  expect(screen.queryByText('Vjud bloqueado')).toBeNull()
})

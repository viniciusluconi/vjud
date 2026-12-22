import { useQuery } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'

import { ApiError } from '@/api/errors'
import { queryClient } from '@/api/queries'
import { useNetwork } from '@/realtime/network'
import { renderUi } from '../../testes/render'
import { ErrorNote, QueryView } from './states'
import { Text } from './Text'

const read = jest.fn()

function List() {
  const query = useQuery({ queryKey: ['teste'], queryFn: read })
  return <QueryView query={query}>{(data: string) => <Text>{data}</Text>}</QueryView>
}

beforeEach(() => {
  queryClient.clear()
  read.mockReset()
  useNetwork.setState({ online: true })
})

test('shows that it is loading, and then what came', async () => {
  let arrive: (text: string) => void = () => undefined
  read.mockReturnValue(new Promise((resolve) => (arrive = resolve)))
  await renderUi(<List />)
  expect(screen.getByRole('progressbar', { name: 'Carregando' })).toBeTruthy()
  await act(async () => arrive('36 intimações'))
  expect(await screen.findByText('36 intimações')).toBeTruthy()
})

test("a refusal shows the server's words and can be tried again", async () => {
  read.mockRejectedValueOnce(new ApiError('server', 'O robô dos tribunais não está respondendo.'))
  await renderUi(<List />)
  expect(await screen.findByText('O robô dos tribunais não está respondendo.')).toBeTruthy()
  expect(read).toHaveBeenCalledTimes(1)
  read.mockResolvedValueOnce('36 intimações')
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }))
  expect(await screen.findByText('36 intimações')).toBeTruthy()
})

test('without connection it says so instead of loading for ever, and reads when it comes back', async () => {
  useNetwork.setState({ online: false })
  read.mockRejectedValueOnce(new ApiError('offline', 'Sem conexão.'))
  await renderUi(<List />)
  expect(await screen.findByText('Sem conexão com a internet')).toBeTruthy()
  read.mockResolvedValueOnce('36 intimações')
  await act(async () => {
    useNetwork.setState({ online: true })
    await queryClient.refetchQueries()
  })
  expect(await screen.findByText('36 intimações')).toBeTruthy()
})

test('what was already read stays on the screen when an update fails', async () => {
  read.mockResolvedValueOnce('36 intimações')
  await renderUi(<List />)
  await screen.findByText('36 intimações')
  read.mockRejectedValueOnce(new ApiError('server', 'Falhou.'))
  await act(async () => {
    await queryClient.refetchQueries()
  })
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2))
  expect(screen.getByText('36 intimações')).toBeTruthy()
})

test('what the person cancelled is not an error to show', async () => {
  await renderUi(<ErrorNote error={new ApiError('canceled', '')} />)
  expect(screen.queryByRole('alert')).toBeNull()
})

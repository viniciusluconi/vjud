import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import type { Ref } from 'react'

import { ApiError } from '@/api/errors'
import { queryClient } from '@/api/queries'
import { t } from '@/i18n'
import { useNetwork } from '@/realtime/network'
import { renderUi } from '../../../testes/render'
import { router } from '../../../testes/router'
import { downloadFile, readText, shareLocalFile } from './files'
import { FileScreen } from './FileScreen'
import { useOpenFile } from './open'

jest.mock('expo-router', () => jest.requireActual('../../../testes/router'))
jest.mock('./files', () => ({
  ...jest.requireActual('./files'),
  downloadFile: jest.fn(),
  readText: jest.fn(),
  shareLocalFile: jest.fn(async () => undefined)
}))

const mockGoTo = jest.fn(async () => undefined)
const mockFind = jest.fn(async () => undefined)

// The viewers are native: what matters is which one is chosen, and what is done with what it tells.
jest.mock('../../../modules/visualizador', () => {
  const { createElement, useImperativeHandle } = jest.requireActual('react')
  const { View } = jest.requireActual('react-native')
  return {
    ...jest.requireActual('../../../modules/visualizador'),
    PdfReader: ({ ref, ...props }: { ref: Ref<unknown> }) => {
      useImperativeHandle(ref, () => ({ goTo: mockGoTo, find: mockFind }))
      return createElement(View, { testID: 'pdf', ...props })
    },
    QuickLook: (props: object) => createElement(View, { testID: 'quicklook', ...props })
  }
})

const download = jest.mocked(downloadFile)

const open = (name: string) => {
  useOpenFile.setState({ file: { name, path: `/api/v1/viajud/arquivos?caminho=${name}` } })
  download.mockResolvedValue(`file:///cache/arquivos/1/${encodeURIComponent(name)}`)
}

beforeEach(() => {
  download.mockReset()
  queryClient.clear()
  useNetwork.setState({ online: true })
})

test('a link from outside has no file to show, and nothing is asked', async () => {
  useOpenFile.setState({ file: null })
  await renderUi(<FileScreen />)
  expect(screen.getByText(t('app.file.notFound'))).toBeOnTheScreen()
  expect(download).not.toHaveBeenCalled()
})

describe('while the file arrives', () => {
  test('it tells how much came, and the person can give up', async () => {
    open('autos.pdf')
    let given: AbortSignal | undefined
    download.mockImplementation((_, options) => {
      given = options?.signal
      options?.onProgress?.(0.42)
      return new Promise(() => undefined)
    })
    const view = await renderUi(<FileScreen />)
    expect(screen.getByRole('progressbar')).toHaveAccessibilityValue({ now: 42 })
    expect(screen.getByText('Baixando… 42%')).toBeOnTheScreen()
    expect(screen.queryByLabelText('Compartilhar')).toBeNull()

    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }))
    expect(router.back).toHaveBeenCalled()
    await view.unmount()
    expect(given?.aborted).toBe(true)
  })
})

describe('a PDF', () => {
  test('opens in the reader, with its pages and the search', async () => {
    open('inicial.pdf')
    await renderUi(<FileScreen />)
    await fireEvent(await screen.findByTestId('pdf'), 'load', 37)
    await fireEvent(screen.getByTestId('pdf'), 'page', 2)
    expect(screen.getByLabelText('Página 2 de 37')).toBeOnTheScreen()
    await fireEvent.press(screen.getByLabelText('Buscar no documento'))
    expect(mockFind).toHaveBeenCalled()
  })

  test('goes to a page that exists, whatever was written', async () => {
    open('inicial.pdf')
    await renderUi(<FileScreen />)
    await fireEvent(await screen.findByTestId('pdf'), 'load', 37)
    for (const [written, page] of [
      ['12', 12],
      ['99', 37],
      ['0', 1]
    ] as const) {
      await fireEvent.press(screen.getByLabelText('Página 1 de 37'))
      await fireEvent.changeText(await screen.findByLabelText('Número da página'), written)
      await fireEvent.press(screen.getByRole('button', { name: 'Ir' }))
      await waitFor(() => expect(mockGoTo).toHaveBeenLastCalledWith(page))
    }
  })

  test('with a password goes to the viewer that asks for it', async () => {
    open('protegido.pdf')
    await renderUi(<FileScreen />)
    await fireEvent(await screen.findByTestId('pdf'), 'fail', 'locked')
    expect(screen.getByTestId('quicklook')).toBeOnTheScreen()
    expect(screen.queryByTestId('pdf')).toBeNull()
  })

  test('that is damaged can still be shared', async () => {
    open('quebrado.pdf')
    await renderUi(<FileScreen />)
    await fireEvent(await screen.findByTestId('pdf'), 'fail', 'damaged')
    expect(screen.getByText('Prévia indisponível')).toBeOnTheScreen()
    await fireEvent.press(screen.getAllByRole('button', { name: 'Compartilhar' }).at(-1)!)
    expect(shareLocalFile).toHaveBeenCalledWith('file:///cache/arquivos/1/quebrado.pdf')
  })
})

test('a text is read as it was written', async () => {
  open('pacote.md')
  jest.mocked(readText).mockResolvedValue('# Pacote\n\n- Sistema: projudi')
  await renderUi(<FileScreen />)
  expect(await screen.findByText('# Pacote\n\n- Sistema: projudi')).toBeOnTheScreen()
})

test('a text the app cannot read goes to the iPhone viewer', async () => {
  open('antigo.txt')
  jest.mocked(readText).mockRejectedValue(new Error('encoding'))
  await renderUi(<FileScreen />)
  expect(await screen.findByTestId('quicklook')).toBeOnTheScreen()
})

test('any other file goes to the iPhone viewer, and what it does not know can be shared', async () => {
  open('minuta.docx')
  await renderUi(<FileScreen />)
  await fireEvent(await screen.findByTestId('quicklook'), 'fail')
  expect(screen.getByText('Prévia indisponível')).toBeOnTheScreen()
})

describe('when the file does not come', () => {
  test('a file that is gone does not offer another try', async () => {
    open('sumiu.pdf')
    download.mockRejectedValue(new ApiError('notFound', 'O arquivo não está mais disponível.'))
    await renderUi(<FileScreen />)
    expect(await screen.findByText('O arquivo não está mais disponível.')).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: 'Tentar novamente' })).toBeNull()
  })

  test('without internet it says so, and tries again when asked', async () => {
    open('inicial.pdf')
    await act(async () => useNetwork.setState({ online: false }))
    download.mockRejectedValueOnce(new ApiError('offline', 'Sem internet'))
    await renderUi(<FileScreen />)
    const again = await screen.findByRole('button', { name: 'Tentar novamente' })
    expect(screen.getAllByText('Sem conexão com a internet').length).toBeGreaterThan(0)
    await fireEvent.press(again)
    expect(await screen.findByTestId('pdf')).toBeOnTheScreen()
  })
})

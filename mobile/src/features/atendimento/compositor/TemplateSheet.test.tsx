import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native'
import * as DocumentPicker from 'expo-document-picker'

import { ApiError } from '@/api/errors'
import type { Media } from '@/api/types/atendimento'
import { useToasts } from '@/ui/toast'
import { renderUi, signInAs } from '../../../../testes/render'
import { serve } from '../../../../testes/server'
import { answer, conversation, CONVERSATION, ME } from '../conversa/testMessages'
import { sendTemplate } from './TemplateSheet'
import { uploadFile } from './upload'

jest.mock('./upload', () => ({
  keepFile: jest.fn(async (file: object) => file),
  uploadFile: jest.fn()
}))
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }))

const SEND = `POST /api/v1/conversations/${CONVERSATION}/messages`
const upload = jest.mocked(uploadFile)
const invoice = { name: 'fatura.pdf', uri: 'file:///fatura.pdf', size: 1000 }

const template = (id: number, name: string, header_type: string) => ({
  id,
  name,
  language: 'pt_BR',
  status: 'APPROVED',
  category: 'UTILITY',
  header_type,
  component_types: ['HEADER', 'BODY'],
  body_content: 'Segue a fatura de {{1}}.',
  buttons: []
})

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) => userEvent.press(button(name))
const attached = () => screen.queryByRole('button', { name: 'Remover anexo: fatura.pdf' })

async function open() {
  signInAs(ME.permissions)
  const asked = serve({
    'GET /api/v1/whatsapp/templates': [
      template(11, 'fatura', 'DOCUMENT'),
      template(12, 'segunda_via', 'DOCUMENT')
    ],
    [SEND]: answer()
  })
  await renderUi(<></>)
  await act(() => {
    void sendTemplate(conversation())
  })
  await userEvent.press(await screen.findByRole('button', { name: /^fatura/ }))
  await fireEvent.changeText(screen.getByLabelText('{{1}} Corpo'), 'dezembro')
  return asked
}

beforeEach(() => {
  useToasts.setState({ items: [] })
  upload.mockReset()
  upload.mockResolvedValue({ id: 52, filename: invoice.name, size: invoice.size } as Media)
  jest
    .mocked(DocumentPicker.getDocumentAsync)
    .mockResolvedValue({ canceled: false, assets: [invoice] } as never)
})

test('one with a PDF over the text goes with the file of this message', async () => {
  const asked = await open()
  expect(button('Enviar')).toBeDisabled()
  await press('Anexar arquivo (PDF)')
  await waitFor(() => expect(attached()).toBeOnTheScreen())
  expect(upload).toHaveBeenCalledTimes(1)
  await press('Enviar')
  await waitFor(() => expect(asked.at(-1)!.what).toBe(SEND))
  expect(asked.at(-1)!.body).toEqual({
    sender_type: 'agent',
    private: false,
    message: '',
    whatsapp_template_id: 11,
    whatsapp_template_params: { 'body:1': 'dezembro' },
    attachments: [52]
  })
})

test('a file that did not get there is said, and another can be chosen', async () => {
  upload.mockRejectedValueOnce(new ApiError('offline', 'Sem conexão'))
  await open()
  await press('Anexar arquivo (PDF)')
  await waitFor(() =>
    expect(useToasts.getState().items.map(({ text }) => text)).toEqual(['Sem conexão'])
  )
  expect(attached()).toBeNull()
  await press('Anexar arquivo (PDF)')
  await waitFor(() => expect(attached()).toBeOnTheScreen())
})

test('one still going up is given up on with its template', async () => {
  let signal: AbortSignal | undefined
  upload.mockImplementation((_, options) => {
    signal = options?.signal
    return new Promise(() => undefined)
  })
  await open()
  await press('Anexar arquivo (PDF)')
  expect(await screen.findByText('fatura.pdf')).toBeOnTheScreen()
  await press('Voltar')
  expect(signal?.aborted).toBe(true)
  await userEvent.press(await screen.findByRole('button', { name: /^segunda_via/ }))
  expect(attached()).toBeNull()
  expect(button('Anexar arquivo (PDF)')).toBeEnabled()
})

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'

import { queryClient } from '@/api/queries'
import type { CopilotMessage } from '@/api/types/atendimento'
import { useToasts } from '@/ui/toast'
import { conversationOf } from '../../../../../testes/contatos'
import { renderUi, signInAs } from '../../../../../testes/render'
import { openWith, router } from '../../../../../testes/router'
import { Dropped, Refusal, serve, type Asked } from '../../../../../testes/server'
import { contentOf, slotOf } from '../../compositor/drafts'
import { conversationQuery } from '../../queries'
import { chatQuery, setPersona, useJuno } from './chat'
import { JunoScreen } from './JunoScreen'

jest.mock('expo-router', () => jest.requireActual('../../../../../testes/router'))

const UUID = 'c1'
const HISTORY = 'GET /api/v1/ai/copilot/messages'
const ASK = 'POST /api/v1/ai/copilot'
const NOTE = `POST /api/v1/conversations/${UUID}/messages`

const answered = (content: string) => ({ status: 'completed', content })
const approval = {
  run_id: 'r1',
  tool_name: 'andamento',
  tool_display_name: 'Consultar andamento',
  arguments: '{"processo":"0001"}'
}
const history: CopilotMessage[] = [
  { role: 'user', content: 'E agora?' },
  { role: 'assistant', content: '<p>Responder sobre os <strong>honorários</strong>.</p>' }
]

async function open(
  routes: Record<string, unknown> = {},
  permissions = ['messages:write', 'messages:write_private']
) {
  signInAs(permissions)
  useToasts.setState({ items: [] })
  useJuno.setState({ thinking: [], persona: 0 })
  openWith({ uuid: UUID })
  const asked = serve({ [HISTORY]: [], 'GET /api/v1/ai/assistants/compact': [], ...routes })
  queryClient.setQueryData(conversationQuery(UUID).queryKey, conversationOf(UUID))
  await renderUi(<JunoScreen />)
  await waitFor(() => expect(asked.some(({ what }) => what === HISTORY)).toBe(true))
  return asked
}

const button = (name: string) => screen.getByRole('button', { name })
const field = () => screen.findByLabelText('Pergunte qualquer coisa…')
const questions = (asked: Asked[]) => asked.filter(({ what }) => what === ASK)
const notices = () => useToasts.getState().items.map(({ tone, text }) => `${tone}: ${text}`)
const write = async (question: string) => {
  await fireEvent.changeText(await field(), question)
  await fireEvent.press(button('Enviar'))
}

test('a question waits for its answer, one at a time', async () => {
  let answer: (value: unknown) => void = () => undefined
  const asked = await open({ [ASK]: () => new Promise((resolve) => (answer = resolve)) })
  await fireEvent.press(await screen.findByRole('button', { name: 'Resumir esta conversa' }))
  expect(await screen.findByLabelText('Pensando…')).toBeOnTheScreen()
  await fireEvent.changeText(await field(), 'Outra')
  expect(button('Enviar')).toBeDisabled()
  await act(async () => answer(answered('<p>Um acordo.</p>')))
  expect(await screen.findByText('Um acordo.')).toBeOnTheScreen()
  expect(screen.queryByLabelText('Pensando…')).toBeNull()
  expect(questions(asked).map(({ body }) => body)).toEqual([
    { conversation_uuid: UUID, message: 'Resumir esta conversa' }
  ])
})

test('a question that was not answered goes back to the field, because the server did not keep it', async () => {
  await open({
    [ASK]: () => {
      throw new Refusal(429, 'A IA está ocupada.')
    }
  })
  await write('Qual o prazo?')
  await waitFor(() => expect(screen.getByDisplayValue('Qual o prazo?')).toBeOnTheScreen())
  expect(screen.queryByText('Qual o prazo?')).toBeNull()
  expect(notices()).toHaveLength(1)
})

test('without an answer the chat is read again, and the question is not sent twice', async () => {
  let kept: CopilotMessage[] = []
  const asked = await open({
    [HISTORY]: () => kept,
    [ASK]: () => {
      kept = history
      throw new Dropped()
    }
  })
  await write('E agora?')
  expect(await screen.findByText('honorários')).toBeOnTheScreen()
  expect(questions(asked)).toHaveLength(1)
})

test('whose way of speaking she borrows is chosen in the bar, and goes with the question', async () => {
  const asked = await open({
    'GET /api/v1/ai/assistants/compact': [{ id: 3, name: 'Clara' }],
    [ASK]: answered('Aqui estou.')
  })
  await fireEvent.press(await screen.findByRole('button', { name: 'Juno, Jeito de falar' }))
  await fireEvent.press(await screen.findByRole('button', { name: 'Clara' }))
  expect(await screen.findByRole('button', { name: 'Juno, Fala como Clara' })).toBeOnTheScreen()
  await write('Oi')
  await screen.findByText('Aqui estou.')
  expect(questions(asked)[0]?.body).toEqual({
    conversation_uuid: UUID,
    message: 'Oi',
    assistant_id: 3
  })
})

test('an assistant that was turned off gives way to Juno herself', async () => {
  const asked = await open({
    'GET /api/v1/ai/assistants/compact': [{ id: 3, name: 'Clara' }],
    [ASK]: ({ body }: Asked) => {
      if (body?.assistant_id)
        throw new Refusal(400, 'O assistente selecionado não está disponível.')
      return answered('Aqui estou.')
    }
  })
  await act(async () => setPersona(3))
  await write('Oi')
  await waitFor(() => expect(screen.getByDisplayValue('Oi')).toBeOnTheScreen())
  await fireEvent.press(button('Enviar'))
  expect(await screen.findByText('Aqui estou.')).toBeOnTheScreen()
  expect(questions(asked).map(({ body }) => body?.assistant_id)).toEqual([3, undefined])
})

test('a tool is only used after the person sees what it will do and agrees', async () => {
  const asked = await open({
    [ASK]: { status: 'approval_required', approval },
    'POST /api/v1/ai/tool-runs/r1/approve': answered('Sem novidades.')
  })
  await write('Consulte o andamento')
  expect(await screen.findByText(/"processo": "0001"/)).toBeOnTheScreen()
  expect(asked.some(({ what }) => what.includes('tool-runs'))).toBe(false)
  await fireEvent.press(button('Aprovar e executar'))
  expect(await screen.findByText('Sem novidades.')).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: 'Aprovar e executar' })).toBeNull()
})

test('a tool request that expired leaves the chat, and nothing is used', async () => {
  let kept: CopilotMessage[] = [
    ...history,
    { role: 'user', content: 'Consulte o andamento' },
    { role: 'approval', content: '', approval }
  ]
  await open({
    [HISTORY]: () => kept,
    'POST /api/v1/ai/tool-runs/r1/approve': () => {
      kept = history
      throw new Refusal(404, 'Esta solicitação não está mais disponível.')
    }
  })
  await fireEvent.press(await screen.findByRole('button', { name: 'Aprovar e executar' }))
  await waitFor(() => expect(screen.queryByText('Consulte o andamento')).toBeNull())
  expect(screen.queryByRole('button', { name: 'Aprovar e executar' })).toBeNull()
  expect(notices()).toEqual(['error: Esta solicitação não está mais disponível.'])
})

test('without the history there is nowhere to write, and it can be asked for again', async () => {
  let broken = true
  await open({
    [HISTORY]: () => {
      if (broken) throw new Refusal(500, 'Algo deu errado.')
      return history
    }
  })
  expect(await screen.findByText('Algo deu errado.')).toBeOnTheScreen()
  expect(screen.queryByLabelText('Pergunte qualquer coisa…')).toBeNull()
  broken = false
  await fireEvent.press(button('Tentar novamente'))
  expect(await screen.findByText('E agora?')).toBeOnTheScreen()
  expect(await field()).toBeOnTheScreen()
})

test('what is being read does not take a new question off the screen', async () => {
  let readings = 0
  let answer: (value: unknown) => void = () => undefined
  await open({
    [HISTORY]: () => (readings++ ? new Promise(() => undefined) : history),
    [ASK]: () => new Promise((resolve) => (answer = resolve))
  })
  await screen.findByText('E agora?')
  await act(async () => void queryClient.invalidateQueries({ queryKey: chatQuery(UUID).queryKey }))
  expect(readings).toBe(2)
  await write('E depois?')
  await act(async () => answer(answered('Aguardar.')))
  expect(await screen.findByText('Aguardar.')).toBeOnTheScreen()
  expect(screen.getByText('E depois?')).toBeOnTheScreen()
  expect(screen.getByText('E agora?')).toBeOnTheScreen()
})

test('an assistant that left the office gives way to Juno herself before anything is asked', async () => {
  const asked = await open({
    'GET /api/v1/ai/assistants/compact': [{ id: 5, name: 'Clara' }],
    [ASK]: answered('Aqui estou.')
  })
  await act(async () => setPersona(3))
  await waitFor(() => expect(useJuno.getState().persona).toBe(0))
  await write('Oi')
  await screen.findByText('Aqui estou.')
  expect(questions(asked)[0]?.body).toEqual({ conversation_uuid: UUID, message: 'Oi' })
})

test('an answer goes to the reply, over the conversation, for the person to send', async () => {
  await open({ [HISTORY]: history })
  await fireEvent.press(await screen.findByRole('button', { name: 'Inserir na resposta' }))
  expect(contentOf(slotOf(conversationOf(UUID), 'reply')).text).toBe(
    'Responder sobre os *honorários*.'
  )
  expect(router.dismissTo).toHaveBeenCalledWith({
    pathname: '/conversa/[uuid]',
    params: { uuid: UUID, mensagem: undefined }
  })
})

test('an answer becomes a private note, never a message to the contact', async () => {
  const asked = await open({ [HISTORY]: history, [NOTE]: {} })
  await fireEvent.press(await screen.findByRole('button', { name: 'Adicionar como nota privada' }))
  await waitFor(() => expect(notices()).toEqual(['success: Adicionado como nota privada.']))
  expect(asked.at(-1)).toMatchObject({
    what: NOTE,
    body: { private: true, message: history[1]!.content }
  })
})

test('who may not write has nowhere to put an answer but the clipboard', async () => {
  await open({ [HISTORY]: history }, [])
  expect(await screen.findByRole('button', { name: 'Copiar' })).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: 'Inserir na resposta' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Adicionar como nota privada' })).toBeNull()
})

test('who does not see the sides of the chat hears who said each thing', async () => {
  await open({ [HISTORY]: history })
  expect(await screen.findByLabelText('Você: E agora?')).toBeOnTheScreen()
  // In the bar, and over what she said.
  expect(screen.getAllByText('Juno')).toHaveLength(2)
})

test('clearing the chat asks first', async () => {
  const asked = await open({ [HISTORY]: history, 'DELETE /api/v1/ai/copilot/messages': true })
  const deletions = () => asked.filter(({ what }) => what.startsWith('DELETE'))
  await fireEvent.press(await screen.findByRole('button', { name: 'Limpar chat' }))
  expect(deletions()).toEqual([])
  await fireEvent.press(await screen.findByRole('button', { name: 'Excluir' }))
  await waitFor(() => expect(screen.queryByText('E agora?')).toBeNull())
  expect(deletions().map(({ query }) => query)).toEqual([{ conversation_uuid: UUID }])
})

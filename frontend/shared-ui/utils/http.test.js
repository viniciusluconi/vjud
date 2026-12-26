import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { handleHTTPError, setHTTPErrorMessages, socketURL } from './http'

describe('handleHTTPError', () => {
  beforeAll(() => setHTTPErrorMessages((key) => key))
  afterAll(() => setHTTPErrorMessages((key) => key))

  const messageOf = (error) => handleHTTPError(error).message

  it("gives the server's own reason, with the status it came in", () => {
    const error = { response: { status: 403, data: { status: 'error', message: 'Sem permissão', error_type: 'PermissionException' } } }
    expect(handleHTTPError(error)).toMatchObject({ message: 'Sem permissão', error_type: 'PermissionException', status_code: 403 })
    expect(messageOf({ response: { status: 400, data: { message: 'Inválido' } } })).toBe('Inválido')
  })

  it('tells a server that is down, slow or out of reach apart', () => {
    expect(messageOf({ response: { status: 502, data: null }, request: {} })).toBe('errors.serverDown')
    expect(messageOf({ code: 'ECONNABORTED', message: 'timeout of 10000ms exceeded', request: {} })).toBe('errors.timeout')
    expect(messageOf({ code: 'ERR_NETWORK', message: 'Network Error', request: {} })).toBe('errors.noResponse')
    expect(messageOf({ response: { status: 500, data: '' }, request: {} })).toBe('globals.messages.somethingWentWrong')
  })

  it('keeps the words of an error that is not from a request', () => {
    expect(messageOf(new Error('Sem câmera'))).toBe('Sem câmera')
    expect(messageOf(undefined)).toBe('globals.messages.somethingWentWrong')
  })

  it('says nothing about a request that was called off', () => {
    expect(handleHTTPError({ code: 'ERR_CANCELED' })).toMatchObject({ message: '', canceled: true })
  })
})

describe('socketURL', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('gives the whole address, as safe as the page', () => {
    vi.stubGlobal('window', { location: { protocol: 'https:', host: 'atendimento.example.com' } })
    expect(socketURL('/ws')).toBe('wss://atendimento.example.com/ws')
    vi.stubGlobal('window', { location: { protocol: 'http:', host: 'localhost:9000' } })
    expect(socketURL('/widget/ws')).toBe('ws://localhost:9000/widget/ws')
  })
})

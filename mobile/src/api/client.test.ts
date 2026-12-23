import { api, configureClient, download, fileSource } from './client'
import { ApiError, isUncertain } from './errors'

const SERVER = 'https://vjud.exemplo.invalid'

let online = true
const onUnauthorized = jest.fn()
const fetchMock = jest.fn()

const answer = (status: number, body: unknown) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })

const failure = async (request: Promise<unknown>) => {
  try {
    await request
  } catch (error) {
    return error as ApiError
  }
  throw new Error('it did not fail')
}

beforeEach(() => {
  online = true
  onUnauthorized.mockClear()
  fetchMock.mockReset()
  globalThis.fetch = fetchMock
  configureClient({
    connection: () => ({ server: SERVER, headers: { Authorization: 'Bearer vja_teste' } }),
    isOnline: () => online,
    onUnauthorized
  })
})

test('asks with the session, and never lets iOS keep a cookie', async () => {
  fetchMock.mockResolvedValue(answer(200, { status: 'success', data: [1, 2] }))
  const data = await api.get('/api/v1/viajud/fila', {
    query: { sistema: 'eproc_tjsc', vazio: undefined, busca: 'ação & custas' }
  })
  expect(data).toEqual([1, 2])
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe(
    `${SERVER}/api/v1/viajud/fila?sistema=eproc_tjsc&busca=a%C3%A7%C3%A3o%20%26%20custas`
  )
  expect(init).toMatchObject({
    method: 'GET',
    credentials: 'omit',
    headers: { Authorization: 'Bearer vja_teste' }
  })
})

test('an answer that comes after who asked has left goes to nobody, unless it is of a court', async () => {
  let session = 'Helena'
  let arrive = (_: Response) => {}
  fetchMock.mockImplementation(() => new Promise((resolve) => (arrive = resolve)))
  configureClient({
    connection: () => ({ server: SERVER, headers: {} }),
    session: () => session,
    isOnline: () => online,
    onUnauthorized
  })
  const heard = jest.fn()
  const askAndLeave = async (status: number, options = {}) => {
    session = 'Helena'
    void api.post('/api/v1/conversations/c1/messages', {}, options).then(heard, heard)
    await Promise.resolve()
    session = 'Rafael'
    arrive(answer(status, { status: 'success', data: 'ok' }))
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  await askAndLeave(200)
  await askAndLeave(400)
  expect(heard).not.toHaveBeenCalled()
  await askAndLeave(200, { outlives: true })
  expect(heard).toHaveBeenCalledWith('ok')
})

test('without connection nothing leaves the phone, so nothing is uncertain', async () => {
  online = false
  const error = await failure(api.post('/api/v1/viajud/protocolos/projudi', {}))
  expect(error.kind).toBe('offline')
  expect(isUncertain(error)).toBe(false)
  expect(fetchMock).not.toHaveBeenCalled()
})

test('a connection lost after an order left is uncertain, and the order is not repeated', async () => {
  fetchMock.mockRejectedValue(new TypeError('Network request failed'))
  const error = await failure(api.post('/api/v1/viajud/protocolos/projudi', {}))
  expect(error.kind).toBe('offline')
  expect(isUncertain(error)).toBe(true)
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('a lost reading is not uncertain: it changed nothing', async () => {
  fetchMock.mockRejectedValue(new TypeError('Network request failed'))
  expect(isUncertain(await failure(api.get('/api/v1/viajud/inicio')))).toBe(false)
})

test('a server that takes too long is given up, and an order stays uncertain', async () => {
  jest.useFakeTimers()
  try {
    fetchMock.mockImplementation(
      (_url, { signal }) =>
        new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(new Error('stop')))
        )
    )
    const request = failure(api.post('/api/v1/viajud/processar', {}, { timeout: 5000 }))
    await jest.advanceTimersByTimeAsync(5000)
    const error = await request
    expect(error.kind).toBe('timeout')
    expect(isUncertain(error)).toBe(true)
  } finally {
    jest.useRealTimers()
  }
})

test("a refusal brings the server's own words", async () => {
  fetchMock.mockResolvedValue(
    answer(409, {
      status: 'error',
      message: 'O responsável mudou. Confira o cadeado atualizado.',
      error_type: 'ConflictException',
      data: null
    })
  )
  const error = await failure(api.post('/api/v1/viajud/processos/1/assumir', {}))
  expect(error).toMatchObject({
    kind: 'input',
    status: 409,
    type: 'ConflictException',
    message: 'O responsável mudou. Confira o cadeado atualizado.'
  })
  expect(isUncertain(error)).toBe(false)
})

test('a page of a proxy is not an answer: an order through it is uncertain', async () => {
  fetchMock.mockResolvedValue(answer(504, '<html>Gateway Timeout</html>'))
  const error = await failure(api.post('/api/v1/viajud/protocolos/projudi', {}))
  expect(error.kind).toBe('server')
  expect(isUncertain(error)).toBe(true)
})

test('a file asked for with a body changes nothing, so nobody is sent to check it', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'))
  expect(isUncertain(await failure(download('/api/v1/viajud/zip', {}, 5000)))).toBe(false)
  fetchMock.mockResolvedValueOnce(answer(504, '<html>Gateway Timeout</html>'))
  expect(isUncertain(await failure(download('/api/v1/viajud/zip', {}, 5000)))).toBe(false)
})

test('too many requests are told in Portuguese, whatever the server says', async () => {
  fetchMock.mockResolvedValue(answer(429, { status: 'error', message: 'Rate limit exceeded' }))
  expect((await failure(api.get('/api/v1/agents/me'))).message).toBe('Muitas solicitações.')
})

test('a refused session is told to who takes care of it', async () => {
  fetchMock.mockResolvedValue(answer(401, { status: 'error', message: 'Sessão inválida' }))
  expect((await failure(api.get('/api/v1/agents/me'))).kind).toBe('unauthorized')
  expect(onUnauthorized).toHaveBeenCalledTimes(1)
})

test('giving up is not an error to show', async () => {
  const controller = new AbortController()
  fetchMock.mockImplementation(
    (_url, { signal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('stop'))))
  )
  const request = failure(api.get('/api/v1/viajud/inicio', { signal: controller.signal }))
  controller.abort()
  expect((await request).kind).toBe('canceled')
})

test("a file of another storage never receives the person's session", () => {
  expect(fileSource('/uploads/abc')).toEqual({
    uri: `${SERVER}/uploads/abc`,
    headers: { Authorization: 'Bearer vja_teste' }
  })
  expect(fileSource(`${SERVER}/uploads/abc`)?.headers).toEqual({
    Authorization: 'Bearer vja_teste'
  })
  expect(fileSource('https://bucket.exemplo.com/abc')?.headers).toEqual({})
  expect(fileSource(`${SERVER}.atacante.com/abc`)?.headers).toEqual({})
  expect(fileSource(' https://atacante.com/abc')?.headers).toEqual({})
})

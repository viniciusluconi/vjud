import { configureClient } from '@/api/client'
import { queryClient } from '@/api/queries'
import { useSession } from '@/session/store'

// Stands in for the server in the tests of a screen.

export interface Asked {
  /** "GET /api/v1/tags" */
  what: string
  query: Record<string, string>
  body: Record<string, unknown> | undefined
  /** A multipart body as it was written, with its files as text. */
  form: string | undefined
}

/** What a route answers: the data, or a function that looks at the request. */
type Reply = unknown | ((asked: Asked) => unknown)

/** Throw it inside a route to refuse the request, as the server does. */
export class Refusal {
  constructor(
    readonly status: number,
    readonly message: string,
    readonly data: unknown = null
  ) {}
}

/** Throw it inside a route to drop the connection before the answer. */
export class Dropped {}

/**
 * serve answers the app's requests by "METHOD /path". It gives back the list of what was asked, in order. A
 * route that is not there fails, so a test sees every request.
 */
export function serve(routes: Record<string, Reply>): Asked[] {
  const asked: Asked[] = []
  configureClient({
    connection: () => ({ server: 'https://vjud.exemplo.invalid', headers: {} }),
    session: () => useSession.getState().credential,
    isOnline: () => true,
    onUnauthorized: () => undefined
  })
  queryClient.clear()
  // Otherwise the cache's timers keep the test run alive.
  queryClient.setQueryDefaults([], { gcTime: Infinity })
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const { pathname, searchParams } = new URL(url)
    const request: Asked = {
      what: `${init.method} ${pathname}`,
      query: Object.fromEntries(searchParams),
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      form: init.body instanceof Uint8Array ? new TextDecoder().decode(init.body) : undefined
    }
    const givenUp = new Promise((_, reject) =>
      init.signal?.addEventListener('abort', () => reject(new Dropped()))
    )
    asked.push(request)
    const reply = routes[request.what]
    try {
      if (reply === undefined) throw new Refusal(404, `There is no route for ${request.what}`)
      const data = await Promise.race([
        typeof reply === 'function' ? reply(request) : reply,
        givenUp
      ])
      return Response.json({ status: 'success', data })
    } catch (error) {
      if (!(error instanceof Refusal)) throw new TypeError('Network request failed')
      const { status, message, data } = error
      return Response.json({ status: 'error', message, data }, { status })
    }
  }) as typeof fetch
  return asked
}

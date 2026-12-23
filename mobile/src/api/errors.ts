import { t } from '@/i18n'

export type ErrorKind =
  | 'offline'
  | 'timeout'
  | 'canceled'
  | 'unauthorized'
  | 'forbidden'
  | 'notFound'
  | 'input'
  /** Too many requests in a short time. */
  | 'busy'
  | 'server'

interface Details {
  status?: number
  /** The server's `error_type`. */
  type?: string
  data?: unknown
  /**
   * The request left the phone and no answer came back: the server may have done what was asked. An
   * order to a court is never sent again after this.
   */
  uncertain?: boolean
}

/** ApiError is every failure of a request, with a message ready for the person. */
export class ApiError extends Error {
  readonly kind: ErrorKind
  readonly status?: number
  readonly type?: string
  readonly data?: unknown
  readonly uncertain: boolean

  constructor(
    kind: ErrorKind,
    message: string,
    { status, type, data, uncertain = false }: Details = {}
  ) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
    this.type = type
    this.data = data
    this.uncertain = uncertain
  }
}

export const isApiError = (error: unknown): error is ApiError => error instanceof ApiError

export const isCanceled = (error: unknown) => isApiError(error) && error.kind === 'canceled'
export const isOffline = (error: unknown) => isApiError(error) && error.kind === 'offline'
export const isUncertain = (error: unknown) => isApiError(error) && error.uncertain

export function kindOfStatus(status: number): ErrorKind {
  if (status === 401) return 'unauthorized'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'notFound'
  if (status === 429) return 'busy'
  if (status >= 400 && status < 500) return 'input'
  return 'server'
}

/** errorMessage is what to tell the person about any error; empty when they gave up themselves. */
export function errorMessage(error: unknown): string {
  if (typeof error === 'string') return error
  if (isCanceled(error)) return ''
  if (isApiError(error) && error.message) return error.message
  return t('globals.messages.somethingWentWrong')
}

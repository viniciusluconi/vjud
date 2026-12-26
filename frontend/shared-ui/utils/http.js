// What is said when the server gives no reason of its own. English until the app sets its language's.
let messages = {
  unknown: 'Unknown error',
  noResponse: 'No response from server. Check if you are still connected to internet.',
  timeout: 'The server took too long to respond. Try again in a moment.',
  serverDown: 'The server is unavailable right now. Try again in a moment.'
}

/**
 * Sets the messages handleHTTPError uses when the server gives no reason, from vue-i18n's t function.
 * @param {Function} t - vue-i18n translate function.
 */
export function setHTTPErrorMessages (t) {
  messages = {
    unknown: t('globals.messages.somethingWentWrong'),
    noResponse: t('errors.noResponse'),
    timeout: t('errors.timeout'),
    serverDown: t('errors.serverDown')
  }
}

// What the proxy answers while the app is down.
const SERVER_DOWN_STATUSES = [502, 503, 504]

const reasonWithoutBody = (error) => {
  if (SERVER_DOWN_STATUSES.includes(error.response?.status)) return messages.serverDown
  if (error.response) return messages.unknown
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') return messages.timeout
  if (error.request) return messages.noResponse
  return error.message || messages.unknown
}

/**
 * Handle Axios http error response
 * @param {any} error - Axios error
 * @returns Readable error object
 */
export function handleHTTPError (error) {
  const resp = {
    status: 'error',
    message: messages.unknown,
    error_type: 'GeneralException',
    data: null,
    status_code: error?.response?.status ?? null
  }
  // Request was cancelled by an AbortController Return
  // empty message so toast emitters that read .message show nothing.
  if (error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError') {
    return { ...resp, message: '', canceled: true }
  }
  if (!error) return resp
  const body = error.response?.data
  if (body?.error_type) return { ...body, status_code: resp.status_code }
  return { ...resp, message: body?.message || reasonWithoutBody(error) }
}

/**
 * The full address of one of this site's sockets: browsers from before 2024 refuse a path alone.
 * @param {string} path - Such as "/ws".
 */
export function socketURL (path) {
  const { protocol, host } = window.location
  return `${protocol.replace('http', 'ws')}//${host}${path}`
}

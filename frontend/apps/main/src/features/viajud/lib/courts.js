// How each court's access and list are, from the state the robot reports.

/**
 * accessState sums up the access to a court: `tone` ('done', 'error', 'attention') and an i18n key,
 * with the instant it refers to.
 */
export function accessState(state) {
  if (!state) return { tone: 'attention', key: 'viajud.court.access.unavailable' }
  if (!state.configurado) return { tone: 'attention', key: 'viajud.court.access.missing' }
  // A refused login is not tried again by itself, or only after a pause, so the account is not blocked.
  if (state.suspenso) {
    return state.suspenso.manual
      ? { tone: 'error', key: 'viajud.court.access.stopped' }
      : { tone: 'error', key: 'viajud.court.access.paused', upcoming: state.suspenso.retomar_em }
  }
  if (state.logado) {
    return {
      tone: 'done',
      key: 'viajud.court.access.connected',
      when: state.sessao_confirmada || state.ultimo_login
    }
  }
  if (state.logado === false) return { tone: 'error', key: 'viajud.court.access.failed' }
  if (state.ultimo_login) {
    return { tone: 'attention', key: 'viajud.court.access.lastConfirmed', when: state.ultimo_login }
  }
  return { tone: 'attention', key: 'viajud.court.access.untested' }
}

/**
 * listState sums up a court's list of notices, in the order the agent should hear about it. 'silent' is when
 * what reads the courts did not answer the server: the list is the last one known, and nothing says whether
 * the court has an access. 'partial' is a reading in which the court did not show everything.
 */
export function listState(list) {
  if (list?.navegador === null) return 'silent'
  const browser = list?.navegador || {}
  if (!browser.configurado) return 'missing'
  if (list.atualizando) return 'reading'
  if (browser.suspenso) return 'suspended'
  if (list.auto?.na_fila) return 'queued'
  if (list.mensagem === 'erro') return 'failed'
  if (list.mensagem === 'parcial') return 'partial'
  return list.atualizado_em ? 'read' : 'unread'
}

export const listIsBusy = (list) => Boolean(list?.atualizando || list?.auto?.na_fila)

/**
 * automaticReading tells when the lists are read by themselves next: 'off' when it is turned off in
 * all of them, the nearest instant, or null.
 */
export function automaticReading(lists) {
  const autos = lists.map((list) => list?.auto).filter(Boolean)
  if (autos.length && autos.every((auto) => auto.motivo === 'desligada')) return 'off'
  const next = autos.map((auto) => auto.proxima_auto).filter(Boolean)
  return next.sort((a, b) => new Date(a) - new Date(b))[0] || null
}

/** settingsChanged lists the options that differ from the saved ones, as the API stores them (text). */
export function changedOptions(form, saved) {
  return Object.fromEntries(
    Object.entries(form)
      .map(([key, value]) => [
        key,
        typeof value === 'boolean' ? (value ? '1' : '0') : String(value ?? '')
      ])
      .filter(([key, value]) => value !== String(saved[key] ?? ''))
  )
}

/** courtSecrets is the body that saves a court's access: empty fields keep what is saved. */
export function courtSecrets(system, form) {
  const body = {}
  for (const field of ['usuario', 'senha', 'totp']) {
    if (form[field]) body[`${system}_${field}`] = form[field]
  }
  if (form.url_login !== undefined) body[`${system}_url_login`] = form.url_login.trim()
  return body
}

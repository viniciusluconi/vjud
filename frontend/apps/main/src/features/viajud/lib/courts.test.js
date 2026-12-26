import { describe, expect, it } from 'vitest'
import { accessState, automaticReading, changedOptions, courtSecrets, listState } from './courts'

describe('courts', () => {
  it('puts a stopped login before the last known connection', () => {
    expect(accessState({ configurado: false }).key).toBe('viajud.court.access.missing')
    expect(accessState({ configurado: true, logado: true }).tone).toBe('done')
    expect(accessState({ configurado: true, logado: false }).key).toBe('viajud.court.access.failed')
    expect(accessState({ configurado: true, logado: true, suspenso: { manual: true } }).key).toBe(
      'viajud.court.access.stopped'
    )
    expect(
      accessState({ configurado: true, suspenso: { manual: false, retomar_em: 'x' } }).upcoming
    ).toBe('x')
    expect(accessState({ configurado: true, logado: null }).key).toBe(
      'viajud.court.access.untested'
    )
    expect(accessState(undefined).key).toBe('viajud.court.access.unavailable')
  })

  it('sums up a list', () => {
    const list = (values) => ({ navegador: { configurado: true }, ...values })
    expect(listState(undefined)).toBe('missing')
    expect(listState(list({ atualizando: true }))).toBe('reading')
    expect(listState(list({ mensagem: 'erro' }))).toBe('failed')
    expect(listState(list({ mensagem: 'parcial', atualizado_em: '2026-12-22T10:00:00Z' }))).toBe(
      'partial'
    )
    expect(listState(list({ atualizado_em: '2026-12-22T10:00:00Z' }))).toBe('read')
    expect(listState(list({}))).toBe('unread')
  })

  it('tells what reads the courts being out of reach from a court without an access', () => {
    const last = { atualizado_em: '2026-12-22T10:00:00Z', mensagem: '3 processo(s)' }
    expect(listState({ ...last, navegador: null })).toBe('silent')
    expect(listState({ ...last, navegador: { configurado: false } })).toBe('missing')
  })

  it('finds the next automatic reading', () => {
    expect(automaticReading([{ auto: { motivo: 'desligada' } }])).toBe('off')
    expect(
      automaticReading([
        { auto: { proxima_auto: '2026-12-22T12:00:00Z' } },
        { auto: { proxima_auto: '2026-12-22T11:00:00Z' } }
      ])
    ).toBe('2026-12-22T11:00:00Z')
    expect(automaticReading([])).toBeNull()
  })

  it('sends only what changed, as text', () => {
    const saved = { ocr_ativo: '0', max_docs: '20', a: 'x' }
    expect(changedOptions({ ocr_ativo: true, max_docs: 20, a: 'x' }, saved)).toEqual({
      ocr_ativo: '1'
    })
  })

  it('keeps the saved secrets when a field is empty', () => {
    const form = { usuario: '1', senha: '', totp: '', url_login: ' https://x ' }
    expect(courtSecrets('eproc_tjsc', form)).toEqual({
      eproc_tjsc_usuario: '1',
      eproc_tjsc_url_login: 'https://x'
    })
  })
})

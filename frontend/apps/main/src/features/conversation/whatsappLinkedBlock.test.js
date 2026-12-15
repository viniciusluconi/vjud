import { describe, it, expect } from 'vitest'
import { isLinkedBlocked, linkedBlockLines, restrictionState } from './whatsappLinkedBlock.js'

const t = (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key)
const fmt = (d) => d.toISOString()
const reason = (code) => `conversation.whatsapp.linkedBlocked.reason.${code}`

describe('isLinkedBlocked', () => {
  it('explains only a device that should send but may not', () => {
    expect(isLinkedBlocked(null)).toBe(false)
    expect(isLinkedBlocked({ ready: true, code: '' })).toBe(false)
    // No linked device: the closed 24h window says it all.
    expect(isLinkedBlocked({ ready: false, code: 'unlinked' })).toBe(false)
    expect(isLinkedBlocked({ ready: false, code: 'not_connected' })).toBe(true)
    expect(isLinkedBlocked({ ready: false, code: 'spam_flagged' })).toBe(true)
  })
})

describe('linkedBlockLines', () => {
  it('says a throttle comes back on its own, and when', () => {
    const lines = linkedBlockLines(
      { ready: false, code: 'rate_limited', until: '2026-12-15T11:00:00Z', auto_resume: true },
      t,
      fmt
    )
    expect(lines).toEqual([
      reason('rate_limited'),
      'conversation.whatsapp.linkedBlocked.resumesAt {"time":"2026-12-15T11:00:00.000Z"}',
      'conversation.whatsapp.linkedBlocked.useTemplate'
    ])
  })

  it('says a ban ends at a time and then needs an admin', () => {
    const lines = linkedBlockLines(
      { ready: false, code: 'temporary_ban', until: '2026-12-16T10:00:00Z', auto_resume: false },
      t,
      fmt
    )
    expect(lines[0]).toBe(reason('temporary_ban'))
    expect(lines[1]).toBe(
      'conversation.whatsapp.linkedBlocked.endsAt {"time":"2026-12-16T10:00:00.000Z"}'
    )
    expect(lines[2]).toBe('conversation.whatsapp.linkedBlocked.useTemplate')
  })

  it('says an ended restriction waits for an admin', () => {
    const lines = linkedBlockLines(
      { ready: false, code: 'awaiting_confirmation', kind: 'spam_flagged', auto_resume: false },
      t,
      fmt
    )
    expect(lines).toEqual([
      reason('spam_flagged'),
      reason('awaiting_confirmation'),
      'conversation.whatsapp.linkedBlocked.useTemplate'
    ])
    expect(
      linkedBlockLines({ ready: false, code: 'rate_limited', auto_resume: true }, t, fmt)[1]
    ).toBe('conversation.whatsapp.linkedBlocked.autoResume')
    expect(
      linkedBlockLines({ ready: false, code: 'quality_flagged', auto_resume: false }, t, fmt)[1]
    ).toBe('conversation.whatsapp.linkedBlocked.needsConfirmation')
  })

  it('has nothing to say when the device sends', () => {
    expect(linkedBlockLines({ ready: true }, t, fmt)).toEqual([])
    expect(linkedBlockLines({ ready: false, code: 'unlinked' }, t, fmt)).toEqual([])
  })
})

describe('restrictionState', () => {
  const now = Date.parse('2026-12-15T12:00:00Z')
  const p = 'admin.inbox.whatsapp.linkedDevice.health.'

  it('tells in force, waiting and released apart', () => {
    expect(restrictionState({ ends_at: '2026-12-15T13:00:00Z' }, t, fmt, now)).toBe(
      `${p}inForce {"time":"2026-12-15T13:00:00.000Z"}`
    )
    expect(restrictionState({ ends_at: '2026-12-15T11:00:00Z' }, t, fmt, now)).toBe(`${p}awaiting`)
    expect(
      restrictionState(
        { ends_at: '2026-12-15T13:00:00Z', lifted_at: '2026-12-15T11:30:00Z' },
        t,
        fmt,
        now
      )
    ).toBe(`${p}awaiting`)
    expect(
      restrictionState(
        { ends_at: '2026-12-15T11:00:00Z', resolved_at: '2026-12-15T11:00:00Z', resolved_by: 'auto' },
        t,
        fmt,
        now
      )
    ).toBe(`${p}resolvedAuto {"time":"2026-12-15T11:00:00.000Z"}`)
    expect(
      restrictionState(
        { ends_at: '2026-12-15T11:00:00Z', resolved_at: '2026-12-15T11:45:00Z', resolved_by: 'Ana (user 3)' },
        t,
        fmt,
        now
      )
    ).toBe(`${p}resolvedBy {"name":"Ana (user 3)","time":"2026-12-15T11:45:00.000Z"}`)
  })
})

describe('translations', () => {
  it('has every reason in pt-BR and en-US', async () => {
    const codes = [
      'not_connected', 'check_failed', 'awaiting_confirmation', 'hourly_limit', 'daily_limit',
      'temporary_ban', 'account_banned', 'reachout_timelock', 'spam_flagged', 'policy_blocked',
      'account_locked', 'account_restricted', 'quality_flagged', 'quality_downgraded',
      'rate_limited', 'failure_rate', 'undelivered'
    ]
    for (const lang of ['pt-BR', 'en-US']) {
      const msgs = (await import(`../../../../../../i18n/${lang}.json`)).default
      for (const code of codes) expect(msgs[reason(code)], `${lang} ${code}`).toBeTruthy()
      for (const key of ['title', 'autoResume', 'needsConfirmation', 'useTemplate', 'resumesAt', 'endsAt']) {
        expect(msgs[`conversation.whatsapp.linkedBlocked.${key}`], `${lang} ${key}`).toBeTruthy()
      }
      for (const key of ['throttle', 'restriction', 'inForce', 'awaiting', 'resolvedAuto', 'resolvedBy', 'resume', 'resumeConfirm']) {
        expect(msgs[`admin.inbox.whatsapp.linkedDevice.health.${key}`], `${lang} ${key}`).toBeTruthy()
      }
    }
  })
})

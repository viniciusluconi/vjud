import { describe, expect, it } from 'vitest'
import { bubbleTime, messageSentAt } from './messageTime.js'

const at = (day, hour, minute) => new Date(2026, 11, day, hour, minute).toISOString()

describe('the time of a bubble', () => {
  it('is when the message arrived', () => {
    const message = { created_at: at(25, 8, 5), meta: {} }
    expect(bubbleTime(message, 'pt-BR')).toBe('08:05')
    expect(messageSentAt(message)).toBe(message.created_at)
    expect(bubbleTime({ created_at: at(25, 8, 5) }, 'pt-BR')).toBe('08:05')
  })

  it('is when it was sent, for one that took long to get here', () => {
    expect(bubbleTime({ created_at: at(25, 8, 5), meta: { sent_at: at(25, 7, 40) } }, 'pt-BR')).toBe('07:40')
    const lastNight = { created_at: at(25, 8, 5), meta: { sent_at: at(24, 22, 1) } }
    expect(bubbleTime(lastNight, 'pt-BR')).toBe('24/12, 22:01')
    expect(messageSentAt(lastNight)).toBe(lastNight.meta.sent_at)
  })

  it('is empty without a valid date', () => {
    expect(bubbleTime({}, 'pt-BR')).toBe('')
  })
})

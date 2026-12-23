import { beforeEach, expect, it, vi } from 'vitest'

let urls
beforeEach(() => {
  vi.resetModules()
  urls = []
  vi.stubGlobal('Audio', class {
    constructor(url) {
      urls.push(url)
    }
    load() {}
  })
})

it('loads the default sound when used directly as a click listener', async () => {
  const { initAudioContext } = await import('./useNotificationSound.js')
  initAudioContext(new Event('click'))
  expect(urls).toEqual([expect.stringContaining('notification.mp3')])
})

it('loads the sound the app chose', async () => {
  const { initAudioContext, setNotificationSound } = await import('./useNotificationSound.js')
  setNotificationSound('/message.wav')
  initAudioContext()
  expect(urls).toEqual(['/message.wav'])
})

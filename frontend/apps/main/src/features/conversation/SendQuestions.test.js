// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import texts from '../../../../../../i18n/pt-BR.json'
import SendQuestions from './SendQuestions.vue'

let app
let questions
const settle = async () => {
  for (let i = 0; i < 6; i++) await nextTick()
}
const button = (key) => [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === texts[key])
const click = async (key) => {
  button(key).click()
  await settle()
}

beforeEach(async () => {
  app = createApp(SendQuestions, { contactEmail: 'ana@exemplo.com' })
  app.use(createI18n({ legacy: false, locale: 'pt-BR', messages: { 'pt-BR': texts } }))
  questions = app.mount(document.body.appendChild(document.createElement('div')))
  await settle()
})
afterEach(() => {
  app.unmount()
  document.body.innerHTML = ''
})

it('sends only when the agent says so', async () => {
  let answer = questions.ask('missingTags')
  await settle()
  expect(document.body.textContent).toContain(texts['replyBox.missingTagsTitle'])
  await click('replyBox.sendAnyway')
  expect(await answer).toBe(true)

  answer = questions.ask('missingTags')
  await settle()
  await click('globals.messages.cancel')
  expect(await answer).toBe(false)
})

it('asks one question after the other', async () => {
  const asked = (async () => (await questions.ask('missingTags')) && questions.ask('contactEmail'))()
  await settle()
  await click('replyBox.sendAnyway')
  expect(document.body.textContent).toContain('ana@exemplo.com')
  await click('replyBox.sendAnyway')
  expect(await asked).toBe(true)
})

it('takes leaving the conversation for a no', async () => {
  const answer = questions.ask('contactEmail')
  await settle()
  questions.dismiss()
  expect(await answer).toBe(false)
})

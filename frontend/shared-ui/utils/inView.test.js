// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { keepInPlace, revealFormError } from './inView'

const page = (html) => {
  document.body.innerHTML = html
  return (selector) => document.querySelector(selector)
}
// The simulated browser lays nothing out, so each element says where it is.
const drawn = (el) => {
  el.getClientRects = () => [{}]
  el.scrollIntoView = vi.fn()
  return el
}

afterEach(() => {
  document.body.innerHTML = ''
})

it('keeps the clicked title where it was when what was above it closes', async () => {
  const find = page('<div id="list" style="overflow-y: auto"><section><button>Título</button></section></div>')
  let top = 300
  find('button').getBoundingClientRect = () => ({ top })
  find('#list').scrollTop = 500
  await keepInPlace(find('button'), () => {
    top = -92
  })
  expect(find('#list').scrollTop).toBe(108)
})

it('still makes the change without an element to keep', async () => {
  const change = vi.fn()
  await keepInPlace(null, change)
  expect(change).toHaveBeenCalledOnce()
})

it('goes to the first field with an error that is on the page', async () => {
  const find = page(`
    <input id="other" aria-invalid="true">
    <form>
      <input id="right" aria-invalid="false"><input id="hidden" aria-invalid="true"><input id="wrong" aria-invalid="true">
      <p role="alert">Erro</p><button>Salvar</button>
    </form>`)
  for (const id of ['#other', '#right', '#wrong']) drawn(find(id))
  await revealFormError({ evt: { target: find('form') } })
  expect(document.activeElement).toBe(find('#wrong'))
  expect(find('#wrong').scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
  expect(find('#other').scrollIntoView).not.toHaveBeenCalled()
})

it('shows the message of a field that cannot take the keyboard, sent without an event', async () => {
  const find = page('<form><div><p role="alert">Escolha um evento</p></div></form>')
  drawn(find('p'))
  await revealFormError()
  expect(find('p').scrollIntoView).toHaveBeenCalledOnce()
})

it('does nothing in a form with no error on the page', async () => {
  const find = page('<form><input aria-invalid="true"></form>')
  await expect(revealFormError({ evt: { target: find('form') } })).resolves.toBeUndefined()
})

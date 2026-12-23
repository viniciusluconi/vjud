// Fictitious users stand in for the brand in the widget preview, and lend their picture to assistants.

const preview = () => cy.get('.libredesk-widget-preview')
const shouldLoad = ($img) => expect($img[0].naturalWidth, 'picture width').to.be.greaterThan(0)

describe('Fictitious users', () => {
  const assistantIds = []

  beforeEach(() => {
    cy.viewport(1600, 1000)
    cy.login()
  })

  after(() => {
    cy.login()
    cy.then(() => {
      for (const id of assistantIds) {
        cy.api('DELETE', `/api/v1/ai/assistants/${id}`, null, { failOnStatusCode: false })
      }
    })
  })

  const openPreviewMessages = (config) =>
    cy.createLivechatInbox(config).then((inbox) => {
      cy.visit(`/admin/inboxes/${inbox.id}/edit`)
      preview().contains('button', /^Messages?$/).click()
      preview().contains('button', '2min').should('be.visible')
      return cy.wrap(inbox)
    })

  it('shows the brand in the preview while they are off', () => {
    openPreviewMessages({ fictitious_agents: { enabled: false, count: 4 } }).then((inbox) => {
      preview().contains('button', '2min').should('contain.text', inbox.payload.config.brand_name)
      preview().find('img[src*="/avatars/"]').should('not.exist')
    })
  })

  it('shows a fictitious user in the preview while they are on', () => {
    openPreviewMessages({ fictitious_agents: { enabled: true, count: 4 } }).then((inbox) => {
      preview().contains('button', '2min').should('contain.text', 'Priscila')
        .and('not.contain.text', inbox.payload.config.brand_name)
        .find('img[src$="/avatars/priscila.jpg"]').should('be.visible').and(shouldLoad)

      preview().contains('button', '2min').click()
      preview().find('h3').should('have.text', 'Priscila')
      preview().find('img[src$="/avatars/priscila.jpg"]').should('be.visible')
    })
  })

  it('gives an assistant without a photo the picture of a fictitious user', () => {
    cy.getCookie('csrf_token').then((csrf) => {
      const form = new FormData()
      form.append('data', JSON.stringify({ name: `Assistant ${Date.now()}`, enabled: false }))
      return cy.wrap(
        fetch('/api/v1/ai/assistants', {
          method: 'POST',
          headers: { 'X-CSRFTOKEN': csrf.value },
          body: form
        }).then((response) => response.json())
      )
    }).then(({ data }) => {
      assistantIds.push(data.id)
      expect(data.avatar_url).to.match(/^\/static\/public\/avatars\/(priscila|leandro)\.jpg$/)
      cy.visit(`/admin/ai/assistants/${data.id}/edit`)
      cy.get(`img[src$="${data.avatar_url}"]`).should('be.visible').and(shouldLoad)
    })
  })
})

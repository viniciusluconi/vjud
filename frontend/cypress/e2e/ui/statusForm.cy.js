// Each contact has a single conversation, always open: there are no statuses to manage.
// The statuses API is covered by api/statuses.cy.js.

const oldPath = '/admin/conversations/statuses'

describe('Conversation statuses in the admin', () => {
  beforeEach(() => {
    cy.viewport(1280, 800)
    cy.login()
  })

  it('has no statuses page in the admin menu', () => {
    cy.visit('/admin/conversations/tags')
    cy.get('a[href="/admin/conversations/tags"]').should('be.visible')
    cy.get('a[href="/admin/conversations/shared-views"]').should('exist')
    cy.get(`a[href="${oldPath}"]`).should('not.exist')
  })

  it('takes the old statuses address to the conversation list', () => {
    cy.visit(oldPath)
    cy.location('pathname').should('eq', '/inboxes/all')
    cy.get('button[aria-label="New conversation"]').should('be.visible')
    cy.contains('New status').should('not.exist')
  })

  it('offers no statuses command in the palette', () => {
    cy.visit('/inboxes/all')
    cy.get('button[aria-label="New conversation"]').should('be.visible')
    cy.get('body').trigger('keydown', { key: 'k', code: 'KeyK', ctrlKey: true })
    cy.get('[cmdk-input-wrapper] input').type('macros')
    cy.contains('[role="option"]', 'Macros').should('exist')
    cy.get('[cmdk-input-wrapper] input').clear()
    cy.get('[cmdk-input-wrapper] input').type('status')
    cy.contains('[role="option"]', /^Status(es)?$/).should('not.exist')
  })
})

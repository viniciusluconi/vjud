// ***********************************************
// This example commands.js shows you how to
// create various custom commands and overwrite
// existing commands.
//
// For more comprehensive examples of custom
// commands please read more here:
// https://on.cypress.io/custom-commands
// ***********************************************
//
//
// -- This is a parent command --
// Cypress.Commands.add('login', (email, password) => { ... })
//
//
// -- This is a child command --
// Cypress.Commands.add('drag', { prevSubject: 'element'}, (subject, options) => { ... })
//
//
// -- This is a dual command --
// Cypress.Commands.add('dismiss', { prevSubject: 'optional'}, (subject, options) => { ... })
//
//
// -- This will overwrite an existing command --
// Cypress.Commands.overwrite('visit', (originalFn, url, options) => { ... })

// Real login as the System user. Caches the session (and the csrf_token cookie
// the backend sets on login) across specs so subsequent writes don't 403.
Cypress.Commands.add('login', () => {
  const email = Cypress.env('SYSTEM_EMAIL') || 'System'
  const password = Cypress.env('SYSTEM_PASSWORD') || 'StrongPass!123'
  cy.session(
    'system-agent',
    () => {
      cy.visit('/')
      cy.get('#email').clear().type(email)
      cy.get('#password').clear().type(password, { log: false })
      cy.contains('button', 'Sign in').click()
      cy.url().should('include', '/inboxes')
    },
    {
      cacheAcrossSpecs: true,
      validate() {
        cy.request('/api/v1/agents/me').its('status').should('eq', 200)
      }
    }
  )
  cy.clearLocalStorage('replyBoxMinimized')
})

Cypress.Commands.add('setEmailInboxSection', (section, open) => {
  cy.get(`[data-section="${section}"] > h3 > button`).then(($trigger) => {
    if ($trigger.attr('aria-expanded') !== String(open)) cy.wrap($trigger).click()
  })
})

Cypress.Commands.add('toggleEmailInboxAdvanced', (connection) => {
  cy.setEmailInboxSection(connection, true)
  cy.get(`[data-connection="${connection}"]`).contains('button', 'Advanced').click()
})

Cypress.Commands.add('selectOption', (triggerLabel, optionText) => {
  cy.contains('button[role="combobox"]', triggerLabel).click()
  cy.get('[role="option"]').contains(optionText).click()
})

// Authenticated API request. Writes need the X-CSRFTOKEN header echoing the
// csrf_token cookie the backend set at login, else they are rejected with 403.
// Pass failOnStatusCode: false to assert on error responses.
Cypress.Commands.add('api', (method, path, body, options = {}) => {
  return cy.getCookie('csrf_token').then((cookie) => {
    const { headers, ...rest } = options
    return cy.request({
      method,
      url: path,
      body,
      ...rest,
      headers: {
        ...(cookie ? { 'X-CSRFTOKEN': cookie.value } : {}),
        ...headers
      }
    })
  })
})

// Conversations are never resolved, so the CSAT survey goes out through an automation rule.
// Runs the survey once for a conversation by changing its priority, then drops the rule.
Cypress.Commands.add('sendCsatSurvey', (inboxId, conversationUuid) => {
  cy.api('POST', '/api/v1/automations/rules', {
    name: `Cypress CSAT ${inboxId} ${Date.now()}`,
    description: 'Sends the CSAT survey on a priority change',
    type: 'conversation_update',
    enabled: true,
    events: ['conversation.priority.change'],
    rules: [
      {
        group_operator: 'AND',
        groups: [
          {
            logical_op: 'AND',
            rules: [
              {
                field: 'inbox',
                field_type: 'conversation',
                operator: 'equals',
                value: String(inboxId),
                case_sensitive_match: false
              }
            ]
          }
        ],
        actions: [{ type: 'send_csat', value: [] }]
      }
    ]
  }).then(({ body }) => {
    const ruleId = body.data.id
    cy.api('PUT', `/api/v1/conversations/${conversationUuid}/priority`, { priority: 'High' })
      .its('status')
      .should('eq', 200)
    const surveySent = (attempt = 0) => {
      cy.api('GET', `/api/v1/conversations/${conversationUuid}/messages?page=1`).then(({ body: page }) => {
        if (page.data.results.some((message) => message.meta?.is_csat)) return
        expect(attempt, 'attempts to find the survey in the conversation').to.be.lessThan(20)
        // eslint-disable-next-line cypress/no-unnecessary-waiting -- the rule runs in the background
        cy.wait(500)
        surveySent(attempt + 1)
      })
    }
    surveySent()
    cy.api('DELETE', `/api/v1/automations/rules/${ruleId}`)
  })
})

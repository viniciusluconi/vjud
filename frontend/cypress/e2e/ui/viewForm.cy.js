// Views are created from the command palette, and opened, edited and deleted from the menu of lists over the
// conversations. The filter builder's own steps are covered by sharedViewForm.cy.js, and the API by api/views.cy.js.

const stamp = Date.now()
const viewName = `Cypress user view ${stamp}`
const FIELD = /^Last interaction by$/

const dialog = () => cy.get('[role="dialog"]')

const row = (groupIndex, rowIndex) =>
  dialog()
    .find('[data-cy="filter-group"]')
    .eq(groupIndex)
    .find('[data-cy="filter-row"]')
    .eq(rowIndex)

const pick = (groupIndex, rowIndex, part, optionText) => {
  row(groupIndex, rowIndex).find(`[data-cy="filter-${part}"] button[role="combobox"]`).click()
  cy.get('[role="option"]').contains(optionText).click()
}

const condition = (groupIndex, rowIndex, field, operator, value) => {
  pick(groupIndex, rowIndex, 'field', field)
  pick(groupIndex, rowIndex, 'operator', operator)
  if (value) pick(groupIndex, rowIndex, 'value', value)
}

const awaitFocusedName = () => {
  dialog().should('be.visible')
  dialog().find('input[name="name"]').should('be.focused')
}

const openPalette = (text) => {
  cy.visit('/inboxes/all')
  cy.get('button[aria-label="New conversation"]').should('be.visible')
  cy.get('body').trigger('keydown', { key: 'k', code: 'KeyK', ctrlKey: true })
  cy.get('[cmdk-input-wrapper] input').type(text)
}

const openCreateDialog = () => {
  openPalette('new view')
  cy.contains('[role="option"]', /^New view/).click()
  awaitFocusedName()
}

// The dialog re-renders the name field just after opening and drops whatever was typed until then.
const setName = (value, attempt = 0) => {
  dialog().find('input[name="name"]').type(`{selectall}${value}`)
  dialog()
    .find('input[name="name"]')
    .then(($el) => {
      if ($el.val() !== value && attempt < 5) setName(value, attempt + 1)
    })
}

const save = () => dialog().find('button[type="submit"]').click()

describe('User view form', () => {
  const viewIds = []
  let sentFilters

  const fieldsOf = (group) => group.rules.map((rule) => rule.field)

  const saveAndCheck = (check) => {
    cy.intercept('POST', '**/api/v1/views/me').as('createView')
    save()
    cy.wait('@createView').then(({ request, response }) => {
      expect(response.statusCode).to.eq(200)
      viewIds.push(response.body.data.id)
      check(request.body.filters)
      expect(response.body.data.filters, 'stored as sent').to.deep.eq(request.body.filters)
    })
    dialog().should('not.exist')
  }

  // radix-vue focuses the operator trigger it just unmounted, and Cypress fails on uncaught errors.
  Cypress.on('uncaught:exception', (err) => !err.message.includes("reading 'focus'"))

  beforeEach(() => {
    cy.viewport(1400, 1000)
    cy.login()
  })

  after(() => {
    cy.login()
    cy.then(() => {
      for (const id of viewIds) {
        cy.api('DELETE', `/api/v1/views/me/${id}`, null, { failOnStatusCode: false })
      }
    })
  })

  it('starts with one group holding one blank condition', () => {
    openCreateDialog()

    dialog().find('[data-cy="filter-group"]').should('have.length', 1)
    dialog().find('[data-cy="filter-row"]').should('have.length', 1)
    dialog().contains('Match these rules').should('exist')
    dialog().contains('button', 'ALL').should('exist')
    dialog().contains('button', 'Add condition').should('exist')
    dialog().contains('button', 'Add group').should('exist')
    dialog().find('[aria-label="Remove group"]').should('not.exist')
  })

  it('rejects a submit with no name and no filter', () => {
    cy.intercept('POST', '**/api/v1/views/me').as('createView')

    openCreateDialog()
    save()

    dialog().find('input[name="name"]').should('have.attr', 'aria-invalid', 'true')
    cy.get('@createView.all').should('have.length', 0)
    dialog().should('be.visible')
  })

  it('refuses to save a condition with a field but no operator', () => {
    cy.intercept('POST', '**/api/v1/views/me').as('createView')

    openCreateDialog()
    setName(viewName)
    pick(0, 0, 'field', FIELD)
    save()

    cy.get('@createView.all').should('have.length', 0)
    dialog().should('be.visible')
  })

  it('creates a view from one group holding one condition', () => {
    cy.intercept('POST', '**/api/v1/views/me').as('createView')

    openCreateDialog()
    setName(viewName)
    condition(0, 0, FIELD, /^equals$/, 'Contact')
    save()

    cy.wait('@createView').then(({ request, response }) => {
      expect(response.statusCode).to.eq(200)
      viewIds.push(response.body.data.id)

      const filters = request.body.filters
      sentFilters = filters
      expect(filters, 'filters is an object, not a legacy array').to.be.an('object')
      expect(filters.logic).to.eq('AND')
      expect(filters.rules).to.have.length(1)
      expect(filters.rules[0].logic).to.eq('AND')
      expect(filters.rules[0].rules).to.have.length(1)
      expect(filters.rules[0].rules[0]).to.deep.include({
        model: 'conversations',
        field: 'last_interaction_sender',
        operator: 'equals',
        value: 'contact'
      })
      expect(JSON.stringify(filters), 'no UI-only keys on the wire').to.not.contain('__id')
    })

    dialog().should('not.exist')
  })

  it('lists the saved view in the command palette', () => {
    openPalette(viewName)
    cy.contains('[role="option"]', viewName).should('be.visible')
  })

  it('opens the view from the menu of lists, renames it and deletes it there', () => {
    const renamed = `${viewName} renamed`
    const filters = () => cy.get('[role="group"][aria-label="Filters"]')
    const pickFromListsMenu = (label) => {
      filters().find('button[aria-label="Other lists"]').click()
      cy.contains('[role="menuitem"]', label).click()
    }
    let id

    cy.api('POST', '/api/v1/views/me', { name: `${viewName} menu`, filters: sentFilters }).then(({ body }) => {
      id = body.data.id
      viewIds.push(id)
      cy.intercept('GET', `**/api/v1/views/${id}/conversations*`).as('viewList')
      cy.intercept('PUT', `**/api/v1/views/me/${id}`).as('updateView')
      cy.intercept('DELETE', `**/api/v1/views/me/${id}`).as('deleteView')
    })

    cy.visit('/inboxes/all')
    pickFromListsMenu(`${viewName} menu`)
    cy.wait('@viewList').its('response.statusCode').should('eq', 200)
    filters().contains('button[aria-pressed="true"]', `${viewName} menu`).should('be.visible')

    pickFromListsMenu(`Edit “${viewName} menu”`)
    dialog().find('input[name="name"]').should('have.value', `${viewName} menu`)
    setName(renamed)
    save()
    cy.wait('@updateView').its('response.statusCode').should('eq', 200)
    dialog().should('not.exist')
    filters().contains('button[aria-pressed="true"]', renamed).should('be.visible')

    pickFromListsMenu(`Delete “${renamed}”`)
    cy.get('[role="alertdialog"]').contains('button', 'Delete').click()
    cy.wait('@deleteView').its('response.statusCode').should('eq', 200)
    filters().contains('button', renamed).should('not.exist')
    filters().contains('button', /^All$/).should('have.attr', 'aria-pressed', 'true')
  })

  it('stores the filter exactly as it was sent', () => {
    cy.api('GET', '/api/v1/views/me').then(({ body }) => {
      const saved = body.data.find((view) => view.id === viewIds[0])
      expect(saved.name).to.eq(viewName)
      expect(saved.filters).to.deep.eq(sentFilters)
    })
  })

  it('holds three conditions in one group joined by ALL', () => {
    openCreateDialog()
    setName(`${viewName} three`)
    condition(0, 0, FIELD, /^equals$/, 'Contact')
    dialog().contains('button', 'Add condition').click()
    condition(0, 1, /^Priority$/, /^equals$/, 'High')
    dialog().contains('button', 'Add condition').click()
    condition(0, 2, /^Assign team$/, /^set$/)

    saveAndCheck((filters) => {
      expect(filters.rules, 'still one group').to.have.length(1)
      expect(filters.rules[0].logic).to.eq('AND')
      expect(fieldsOf(filters.rules[0])).to.deep.eq([
        'last_interaction_sender',
        'priority_id',
        'assigned_team_id'
      ])
    })
  })

  it('switches a group to ANY and sends OR', () => {
    openCreateDialog()
    setName(`${viewName} any`)
    condition(0, 0, FIELD, /^equals$/, 'Contact')
    dialog().contains('button', 'Add condition').click()
    condition(0, 1, /^Priority$/, /^equals$/, 'High')
    dialog().contains('button', 'ALL').click()
    dialog().contains('button', 'ANY').should('exist')

    saveAndCheck((filters) => {
      expect(filters.rules[0].logic).to.eq('OR')
      expect(filters.rules[0].rules).to.have.length(2)
    })
  })

  const buildTwoGroups = (name) => {
    openCreateDialog()
    setName(name)
    condition(0, 0, FIELD, /^equals$/, 'Contact')
    dialog().contains('button', 'Add condition').click()
    condition(0, 1, /^Assign team$/, /^set$/)
    dialog().contains('button', 'ALL').click()
    dialog().contains('button', 'ANY').should('exist')
    dialog().contains('button', 'Add group').click()
    dialog().find('[data-cy="filter-group"]').should('have.length', 2)
    condition(1, 0, /^Priority$/, /^equals$/, 'Low')
    dialog().find('[data-cy="filter-group"]').eq(1).contains('button', 'Add condition').click()
    condition(1, 1, FIELD, /^equals$/, 'Agent')
  }

  it('adds a second group and keeps each group its own logic', () => {
    buildTwoGroups(`${viewName} groups`)

    saveAndCheck((filters) => {
      expect(filters.rules, 'two groups').to.have.length(2)
      expect(filters.logic, 'groups joined by AND until toggled').to.eq('AND')
      expect(filters.rules[0].logic, 'first group keeps its ANY').to.eq('OR')
      expect(fieldsOf(filters.rules[0])).to.deep.eq(['last_interaction_sender', 'assigned_team_id'])
      expect(filters.rules[1].logic).to.eq('AND')
      expect(fieldsOf(filters.rules[1])).to.deep.eq(['priority_id', 'last_interaction_sender'])
    })
  })

  it('switches the connector between the two groups to OR', () => {
    buildTwoGroups(`${viewName} connector`)
    dialog().contains('button', 'AND').click()
    dialog().contains('button', 'OR').should('exist')

    saveAndCheck((filters) => {
      expect(filters.logic, 'groups now joined by OR').to.eq('OR')
      expect(filters.rules[0].logic, 'inner logic untouched').to.eq('OR')
      expect(filters.rules[1].logic).to.eq('AND')
    })
  })

  it('removes a group and drops only that group', () => {
    buildTwoGroups(`${viewName} removed`)
    dialog().find('[aria-label="Remove group"]').should('have.length', 2).last().click()
    dialog().find('[data-cy="filter-group"]').should('have.length', 1)

    saveAndCheck((filters) => {
      expect(filters.rules).to.have.length(1)
      expect(filters.rules[0].logic).to.eq('OR')
      expect(fieldsOf(filters.rules[0])).to.deep.eq(['last_interaction_sender', 'assigned_team_id'])
    })
  })
})

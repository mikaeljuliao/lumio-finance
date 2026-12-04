// Comandos customizados do Cypress para o Lumio Finance
Cypress.Commands.add('mockAuthenticatedDashboard', (options = {}) => {
  const user = options.user || {
    id: 'user-e2e-1',
    whatsappId: '5585987237662',
    criadoEm: '2026-12-01T10:00:00.000Z',
  };
  const expenses = options.expenses || [];
  const limits = options.limits || {};

  cy.intercept('GET', '**/api/auth/me', {
    statusCode: 200,
    body: { user },
  }).as('getMe');

  cy.intercept('GET', '**/api/gastos*', {
    statusCode: 200,
    body: expenses,
  }).as('getExpenses');

  cy.intercept('GET', '**/api/limites*', {
    statusCode: 200,
    body: limits,
  }).as('getLimits');

  cy.intercept('GET', '**/socket.io/*', {
    statusCode: 200,
    body: '0{"sid":"mock-sid","upgrades":[],"pingInterval":25000,"pingTimeout":20000}',
  }).as('socketHandshake');
});

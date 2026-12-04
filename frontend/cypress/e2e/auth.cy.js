describe('Fluxo de Autenticação (E2E)', () => {
  it('exibe tela de login quando não autenticado, valida entrada e realiza login até o dashboard', () => {
    cy.intercept('GET', '**/api/auth/me', {
      statusCode: 401,
      body: { error: 'Unauthenticated' },
    }).as('checkAuth');

    cy.intercept('POST', '**/api/auth/login-start', {
      statusCode: 200,
      body: {
        success: true,
        user: {
          id: 'user-e2e-1',
          whatsappId: '5585987237662',
          criadoEm: '2026-12-01T10:00:00.000Z',
        },
        token: 'session-token-e2e',
      },
    }).as('loginStart');

    cy.intercept('GET', '**/api/gastos*', { statusCode: 200, body: [] }).as('getExpenses');
    cy.intercept('GET', '**/api/limites*', { statusCode: 200, body: {} }).as('getLimits');
    cy.intercept('GET', '**/socket.io/*', {
      statusCode: 200,
      body: '0{"sid":"mock-sid","upgrades":[],"pingInterval":25000,"pingTimeout":20000}',
    });

    cy.visit('/');
    cy.wait('@checkAuth');

    cy.contains('Seu Número de WhatsApp').should('be.visible');

    // Tenta enviar número inválido
    cy.get('input[type="tel"]').type('1234');
    cy.contains('button', 'Continuar').click();
    cy.contains('Informe um número de WhatsApp válido com DDD').should('be.visible');

    // Faz login com número válido
    cy.get('input[type="tel"]').clear().type('(85) 98723-7662');
    cy.contains('button', 'Continuar').click();

    cy.wait('@loginStart');
    cy.wait(['@getExpenses', '@getLimits']);

    cy.contains('Resumo Financeiro do Mês').should('be.visible');
    cy.contains('+55 (85) 98723-7662').should('be.visible');
  });

  it('permite encerrar a sessão e retornar à tela de login', () => {
    cy.mockAuthenticatedDashboard();
    cy.intercept('POST', '**/api/auth/logout', {
      statusCode: 200,
      body: { success: true },
    }).as('logout');

    cy.visit('/');
    cy.wait(['@getMe', '@getExpenses', '@getLimits']);

    cy.get('button[title="Encerrar sessão"]').click();
    cy.wait('@logout');

    cy.contains('Seu Número de WhatsApp').should('be.visible');
  });
});

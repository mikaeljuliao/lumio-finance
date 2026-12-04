describe('Gestão de Gastos e Orçamento no Dashboard (E2E)', () => {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const todayIso = `${yyyy}-${mm}-${String(now.getDate()).padStart(2, '0')}`;

  it('permite criar, buscar, editar e excluir um gasto, além de definir o orçamento mensal', () => {
    const initialExpenses = [
      {
        id: 1,
        valor: 50,
        categoria: 'transporte',
        descricao: 'Corrida Uber',
        data: todayIso,
        criadoEm: `${todayIso}T10:00:00.000Z`,
      },
    ];

    cy.mockAuthenticatedDashboard({
      expenses: initialExpenses,
      limits: { geral: 1000 },
    });

    cy.intercept('POST', '**/api/gastos', (req) => {
      req.reply({
        statusCode: 200,
        body: {
          id: 2,
          ...req.body,
          created_at: `${todayIso}T12:00:00.000Z`,
        },
      });
    }).as('createExpense');

    cy.intercept('PUT', '**/api/gastos/2', {
      statusCode: 200,
      body: { success: true },
    }).as('updateExpense');

    cy.intercept('DELETE', '**/api/gastos/2', {
      statusCode: 200,
      body: { success: true },
    }).as('deleteExpense');

    cy.intercept('POST', '**/api/limites', {
      statusCode: 200,
      body: { id: 1, categoria: 'geral', valor: 2500 },
    }).as('saveLimit');

    cy.visit('/');
    cy.wait(['@getMe', '@getExpenses', '@getLimits']);

    // Verifica estado inicial carregado
    cy.contains('Corrida Uber').should('be.visible');
    cy.contains('Dentro do Orçamento').should('be.visible');

    // Criar novo gasto
    cy.contains('button', 'Novo gasto').click();
    cy.get('input[placeholder*="Almoço"]').type('Almoço de equipe');
    cy.get('input[placeholder="Ex: 45,90"]').type('85,00');
    cy.contains('button', 'Salvar Gasto').click();
    cy.wait('@createExpense');
    cy.contains('Almoço de equipe').should('be.visible');

    // Filtrar no histórico
    cy.get('input[aria-label="Buscar gastos por descrição ou categoria"]').type('Almoço');
    cy.contains('Almoço de equipe').should('be.visible');
    cy.contains('Corrida Uber').should('not.exist');
    cy.get('button[aria-label="Limpar busca"]').click();
    cy.contains('Corrida Uber').should('be.visible');

    // Editar o gasto criado
    cy.contains('h4', 'Almoço de equipe')
      .closest('.group')
      .find('button[title="Editar lançamento"]')
      .click({ force: true });
    cy.get('input[placeholder*="Almoço"]').clear().type('Almoço Executivo');
    cy.contains('button', 'Atualizar').click();
    cy.wait('@updateExpense');
    cy.contains('Almoço Executivo').should('be.visible');

    // Excluir o gasto editado
    cy.contains('h4', 'Almoço Executivo')
      .closest('.group')
      .find('button[title="Excluir lançamento"]')
      .click({ force: true });
    cy.contains('button', 'Confirmar Exclusão').click();
    cy.wait('@deleteExpense');
    cy.contains('Almoço Executivo').should('not.exist');

    // Atualizar orçamento mensal
    cy.get('[aria-label="Editar orçamento mensal"]').click();
    cy.get('input[placeholder="Ex: 1.500,00"]').clear().type('2500');
    cy.contains('button', 'Salvar Orçamento').click();
    cy.wait('@saveLimit');
    cy.contains('R$ 2.500,00').should('be.visible');
  });
});

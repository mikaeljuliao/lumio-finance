import { OverviewBanner } from '../../src/components/OverviewBanner';

describe('<OverviewBanner />', () => {
  it('exibe estado inicial quando orçamento mensal não foi definido', () => {
    const onOpenLimitModal = cy.stub().as('openLimit');

    cy.mount(
      <OverviewBanner
        stats={{ total: 250, previousTotal: 0, average: 125, spendingDaysCount: 2, diff: null }}
        limits={{}}
        onOpenLimitModal={onOpenLimitModal}
      />
    );

    cy.contains('Defina seu orçamento').should('be.visible');
    cy.contains('Orçamento mensal não definido').should('be.visible');
    cy.get('[aria-label="Editar orçamento mensal"]').click();
    cy.get('@openLimit').should('have.been.calledOnceWith', 'geral', 0);
  });

  it('exibe alerta de atenção ao atingir 80% do orçamento', () => {
    cy.mount(
      <OverviewBanner
        stats={{ total: 850, previousTotal: 500, average: 212.5, spendingDaysCount: 4, diff: 70 }}
        limits={{ geral: 1000 }}
        onOpenLimitModal={cy.stub()}
      />
    );

    cy.contains('Atenção (80%+ Usado)').should('be.visible');
    cy.contains('Consumo do orçamento (85%)').should('be.visible');
    cy.contains('Ainda Pode Gastar').should('be.visible');
  });

  it('exibe estado de orçamento excedido quando ultrapassa 100%', () => {
    cy.mount(
      <OverviewBanner
        stats={{ total: 1200, previousTotal: 1000, average: 300, spendingDaysCount: 4, diff: 20 }}
        limits={{ geral: 1000 }}
        onOpenLimitModal={cy.stub()}
      />
    );

    cy.contains('Orçamento Excedido').should('be.visible');
    cy.contains('Acima do Orçamento').should('be.visible');
  });
});

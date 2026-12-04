import { LimitModal } from '../../src/components/modals/LimitModal';

describe('<LimitModal />', () => {
  it('valida valor maior que zero ao salvar orçamento mensal', () => {
    const onSave = cy.stub().as('saveLimit');

    cy.mount(
      <LimitModal
        isOpen
        category="geral"
        initialValue=""
        onClose={cy.stub()}
        onSave={onSave}
        onRemove={cy.stub()}
      />
    );

    cy.contains('Definir Orçamento Mensal').should('be.visible');
    cy.get('input[placeholder="Ex: 1.500,00"]').type('0');
    cy.contains('button', 'Salvar Orçamento').click();

    cy.contains('Informe um valor maior que zero, como 500,00.').should('be.visible');
    cy.get('@saveLimit').should('not.have.been.called');
  });

  it('salva e remove limite de categoria corretamente', () => {
    const onSave = cy.stub().resolves().as('saveLimit');
    const onRemove = cy.stub().resolves().as('removeLimit');

    cy.mount(
      <LimitModal
        isOpen
        category="lazer"
        initialValue="300"
        onClose={cy.stub()}
        onSave={onSave}
        onRemove={onRemove}
      />
    );

    cy.get('input[placeholder="Ex: 1.500,00"]').clear().type('450,00');
    cy.contains('button', 'Salvar Limite').click();
    cy.get('@saveLimit').should('have.been.calledOnceWith', 'lazer', 450);

    cy.get('button[title="Remover limite da categoria"]').click();
    cy.get('@removeLimit').should('have.been.calledOnceWith', 'lazer');
  });
});

import { TransactionModal } from '../../src/components/modals/TransactionModal';

describe('<TransactionModal />', () => {
  it('valida valor inválido ao tentar salvar gasto', () => {
    const onSave = cy.stub().as('saveExpense');
    const onClose = cy.stub();

    cy.mount(
      <TransactionModal
        isOpen
        mode="add"
        onClose={onClose}
        onSave={onSave}
      />
    );

    cy.get('input[placeholder*="Almoço"]').type('Café da tarde');
    cy.get('input[placeholder="Ex: 45,90"]').type('0');
    cy.contains('button', 'Salvar Gasto').click();

    cy.contains('Informe um valor válido, como 45,90.').should('be.visible');
    cy.get('@saveExpense').should('not.have.been.called');
  });

  it('envia novo gasto formatado e fecha o modal ao salvar', () => {
    const onSave = cy.stub().resolves().as('saveExpense');
    const onClose = cy.stub().as('closeModal');

    cy.mount(
      <TransactionModal
        isOpen
        mode="add"
        onClose={onClose}
        onSave={onSave}
      />
    );

    cy.get('input[placeholder*="Almoço"]').type('Supermercado semanal');
    cy.get('input[placeholder="Ex: 45,90"]').type('125,50');
    cy.contains('button', 'mercado').click();
    cy.contains('button', 'Salvar Gasto').click();

    cy.get('@saveExpense').should('have.been.calledOnce');
    cy.get('@saveExpense').then((stub) => {
      const payload = stub.getCall(0).args[0];
      expect(payload.descricao).to.equal('Supermercado semanal');
      expect(payload.valor).to.equal(125.5);
      expect(payload.categoria).to.equal('mercado');
    });
    cy.get('@closeModal').should('have.been.calledOnce');
  });

  it('preenche dados existentes no modo de edição', () => {
    const onSave = cy.stub().resolves().as('saveExpense');

    cy.mount(
      <TransactionModal
        isOpen
        mode="edit"
        expense={{
          id: 42,
          descricao: 'Uber Centro',
          valor: 28.9,
          categoria: 'transporte',
          data: '2026-12-03',
        }}
        onClose={cy.stub()}
        onSave={onSave}
      />
    );

    cy.contains('Editar Lançamento').should('be.visible');
    cy.get('input[placeholder*="Almoço"]').should('have.value', 'Uber Centro');
    cy.get('input[placeholder="Ex: 45,90"]').should('have.value', '28,9');
    cy.contains('button', 'Atualizar').should('be.visible');
  });
});

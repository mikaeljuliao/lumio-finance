import { LoginScreen } from '../../src/components/auth/LoginScreen';

describe('<LoginScreen />', () => {
  it('valida número curto antes de enviar para a API', () => {
    const onLoginSuccess = cy.stub().as('loginSuccess');
    cy.mount(<LoginScreen onLoginSuccess={onLoginSuccess} />);

    cy.get('input[type="tel"]').type('12345');
    cy.contains('button', 'Continuar').click();

    cy.contains('Informe um número de WhatsApp válido com DDD').should('be.visible');
    cy.get('@loginSuccess').should('not.have.been.called');
  });

  it('envia login com número válido e chama onLoginSuccess', () => {
    const mockUser = { id: 'u1', whatsappId: '5585987237662' };
    cy.intercept('POST', '**/api/auth/login-start', {
      statusCode: 200,
      body: { success: true, user: mockUser, token: 'mock-session-token' },
    }).as('loginStart');

    const onLoginSuccess = cy.stub().as('loginSuccess');
    cy.mount(<LoginScreen onLoginSuccess={onLoginSuccess} />);

    cy.get('input[type="tel"]').type('(85) 98723-7662');
    cy.contains('button', 'Continuar').click();

    cy.wait('@loginStart')
      .its('request.body')
      .should('deep.equal', { phone: '85987237662' });
    cy.get('@loginSuccess').should('have.been.calledOnceWith', mockUser);
  });
});

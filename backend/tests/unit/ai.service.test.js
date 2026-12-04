jest.mock('@whiskeysockets/baileys', () => ({
  downloadMediaMessage: jest.fn(),
}));

jest.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: jest.fn().mockImplementation(() => ({
    getGenerativeModel: jest.fn().mockReturnValue({
      generateContent: jest.fn().mockRejectedValue(new Error('Mocked Gemini offline in unit test')),
    }),
  })),
}));

jest.mock('groq-sdk', () => {
  return jest.fn().mockImplementation(() => ({
    audio: {
      transcriptions: {
        create: jest.fn(),
      },
    },
  }));
});

jest.mock('../../src/config/prisma', () => ({
  user: { findUnique: jest.fn(), upsert: jest.fn(), update: jest.fn() },
  gasto: { create: jest.fn(), findMany: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
  limite: { upsert: jest.fn(), deleteMany: jest.fn(), findMany: jest.fn() },
  session: { create: jest.fn(), findUnique: jest.fn(), delete: jest.fn(), deleteMany: jest.fn() },
}));

const {
  detectIntent,
  detectIntentLocally,
  parseAmountFromText,
  parseExpenseFollowUp,
  normalizeCategoryChoice,
  CATEGORY_OPTIONS,
} = require('../../src/services/ai.service');
const { getConfirmationPrompt } = require('../../src/whatsapp/handler');

describe('AI Service & Business Rules (Unit)', () => {
  test('routes a greeting to the unrecognized response without calling Gemini', async () => {
    await expect(detectIntent('Opa!')).resolves.toEqual({ intencao: 'NAO_ENTENDIDA' });
  });

  test('classifies standalone greetings as unrecognized instead of expenses', () => {
    expect(detectIntentLocally('Opa!')).toEqual({ intencao: 'NAO_ENTENDIDA' });
  });

  test('does not turn unrelated messages into expenses', () => {
    expect(detectIntentLocally('Como está o tempo hoje?')).toEqual({ intencao: 'NAO_ENTENDIDA' });
  });

  test('keeps an incomplete expense as an expense with no amount', () => {
    expect(detectIntentLocally('Gastei no almoço')).toEqual({
      intencao: 'REGISTRAR_GASTO',
      valor: null,
    });
  });

  test('keeps an incomplete limit request with no amount', () => {
    expect(detectIntentLocally('Quero definir limite de lazer')).toEqual({
      intencao: 'DEFINIR_LIMITE',
      valor: null,
      categoria: 'lazer',
    });
  });

  test('recognizes limit queries', () => {
    expect(detectIntentLocally('Quais são meus limites?')).toEqual({
      intencao: 'VER_LIMITES',
    });
  });

  test('tolerates typoed limit queries and direct consult requests', () => {
    expect(detectIntentLocally('quero conlsutar meus liites')).toEqual({
      intencao: 'VER_LIMITES',
    });
    expect(detectIntentLocally('quero Consultar meus limites')).toEqual({
      intencao: 'VER_LIMITES',
    });
  });

  test('formats the confirmation prompt in a readable multi-line summary', () => {
    const prompt = getConfirmationPrompt({
      valor: 30,
      categoria: 'transporte',
      data: '2026-10-07',
    });

    expect(prompt).toMatch(/Valor: \*R\$ 30\.00\*/i);
    expect(prompt).toMatch(/Categoria: \*transporte\*/i);
    expect(prompt).toMatch(/Data: \*07\/10\/2026\*/i);
    expect(prompt).toMatch(/Responda: \*sim\* ou \*não\*/i);
    expect(prompt).toMatch(/Se estiver errado: \*1\* = categoria \| \*2\* = data/i);
  });

  test('parses Brazilian currency values in local fallback', () => {
    expect(parseAmountFromText('limite de R$ 1.500,50 em lazer')).toBe(1500.5);
    expect(parseAmountFromText('gastei 1.500 no mercado')).toBe(1500);
    expect(parseAmountFromText('paguei R$ 45.90 no almoço')).toBe(45.9);
    expect(parseAmountFromText('opa')).toBeNull();
  });

  test('parses value and date from a single follow-up message', () => {
    const followUp = parseExpenseFollowUp('R$ 80, 05/10');
    const expectedYear = new Date().getFullYear();

    expect(followUp).toEqual({
      valor: 80,
      data: `${expectedYear}-10-05`,
    });
  });

  test('uses today when a follow-up message includes value but no explicit date', () => {
    const followUp = parseExpenseFollowUp('R$ 45,90');
    const today = new Date();
    const expected = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    expect(followUp).toEqual({
      valor: 45.9,
      data: expected,
    });
  });

  test('normalizes user category selections to known categories', () => {
    expect(normalizeCategoryChoice('mercado')).toBe('mercado');
    expect(normalizeCategoryChoice('supermercado e feira')).toBe('mercado');
    expect(normalizeCategoryChoice('saude')).toBe('saúde');
    expect(normalizeCategoryChoice('coisa aleatoria')).toBe('outros');
  });

  test('exposes a category list for uncertain expense registration', () => {
    expect(CATEGORY_OPTIONS).toContain('mercado');
    expect(CATEGORY_OPTIONS).toContain('alimentação');
    expect(CATEGORY_OPTIONS).toContain('transporte');
    expect(CATEGORY_OPTIONS).toContain('outros');
  });

  test('accepts numeric category selection from the prompt list', () => {
    expect(normalizeCategoryChoice('1')).toBe('alimentação');
    expect(normalizeCategoryChoice('1 alimentação')).toBe('alimentação');
  });

  test('treats date-only input as a date, not as a value', () => {
    const expectedYear = new Date().getFullYear();
    expect(parseExpenseFollowUp('05/10')).toEqual({
      valor: null,
      data: `${expectedYear}-10-05`,
    });
    expect(parseAmountFromText('05/10')).toBeNull();
  });

  test('infers category from a simple food or health message when no category is explicitly stated', () => {
    expect(normalizeCategoryChoice('gastei 30 no almoço')).toBe('alimentação');
    expect(normalizeCategoryChoice('gastei 30 na academia')).toBe('saúde');
  });

  test('recognizes real-world food, health, and market contexts before asking for a category', () => {
    expect(normalizeCategoryChoice('paguei 45 no restaurante')).toBe('alimentação');
    expect(normalizeCategoryChoice('comprei suplemento e whey')).toBe('saúde');
    expect(normalizeCategoryChoice('gastei 180 na feira e hortifruti')).toBe('mercado');
    expect(normalizeCategoryChoice('presente de aniversario para meu pai')).toBe('presentes');
    expect(normalizeCategoryChoice('manutenção do aparelho ortodontico')).toBe('saúde');
    expect(normalizeCategoryChoice('corte de cabelo')).toBe('saúde');
  });

  test('recognizes explicit value + dental maintenance expense even without a verb', () => {
    expect(detectIntentLocally('Manutenção aparelho ortodontico R$120')).toEqual({
      intencao: 'REGISTRAR_GASTO',
      valor: 120,
    });
  });

  test('detects when one message mixes a purchase with a limit check', () => {
    expect(detectIntentLocally('gastei 50 no mercado e quero ver meus limites')).toEqual({
      intencao: 'MULTIPLE_ACTIONS',
      actions: ['REGISTRAR_GASTO', 'VER_LIMITES'],
    });
  });
});

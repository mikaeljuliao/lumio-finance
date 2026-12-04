jest.mock('../../src/config/prisma', () => ({
  limite: {
    upsert: jest.fn(),
    deleteMany: jest.fn(),
    findMany: jest.fn(),
  },
  gasto: {
    findMany: jest.fn(),
  },
}));

const prisma = require('../../src/config/prisma');
const {
  setLimit,
  removeLimit,
  findAllLimits,
  checkLimits,
  formatLimits,
} = require('../../src/services/limit.service');

describe('Limit Service (Unit)', () => {
  test('throws error when setting limit without userId', async () => {
    await expect(setLimit(null, 'mercado', 500)).rejects.toThrow('userId is required to set limit');
  });

  test('normalizes category and upserts limit value', async () => {
    prisma.limite.upsert.mockResolvedValue({
      id: 1,
      userId: 'user-1',
      categoria: 'mercado',
      valor: 600,
    });

    const result = await setLimit('user-1', '  Mercado  ', '600');

    expect(prisma.limite.upsert).toHaveBeenCalledWith({
      where: {
        userId_categoria: {
          userId: 'user-1',
          categoria: 'mercado',
        },
      },
      update: { valor: 600 },
      create: {
        userId: 'user-1',
        categoria: 'mercado',
        valor: 600,
      },
    });
    expect(result.valor).toBe(600);
  });

  test('returns empty object from findAllLimits when userId is missing', async () => {
    await expect(findAllLimits(null)).resolves.toEqual({});
  });

  test('maps limits array into category -> numeric value dictionary', async () => {
    prisma.limite.findMany.mockResolvedValue([
      { categoria: 'geral', valor: '2000.00' },
      { categoria: 'lazer', valor: '350.50' },
    ]);

    const result = await findAllLimits('user-1');

    expect(result).toEqual({
      geral: 2000,
      lazer: 350.5,
    });
  });

  test('removes limit using normalized category name', async () => {
    prisma.limite.deleteMany.mockResolvedValue({ count: 1 });

    const result = await removeLimit('user-1', ' Lazer ');

    expect(prisma.limite.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', categoria: 'lazer' },
    });
    expect(result).toEqual({ count: 1 });
  });

  test('triggers 80% warning and 100% exceeded alerts appropriately', async () => {
    prisma.limite.findMany.mockResolvedValue([
      { categoria: 'geral', valor: 1000 },
      { categoria: 'alimentação', valor: 200 },
    ]);
    prisma.gasto.findMany.mockResolvedValue([
      { categoria: 'alimentação', valor: 220 },
      { categoria: 'transporte', valor: 630 },
    ]);

    const alerts = await checkLimits('user-1', 50, 'Alimentação', 12, 2026);

    expect(alerts).toHaveLength(2);
    expect(alerts[0]).toMatch(/85% do limite geral usado/i);
    expect(alerts[1]).toMatch(/Limite de "alimentação" atingido/i);
  });

  test('triggers 100% general limit alert when total reaches or exceeds budget', async () => {
    prisma.limite.findMany.mockResolvedValue([
      { categoria: 'geral', valor: 500 },
    ]);
    prisma.gasto.findMany.mockResolvedValue([
      { categoria: 'mercado', valor: 550 },
    ]);

    const alerts = await checkLimits('user-1', 550, 'mercado', 12, 2026);

    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatch(/LIMITE GERAL ATINGIDO/i);
  });

  test('returns no alerts when spending is below 80% of limits', async () => {
    prisma.limite.findMany.mockResolvedValue([
      { categoria: 'geral', valor: 1000 },
      { categoria: 'lazer', valor: 500 },
    ]);
    prisma.gasto.findMany.mockResolvedValue([
      { categoria: 'lazer', valor: 100 },
    ]);

    const alerts = await checkLimits('user-1', 100, 'lazer', 12, 2026);

    expect(alerts).toEqual([]);
  });

  test('formats limits summary for WhatsApp response', () => {
    expect(formatLimits({})).toBe('Nenhum limite definido.');
    expect(formatLimits({ geral: 1500, mercado: 400 })).toBe(
      '• *Geral (Carteira)*: R$ 1500.00\n• *mercado*: R$ 400.00'
    );
  });
});

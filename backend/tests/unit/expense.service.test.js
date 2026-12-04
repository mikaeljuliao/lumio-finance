jest.mock('../../src/config/prisma', () => ({
  gasto: {
    create: jest.fn(),
    findMany: jest.fn(),
    updateMany: jest.fn(),
    deleteMany: jest.fn(),
  },
}));

const prisma = require('../../src/config/prisma');
const {
  createExpense,
  findAllExpenses,
  findExpensesByMonth,
  updateExpense,
  deleteExpense,
  clearExpensesByMonth,
} = require('../../src/services/expense.service');

describe('Expense Service (Unit)', () => {
  test('throws error when creating expense without userId', async () => {
    await expect(
      createExpense(null, { valor: 50, categoria: 'lazer', descricao: 'Cinema' })
    ).rejects.toThrow('userId is required to save an expense');
  });

  test('creates expense with parsed UTC date', async () => {
    const saved = { id: 10, userId: 'u1', valor: 50, categoria: 'mercado', descricao: 'Feira' };
    prisma.gasto.create.mockResolvedValue(saved);

    const result = await createExpense('u1', {
      valor: 50,
      categoria: 'mercado',
      descricao: 'Feira',
      data: '2026-12-03',
    });

    expect(prisma.gasto.create).toHaveBeenCalledWith({
      data: {
        userId: 'u1',
        valor: 50,
        categoria: 'mercado',
        descricao: 'Feira',
        data: new Date('2026-12-03T00:00:00Z'),
      },
    });
    expect(result).toEqual(saved);
  });

  test('finds all expenses scoped to userId', async () => {
    await expect(findAllExpenses(null)).resolves.toEqual([]);

    prisma.gasto.findMany.mockResolvedValue([{ id: 1 }]);
    const list = await findAllExpenses('u1');
    expect(prisma.gasto.findMany).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      orderBy: { data: 'desc' },
    });
    expect(list).toEqual([{ id: 1 }]);
  });

  test('queries monthly expenses using UTC start and end of month', async () => {
    prisma.gasto.findMany.mockResolvedValue([]);

    await findExpensesByMonth('u1', 2, 2026);

    expect(prisma.gasto.findMany).toHaveBeenCalledWith({
      where: {
        userId: 'u1',
        data: {
          gte: new Date(Date.UTC(2026, 1, 1, 0, 0, 0, 0)),
          lte: new Date(Date.UTC(2026, 2, 0, 23, 59, 59, 999)),
        },
      },
      orderBy: { data: 'desc' },
    });
  });

  test('updates and deletes expenses scoped to userId and numeric id', async () => {
    prisma.gasto.updateMany.mockResolvedValue({ count: 1 });
    prisma.gasto.deleteMany.mockResolvedValue({ count: 1 });

    await updateExpense('u1', '12', { valor: 99.5, categoria: 'lazer' });
    expect(prisma.gasto.updateMany).toHaveBeenCalledWith({
      where: { id: 12, userId: 'u1' },
      data: {
        valor: 99.5,
        categoria: 'lazer',
        descricao: undefined,
        data: undefined,
      },
    });

    await deleteExpense('u1', '12');
    expect(prisma.gasto.deleteMany).toHaveBeenCalledWith({
      where: { id: 12, userId: 'u1' },
    });
  });

  test('clears monthly expenses scoped to userId', async () => {
    await expect(clearExpensesByMonth(null, 12, 2026)).resolves.toEqual({ count: 0 });

    prisma.gasto.deleteMany.mockResolvedValue({ count: 3 });
    const result = await clearExpensesByMonth('u1', 12, 2026);

    expect(prisma.gasto.deleteMany).toHaveBeenCalledWith({
      where: {
        userId: 'u1',
        data: {
          gte: new Date(Date.UTC(2026, 11, 1, 0, 0, 0, 0)),
          lte: new Date(Date.UTC(2026, 12, 0, 23, 59, 59, 999)),
        },
      },
    });
    expect(result).toEqual({ count: 3 });
  });
});

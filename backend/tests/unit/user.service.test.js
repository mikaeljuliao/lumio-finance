jest.mock('../../src/config/prisma', () => ({
  user: {
    upsert: jest.fn(),
    update: jest.fn(),
    findUnique: jest.fn(),
  },
}));

const prisma = require('../../src/config/prisma');
const {
  normalizeWhatsAppId,
  isLidJid,
  extractLidNumber,
  resolveUserFromWhatsAppMessage,
  findOrCreateUserByWhatsAppId,
} = require('../../src/services/user.service');

describe('User Service (Unit)', () => {
  test('normalizes Brazilian phone numbers and adds country code and 9th digit when missing', () => {
    expect(normalizeWhatsAppId('(85) 98723-7662')).toBe('5585987237662');
    expect(normalizeWhatsAppId('8587237662')).toBe('5585987237662');
    expect(normalizeWhatsAppId('5585987237662@s.whatsapp.net')).toBe('5585987237662');
    expect(normalizeWhatsAppId('085987237662')).toBe('5585987237662');
  });

  test('rejects group JIDs and short/invalid numbers', () => {
    expect(normalizeWhatsAppId('12036304234@g.us')).toBeNull();
    expect(normalizeWhatsAppId('12345')).toBeNull();
    expect(normalizeWhatsAppId('')).toBeNull();
    expect(normalizeWhatsAppId(null)).toBeNull();
  });

  test('detects and extracts LID JIDs', () => {
    expect(isLidJid('123456789@lid')).toBe(true);
    expect(isLidJid('5585987237662@s.whatsapp.net')).toBe(false);
    expect(extractLidNumber('123456789@lid')).toBe('123456789');
    expect(extractLidNumber(null)).toBeNull();
  });

  test('resolves user from LID + alternate PN and links LID', async () => {
    const createdUser = { id: 'u1', whatsappId: '5585987237662', whatsappLid: null };
    const linkedUser = { ...createdUser, whatsappLid: '99887766' };
    prisma.user.upsert.mockResolvedValue(createdUser);
    prisma.user.update.mockResolvedValue(linkedUser);

    const user = await resolveUserFromWhatsAppMessage('99887766@lid', '5585987237662@s.whatsapp.net');

    expect(prisma.user.upsert).toHaveBeenCalled();
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { whatsappLid: '99887766' },
    });
    expect(user).toEqual(linkedUser);
  });

  test('returns null for unknown LID without alternate phone number', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    const user = await resolveUserFromWhatsAppMessage('99887766@lid', null);

    expect(user).toBeNull();
  });

  test('finds or creates user by normalized WhatsApp ID', async () => {
    const mockUser = { id: 'u2', whatsappId: '5511999998888' };
    prisma.user.upsert.mockResolvedValue(mockUser);

    const user = await findOrCreateUserByWhatsAppId('11999998888');

    expect(prisma.user.upsert).toHaveBeenCalledWith({
      where: { whatsappId: '5511999998888' },
      create: { whatsappId: '5511999998888' },
      update: {},
    });
    expect(user).toEqual(mockUser);
  });
});

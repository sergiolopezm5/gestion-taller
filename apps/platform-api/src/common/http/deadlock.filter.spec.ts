import { Prisma } from '@prisma/client';
import { isDeadlock } from './deadlock.filter';

const known = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError('x', {
    code,
    clientVersion: 'test',
    meta,
  });

describe('isDeadlock', () => {
  it('reconoce P2034, 40P01 y 40001', () => {
    expect(isDeadlock(known('P2034'))).toBe(true);
    expect(isDeadlock(known('P2010', { code: '40P01' }))).toBe(true);
    expect(isDeadlock(known('P2010', { code: '40001' }))).toBe(true);
    expect(isDeadlock(new Error('ERROR: deadlock detected'))).toBe(true);
    expect(
      isDeadlock(
        new Prisma.PrismaClientUnknownRequestError('code: 40P01', {
          clientVersion: 't',
        }),
      ),
    ).toBe(true);
  });

  it('no confunde otros errores', () => {
    expect(isDeadlock(known('P2002'))).toBe(false);
    expect(isDeadlock(known('P2010', { code: '23505' }))).toBe(false);
    expect(isDeadlock(new Error('otra cosa'))).toBe(false);
    expect(isDeadlock(null)).toBe(false);
  });
});

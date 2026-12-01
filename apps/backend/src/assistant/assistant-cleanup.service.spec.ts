import { Logger } from '@nestjs/common';
import { AssistantCleanupService } from './assistant-cleanup.service';
import { draftRow, FakeAssistantPrisma } from './testing/fake-prisma';

describe('AssistantCleanupService', () => {
  const NOW = new Date('2026-12-01T03:00:00Z');

  function build() {
    const db = new FakeAssistantPrisma();
    return { db, service: new AssistantCleanupService(db as any) };
  }

  it('deleteMany filtra solo por expiresAt y no lee contenido', async () => {
    const { db, service } = build();
    await service.deleteExpired(NOW);
    expect(db.assistantDraft.deleteMany).toHaveBeenCalledTimes(1);
    const [arg] = db.assistantDraft.deleteMany.mock.calls[0] as any[];
    expect(arg).toEqual({ where: { expiresAt: { lte: NOW } } });
    expect(db.assistantDraft.findMany).not.toHaveBeenCalled();
    expect(db.assistantDraft.findFirst).not.toHaveBeenCalled();
  });

  it('borra los vencidos de todos los talleres y conserva los vivos, en cualquier estado', async () => {
    const { db, service } = build();
    const ago = (ms: number) => new Date(NOW.getTime() - ms);
    db.drafts.push(
      draftRow({
        id: 'old-t1',
        tenantId: 't1',
        expiresAt: ago(1000),
        status: 'OPEN',
      }),
      draftRow({
        id: 'old-t2',
        tenantId: 't2',
        expiresAt: ago(1),
        status: 'APPLIED',
      }),
      draftRow({
        id: 'edge',
        tenantId: 't1',
        expiresAt: NOW,
        status: 'PENDING_APPROVAL',
      }),
      draftRow({
        id: 'live',
        tenantId: 't1',
        expiresAt: new Date(NOW.getTime() + 1),
      }),
    );
    expect(await service.deleteExpired(NOW)).toBe(3);
    expect(db.drafts.map((d) => d.id)).toEqual(['live']);
  });

  it('el cron no propaga un fallo de BD y no registra datos', async () => {
    const { db, service } = build();
    db.assistantDraft.deleteMany.mockRejectedValueOnce(
      new Error('db down: secreto'),
    );
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    await expect(service.handleCron()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledTimes(1);
    expect(String(error.mock.calls[0])).not.toContain('secreto');
    error.mockRestore();
  });
});

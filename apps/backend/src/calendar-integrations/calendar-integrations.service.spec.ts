import { CalendarIntegrationsService } from './calendar-integrations.service';

describe('CalendarIntegrationsService', () => {
  const txMock = {
    calendarIntegration: {
      upsert: jest.fn(),
      findFirstOrThrow: jest.fn(),
    },
    calendarIntegrationCalendar: {
      upsert: jest.fn(),
    },
  };
  const prismaMock = {
    $transaction: jest.fn((callback: (tx: typeof txMock) => Promise<unknown>) =>
      callback(txMock),
    ),
    calendarIntegration: {
      findMany: jest.fn(),
      update: jest.fn(),
    },
    calendarIntegrationCalendar: {
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    agendaEvent: {
      count: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  const cryptoMock = {
    encrypt: jest.fn(),
    decrypt: jest.fn(),
  };
  const icloudMock = {
    discoverCalendars: jest.fn(),
  };

  let service: CalendarIntegrationsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new CalendarIntegrationsService(
      prismaMock as any,
      cryptoMock as any,
      icloudMock as any,
    );
  });

  it('stores encrypted app-specific password and never returns credential fields', async () => {
    icloudMock.discoverCalendars.mockResolvedValue([
      {
        href: 'https://caldav.icloud.com/cal-1',
        displayName: 'Taller',
        color: '#334455',
        syncToken: 'sync-1',
      },
    ]);
    cryptoMock.encrypt.mockReturnValue({
      encryptedPassword: 'encrypted',
      credentialIv: 'iv',
      credentialAuthTag: 'tag',
    });
    txMock.calendarIntegration.upsert.mockResolvedValue({ id: 'int-1' });
    txMock.calendarIntegration.findFirstOrThrow.mockResolvedValue({
      id: 'int-1',
      tenantId: 'tenant-1',
      provider: 'ICLOUD',
      username: 'shared@icloud.com',
      encryptedPassword: 'encrypted',
      credentialIv: 'iv',
      credentialAuthTag: 'tag',
      calendars: [],
    });

    const result = await service.connectIcloud('tenant-1', {
      username: 'shared@icloud.com',
      appSpecificPassword: 'app-password',
    });

    expect(txMock.calendarIntegration.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          tenantId: 'tenant-1',
          encryptedPassword: 'encrypted',
          credentialIv: 'iv',
          credentialAuthTag: 'tag',
        }),
      }),
    );
    expect(result).not.toHaveProperty('encryptedPassword');
    expect(result).not.toHaveProperty('credentialIv');
    expect(result).not.toHaveProperty('credentialAuthTag');
  });
});

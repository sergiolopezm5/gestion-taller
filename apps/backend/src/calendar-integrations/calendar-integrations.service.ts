import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { ConnectIcloudDto } from './dto/connect-icloud.dto';
import { UpdateIntegrationCalendarDto } from './dto/update-integration-calendar.dto';
import { CredentialCryptoService } from './lib/credential-crypto.service';
import { IcloudCaldavClient } from './lib/icloud-caldav.client';

/**
 * Conexión con iCloud para **migrar** su calendario a la Agenda.
 * Ya no hay sincronización periódica: los eventos se traen con el asistente de
 * importación (`CalendarImportService`), que se puede repetir sin duplicar, y
 * al terminar se desconecta la cuenta y se borran las credenciales.
 */
@Injectable()
export class CalendarIntegrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credentials: CredentialCryptoService,
    private readonly icloud: IcloudCaldavClient,
  ) {}

  async list(tenantId: string) {
    const integrations = await this.prisma.calendarIntegration.findMany({
      where: TenantPrisma.where(tenantId),
      include: {
        calendars: {
          orderBy: [{ displayName: 'asc' }],
        },
      },
      orderBy: [{ provider: 'asc' }],
    });

    const syncedEvents = await this.prisma.agendaEvent.count({
      where: TenantPrisma.where(tenantId, { source: 'ICLOUD' }),
    });

    return integrations.map((integration) => ({
      ...this.publicIntegration(integration),
      syncedEvents,
    }));
  }

  async connectIcloud(tenantId: string, dto: ConnectIcloudDto) {
    const discovered = await this.icloud.discoverCalendars({
      username: dto.username,
      password: dto.appSpecificPassword,
    });
    if (discovered.length === 0) {
      throw new BadRequestException('No se encontraron calendarios iCloud');
    }

    const encrypted = this.credentials.encrypt(dto.appSpecificPassword);

    const integration = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.calendarIntegration.upsert({
        where: {
          tenantId_provider: {
            tenantId,
            provider: 'ICLOUD',
          },
        },
        create: TenantPrisma.createData(tenantId, {
          provider: 'ICLOUD',
          username: dto.username,
          ...encrypted,
          status: 'CONNECTED',
          lastError: null,
        }),
        update: {
          username: dto.username,
          ...encrypted,
          status: 'CONNECTED',
          lastError: null,
        },
      });

      for (const calendar of discovered) {
        await tx.calendarIntegrationCalendar.upsert({
          where: {
            tenantId_integrationId_remoteHref: {
              tenantId,
              integrationId: saved.id,
              remoteHref: calendar.href,
            },
          },
          create: TenantPrisma.createData(tenantId, {
            integrationId: saved.id,
            remoteHref: calendar.href,
            displayName: calendar.displayName,
            color: calendar.color ?? null,
            syncToken: calendar.syncToken ?? null,
            isEnabled: true,
          }),
          update: {
            displayName: calendar.displayName,
            color: calendar.color ?? null,
            syncToken: calendar.syncToken ?? null,
          },
        });
      }

      return tx.calendarIntegration.findFirstOrThrow({
        where: TenantPrisma.where(tenantId, { id: saved.id }),
        include: { calendars: { orderBy: [{ displayName: 'asc' }] } },
      });
    });

    return this.publicIntegration(integration);
  }

  async updateCalendar(
    tenantId: string,
    calendarId: string,
    dto: UpdateIntegrationCalendarDto,
  ) {
    const existing = await this.prisma.calendarIntegrationCalendar.findFirst({
      where: TenantPrisma.where(tenantId, { id: calendarId }),
    });
    if (!existing) throw new NotFoundException('Calendario no encontrado');

    return this.prisma.calendarIntegrationCalendar.update({
      where: { id: existing.id },
      data: {
        isEnabled: dto.isEnabled,
        color: dto.color !== undefined ? dto.color?.trim() || null : undefined,
      },
    });
  }

  /**
   * Finaliza la migración: borra las credenciales, los calendarios y las copias
   * de solo lectura que dejó la sincronización antigua. Las citas creadas a
   * partir de esos eventos se conservan (y recuerdan su clave para no duplicarse
   * si se vuelve a importar un .ics).
   */
  async disconnect(tenantId: string, integrationId: string) {
    const integration = await this.prisma.calendarIntegration.findFirst({
      where: TenantPrisma.where(tenantId, { id: integrationId }),
      select: { id: true },
    });
    if (!integration) throw new NotFoundException('Integración no encontrada');

    return this.prisma.$transaction(async (tx) => {
      const linked = await tx.appointment.findMany({
        where: TenantPrisma.where(tenantId, {
          sourceCalendarEvent: { is: { source: 'ICLOUD' } },
        }),
        select: {
          id: true,
          importKey: true,
          sourceCalendarEvent: { select: { remoteUid: true, startAt: true } },
        },
      });
      for (const appointment of linked) {
        const source = appointment.sourceCalendarEvent;
        const importKey =
          appointment.importKey ??
          (source?.remoteUid
            ? `${source.remoteUid}@${source.startAt.toISOString()}`
            : null);
        const taken = importKey
          ? await tx.appointment.findFirst({
              where: TenantPrisma.where(tenantId, {
                importKey,
                id: { not: appointment.id },
              }),
              select: { id: true },
            })
          : null;
        await tx.appointment.update({
          where: { id: appointment.id },
          data: {
            sourceCalendarEventId: null,
            importKey: taken ? appointment.importKey : importKey,
          },
        });
      }

      const deleted = await tx.agendaEvent.deleteMany({
        where: TenantPrisma.where(tenantId, { source: 'ICLOUD' }),
      });
      await tx.calendarIntegrationCalendar.deleteMany({
        where: TenantPrisma.where(tenantId, { integrationId: integration.id }),
      });
      await tx.calendarIntegration.delete({ where: { id: integration.id } });

      return {
        disconnected: true,
        deletedSyncedEvents: deleted.count,
        keptAppointments: linked.length,
      };
    });
  }

  private publicIntegration<
    T extends {
      encryptedPassword: string;
      credentialIv: string;
      credentialAuthTag: string;
    },
  >(integration: T) {
    const {
      encryptedPassword: _encryptedPassword,
      credentialIv: _credentialIv,
      credentialAuthTag: _credentialAuthTag,
      ...safe
    } = integration;
    return safe;
  }
}

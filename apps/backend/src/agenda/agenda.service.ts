import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CapacityService } from '../capacity/capacity.service';
import { utcRangeForLocalDate } from '../common/time/zoned-time';
import { WorkSlotsService } from '../work-slots/work-slots.service';
import { CreateAgendaEventDto } from './dto/create-agenda-event.dto';
import { ListAgendaEventsQueryDto } from './dto/list-agenda-events-query.dto';
import { UpdateAgendaEventDto } from './dto/update-agenda-event.dto';

const agendaEventInclude = {
  remoteCalendar: {
    select: { id: true, displayName: true, color: true, integrationId: true },
  },
  appointment: {
    select: {
      id: true,
      status: true,
      workOrderId: true,
      sourceCalendarEventId: true,
    },
  },
  user: {
    select: { id: true, displayName: true, email: true, calendarColor: true },
  },
  bay: { select: { id: true, name: true } },
};

@Injectable()
export class AgendaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workSlots: WorkSlotsService,
    private readonly capacity: CapacityService,
  ) {}

  /**
   * Todo lo que ocupa la agenda en un rango (fechas locales del taller):
   * slots de trabajo (de citas u OTs) y eventos (ausencias, cierres, otros).
   */
  async list(tenantId: string, query: ListAgendaEventsQueryDto) {
    const from = query.from.slice(0, 10);
    const to = query.to.slice(0, 10);
    const timeZone = await this.capacity.getTimeZone(tenantId);
    const rangeStart = utcRangeForLocalDate(from, timeZone).start;
    const rangeEnd = utcRangeForLocalDate(to, timeZone).end;

    const [slots, dayOnlySlots, events] = await Promise.all([
      this.workSlots.listRange(tenantId, from, to),
      this.workSlots.listDayOnlyRange(tenantId, from, to),
      this.prisma.agendaEvent.findMany({
        where: TenantPrisma.where(tenantId, {
          startAt: { lt: rangeEnd },
          endAt: { gt: rangeStart },
          // Un evento importado ya convertido en cita se ve como su slot.
          appointment: null,
        }),
        include: agendaEventInclude,
        orderBy: [{ startAt: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);

    // Las visitas que cruzan un descanso se dibujan por tramos (no tapan la comida).
    const segments = await this.capacity.segmentsFor(
      tenantId,
      slots.map((slot) => ({
        id: slot.id,
        startAt: slot.startAt,
        endAt: slot.endAt,
        mechanicId: slot.mechanic?.id ?? null,
        bayId: slot.bay?.id ?? null,
      })),
      from,
      to,
    );

    return [
      ...slots.map((slot) => ({
        kind: 'SLOT' as const,
        id: `slot:${slot.id}`,
        slotId: slot.id,
        title: slot.label,
        startAt: slot.startAt,
        endAt: slot.endAt,
        allDay: false,
        segments: segments.get(slot.id) ?? null,
        slot,
      })),
      // Visitas de solo día: ítems "de todo el día" (sin hora ni tramos).
      ...dayOnlySlots.map((slot) => {
        const day = utcRangeForLocalDate(slot.scheduledDate!, timeZone);
        return {
          kind: 'SLOT' as const,
          id: `slot:${slot.id}`,
          slotId: slot.id,
          title: slot.label,
          startAt: day.start,
          endAt: day.end,
          allDay: true,
          scheduledDate: slot.scheduledDate,
          segments: null,
          slot,
        };
      }),
      ...events.map((event) => ({
        kind: 'AGENDA_EVENT' as const,
        id: `agenda-event:${event.id}`,
        agendaEventId: event.id,
        title: event.title,
        startAt: event.startAt,
        endAt: event.endAt,
        allDay: event.allDay,
        blocksCapacity: event.blocksCapacity,
        eventType: event.eventType,
        source: event.source,
        event,
      })),
    ].sort(
      (a, b) =>
        new Date(a.startAt ?? 0).getTime() - new Date(b.startAt ?? 0).getTime(),
    );
  }

  async create(tenantId: string, dto: CreateAgendaEventDto) {
    const normalized = this.normalizePayload(dto);
    await this.validateResources(tenantId, normalized.userId, normalized.bayId);
    return this.prisma.agendaEvent.create({
      data: TenantPrisma.createData(tenantId, {
        source: 'INTERNAL',
        ...normalized,
      }),
      include: agendaEventInclude,
    });
  }

  async update(tenantId: string, id: string, dto: UpdateAgendaEventDto) {
    const existing = await this.findTenantEvent(tenantId, id);
    if (existing.source !== 'INTERNAL') {
      throw new BadRequestException(
        'Los eventos importados no se pueden editar',
      );
    }
    const data = this.normalizePatch(existing, dto);
    await this.validateResources(tenantId, data.userId, data.bayId);
    return this.prisma.agendaEvent.update({
      where: { id: existing.id },
      data,
      include: agendaEventInclude,
    });
  }

  async updateMetadata(
    tenantId: string,
    id: string,
    dto: UpdateAgendaEventDto,
  ) {
    const existing = await this.findTenantEvent(tenantId, id);
    const userId = dto.userId !== undefined ? dto.userId : undefined;
    await this.validateResources(tenantId, userId, undefined);
    return this.prisma.agendaEvent.update({
      where: { id: existing.id },
      data: {
        eventType: dto.eventType,
        blocksCapacity: dto.blocksCapacity,
        color: dto.color !== undefined ? dto.color?.trim() || null : undefined,
        userId,
      },
      include: agendaEventInclude,
    });
  }

  async remove(tenantId: string, id: string) {
    const existing = await this.findTenantEvent(tenantId, id);
    if (existing.source !== 'INTERNAL') {
      throw new BadRequestException(
        'Los eventos importados no se pueden borrar',
      );
    }
    await this.prisma.agendaEvent.delete({ where: { id: existing.id } });
    return { success: true };
  }

  private async findTenantEvent(tenantId: string, id: string) {
    const existing = await this.prisma.agendaEvent.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
    if (!existing) throw new NotFoundException('Evento no encontrado');
    return existing;
  }

  private async validateResources(
    tenantId: string,
    userId: string | null | undefined,
    bayId: string | null | undefined,
  ) {
    if (userId) {
      const user = await this.prisma.user.findFirst({
        where: { tenantId, id: userId },
        select: { id: true },
      });
      if (!user) throw new NotFoundException('Usuario no encontrado');
    }
    if (bayId) {
      const bay = await this.prisma.bay.findFirst({
        where: TenantPrisma.where(tenantId, { id: bayId }),
        select: { id: true },
      });
      if (!bay) throw new NotFoundException('Elevador no encontrado');
    }
  }

  private normalizePayload(dto: CreateAgendaEventDto) {
    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);
    this.validateRange(startAt, endAt);
    const eventType = dto.eventType ?? 'OTHER';
    return {
      title: dto.title.trim(),
      notes: dto.notes?.trim() || null,
      startAt,
      endAt,
      allDay: dto.allDay ?? false,
      eventType,
      // Ausencias y cierres siempre restan capacidad.
      blocksCapacity:
        dto.blocksCapacity ??
        (eventType === 'ABSENCE' || eventType === 'CLOSURE'),
      color: dto.color?.trim() || null,
      userId: dto.userId ?? null,
      bayId: dto.bayId ?? null,
    };
  }

  private normalizePatch(
    existing: { startAt: Date; endAt: Date },
    dto: UpdateAgendaEventDto,
  ) {
    const startAt = dto.startAt ? new Date(dto.startAt) : existing.startAt;
    const endAt = dto.endAt ? new Date(dto.endAt) : existing.endAt;
    if (dto.startAt || dto.endAt) this.validateRange(startAt, endAt);
    return {
      title: dto.title !== undefined ? dto.title.trim() : undefined,
      notes: dto.notes !== undefined ? dto.notes?.trim() || null : undefined,
      startAt: dto.startAt ? startAt : undefined,
      endAt: dto.endAt ? endAt : undefined,
      allDay: dto.allDay,
      eventType: dto.eventType,
      blocksCapacity: dto.blocksCapacity,
      color: dto.color !== undefined ? dto.color?.trim() || null : undefined,
      userId: dto.userId !== undefined ? dto.userId : undefined,
      bayId: dto.bayId !== undefined ? dto.bayId : undefined,
    };
  }

  private validateRange(startAt: Date, endAt: Date) {
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
      throw new BadRequestException('Fechas no válidas');
    }
    if (startAt.getTime() >= endAt.getTime()) {
      throw new BadRequestException('El fin debe ser posterior al inicio');
    }
  }
}

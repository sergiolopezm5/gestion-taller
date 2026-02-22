import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ScheduleResourceType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { BulkUpsertSlotsDto } from './dto/bulk-upsert-slots.dto';
import { GetAvailabilityQueryDto } from './dto/get-availability-query.dto';
import { GetSlotsQueryDto } from './dto/get-slots-query.dto';
import {
  AppointmentPreference,
  eachDateInRange,
  formatDateOnlyUtc,
  getIsoWeekday,
  getPreferenceBucket,
  minutesToHHMM,
  overlapMinutes,
  parseDateOnlyUtc,
  sortCandidateStarts,
  toMinutes,
} from './schedule-time.util';

type TxClient = Prisma.TransactionClient;

type SlotRecord = {
  id: string;
  tenantId: string;
  resourceId: string;
  date: Date;
  startTime: string;
  endTime: string;
  capacityMinutes: number;
  bookedMinutes: number;
};

type SlotDayRecord = Omit<SlotRecord, 'date'> & { date: string };

@Injectable()
export class ScheduleService {
  constructor(private readonly prisma: PrismaService) {}

  async getResources(tenantId: string, type?: ScheduleResourceType) {
    if (!type || type === 'CAPACITY') {
      await this.ensureDefaultCapacityResource(tenantId);
    }

    return this.prisma.scheduleResource.findMany({
      where: TenantPrisma.where(tenantId, type ? { type } : {}),
      orderBy: [{ type: 'asc' }, { name: 'asc' }],
    });
  }

  async ensureDefaultCapacityResource(tenantId: string, tx?: TxClient) {
    const db = tx ?? this.prisma;
    const existing = await db.scheduleResource.findFirst({
      where: TenantPrisma.where(tenantId, {
        type: 'CAPACITY',
        refId: null,
      }),
    });

    if (existing) {
      if (!existing.isActive) {
        return db.scheduleResource.update({
          where: { id: existing.id },
          data: { isActive: true },
        });
      }
      return existing;
    }

    return db.scheduleResource.create({
      data: TenantPrisma.createData(tenantId, {
        type: 'CAPACITY',
        refId: null,
        name: 'Capacidad taller',
      }),
    });
  }

  async resolveCapacityResource(tenantId: string, resourceId?: string, tx?: TxClient) {
    const db = tx ?? this.prisma;

    if (!resourceId) {
      return this.ensureDefaultCapacityResource(tenantId, tx);
    }

    const resource = await db.scheduleResource.findFirst({
      where: TenantPrisma.where(tenantId, { id: resourceId }),
    });
    if (!resource) throw new NotFoundException('Schedule resource not found');
    if (resource.type !== 'CAPACITY') {
      throw new BadRequestException('Only CAPACITY resources are supported in this phase');
    }
    return resource;
  }

  async bulkUpsertSlots(tenantId: string, dto: BulkUpsertSlotsDto) {
    this.validateBulkDto(dto);

    return this.prisma.$transaction(async (tx) => {
      const resource = await this.resolveCapacityResource(tenantId, dto.resourceId, tx);
      const allDates = eachDateInRange(dto.from, dto.to).filter((date) =>
        dto.weekdays.includes(getIsoWeekday(date)),
      );

      const generated = allDates.flatMap((date) =>
        this.buildSlotFramesForDate({
          date,
          startTime: dto.startTime,
          endTime: dto.endTime,
          slotMinutes: dto.slotMinutes,
          capacityPerSlotMinutes: dto.capacityPerSlotMinutes,
        }),
      );

      const existing = await tx.scheduleSlot.findMany({
        where: TenantPrisma.where(tenantId, {
          resourceId: resource.id,
          date: {
            gte: parseDateOnlyUtc(dto.from),
            lte: parseDateOnlyUtc(dto.to),
          },
        }),
      });

      const existingMap = new Map(
        existing.map((slot) => [this.slotKey(formatDateOnlyUtc(slot.date), slot.startTime, slot.endTime), slot]),
      );

      let created = 0;
      let updated = 0;

      for (const frame of generated) {
        const key = this.slotKey(frame.date, frame.startTime, frame.endTime);
        const current = existingMap.get(key);

        if (!current) {
          await tx.scheduleSlot.create({
            data: TenantPrisma.createData(tenantId, {
              resourceId: resource.id,
              date: parseDateOnlyUtc(frame.date),
              startTime: frame.startTime,
              endTime: frame.endTime,
              capacityMinutes: frame.capacityMinutes,
            }),
          });
          created += 1;
          continue;
        }

        if (current.bookedMinutes > frame.capacityMinutes) {
          throw new BadRequestException(
            `Cannot reduce capacity below booked minutes for slot ${frame.date} ${frame.startTime}-${frame.endTime}`,
          );
        }

        if (current.capacityMinutes !== frame.capacityMinutes) {
          await tx.scheduleSlot.update({
            where: { id: current.id },
            data: { capacityMinutes: frame.capacityMinutes },
          });
          updated += 1;
        }
      }

      return {
        resourceId: resource.id,
        created,
        updated,
        totalGenerated: generated.length,
      };
    });
  }

  async listSlots(tenantId: string, query: GetSlotsQueryDto) {
    const resource = await this.resolveCapacityResource(tenantId, query.resourceId);

    const rows = await this.prisma.scheduleSlot.findMany({
      where: TenantPrisma.where(tenantId, {
        resourceId: resource.id,
        date: {
          gte: parseDateOnlyUtc(query.from),
          lte: parseDateOnlyUtc(query.to),
        },
      }),
      orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
    });

    return rows.map((row) => ({
      ...row,
      date: formatDateOnlyUtc(row.date),
      remainingMinutes: Math.max(0, row.capacityMinutes - row.bookedMinutes),
    }));
  }

  async getAvailability(tenantId: string, query: GetAvailabilityQueryDto) {
    const preference = query.preference ?? 'ANY';
    const resource = await this.resolveCapacityResource(tenantId, query.resourceId);
    const slots = await this.listSlotsForDate(tenantId, resource.id, query.date);

    const summary = slots.reduce(
      (acc, slot) => {
        acc.totalCapacityMinutes += slot.capacityMinutes;
        acc.totalBookedMinutes += slot.bookedMinutes;
        acc.totalRemainingMinutes += Math.max(0, slot.capacityMinutes - slot.bookedMinutes);
        return acc;
      },
      { totalCapacityMinutes: 0, totalBookedMinutes: 0, totalRemainingMinutes: 0 },
    );

    const windows = slots.reduce(
      (acc, slot) => {
        const remaining = Math.max(0, slot.capacityMinutes - slot.bookedMinutes);
        if (toMinutes(slot.startTime) < 12 * 60) acc.amRemainingMinutes += remaining;
        else acc.pmRemainingMinutes += remaining;
        return acc;
      },
      { amRemainingMinutes: 0, pmRemainingMinutes: 0 },
    );

    const candidateStarts = sortCandidateStarts(
      slots.map((slot) => slot.startTime),
      preference as AppointmentPreference,
    );

    const suggestions = candidateStarts
      .map((startTime) => {
        const coverage = this.tryCoverAppointmentInterval({
          slots,
          startTime,
          durationMinutes: query.minutes,
        });
        if (!coverage.ok) return null;
        return {
          startTime,
          endTime: minutesToHHMM(toMinutes(startTime) + query.minutes),
          preferenceBucket: getPreferenceBucket(startTime),
          remainingAfterBooking: coverage.remainingAfterBooking,
        };
      })
      .filter(Boolean);

    return {
      date: query.date,
      resourceId: resource.id,
      requestedMinutes: query.minutes,
      summary,
      windows,
      suggestions,
    };
  }

  async listSlotsForDate(tenantId: string, resourceId: string, date: string, tx?: TxClient) {
    const db = tx ?? this.prisma;
    const rows = await db.scheduleSlot.findMany({
      where: TenantPrisma.where(tenantId, {
        resourceId,
        date: parseDateOnlyUtc(date),
      }),
      orderBy: { startTime: 'asc' },
    });

    return rows.map((row) => ({
      ...row,
      date: formatDateOnlyUtc(row.date),
    })) as SlotDayRecord[];
  }

  tryCoverAppointmentInterval({
    slots,
    startTime,
    durationMinutes,
  }: {
    slots: SlotDayRecord[];
    startTime: string;
    durationMinutes: number;
  }) {
    const start = toMinutes(startTime);
    const end = start + durationMinutes;
    if (end > 24 * 60) {
      return { ok: false as const, reason: 'Appointment cannot cross midnight' };
    }

    const ordered = [...slots].sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
    const consumptions: Array<{ slotId: string; consumeMinutes: number }> = [];
    let cursor = start;

    for (const slot of ordered) {
      const slotStart = toMinutes(slot.startTime);
      const slotEnd = toMinutes(slot.endTime);

      if (slotEnd <= cursor) continue;
      if (slotStart >= end) break;

      if (slotStart > cursor) {
        return { ok: false as const, reason: 'Missing slots to cover appointment duration' };
      }

      const consumeMinutes = overlapMinutes(cursor, end, slotStart, slotEnd);
      if (consumeMinutes <= 0) continue;

      const nextBooked = slot.bookedMinutes + consumeMinutes;
      if (nextBooked > slot.capacityMinutes) {
        return {
          ok: false as const,
          reason: `Not enough capacity in slot ${slot.startTime}-${slot.endTime}`,
        };
      }

      consumptions.push({ slotId: slot.id, consumeMinutes });
      cursor += consumeMinutes;
      if (cursor >= end) break;
    }

    if (cursor < end) {
      return { ok: false as const, reason: 'Missing slots to cover appointment duration' };
    }

    const remainingAfterBooking = consumptions.reduce((acc, item) => {
      const slot = ordered.find((s) => s.id === item.slotId)!;
      return Math.min(acc, slot.capacityMinutes - (slot.bookedMinutes + item.consumeMinutes));
    }, Number.POSITIVE_INFINITY);

    return {
      ok: true as const,
      consumptions,
      endTime: minutesToHHMM(end),
      remainingAfterBooking:
        remainingAfterBooking === Number.POSITIVE_INFINITY ? 0 : remainingAfterBooking,
    };
  }

  private validateBulkDto(dto: BulkUpsertSlotsDto) {
    const start = toMinutes(dto.startTime);
    const end = toMinutes(dto.endTime);
    if (start >= end) {
      throw new BadRequestException('startTime must be earlier than endTime');
    }
    if ((end - start) % dto.slotMinutes !== 0) {
      throw new BadRequestException('Time range must be divisible by slotMinutes');
    }

    const invalidWeekday = dto.weekdays.find((day) => !Number.isInteger(day) || day < 1 || day > 7);
    if (invalidWeekday) {
      throw new BadRequestException('weekdays must use ISO values 1..7');
    }
  }

  private buildSlotFramesForDate({
    date,
    startTime,
    endTime,
    slotMinutes,
    capacityPerSlotMinutes,
  }: {
    date: string;
    startTime: string;
    endTime: string;
    slotMinutes: number;
    capacityPerSlotMinutes: number;
  }) {
    const start = toMinutes(startTime);
    const end = toMinutes(endTime);
    const frames: Array<{
      date: string;
      startTime: string;
      endTime: string;
      capacityMinutes: number;
    }> = [];

    for (let current = start; current < end; current += slotMinutes) {
      frames.push({
        date,
        startTime: minutesToHHMM(current),
        endTime: minutesToHHMM(current + slotMinutes),
        capacityMinutes: capacityPerSlotMinutes,
      });
    }

    return frames;
  }

  private slotKey(date: string, startTime: string, endTime: string) {
    return `${date}|${startTime}|${endTime}`;
  }
}

import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AgendaEventType, AppointmentStatus, Prisma } from '@prisma/client';
import { AppointmentsService } from '../appointments/appointments.service';
import {
  defaultWeeklySchedule,
  parseWeeklySchedule,
} from '../capacity/weekly-schedule';
import {
  addDaysToDateOnly,
  hhmmToMinutes,
  isoWeekday,
  utcRangeForLocalDate,
  utcToZoned,
  zonedToUtc,
} from '../common/time/zoned-time';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import {
  CALENDAR_IMPORT_MAX_ROWS,
  CalendarImportApplyDto,
  CalendarImportKind,
  CalendarImportPreviewDto,
  CalendarImportRowDto,
} from './dto/calendar-import.dto';
import {
  classifyCalendarEvent,
  extractPlate,
  normalizePlate,
} from './lib/calendar-import-classifier';
import { CredentialCryptoService } from './lib/credential-crypto.service';
import { IcloudCaldavClient } from './lib/icloud-caldav.client';
import { ParsedOccurrence, parseIcs } from './lib/ics-parser';

const MAX_RANGE_DAYS = 3 * 366;
/** Duración por defecto de una cita importada de "todo el día". */
const ALL_DAY_APPOINTMENT_MINUTES = 60;
/** Margen para considerar que una cita o evento existente es el mismo que uno del calendario. */
const DUPLICATE_WINDOW_MS = 15 * 60_000;

type SourceOccurrence = ParsedOccurrence & { calendarName: string };

export type CalendarImportPreviewRow = {
  key: string;
  uid: string;
  calendarName: string;
  title: string;
  description: string | null;
  location: string | null;
  startAt: string;
  endAt: string;
  allDay: boolean;
  isRecurring: boolean;
  isPast: boolean;
  /** Ya existe en la app (importado antes o convertido desde la sincronización antigua). */
  alreadyImported: boolean;
  /** Por qué se da por importado: misma clave, mismo evento movido de hora o sincronización antigua. */
  importedReason: 'SAME' | 'MOVED' | 'LEGACY' | null;
  /** Inicio con el que se importó cuando el evento ha cambiado de hora. */
  movedFrom: string | null;
  /** Cita o evento de la agenda (también creado a mano) que parece el mismo. */
  possibleDuplicateOf: PossibleDuplicate | null;
  suggestion: {
    kind: CalendarImportKind;
    eventType: AgendaEventType;
    blocksCapacity: boolean;
    confidence: 'high' | 'medium' | 'low';
  };
  plate: string | null;
  phone: string | null;
  vehicle: {
    id: string;
    plate: string;
    label: string | null;
    customerId: string;
  } | null;
  customer: { id: string; name: string } | null;
};

export type PossibleDuplicate = {
  id: string;
  kind: CalendarImportKind;
  title: string;
  startAt: string;
  plate: string | null;
};

type DuplicateCandidate = PossibleDuplicate & {
  start: number;
  normalizedTitle: string;
  normalizedPlate: string | null;
};

/** `uid@inicioISO`: el UID puede llevar «@», el ISO no. */
export function uidOfImportKey(key: string) {
  const at = key.lastIndexOf('@');
  return at > 0 ? key.slice(0, at) : key;
}

function startOfImportKey(key: string) {
  const at = key.lastIndexOf('@');
  const value = at > 0 ? key.slice(at + 1) : '';
  return Number.isNaN(Date.parse(value)) ? null : value;
}

/** Minúsculas, sin acentos ni espacios dobles. */
export function normalizeTitle(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

type ImportedIndex = {
  keys: Set<string>;
  /** UID → inicios (ISO) con los que se importó. */
  byUid: Map<string, string[]>;
};

function addImportedKey(index: ImportedIndex, key: string) {
  index.keys.add(key);
  const uid = uidOfImportKey(key);
  const start = startOfImportKey(key);
  if (!start) return;
  const starts = index.byUid.get(uid);
  if (starts) starts.push(start);
  else index.byUid.set(uid, [start]);
}

/**
 * 1. Misma clave → ya importado.
 * 2. Mismo UID de un evento no recurrente con otra hora → es el mismo evento movido.
 */
function matchImported(
  index: ImportedIndex,
  occurrence: {
    key: string;
    uid?: string | null;
    startAt: Date;
    isRecurring?: boolean;
  },
): { reason: 'SAME' | 'MOVED' | null; movedFrom: string | null } {
  if (index.keys.has(occurrence.key))
    return { reason: 'SAME', movedFrom: null };
  if (occurrence.isRecurring !== false)
    return { reason: null, movedFrom: null };
  const starts = index.byUid.get(
    occurrence.uid || uidOfImportKey(occurrence.key),
  );
  if (!starts?.length) return { reason: null, movedFrom: null };
  const target = occurrence.startAt.getTime();
  const nearest = starts.reduce((best, start) =>
    Math.abs(Date.parse(start) - target) < Math.abs(Date.parse(best) - target)
      ? start
      : best,
  );
  return { reason: 'MOVED', movedFrom: nearest };
}

function candidateOf(
  id: string,
  kind: CalendarImportKind,
  title: string,
  startAt: Date,
  plate: string | null,
): DuplicateCandidate {
  return {
    id,
    kind,
    title,
    startAt: startAt.toISOString(),
    plate,
    start: startAt.getTime(),
    normalizedTitle: normalizeTitle(title),
    normalizedPlate: plate ? normalizePlate(plate) : null,
  };
}

function phoneKey(value: string | null | undefined) {
  const digits = (value ?? '').replace(/\D/g, '');
  return digits.length >= 9 ? digits.slice(-9) : null;
}

function uniqueByKey<T extends { key: string }>(items: T[]) {
  const seen = new Set<string>();
  return items.filter((item) =>
    seen.has(item.key) ? false : (seen.add(item.key), true),
  );
}

function truncate(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

@Injectable()
export class CalendarImportService {
  private readonly logger = new Logger(CalendarImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly credentials: CredentialCryptoService,
    private readonly icloud: IcloudCaldavClient,
    private readonly appointments: AppointmentsService,
  ) {}

  // ─── Vista previa ──────────────────────────────────────────────────────────

  async preview(tenantId: string, dto: CalendarImportPreviewDto) {
    const timeZone = await this.getTimeZone(tenantId);
    if (dto.to < dto.from)
      throw new BadRequestException('El fin del rango es anterior al inicio');
    if (addDaysToDateOnly(dto.from, MAX_RANGE_DAYS) < dto.to) {
      throw new BadRequestException('El rango máximo es de 3 años');
    }
    const range = {
      from: utcRangeForLocalDate(dto.from, timeZone).start,
      to: utcRangeForLocalDate(dto.to, timeZone).end,
    };

    const occurrences = await this.readSource(tenantId, dto, range, timeZone);
    const truncated = occurrences.length > CALENDAR_IMPORT_MAX_ROWS;
    const rows = await this.buildRows(
      tenantId,
      occurrences.slice(0, CALENDAR_IMPORT_MAX_ROWS),
      timeZone,
    );

    return {
      timeZone,
      total: occurrences.length,
      truncated,
      rows,
      summary: {
        appointments: rows.filter(
          (row) =>
            !row.alreadyImported && row.suggestion.kind === 'APPOINTMENT',
        ).length,
        events: rows.filter(
          (row) => !row.alreadyImported && row.suggestion.kind === 'EVENT',
        ).length,
        alreadyImported: rows.filter((row) => row.alreadyImported).length,
        possibleDuplicates: rows.filter(
          (row) => !row.alreadyImported && row.possibleDuplicateOf,
        ).length,
      },
    };
  }

  private async readSource(
    tenantId: string,
    dto: CalendarImportPreviewDto,
    range: { from: Date; to: Date },
    timeZone: string,
  ): Promise<SourceOccurrence[]> {
    if (dto.source === 'FILE') {
      const text = dto.icsText ?? '';
      if (!text.includes('BEGIN:VCALENDAR')) {
        throw new BadRequestException(
          'El archivo no parece un calendario (.ics)',
        );
      }
      try {
        // Un fichero puede repetir el mismo evento (exportaciones juntadas): se deja uno.
        return uniqueByKey(
          parseIcs([text], range, timeZone).map((occurrence) => ({
            ...occurrence,
            calendarName: 'Archivo .ics',
          })),
        );
      } catch (error) {
        this.logger.warn(
          `ICS no válido: ${error instanceof Error ? error.message : error}`,
        );
        throw new BadRequestException('No se pudo leer el archivo .ics');
      }
    }

    const integration = await this.prisma.calendarIntegration.findFirst({
      where: TenantPrisma.where(tenantId, { provider: 'ICLOUD' }),
      include: { calendars: true },
    });
    if (!integration)
      throw new NotFoundException('No hay ninguna cuenta de iCloud conectada');

    const selected = dto.calendarIds?.length
      ? integration.calendars.filter((calendar) =>
          dto.calendarIds!.includes(calendar.id),
        )
      : integration.calendars.filter((calendar) => calendar.isEnabled);
    if (selected.length === 0)
      throw new BadRequestException('Elige al menos un calendario');

    const password = this.credentials.decrypt(integration);
    const credentials = { username: integration.username, password };
    const out: SourceOccurrence[] = [];
    for (const calendar of selected) {
      const texts = await this.icloud.fetchRawCalendarData(
        credentials,
        calendar.remoteHref,
        range.from,
        range.to,
      );
      for (const occurrence of parseIcs(texts, range, timeZone)) {
        out.push({ ...occurrence, calendarName: calendar.displayName });
      }
    }
    // Un mismo evento puede estar en dos calendarios (invitaciones): se deja uno.
    return uniqueByKey(out).sort(
      (a, b) => a.startAt.getTime() - b.startAt.getTime(),
    );
  }

  private async buildRows(
    tenantId: string,
    occurrences: SourceOccurrence[],
    timeZone: string,
  ): Promise<CalendarImportPreviewRow[]> {
    if (occurrences.length === 0) return [];
    const uids = [...new Set(occurrences.map((occurrence) => occurrence.uid))];

    const [importedIndex, legacyAppointments, vehicles, customers] =
      await Promise.all([
        this.loadImportedIndex(tenantId),
        // Citas creadas antes desde eventos sincronizados de iCloud.
        this.prisma.appointment.findMany({
          where: TenantPrisma.where(tenantId, {
            importKey: null,
            sourceCalendarEvent: { is: { remoteUid: { in: uids } } },
          }),
          select: {
            sourceCalendarEvent: { select: { remoteUid: true, startAt: true } },
          },
        }),
        this.prisma.vehicle.findMany({
          where: TenantPrisma.where(tenantId),
          select: {
            id: true,
            plate: true,
            brand: true,
            model: true,
            customerId: true,
            customer: { select: { id: true, name: true } },
          },
        }),
        this.prisma.customer.findMany({
          where: TenantPrisma.where(tenantId, {
            OR: [{ phone: { not: null } }, { phone2: { not: null } }],
          }),
          select: { id: true, name: true, phone: true, phone2: true },
        }),
      ]);

    const legacy = legacyAppointments
      .map((row) => row.sourceCalendarEvent)
      .filter((event): event is { remoteUid: string | null; startAt: Date } =>
        Boolean(event),
      );
    const vehicleByPlate = new Map(
      vehicles.map((vehicle) => [normalizePlate(vehicle.plate), vehicle]),
    );
    const customerByPhone = new Map<string, { id: string; name: string }>();
    for (const customer of customers) {
      for (const phone of [customer.phone, customer.phone2]) {
        const key = phoneKey(phone);
        if (key && !customerByPhone.has(key))
          customerByPhone.set(key, { id: customer.id, name: customer.name });
      }
    }
    const now = Date.now();

    const prepared = occurrences.map((occurrence) => {
      const classification = classifyCalendarEvent(
        occurrence.title,
        occurrence.description,
      );
      const match = matchImported(importedIndex, occurrence);
      // La sincronización antigua leía mal las zonas horarias: margen de ±14 h.
      const legacyMatch = legacy.some(
        (event) =>
          event.remoteUid === occurrence.uid &&
          Math.abs(event.startAt.getTime() - occurrence.startAt.getTime()) <=
            14 * 3_600_000,
      );
      const importedReason: CalendarImportPreviewRow['importedReason'] =
        match.reason ?? (legacyMatch ? 'LEGACY' : null);
      return {
        occurrence,
        classification,
        importedReason,
        movedFrom: match.movedFrom,
      };
    });

    const pending = prepared
      .filter((item) => !item.importedReason)
      .map((item) => item.occurrence);
    const findDuplicate = await this.loadDuplicateFinder(
      tenantId,
      pending,
      timeZone,
    );

    return prepared.map(
      ({ occurrence, classification, importedReason, movedFrom }) => {
        const vehicle = classification.plate
          ? vehicleByPlate.get(normalizePlate(classification.plate))
          : undefined;
        const customerFromPhone = classification.phone
          ? customerByPhone.get(phoneKey(classification.phone) ?? '')
          : undefined;
        const customer = vehicle?.customer ?? customerFromPhone ?? null;
        return {
          key: occurrence.key,
          uid: occurrence.uid,
          calendarName: occurrence.calendarName,
          title: occurrence.title,
          description: occurrence.description,
          location: occurrence.location,
          startAt: occurrence.startAt.toISOString(),
          endAt: occurrence.endAt.toISOString(),
          allDay: occurrence.allDay,
          isRecurring: occurrence.isRecurring,
          isPast: occurrence.endAt.getTime() < now,
          alreadyImported: importedReason !== null,
          importedReason,
          movedFrom,
          possibleDuplicateOf: importedReason
            ? null
            : findDuplicate(occurrence, classification.plate),
          suggestion: {
            kind: classification.kind,
            eventType: classification.eventType,
            blocksCapacity:
              classification.eventType === AgendaEventType.CLOSURE,
            confidence: classification.confidence,
          },
          plate: classification.plate,
          phone: classification.phone,
          vehicle: vehicle
            ? {
                id: vehicle.id,
                plate: vehicle.plate,
                label:
                  [vehicle.brand, vehicle.model].filter(Boolean).join(' ') ||
                  null,
                customerId: vehicle.customerId,
              }
            : null,
          customer,
        };
      },
    );
  }

  /**
   * Claves de todo lo importado en el taller, agrupadas por UID. Se cargan
   * enteras (son pocas) porque un `LIKE 'uid@%'` no aprovecha el índice único
   * con la collation de la BD y con miles de UID sería una consulta enorme.
   */
  private async loadImportedIndex(tenantId: string): Promise<ImportedIndex> {
    const [appointments, events] = await Promise.all([
      this.prisma.appointment.findMany({
        where: TenantPrisma.where(tenantId, { importKey: { not: null } }),
        select: { importKey: true },
      }),
      this.prisma.agendaEvent.findMany({
        where: TenantPrisma.where(tenantId, { importKey: { not: null } }),
        select: { importKey: true },
      }),
    ]);
    const index: ImportedIndex = { keys: new Set(), byUid: new Map() };
    for (const row of [...appointments, ...events]) {
      if (row.importKey) addImportedKey(index, row.importKey);
    }
    return index;
  }

  /**
   * Huella contra lo que ya hay en la agenda, también lo creado a mano: mismo
   * inicio (±15 min, o el mismo día si es de todo el día) y la misma matrícula
   * o el mismo título normalizado.
   */
  private async loadDuplicateFinder(
    tenantId: string,
    occurrences: SourceOccurrence[],
    timeZone: string,
  ) {
    const none = () => null;
    if (occurrences.length === 0) return none;
    const starts = occurrences.map((occurrence) =>
      occurrence.startAt.getTime(),
    );
    // Un día de margen cubre las de todo el día en cualquier zona horaria.
    const from = new Date(Math.min(...starts) - 86_400_000);
    const to = new Date(Math.max(...starts) + 86_400_000);

    const [appointments, events] = await Promise.all([
      this.prisma.appointment.findMany({
        where: TenantPrisma.where(tenantId, {
          startAt: { gte: from, lte: to },
          status: {
            notIn: [AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW],
          },
        }),
        select: {
          id: true,
          title: true,
          startAt: true,
          vehiclePlateText: true,
          vehicle: { select: { plate: true } },
        },
      }),
      // Las copias de solo lectura de la sincronización antigua se borran al importar: no cuentan.
      this.prisma.agendaEvent.findMany({
        where: TenantPrisma.where(tenantId, {
          source: 'INTERNAL',
          startAt: { gte: from, lte: to },
        }),
        select: { id: true, title: true, startAt: true },
      }),
    ]);

    const candidates: DuplicateCandidate[] = [
      ...appointments.map((row) => {
        const plate =
          row.vehicle?.plate ?? row.vehiclePlateText ?? extractPlate(row.title);
        return candidateOf(
          row.id,
          'APPOINTMENT',
          row.title,
          row.startAt,
          plate,
        );
      }),
      ...events.map((row) =>
        candidateOf(
          row.id,
          'EVENT',
          row.title,
          row.startAt,
          extractPlate(row.title),
        ),
      ),
    ];
    if (candidates.length === 0) return none;
    const localDate = (value: Date | number) =>
      utcToZoned(new Date(value), timeZone).date;
    const candidateDates = new Map(
      candidates.map((candidate) => [candidate.id, localDate(candidate.start)]),
    );

    return (
      occurrence: SourceOccurrence,
      plate: string | null,
    ): PossibleDuplicate | null => {
      const start = occurrence.startAt.getTime();
      const day = occurrence.allDay ? localDate(start) : null;
      const title = normalizeTitle(truncate(occurrence.title, 200));
      const normalizedPlate = plate ? normalizePlate(plate) : null;
      let best: DuplicateCandidate | null = null;
      for (const candidate of candidates) {
        const sameTime = day
          ? candidateDates.get(candidate.id) === day
          : Math.abs(candidate.start - start) <= DUPLICATE_WINDOW_MS;
        if (!sameTime) continue;
        const samePlate = Boolean(
          normalizedPlate && candidate.normalizedPlate === normalizedPlate,
        );
        const sameTitle = Boolean(title && candidate.normalizedTitle === title);
        if (!samePlate && !sameTitle) continue;
        if (
          !best ||
          Math.abs(candidate.start - start) < Math.abs(best.start - start)
        )
          best = candidate;
      }
      if (!best) return null;
      return {
        id: best.id,
        kind: best.kind,
        title: best.title,
        startAt: best.startAt,
        plate: best.plate,
      };
    };
  }

  // ─── Importar ──────────────────────────────────────────────────────────────

  async apply(tenantId: string, userId: string, dto: CalendarImportApplyDto) {
    const timeZone = await this.getTimeZone(tenantId);
    const schedule = await this.getShopSchedule(tenantId);
    // Se repiten las comprobaciones 1 y 2 de la vista previa: entre medias pudo importarse algo.
    const imported = await this.loadImportedIndex(tenantId);

    const result = {
      appointments: 0,
      events: 0,
      skipped: 0,
      errors: [] as Array<{ key: string; title: string; message: string }>,
    };

    for (const row of dto.rows) {
      const match = matchImported(imported, {
        key: row.key,
        uid: row.uid,
        startAt: new Date(row.startAt),
        isRecurring: row.isRecurring,
      });
      if (match.reason) {
        result.skipped += 1;
        continue;
      }
      try {
        if (row.kind === 'APPOINTMENT') {
          await this.importAppointment(
            tenantId,
            userId,
            row,
            timeZone,
            schedule,
          );
          result.appointments += 1;
        } else {
          await this.importEvent(tenantId, row, timeZone);
          result.events += 1;
        }
        addImportedKey(imported, row.key);
        await this.removeSyncedCopy(tenantId, row);
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          result.skipped += 1;
          continue;
        }
        result.errors.push({
          key: row.key,
          title: row.title,
          message: error instanceof Error ? error.message : 'Error desconocido',
        });
      }
    }
    return result;
  }

  private async importAppointment(
    tenantId: string,
    userId: string,
    row: CalendarImportRowDto,
    timeZone: string,
    schedule: ReturnType<typeof parseWeeklySchedule>,
  ) {
    let startAt = new Date(row.startAt);
    let durationMinutes = Math.round(
      (new Date(row.endAt).getTime() - startAt.getTime()) / 60_000,
    );
    if (row.allDay) {
      // Cita de "todo el día": se coloca a la hora de apertura de ese día.
      const date = utcToZoned(startAt, timeZone).date;
      const firstSpan = schedule[String(isoWeekday(date))]?.[0];
      startAt = zonedToUtc(
        date,
        firstSpan ? hhmmToMinutes(firstSpan.start) : 9 * 60,
        timeZone,
      );
      durationMinutes = ALL_DAY_APPOINTMENT_MINUTES;
    }
    durationMinutes = Math.min(12 * 60, Math.max(15, durationMinutes));

    let customerId = row.customerId ?? null;
    if (row.vehicleId) {
      const vehicle = await this.prisma.vehicle.findFirst({
        where: TenantPrisma.where(tenantId, { id: row.vehicleId }),
        select: { customerId: true },
      });
      if (!vehicle) throw new NotFoundException('Vehículo no encontrado');
      customerId = vehicle.customerId;
    }

    const title = truncate(row.title.trim() || 'Cita', 200);
    const isPast = startAt.getTime() + durationMinutes * 60_000 < Date.now();
    await this.appointments.create(
      tenantId,
      userId,
      {
        title,
        notes: row.notes?.trim() ? truncate(row.notes.trim(), 2000) : undefined,
        customerId,
        vehicleId: row.vehicleId ?? null,
        vehiclePlateText: row.vehicleId ? null : row.plateText?.trim() || null,
        customerContactPhone: customerId ? null : row.phone?.trim() || null,
        status: isPast
          ? AppointmentStatus.COMPLETED
          : AppointmentStatus.SCHEDULED,
        jobs: [{ name: title, durationMinutes }],
        slots: [
          {
            label: truncate(title, 120),
            durationMinutes,
            startAt: startAt.toISOString(),
          },
        ],
      },
      { importKey: row.key, allowMissingVehicle: true },
    );
  }

  private async importEvent(
    tenantId: string,
    row: CalendarImportRowDto,
    timeZone: string,
  ) {
    const eventType = row.eventType ?? AgendaEventType.OTHER;
    let startAt = new Date(row.startAt);
    let endAt = new Date(row.endAt);
    if (row.allDay) {
      // Se normaliza a medianoche local del taller.
      startAt = utcRangeForLocalDate(
        utcToZoned(startAt, timeZone).date,
        timeZone,
      ).start;
      const lastDay = utcToZoned(new Date(endAt.getTime() - 1), timeZone).date;
      endAt = utcRangeForLocalDate(lastDay, timeZone).end;
    }
    if (endAt <= startAt) endAt = new Date(startAt.getTime() + 60 * 60_000);

    if (row.userId) {
      const user = await this.prisma.user.findFirst({
        where: TenantPrisma.where(tenantId, { id: row.userId }),
        select: { id: true },
      });
      if (!user) throw new NotFoundException('Mecánico no encontrado');
    }

    await this.prisma.agendaEvent.create({
      data: TenantPrisma.createData(tenantId, {
        source: 'INTERNAL',
        eventType,
        blocksCapacity:
          row.blocksCapacity ??
          (eventType === AgendaEventType.CLOSURE ||
            (eventType === AgendaEventType.ABSENCE && Boolean(row.userId))),
        title: truncate(row.title.trim() || 'Evento', 200),
        notes: row.notes?.trim() ? truncate(row.notes.trim(), 4000) : null,
        startAt,
        endAt,
        allDay: row.allDay,
        userId: row.userId ?? null,
        importKey: row.key,
      }),
    });
  }

  /** Quita la copia de solo lectura que dejó la sincronización antigua de iCloud. */
  private async removeSyncedCopy(tenantId: string, row: CalendarImportRowDto) {
    if (!row.uid) return;
    const startAt = new Date(row.startAt).getTime();
    await this.prisma.agendaEvent.deleteMany({
      where: TenantPrisma.where(tenantId, {
        source: 'ICLOUD',
        remoteUid: row.uid,
        appointment: null,
        startAt: {
          gte: new Date(startAt - 14 * 3_600_000),
          lte: new Date(startAt + 14 * 3_600_000),
        },
      }),
    });
  }

  // ─── Utilidades ────────────────────────────────────────────────────────────

  private async getTimeZone(tenantId: string) {
    const settings = await this.prisma.tenantSettings.findFirst({
      where: TenantPrisma.where(tenantId),
      select: { timeZone: true },
    });
    return settings?.timeZone ?? 'Europe/Madrid';
  }

  private async getShopSchedule(tenantId: string) {
    const settings = await this.prisma.tenantSettings.findFirst({
      where: TenantPrisma.where(tenantId),
      select: {
        weeklySchedule: true,
        workdayStartTime: true,
        workdayEndTime: true,
      },
    });
    return parseWeeklySchedule(
      settings?.weeklySchedule,
      defaultWeeklySchedule(
        settings?.workdayStartTime ?? '08:00',
        settings?.workdayEndTime ?? '18:00',
      ),
    );
  }
}

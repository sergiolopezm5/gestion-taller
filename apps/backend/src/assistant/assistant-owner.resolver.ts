import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { OPEN_WORK_ORDER_WHERE } from '../work-orders/lib/work-order-status';
import { AssistantDoubt } from './lib/assistant.types';
import {
  formatPlate,
  normalizePlate,
  plateSearchKeys,
  platesEqual,
} from './lib/spoken-plate';

/**
 * Vehículo (del taller o matrícula temporal) y contacto temporal de una acción que crea algo
 * a nombre de un cliente: `CREATE_WORK_ORDER` y `CREATE_APPOINTMENT`. Funciones con `prisma`
 * por argumento y todo con `TenantPrisma.where`.
 */

export interface VehicleCandidate {
  id: string;
  plate: string;
  brand: string | null;
  model: string | null;
  customerId: string;
}

export interface OwnerHints {
  plateHint?: string | null;
  digitsHint?: string | null;
  /** Matrícula sin formato español tal como se dictó («7777 AA»): es el texto de la temporal. */
  plateText?: string | null;
}

/** ¿Tiene el formato español habitual (`1234BCD`, `M1234AB`)? */
export function hasStandardPlateFormat(plate: string): boolean {
  return /^(\d{4}[BCDFGHJKLMNPRSTVWXYZ]{3}|[A-Z]{1,2}\d{4}[A-Z]{1,2})$/.test(
    normalizePlate(plate),
  );
}

export interface OwnerInput extends OwnerHints {
  /** Contacto dictado: se usa si el cliente no lo ha corregido a mano. */
  contact?: { name?: string | null; phone?: string | null } | null;
  /** Marca y modelo dictados: solo cuentan con vehículo temporal (con ficha se ignoran). */
  vehicle?: { brand?: string | null; model?: string | null } | null;
}

export interface OwnerOverrides {
  vehicleId?: string;
  vehiclePlateText?: string;
  vehicleBrandText?: string;
  vehicleModelText?: string;
  customerContactName?: string;
  customerContactPhone?: string;
}

export interface OwnerResolution {
  resolved: Record<string, unknown>;
  doubts: AssistantDoubt[];
  warnings: string[];
  vehicle?: VehicleCandidate;
}

export const MAX_OPTIONS = 10;
const MAX_VEHICLE_CANDIDATES = 50;
/** Candidatas que se traen de BD para comparar matrículas normalizadas en memoria. */
const MAX_PLATE_CANDIDATES = 200;
export const CONTACT_NAME_MAX = 120;
export const CONTACT_PHONE_MAX = 30;
const PLATE_TEXT_MAX = 20;
/** Marca y modelo del vehículo temporal (mismo límite que los DTO). */
export const VEHICLE_TEXT_MAX = 60;
export const VEHICLE_SELECT = {
  id: true,
  plate: true,
  brand: true,
  model: true,
  customerId: true,
} as const;

/** Matrícula temporal tecleada: mayúsculas y espacios simples; null si no tiene 2 letras o números. */
export function cleanPlateText(value: string): string | null {
  const text = value.trim().replace(/\s+/g, ' ').toUpperCase();
  return normalizePlate(text).length >= 2 && text.length <= PLATE_TEXT_MAX
    ? text
    : null;
}

export function vehicleLabel(v: VehicleCandidate): string {
  const model = [v.brand, v.model].filter(Boolean).join(' ');
  return model ? `${formatPlate(v.plate)} · ${model}` : formatPlate(v.plate);
}

/**
 * Vehículos del taller que encajan con la matrícula dictada. Con matrícula completa se busca
 * en BD por sus tramos (la guardada puede llevar espacios o guiones, y no tiene por qué ser
 * española) y se confirma comparando normalizados los dos lados. La búsqueda parcial por
 * dígitos queda solo para cuando únicamente se dictan dígitos.
 */
async function findVehicles(
  prisma: PrismaService,
  tenantId: string,
  hints: OwnerHints,
): Promise<{ vehicles: VehicleCandidate[]; partial: boolean }> {
  const plate = hints.plateHint ?? null;
  const insensitive = 'insensitive' as const;
  let where: Prisma.VehicleWhereInput;
  if (plate) {
    const keys = plateSearchKeys(plate);
    if (keys.length === 0) return { vehicles: [], partial: false };
    where = {
      OR: keys.map((k) => ({
        plate: { contains: k, mode: insensitive },
      })),
    };
  } else {
    const digits = hints.digitsHint ?? null;
    if (!digits) return { vehicles: [], partial: true };
    where = { plate: { contains: digits, mode: insensitive } };
  }
  const rows = (await prisma.vehicle.findMany({
    where: TenantPrisma.where(tenantId, where),
    select: VEHICLE_SELECT,
    take: plate ? MAX_PLATE_CANDIDATES : MAX_VEHICLE_CANDIDATES,
  })) as VehicleCandidate[];
  return {
    vehicles: plate ? rows.filter((v) => platesEqual(v.plate, plate)) : rows,
    partial: !plate,
  };
}

/** OT abierta con esa matrícula temporal (la guardada puede llevar espacios o guiones). */
async function openWorkOrderByPlateText(
  prisma: PrismaService,
  tenantId: string,
  plate: string,
): Promise<{ internalNumber: string } | undefined> {
  const keys = plateSearchKeys(plate);
  if (keys.length === 0) return undefined;
  const rows = (await prisma.workOrder.findMany({
    where: TenantPrisma.where(tenantId, {
      ...OPEN_WORK_ORDER_WHERE,
      vehicleId: null,
      OR: keys.map((k) => ({
        vehiclePlateText: { contains: k, mode: 'insensitive' },
      })),
    }),
    select: { internalNumber: true, vehiclePlateText: true },
    orderBy: { createdAt: 'desc' },
    take: MAX_PLATE_CANDIDATES,
  })) as { internalNumber: string; vehiclePlateText: string | null }[];
  return rows.find((w) => platesEqual(w.vehiclePlateText, plate));
}

/**
 * Resuelve el vehículo y el contacto. Un id del cliente (`overrides.vehicleId`) se verifica
 * contra el tenant (400 si no existe). Nunca bloquea por un vehículo sin dar de alta (D-139).
 * `subject` solo cambia el texto de los avisos ("la OT" / "la cita"); el aviso de OT abierta es
 * solo de la OT. El contacto dictado manda salvo que el cliente lo haya corregido (`overrides`
 * con valor, aunque sea vacío); con vehículo no hay contacto temporal.
 */
export async function resolveOwner(
  prisma: PrismaService,
  tenantId: string,
  input: OwnerInput,
  overrides: OwnerOverrides,
  subject: 'OT' | 'cita',
): Promise<OwnerResolution> {
  const doubts: AssistantDoubt[] = [];
  const warnings: string[] = [];
  const resolved: Record<string, unknown> = {};

  let vehicle: VehicleCandidate | undefined;
  let partialMatch = false;
  /** Matrícula para una OT o cita sin vehículo del taller. */
  let tempPlate: string | undefined;
  let searchHints: OwnerHints | null = null;

  if (overrides.vehicleId) {
    vehicle = (await prisma.vehicle.findFirst({
      where: TenantPrisma.where(tenantId, { id: overrides.vehicleId }),
      select: VEHICLE_SELECT,
    })) as VehicleCandidate | undefined;
    if (!vehicle)
      throw new BadRequestException('El vehículo indicado no existe');
  } else if (overrides.vehiclePlateText !== undefined) {
    const typed = cleanPlateText(overrides.vehiclePlateText);
    if (!typed)
      throw new BadRequestException(
        'La matrícula debe tener de 2 a 20 caracteres, con al menos 2 letras o números',
      );
    searchHints = { plateHint: typed };
    tempPlate = typed;
  } else if (input.plateHint || input.digitsHint) {
    searchHints = input;
    if (input.plateHint)
      tempPlate =
        (input.plateText ? cleanPlateText(input.plateText) : null) ??
        formatPlate(input.plateHint);
  } else {
    doubts.push({ field: 'vehicleId', kind: 'MISSING' });
  }

  if (searchHints) {
    const { vehicles, partial } = await findVehicles(
      prisma,
      tenantId,
      searchHints,
    );
    if (vehicles.length === 1) {
      vehicle = vehicles[0];
      partialMatch = partial;
      tempPlate = undefined;
    } else if (vehicles.length > 1) {
      tempPlate = undefined;
      doubts.push({
        field: 'vehicleId',
        kind: 'MULTIPLE',
        options: vehicles
          .slice(0, MAX_OPTIONS)
          .map((v) => ({ id: v.id, label: vehicleLabel(v) })),
      });
    } else if (!tempPlate) {
      // Solo dígitos y ninguna coincidencia: no hay matrícula que guardar.
      doubts.push({ field: 'vehicleId', kind: 'MISSING' });
    }
  }

  if (vehicle) {
    resolved.vehicleId = vehicle.id;
    resolved.vehicleLabel = vehicleLabel(vehicle);
    resolved.customerId = vehicle.customerId;
    if (partialMatch) resolved.partialMatch = true;
    if (subject === 'OT') {
      const open = await prisma.workOrder.findFirst({
        where: TenantPrisma.where(tenantId, {
          vehicleId: vehicle.id,
          ...OPEN_WORK_ORDER_WHERE,
        }),
        select: { internalNumber: true },
      });
      if (open)
        warnings.push(
          `La ${formatPlate(vehicle.plate)} ya tiene una OT abierta (OT ${open.internalNumber})`,
        );
    }
  } else if (tempPlate) {
    resolved.vehiclePlateText = tempPlate;
    // Marca y modelo del temporal: lo que corrigió el cliente (aunque sea vacío, que lo borra)
    // manda sobre lo dictado y se recuerda para que un nuevo dictado no lo pise.
    const brand = (
      overrides.vehicleBrandText ??
      input.vehicle?.brand ??
      ''
    ).trim();
    const model = (
      overrides.vehicleModelText ??
      input.vehicle?.model ??
      ''
    ).trim();
    if (brand) resolved.vehicleBrandText = brand.slice(0, VEHICLE_TEXT_MAX);
    if (model) resolved.vehicleModelText = model.slice(0, VEHICLE_TEXT_MAX);
    if (
      overrides.vehicleBrandText !== undefined ||
      overrides.vehicleModelText !== undefined
    )
      resolved.vehicleEdited = true;
    warnings.push(
      `La matrícula ${tempPlate} no está dada de alta: ${
        subject === 'OT' ? 'la OT' : 'la cita'
      } se creará con matrícula temporal`,
    );
    if (!hasStandardPlateFormat(tempPlate))
      warnings.push(
        `La matrícula ${tempPlate} no tiene el formato habitual: compruébala`,
      );
    if (subject === 'OT') {
      const open = await openWorkOrderByPlateText(prisma, tenantId, tempPlate);
      if (open)
        warnings.push(
          `La ${tempPlate} ya tiene una OT abierta (OT ${open.internalNumber})`,
        );
    }
  }
  if (!vehicle) {
    // Contacto temporal: solo sin vehículo (con vehículo, el cliente es el del vehículo).
    const name = (
      overrides.customerContactName ??
      input.contact?.name ??
      ''
    ).trim();
    const phone = (
      overrides.customerContactPhone ??
      input.contact?.phone ??
      ''
    ).trim();
    if (name) resolved.customerContactName = name.slice(0, CONTACT_NAME_MAX);
    if (phone)
      resolved.customerContactPhone = phone.slice(0, CONTACT_PHONE_MAX);
    // Un valor del cliente (aunque sea vacío, que lo borra) manda sobre lo dictado y se recuerda.
    if (
      overrides.customerContactName !== undefined ||
      overrides.customerContactPhone !== undefined
    )
      resolved.contactEdited = true;
  }
  return { resolved, doubts, warnings, vehicle };
}

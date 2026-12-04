import { WorkOrderStatus } from '@prisma/client';
import { formatPlate } from './spoken-plate';

/** OT con lo mínimo para mostrarla y avisar (la del asistente: resolución y búsquedas). */
export interface OpenWorkOrder {
  id: string;
  internalNumber: string;
  title: string | null;
  status: WorkOrderStatus;
  createdAt: Date;
  vehiclePlateText: string | null;
  vehicle: { plate: string } | null;
}

export const OPEN_WO_SELECT = {
  id: true,
  internalNumber: true,
  title: true,
  status: true,
  createdAt: true,
  vehiclePlateText: true,
  vehicle: { select: { plate: true } },
} as const;

export function woPlate(wo: OpenWorkOrder): string | null {
  return wo.vehicle?.plate ?? wo.vehiclePlateText ?? null;
}

function formatDate(date: Date): string {
  const d = String(date.getUTCDate()).padStart(2, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${d}/${m}/${date.getUTCFullYear()}`;
}

/** Texto de una OT en las opciones de duda y en el buscador. */
export function woLabel(wo: OpenWorkOrder): string {
  const plate = woPlate(wo);
  const subject =
    wo.title?.trim() || (plate ? formatPlate(plate) : 'Sin matrícula');
  return `OT ${wo.internalNumber} · ${subject} · ${formatDate(wo.createdAt)}`;
}

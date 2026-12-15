import { getWorkOrderVehicleLabel } from "@/features/workOrders/lib/work-order-display";
import type { TimeEntry } from "../model/types";

export function getTimeEntryUserLabel(entry: TimeEntry) {
  return entry.user.displayName?.trim() || entry.user.email;
}

export function getTimeEntryVehicleLabel(entry: TimeEntry) {
  return getWorkOrderVehicleLabel(entry.workOrder);
}

export function getTimeEntryWorkOrderLabel(entry: TimeEntry) {
  return `#${entry.workOrder.internalNumber} · ${getTimeEntryVehicleLabel(entry)}`;
}

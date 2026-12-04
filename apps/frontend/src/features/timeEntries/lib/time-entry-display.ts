import type { TimeEntry } from "../model/types";

export function getTimeEntryUserLabel(entry: TimeEntry) {
  return entry.user.displayName?.trim() || entry.user.email;
}

export function getTimeEntryVehicleLabel(entry: TimeEntry) {
  const plate =
    entry.workOrder.vehicle?.plate ??
    entry.workOrder.vehiclePlateText ??
    "Sin matrícula";
  const model = [
    entry.workOrder.vehicle ? entry.workOrder.vehicle.brand : entry.workOrder.vehicleBrandText,
    entry.workOrder.vehicle ? entry.workOrder.vehicle.model : entry.workOrder.vehicleModelText,
  ]
    .filter(Boolean)
    .join(" ");
  return model ? `${plate} · ${model}` : plate;
}

export function getTimeEntryWorkOrderLabel(entry: TimeEntry) {
  return `#${entry.workOrder.internalNumber} · ${getTimeEntryVehicleLabel(entry)}`;
}

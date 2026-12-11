import type { UserRole } from "@/features/auth/model/types";

export type TimeEntry = {
  id: string;
  tenantId: string;
  workOrderId: string;
  userId: string;
  workOrderServiceId: string | null;
  startedAt: string;
  finishedAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  user: {
    id: string;
    email: string;
    displayName: string | null;
    role: UserRole;
  };
  workOrder: {
    id: string;
    internalNumber: string;
    vehicleId: string | null;
    vehiclePlateText: string | null;
    vehicleBrandText: string | null;
    vehicleModelText: string | null;
    vehicle: {
      plate: string;
      brand: string | null;
      model: string | null;
    } | null;
    customer: { name: string } | null;
  };
  workOrderService: { id: string; name: string } | null;
};

export type TimeEntryHistoryParams = {
  from: string;
  to: string;
  date: string;
  timeZone: string;
  workOrderId?: string;
  vehicleId?: string;
  userId?: string;
};

export type HistoryTimeEntry = TimeEntry & {
  durationSeconds: number;
};

export type TimeEntryHistoryResponse = {
  from: string;
  to: string;
  entries: HistoryTimeEntry[];
  totalSeconds: number;
  totalsByMechanic: Array<{
    userId: string;
    displayName: string | null;
    email: string;
    totalSeconds: number;
  }>;
  totalsByWorkOrder: Array<{
    workOrderId: string;
    internalNumber: string;
    vehicleLabel: string;
    totalSeconds: number;
  }>;
  mechanics: Array<{
    id: string;
    email: string;
    displayName: string | null;
    role: UserRole;
  }>;
  availableWorkOrders: Array<{
    workOrderId: string;
    internalNumber: string;
    vehicleLabel: string;
  }>;
  filters: {
    workOrderId: string | null;
    vehicleId: string | null;
    userId: string | null;
  };
};

export type StartOwnEntryPayload = {
  workOrderId: string;
  /** Sin él, el backend usa el servicio principal (D-312). */
  workOrderServiceId?: string;
  notes?: string;
};

export type AdminCreateEntryPayload = {
  userId: string;
  workOrderId: string;
  /** Sin él, el backend usa el servicio principal (D-312). */
  workOrderServiceId?: string;
  startedAt: string;
  finishedAt?: string;
  notes?: string;
};

export type UpdateEntryPayload = {
  workOrderServiceId?: string | null;
  startedAt?: string;
  finishedAt?: string | null;
  notes?: string | null;
};

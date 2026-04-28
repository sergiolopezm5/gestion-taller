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
    role: UserRole;
  };
  workOrder: {
    id: string;
    internalNumber: string;
    vehicle: { plate: string; brand: string | null; model: string | null } | null;
    customer: { name: string } | null;
  };
  workOrderService: { id: string; name: string } | null;
};

export type StartOwnEntryPayload = {
  workOrderId: string;
  workOrderServiceId?: string;
  notes?: string;
};

export type AdminCreateEntryPayload = {
  userId: string;
  workOrderId: string;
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

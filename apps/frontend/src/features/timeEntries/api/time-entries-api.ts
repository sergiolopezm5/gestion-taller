import { httpRequest } from "@/shared/api/http-client";
import type {
  TimeEntry,
  StartOwnEntryPayload,
  AdminCreateEntryPayload,
  UpdateEntryPayload,
} from "../model/types";

export function getTimeEntriesRequest(params?: Record<string, string>) {
  const qs = params ? "?" + new URLSearchParams(params).toString() : "";
  return httpRequest<TimeEntry[]>(`/time-entries${qs}`);
}

export function startOwnEntryRequest(payload: StartOwnEntryPayload) {
  return httpRequest<TimeEntry>("/time-entries/start", {
    method: "POST",
    body: payload,
  });
}

export function stopEntryRequest(id: string) {
  return httpRequest<TimeEntry>(`/time-entries/${id}/stop`, {
    method: "PATCH",
  });
}

export function adminCreateEntryRequest(payload: AdminCreateEntryPayload) {
  return httpRequest<TimeEntry>("/time-entries/admin", {
    method: "POST",
    body: payload,
  });
}

export function adminUpdateEntryRequest(id: string, payload: UpdateEntryPayload) {
  return httpRequest<TimeEntry>(`/time-entries/${id}`, {
    method: "PATCH",
    body: payload,
  });
}

export function adminDeleteEntryRequest(id: string) {
  return httpRequest<{ id: string }>(`/time-entries/${id}`, {
    method: "DELETE",
  });
}

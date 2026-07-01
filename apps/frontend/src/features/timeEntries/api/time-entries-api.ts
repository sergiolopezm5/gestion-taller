import { httpBlobRequest, httpRequest } from "@/shared/api/http-client";
import type {
  TimeEntry,
  StartOwnEntryPayload,
  AdminCreateEntryPayload,
  UpdateEntryPayload,
  TimeEntryHistoryParams,
  TimeEntryHistoryResponse,
} from "../model/types";

function historyQuery(params: TimeEntryHistoryParams) {
  const query = new URLSearchParams({
    from: params.from,
    to: params.to,
    date: params.date,
    timeZone: params.timeZone,
  });
  if (params.workOrderId) query.set("workOrderId", params.workOrderId);
  if (params.vehicleId) query.set("vehicleId", params.vehicleId);
  if (params.userId) query.set("userId", params.userId);
  return query.toString();
}

export function getTimeEntryHistoryRequest(params: TimeEntryHistoryParams) {
  return httpRequest<TimeEntryHistoryResponse>(
    `/time-entries/history?${historyQuery(params)}`,
  );
}

export function getTimeEntryHistoryReportRequest(
  params: TimeEntryHistoryParams,
) {
  return httpBlobRequest(
    `/time-entries/history/report?${historyQuery(params)}`,
  );
}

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

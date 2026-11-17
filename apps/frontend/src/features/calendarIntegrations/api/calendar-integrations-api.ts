import { httpRequest } from '@/shared/api/http-client'
import type {
  CalendarDisconnectResult,
  CalendarImportApplyRow,
  CalendarImportPreview,
  CalendarImportPreviewRequest,
  CalendarImportResult,
  CalendarIntegration,
  CalendarIntegrationCalendar,
  ConnectIcloudDto,
} from '@/features/calendarIntegrations/model/types'

export function getCalendarIntegrationsRequest() {
  return httpRequest<CalendarIntegration[]>('/calendar-integrations')
}

export function connectIcloudRequest(payload: ConnectIcloudDto) {
  return httpRequest<CalendarIntegration>('/calendar-integrations/icloud', {
    method: 'POST',
    body: payload,
  })
}

export function updateIntegrationCalendarRequest(
  id: string,
  payload: { isEnabled?: boolean; color?: string | null },
) {
  return httpRequest<CalendarIntegrationCalendar>(`/calendar-integrations/calendars/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function previewCalendarImportRequest(payload: CalendarImportPreviewRequest) {
  return httpRequest<CalendarImportPreview>('/calendar-integrations/import/preview', {
    method: 'POST',
    body: payload,
  })
}

export function applyCalendarImportRequest(rows: CalendarImportApplyRow[]) {
  return httpRequest<CalendarImportResult>('/calendar-integrations/import/apply', {
    method: 'POST',
    body: { rows },
  })
}

export function disconnectCalendarIntegrationRequest(id: string) {
  return httpRequest<CalendarDisconnectResult>(`/calendar-integrations/${id}`, { method: 'DELETE' })
}

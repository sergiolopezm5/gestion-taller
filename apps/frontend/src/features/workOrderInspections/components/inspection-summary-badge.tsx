import { Badge } from '@/components/ui/badge'

export function InspectionSummaryBadge({
  missingCount,
  isAllRated,
}: {
  missingCount: number
  isAllRated: boolean
}) {
  if (isAllRated) {
    return <Badge variant="secondary">Completa</Badge>
  }

  return <Badge variant="outline">{missingCount} pendientes</Badge>
}

import { useNavigate } from 'react-router-dom'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DraftInboxList } from '@/features/assistant/components/draft-inbox-list'
import { useAssistantCapabilities, usePendingApprovalCount } from '@/features/assistant/hooks/use-assistant'
import { useAuth } from '@/features/auth/model/auth-store'
import { isAdminLike } from '@/features/auth/lib/permissions'
import type { DraftScope } from '@/features/assistant/model/types'
import { PageContainer } from '@/shared/ui/page-container'
import { EmptyState, LoadingState } from '@/shared/ui/states'

const ROUTES: Record<DraftScope, string> = {
  mine: '/asistente',
  approval: '/asistente/por-aprobar',
}

/** Bandeja del asistente: «Mis borradores» (todos los roles) y «Por aprobar» (ADMIN y SUPERADMIN). */
export function AssistantInboxPage({ scope }: { scope: DraftScope }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const admin = isAdminLike(user?.role)
  const capabilities = useAssistantCapabilities()
  const pending = usePendingApprovalCount(admin && capabilities.data?.enabled === true)

  if (capabilities.isPending) {
    return (
      <PageContainer>
        <LoadingState />
      </PageContainer>
    )
  }
  if (capabilities.data?.enabled !== true) {
    return (
      <PageContainer>
        <EmptyState
          title="El asistente está desactivado"
          subtitle="Un administrador puede activarlo en Ajustes > Asistente de voz."
        />
      </PageContainer>
    )
  }

  return (
    <PageContainer className="space-y-4">
      <Tabs value={scope} onValueChange={(next) => navigate(ROUTES[next as DraftScope])}>
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="mine" className="flex-1 sm:flex-none">
            Mis borradores
          </TabsTrigger>
          {admin ? (
            <TabsTrigger value="approval" className="flex-1 gap-2 sm:flex-none">
              Por aprobar
              {pending.data ? (
                <span className="tabular-nums text-xs font-semibold text-primary">{pending.data}</span>
              ) : null}
            </TabsTrigger>
          ) : null}
        </TabsList>
      </Tabs>
      <DraftInboxList key={scope} scope={scope} />
    </PageContainer>
  )
}

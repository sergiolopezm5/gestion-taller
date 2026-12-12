import { useMutation } from '@tanstack/react-query'
import { AddTagMenu, TagChip } from '@/features/workflow/components/tag-chip'
import { updateWorkflowCardTagsRequest } from '@/features/workflow/api/workflow-api'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { cn } from '@/lib/utils'
import type { WorkflowTagColorKey } from '@/features/workflow/model/types'
import { useWorkOrderReadOnly } from '@/features/workOrders/model/work-order-read-only-context'
import { getErrorMessage } from '@/shared/api/http-client'

export function WorkOrderTagsBar({
  order,
  variant = 'card',
  parts = 'all',
}: {
  order: WorkOrderDetail
  /** `add`: solo «Nuevo tag» (cabecera compacta del móvil, donde los chips van aparte). */
  parts?: 'all' | 'add'
  /** `flow`: sin contenedor propio; chips y «Nuevo tag» entran en el flex del padre (cabecera de la OT). */
  variant?: 'card' | 'inline' | 'flow'
}) {
  const readOnly = useWorkOrderReadOnly()
  const addTagMutation = useMutation({
    mutationFn: (payload: { tag: string; colorKey: WorkflowTagColorKey }) =>
      updateWorkflowCardTagsRequest(order.id, {
        action: 'ADD',
        tag: payload.tag,
        colorKey: payload.colorKey,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(order.id) }),
        queryClient.invalidateQueries({ queryKey: ['work-orders'] }),
      ])
    },
  })

  const removeTagMutation = useMutation({
    mutationFn: (tag: string) =>
      updateWorkflowCardTagsRequest(order.id, {
        action: 'REMOVE',
        tag,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(order.id) }),
        queryClient.invalidateQueries({ queryKey: ['work-orders'] }),
      ])
    },
  })

  const tagColors = order.tagColors ?? {}
  const isInline = variant === 'inline'
  const isFlow = variant === 'flow'

  return (
    <section
      className={cn(
        isFlow ? 'contents' : isInline ? 'bg-transparent py-1' : 'rounded-2xl border bg-card p-4 shadow-sm',
      )}
    >
      <div className={isFlow ? 'contents' : 'flex flex-wrap items-center gap-2'}>
        {(parts === 'add' ? [] : order.tags).map((tag: string) => (
          <TagChip
            key={tag}
            tag={tag}
            editable={!readOnly}
            size={isInline || isFlow ? 'control' : 'chip'}
            disabled={removeTagMutation.isPending}
            colorKey={tagColors[tag] as WorkflowTagColorKey | undefined}
            onRemove={async () => {
              await removeTagMutation.mutateAsync(tag)
            }}
          />
        ))}

        {!readOnly ? (
          <AddTagMenu
            disabled={addTagMutation.isPending}
            label="Nuevo tag"
            size="control"
            onAdd={async (payload) => {
              await addTagMutation.mutateAsync(payload)
            }}
          />
        ) : null}
      </div>

      {addTagMutation.error ? (
        <p className={cn('text-xs text-destructive', isFlow ? 'basis-full' : 'mt-2')}>{getErrorMessage(addTagMutation.error)}</p>
      ) : null}
      {removeTagMutation.error ? (
        <p className={cn('text-xs text-destructive', isFlow ? 'basis-full' : 'mt-2')}>{getErrorMessage(removeTagMutation.error)}</p>
      ) : null}
    </section>
  )
}

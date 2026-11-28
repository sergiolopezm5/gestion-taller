import { useState } from 'react'
import { usePlanList } from '@/features/plans/hooks/use-plans'

/**
 * Plan elegido en un alta. Sin tocar nada vale el predeterminado (o "sin licencia" si no hay).
 * `planId` es lo que se envía: OWNER lo envía siempre que haya uno; SUPPORT solo si difiere del
 * predeterminado (no puede: el selector va bloqueado).
 */
export function usePlanChoice(isOwner: boolean) {
  const query = usePlanList()
  const [choice, setChoice] = useState<string | null>(null)
  const activePlans = (query.data ?? []).filter((plan) => plan.active)
  const defaultPlan = activePlans.find((plan) => plan.isDefault) ?? null
  const value = choice ?? defaultPlan?.id ?? ''
  const planId = value && (isOwner || value !== defaultPlan?.id) ? value : undefined
  return { query, activePlans, defaultPlan, value, setValue: setChoice, planId }
}

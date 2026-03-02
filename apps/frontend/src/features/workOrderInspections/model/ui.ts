import type { ComponentType, SVGProps } from 'react'
import {
  AlertCircle,
  Ban,
  CircleCheck,
  CircleSlash,
  CircleX,
} from 'lucide-react'
import type { InspectionRating } from '@/features/inspectionTemplates/model/types'

export type InspectionItemFilter = 'ALL' | InspectionRating

type IconComponent = ComponentType<SVGProps<SVGSVGElement>>

export const enabledInspectionRatings: InspectionRating[] = [
  'OK',
  'NEED_ATTENTION',
  'URGENT',
  'NOT_INSPECTED',
]

export const inspectionStatusMeta: Record<
  InspectionRating,
  {
    label: string
    icon: IconComponent
    chipClassName: string
    activeChipClassName: string
    iconClassName: string
    buttonClassName: string
    activeButtonClassName: string
  }
> = {
  OK: {
    label: 'OK',
    icon: CircleCheck,
    chipClassName: 'border-emerald-200 bg-white text-emerald-800',
    activeChipClassName: 'border-emerald-300 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200',
    iconClassName: 'text-emerald-600',
    buttonClassName: 'border-emerald-200 text-emerald-700 hover:bg-emerald-50',
    activeButtonClassName: 'border-emerald-300 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
  },
  NEED_ATTENTION: {
    label: 'Atención',
    icon: AlertCircle,
    chipClassName: 'border-amber-200 bg-white text-amber-800',
    activeChipClassName: 'border-amber-300 bg-amber-50 text-amber-900 ring-1 ring-amber-200',
    iconClassName: 'text-amber-600',
    buttonClassName: 'border-amber-200 text-amber-700 hover:bg-amber-50',
    activeButtonClassName: 'border-amber-300 bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  },
  URGENT: {
    label: 'Urgente',
    icon: CircleX,
    chipClassName: 'border-rose-200 bg-white text-rose-800',
    activeChipClassName: 'border-rose-300 bg-rose-50 text-rose-900 ring-1 ring-rose-200',
    iconClassName: 'text-rose-600',
    buttonClassName: 'border-rose-200 text-rose-700 hover:bg-rose-50',
    activeButtonClassName: 'border-rose-300 bg-rose-50 text-rose-800 ring-1 ring-rose-200',
  },
  NOT_INSPECTED: {
    label: 'Sin revisar',
    icon: Ban,
    chipClassName: 'border-slate-200 bg-white text-slate-700',
    activeChipClassName: 'border-slate-300 bg-slate-100 text-slate-900 ring-1 ring-slate-200',
    iconClassName: 'text-slate-500',
    buttonClassName: 'border-slate-200 text-slate-600 hover:bg-slate-100',
    activeButtonClassName: 'border-slate-300 bg-slate-100 text-slate-800 ring-1 ring-slate-200',
  },
  NA: {
    label: 'N/A',
    icon: CircleSlash,
    chipClassName: 'border-zinc-200 bg-white text-zinc-700',
    activeChipClassName: 'border-zinc-300 bg-zinc-100 text-zinc-900 ring-1 ring-zinc-200',
    iconClassName: 'text-zinc-500',
    buttonClassName: 'border-zinc-200 text-zinc-600 hover:bg-zinc-100',
    activeButtonClassName: 'border-zinc-300 bg-zinc-100 text-zinc-800 ring-1 ring-zinc-200',
  },
}

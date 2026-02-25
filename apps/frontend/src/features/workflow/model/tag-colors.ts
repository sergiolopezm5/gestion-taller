import type { WorkflowTagColorKey } from '@/features/workflow/model/types'

export type WorkflowTagColorDefinition = {
  key: WorkflowTagColorKey
  label: string
  chipClassName: string
  swatchClassName: string
}

export const WORKFLOW_TAG_COLORS: WorkflowTagColorDefinition[] = [
  {
    key: 'slate',
    label: 'Slate',
    chipClassName: 'border-slate-200 bg-slate-100 text-slate-700',
    swatchClassName: 'bg-slate-500',
  },
  {
    key: 'gray',
    label: 'Gray',
    chipClassName: 'border-zinc-200 bg-zinc-100 text-zinc-700',
    swatchClassName: 'bg-zinc-500',
  },
  {
    key: 'red',
    label: 'Red',
    chipClassName: 'border-red-200 bg-red-100 text-red-700',
    swatchClassName: 'bg-red-500',
  },
  {
    key: 'orange',
    label: 'Orange',
    chipClassName: 'border-orange-200 bg-orange-100 text-orange-700',
    swatchClassName: 'bg-orange-500',
  },
  {
    key: 'amber',
    label: 'Amber',
    chipClassName: 'border-amber-200 bg-amber-100 text-amber-700',
    swatchClassName: 'bg-amber-500',
  },
  {
    key: 'green',
    label: 'Green',
    chipClassName: 'border-emerald-200 bg-emerald-100 text-emerald-700',
    swatchClassName: 'bg-emerald-500',
  },
  {
    key: 'teal',
    label: 'Teal',
    chipClassName: 'border-teal-200 bg-teal-100 text-teal-700',
    swatchClassName: 'bg-teal-500',
  },
  {
    key: 'blue',
    label: 'Blue',
    chipClassName: 'border-blue-200 bg-blue-100 text-blue-700',
    swatchClassName: 'bg-blue-500',
  },
  {
    key: 'indigo',
    label: 'Indigo',
    chipClassName: 'border-indigo-200 bg-indigo-100 text-indigo-700',
    swatchClassName: 'bg-indigo-500',
  },
  {
    key: 'rose',
    label: 'Rose',
    chipClassName: 'border-rose-200 bg-rose-100 text-rose-700',
    swatchClassName: 'bg-rose-500',
  },
]

export const WORKFLOW_TAG_COLOR_FALLBACK: WorkflowTagColorKey = 'slate'

export const WORKFLOW_TAG_COLOR_MAP = Object.fromEntries(
  WORKFLOW_TAG_COLORS.map((color) => [color.key, color]),
) as Record<WorkflowTagColorKey, WorkflowTagColorDefinition>

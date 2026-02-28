import { type MouseEvent, type PointerEvent } from 'react'
import { AddTagMenu, TagChip } from '@/features/workflow/components/work-order-workflow-card'
import type { WorkflowTagColorKey } from '@/features/workflow/model/types'

function stop(event: MouseEvent | PointerEvent) {
  event.stopPropagation()
}

export function InlineTagsEditor({
  tags,
  tagColors,
  disabled,
  onChange,
}: {
  tags: string[]
  tagColors?: Record<string, WorkflowTagColorKey>
  disabled?: boolean
  onChange: (next: { tags: string[]; tagColors: Record<string, WorkflowTagColorKey> }) => void
}) {
  const colors = tagColors ?? {}

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1" onClick={stop} onPointerDown={stop}>
      {tags.map((tag) => (
        <div key={tag} className="max-w-full">
          <TagChip
            tag={tag}
            editable
            disabled={disabled}
            colorKey={colors[tag]}
            onRemove={() => {
              const nextTags = tags.filter((item) => item !== tag)
              const nextColors = { ...colors }
              delete nextColors[tag]
              onChange({ tags: nextTags, tagColors: nextColors })
            }}
          />
        </div>
      ))}
      <div className="origin-left scale-95">
        <AddTagMenu
          disabled={disabled}
          label=""
          onAdd={(payload) => {
            const tag = payload.tag.trim()
            if (!tag) return
            const nextTags = tags.includes(tag) ? tags : [...tags, tag]
            onChange({
              tags: nextTags,
              tagColors: { ...colors, [tag]: payload.colorKey },
            })
          }}
        />
      </div>
    </div>
  )
}

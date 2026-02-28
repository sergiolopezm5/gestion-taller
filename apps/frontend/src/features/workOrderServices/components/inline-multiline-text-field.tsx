import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

function resizeTextarea(node: HTMLTextAreaElement | null) {
  if (!node) return
  node.style.height = '0px'
  node.style.height = `${Math.max(node.scrollHeight, 32)}px`
}

export function InlineMultilineTextField({
  value,
  placeholder,
  className,
  autoFocus = false,
  selectOnFocus = false,
  clearOnFirstInputFromSelectedValue = false,
  onChange,
  onCommit,
}: {
  value: string
  placeholder?: string
  className?: string
  autoFocus?: boolean
  selectOnFocus?: boolean
  clearOnFirstInputFromSelectedValue?: boolean
  onChange?: (value: string) => void
  onCommit?: (value: string) => void
}) {
  const [editing, setEditing] = useState(autoFocus)
  const [draft, setDraft] = useState(value)
  const [shouldClearOnNextPrintable, setShouldClearOnNextPrintable] = useState(
    autoFocus && selectOnFocus && clearOnFirstInputFromSelectedValue,
  )
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    setDraft(value)
  }, [value])

  useEffect(() => {
    if (!autoFocus) return
    setEditing(true)
    setShouldClearOnNextPrintable(selectOnFocus && clearOnFirstInputFromSelectedValue)
  }, [autoFocus, clearOnFirstInputFromSelectedValue, selectOnFocus])

  useLayoutEffect(() => {
    resizeTextarea(textareaRef.current)
  }, [draft, editing])

  useEffect(() => {
    if (!editing) return
    const node = textareaRef.current
    if (!node) return
    node.focus({ preventScroll: true })
    if (selectOnFocus) node.select()
  }, [editing, selectOnFocus])

  const commit = () => {
    onCommit?.(draft)
    setEditing(false)
    setShouldClearOnNextPrintable(false)
  }

  if (!editing) {
    return (
      <button
        type="button"
        data-stop-row-click="true"
        onClick={(event) => {
          event.stopPropagation()
          setEditing(true)
        }}
        className={cn(
          'block min-h-8 w-full rounded-md border border-transparent px-2 py-1 text-left text-sm leading-tight text-slate-900 hover:border-border hover:bg-white',
          !draft && 'text-muted-foreground',
          className,
        )}
      >
        <span className="block whitespace-normal break-words">{draft || placeholder || '-'}</span>
      </button>
    )
  }

  return (
    <textarea
      ref={textareaRef}
      rows={1}
      data-stop-row-click="true"
      value={draft}
      placeholder={placeholder}
      className={cn(
        'block min-h-8 w-full resize-none rounded-md border border-transparent bg-transparent px-2 py-1 text-sm leading-tight hover:border-border focus:border-primary focus:bg-white focus:outline-none',
        className,
      )}
      onClick={(event) => event.stopPropagation()}
      onChange={(event) => {
        const next = event.target.value
        setDraft(next)
        setShouldClearOnNextPrintable(false)
        onChange?.(next)
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (
          shouldClearOnNextPrintable &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey &&
          event.key.length === 1
        ) {
          event.preventDefault()
          setDraft(event.key)
          setShouldClearOnNextPrintable(false)
          onChange?.(event.key)
          return
        }

        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault()
          commit()
          return
        }

        if (event.key === 'Escape') {
          event.preventDefault()
          setDraft(value)
          setEditing(false)
          setShouldClearOnNextPrintable(false)
          return
        }

        if (event.key.length > 1) {
          setShouldClearOnNextPrintable(false)
        }
      }}
    />
  )
}

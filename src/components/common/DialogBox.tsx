import { useEffect, useRef, useState } from 'react'

export type DialogKind = 'input' | 'confirm' | 'message'

interface DialogBoxProps {
  open: boolean
  kind: DialogKind
  title: string
  message?: string
  defaultValue?: string
  confirmLabel?: string
  cancelLabel?: string
  onConfirm: (value?: string) => void
  onCancel: () => void
}

export function DialogBox({
  open,
  kind,
  title,
  message,
  defaultValue = '',
  confirmLabel = 'OK',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: DialogBoxProps) {
  const [value, setValue] = useState(defaultValue)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', handleKeyDown)
    if (kind === 'input') inputRef.current?.focus()
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, kind, onCancel])

  if (!open) return null

  const submit = () => {
    if (kind === 'input' && !value.trim()) return
    onConfirm(kind === 'input' ? value.trim() : undefined)
  }

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center bg-black/35 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="nexos-dialog-title"
        className="nx-glass-panel w-full max-w-sm rounded-2xl p-4"
      >
        <h2 id="nexos-dialog-title" className="text-sm font-semibold text-[var(--nx-text-primary)]">
          {title}
        </h2>
        {message && (
          <p className="mt-2 text-xs leading-relaxed text-[var(--nx-text-secondary)]">
            {message}
          </p>
        )}
        {kind === 'input' && (
          <input
            ref={inputRef}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') submit()
            }}
            className="mt-3 w-full rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] px-3 py-2 text-sm text-[var(--nx-text-primary)] outline-none focus:border-[var(--nx-accent)]"
          />
        )}
        <div className="mt-4 flex justify-end gap-2">
          {kind !== 'message' && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-[var(--nx-surface-border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--nx-surface-glass)]"
            >
              {cancelLabel}
            </button>
          )}
          <button
            type="button"
            onClick={submit}
            className="rounded-lg bg-[var(--nx-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--nx-text-on-accent)]"
          >
            {kind === 'message' ? 'OK' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

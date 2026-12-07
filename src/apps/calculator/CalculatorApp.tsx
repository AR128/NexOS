import { useCallback, useEffect, useState } from 'react'

interface CalculatorAppProps {
  isActive: boolean
}

const KEYS = [
  'C', '(', ')', '/',
  '7', '8', '9', '*',
  '4', '5', '6', '-',
  '1', '2', '3', '+',
  '0', '.', 'DEL', '=',
]

export function CalculatorApp({ isActive }: CalculatorAppProps) {
  const [expr, setExpr] = useState('0')

  const press = useCallback((token: string) => {
    if (token === 'C') {
      setExpr('0')
      return
    }
    if (token === 'DEL') {
      setExpr((prev) => (prev.length <= 1 ? '0' : prev.slice(0, -1)))
      return
    }
    if (token === '=') {
      try {
        const sanitized = expr.replace(/[^0-9+\-*/.() ]/g, '')
        const result = Function(`"use strict"; return (${sanitized})`)()
        setExpr(Number.isFinite(result) ? String(result) : 'Error')
      } catch {
        setExpr('Error')
      }
      return
    }
    setExpr((prev) => (prev === '0' || prev === 'Error' ? token : prev + token))
  }, [expr])

  useEffect(() => {
    if (!isActive) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input, textarea, select, [contenteditable="true"]')
      ) {
        return
      }

      if (/^[0-9+\-*/.()]$/.test(event.key)) {
        event.preventDefault()
        press(event.key)
      } else if (event.key === 'Enter' || event.key === '=') {
        event.preventDefault()
        press('=')
      } else if (event.key === 'Backspace') {
        event.preventDefault()
        press('DEL')
      } else if (event.key === 'Escape') {
        event.preventDefault()
        press('C')
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isActive, press])

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div
        aria-live="polite"
        aria-label={`Calculator display: ${expr}`}
        className="flex min-h-[76px] items-end justify-end rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] px-4 py-3 font-mono text-2xl font-semibold tracking-tight"
      >
        {expr}
      </div>
      <div className="grid flex-1 grid-cols-4 gap-2">
        {KEYS.map((key) => {
          const isEquals = key === '='
          return (
            <button
              key={key}
              type="button"
              onClick={() => press(key)}
              className={`rounded-xl border text-sm font-medium transition-colors ${
                isEquals
                  ? 'border-transparent bg-[var(--nx-accent)] text-[var(--nx-text-on-accent)] hover:opacity-90'
                  : 'border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] hover:bg-[var(--nx-surface-glass-strong)]'
              }`}
            >
              {key}
            </button>
          )
        })}
      </div>
    </div>
  )
}

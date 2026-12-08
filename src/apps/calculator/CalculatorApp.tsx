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

const OPERATORS = new Set(['/', '*', '-', '+'])

export function CalculatorApp({ isActive }: CalculatorAppProps) {
  const [expr, setExpr] = useState('0')
  const [lastExpr, setLastExpr] = useState<string | null>(null)
  const [history, setHistory] = useState<Array<{ expr: string; result: string }>>([])
  const [copied, setCopied] = useState(false)

  const press = useCallback(
    (token: string) => {
      if (token === 'C') {
        setExpr('0')
        setLastExpr(null)
        return
      }
      if (token === 'DEL') {
        setExpr((prev) => (prev.length <= 1 ? '0' : prev.slice(0, -1)))
        return
      }
      if (token === '=') {
        try {
          const sanitized = expr.replace(/[^0-9+\-*/.() ]/g, '')
          const evaluated = Function(`"use strict"; return (${sanitized})`)()
          if (typeof evaluated === 'number' && Number.isFinite(evaluated)) {
            const formatted = String(Number(evaluated.toPrecision(12)))
            setLastExpr(`${expr} =`)
            setHistory((prev) => [{ expr, result: formatted }, ...prev].slice(0, 6))
            setExpr(formatted)
          } else {
            setExpr('Error')
          }
        } catch {
          setExpr('Error')
        }
        return
      }
      setExpr((prev) => (prev === '0' || prev === 'Error' ? token : prev + token))
    },
    [expr],
  )

  const copyDisplay = () => {
    if (expr === 'Error') return
    void navigator.clipboard?.writeText(expr)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1200)
  }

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
    <div className="flex h-full flex-col gap-3 p-4 select-none">
      {/* Display */}
      <div
        aria-live="polite"
        aria-label={`Calculator display: ${expr}`}
        className="relative flex min-h-[88px] flex-col justify-between rounded-2xl border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] px-4 py-3"
      >
        <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--nx-text-tertiary)]">
          <span className="truncate font-mono">{lastExpr ?? 'Ready'}</span>
          <button
            type="button"
            onClick={copyDisplay}
            className="shrink-0 rounded px-1.5 py-0.5 text-[10px] hover:bg-[var(--nx-surface-glass)] hover:text-[var(--nx-text-primary)]"
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <div className="truncate text-right font-mono text-3xl font-semibold tracking-tight text-[var(--nx-text-primary)]">
          {expr}
        </div>
      </div>

      {/* Recent history chips */}
      {history.length > 0 && (
        <div className="nx-tablist-scroll flex shrink-0 items-center gap-1.5 overflow-x-auto pb-0.5">
          {history.map((item, index) => (
            <button
              key={`${item.expr}-${index}`}
              type="button"
              onClick={() => setExpr(item.result)}
              title={`${item.expr} = ${item.result}`}
              className="shrink-0 rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-2 py-1 font-mono text-[10px] text-[var(--nx-text-secondary)] transition-colors hover:bg-[var(--nx-surface-glass-strong)] hover:text-[var(--nx-text-primary)]"
            >
              {item.result}
            </button>
          ))}
        </div>
      )}

      {/* Keypad */}
      <div className="grid flex-1 grid-cols-4 gap-2">
        {KEYS.map((key) => {
          const isEquals = key === '='
          const isOperator = OPERATORS.has(key)
          const isClearOrDel = key === 'C' || key === 'DEL'
          return (
            <button
              key={key}
              type="button"
              onClick={() => press(key)}
              className={`rounded-xl border text-sm font-medium transition-all duration-100 active:scale-95 ${
                isEquals
                  ? 'border-transparent bg-[var(--nx-accent)] font-semibold text-[var(--nx-text-on-accent)] shadow-sm hover:opacity-90'
                  : isOperator
                    ? 'border-[color-mix(in_srgb,var(--nx-accent)_25%,transparent)] bg-[color-mix(in_srgb,var(--nx-accent)_14%,transparent)] text-[var(--nx-accent-strong)] hover:bg-[color-mix(in_srgb,var(--nx-accent)_22%,transparent)]'
                    : isClearOrDel
                      ? 'border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] text-rose-400 hover:bg-rose-500/15'
                      : 'border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] text-[var(--nx-text-primary)] hover:bg-[var(--nx-surface-glass-strong)]'
              }`}
            >
              {key === '*' ? '×' : key === '/' ? '÷' : key}
            </button>
          )
        })}
      </div>
    </div>
  )
}

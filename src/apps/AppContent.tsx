import { useState } from 'react'
import { ACCENT_PRESETS, APP_REGISTRY, WALLPAPER_PRESETS } from '../data/apps'
import { useClock } from '../hooks/useClock'
import type { AccentId, AppId, ThemeMode, ThemeSettings, WallpaperPreset } from '../types/os'
import { OsIcon } from '../components/icons/OsIcons'
import { TerminalApp } from './terminal/TerminalApp'

interface AppContentProps {
  appId: AppId
  settings: ThemeSettings
  onOpenApp: (appId: AppId) => void
  onCloseWindow: () => void
  onSetTheme: (theme: ThemeMode) => void
  onSetAccent: (accent: AccentId) => void
  onSetWallpaper: (wallpaper: WallpaperPreset) => void
  onToggleTransparency: () => void
  onToggleLabels: () => void
}

export function AppContent({
  appId,
  settings,
  onOpenApp,
  onCloseWindow,
  onSetTheme,
  onSetAccent,
  onSetWallpaper,
  onToggleTransparency,
  onToggleLabels,
}: AppContentProps) {
  switch (appId) {
    case 'about':
      return <AboutApp onOpenApp={onOpenApp} />
    case 'calculator':
      return <CalculatorApp />
    case 'notes':
      return <NotesApp />
    case 'file-explorer':
      return <FileExplorerApp onOpenApp={onOpenApp} />
    case 'terminal':
      return (
        <TerminalApp
          settings={settings}
          onSetTheme={onSetTheme}
          onSetWallpaper={onSetWallpaper}
          onOpenApp={onOpenApp}
          onCloseTerminal={onCloseWindow}
        />
      )
    case 'calendar':
      return <CalendarApp />
    case 'clock':
      return <ClockApp />

    case 'recycle-bin':
      return <RecycleBinApp />
    case 'settings':
      return (
        <SettingsApp
          settings={settings}
          onSetTheme={onSetTheme}
          onSetAccent={onSetAccent}
          onSetWallpaper={onSetWallpaper}
          onToggleTransparency={onToggleTransparency}
          onToggleLabels={onToggleLabels}
        />
      )
  }
}

function AboutApp({ onOpenApp }: { onOpenApp: (appId: AppId) => void }) {
  return (
    <div className="flex flex-col gap-5 p-6">
      <div className="flex items-center gap-4">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass-strong)] text-[var(--nx-text-primary)]">
          <OsIcon name="nexos" className="h-8 w-8" />
        </div>
        <div>
          <h3 className="text-xl font-semibold tracking-tight">NexOS Desktop</h3>
          <p className="text-xs text-[var(--nx-text-secondary)]">
            Version 1.0 &middot; React 19 + TypeScript + Tailwind CSS v4
          </p>
        </div>
      </div>

      <p className="text-sm leading-relaxed text-[var(--nx-text-secondary)]">
        NexOS is a modular browser desktop environment inspired by classic spatial desktop shells,
        built cleanly with React hooks, typed registries, and translucent glass surfaces.
      </p>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] p-3">
          <div className="text-[var(--nx-text-tertiary)]">Shell Architecture</div>
          <div className="mt-1 font-medium text-[var(--nx-text-primary)]">
            Component-Driven Windows
          </div>
        </div>
        <div className="rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] p-3">
          <div className="text-[var(--nx-text-tertiary)]">Registered Apps</div>
          <div className="mt-1 font-medium text-[var(--nx-text-primary)]">
            {APP_REGISTRY.length} Built-in Modules
          </div>
        </div>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onOpenApp('settings')}
          className="rounded-lg bg-[var(--nx-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--nx-text-on-accent)] transition-opacity hover:opacity-90"
        >
          Open Settings
        </button>
        <button
          type="button"
          onClick={() => onOpenApp('terminal')}
          className="rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--nx-surface-glass-strong)]"
        >
          Launch Terminal
        </button>
      </div>
    </div>
  )
}

function CalculatorApp() {
  const [expr, setExpr] = useState('0')

  const press = (token: string) => {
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
  }

  const keys = ['C', '(', ')', '/', '7', '8', '9', '*', '4', '5', '6', '-', '1', '2', '3', '+', '0', '.', 'DEL', '=']

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex min-h-[76px] items-end justify-end rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] px-4 py-3 font-mono text-2xl font-semibold tracking-tight">
        {expr}
      </div>
      <div className="grid flex-1 grid-cols-4 gap-2">
        {keys.map((key) => {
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

function NotesApp() {
  const [note, setNote] = useState(
    '# NexOS Scratchpad\n\n- Clean React + Tailwind CSS folder layout\n- Translucent aurora desktop shell\n- Quick Settings, Start Menu, and interactive apps\n',
  )

  return (
    <div className="flex h-full flex-col p-4">
      <div className="mb-2 flex items-center justify-between text-xs text-[var(--nx-text-tertiary)]">
        <span>notes/scratchpad.md</span>
        <span>{note.length} chars</span>
      </div>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        spellCheck={false}
        className="nx-scroll flex-1 resize-none rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] p-3.5 font-mono text-sm leading-relaxed text-[var(--nx-text-primary)] focus:border-[var(--nx-accent)] focus:outline-none"
      />
    </div>
  )
}

function FileExplorerApp({ onOpenApp }: { onOpenApp: (appId: AppId) => void }) {
  const folders = [
    { name: 'Desktop', items: '8 shortcuts', target: 'about' as AppId },
    { name: 'Documents', items: '3 markdown notes', target: 'notes' as AppId },
    { name: 'Projects', items: 'NexOS Workspace', target: 'terminal' as AppId },
    { name: 'Downloads', items: 'Empty folder', target: 'file-explorer' as AppId },
  ]

  return (
    <div className="flex h-full flex-col gap-4 p-4">
      <div className="flex items-center gap-2 rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] px-3 py-1.5 text-xs text-[var(--nx-text-secondary)]">
        <OsIcon name="folder" className="h-3.5 w-3.5 text-[var(--nx-accent)]" />
        <span>/home/nexos</span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {folders.map((folder) => (
          <button
            key={folder.name}
            type="button"
            onDoubleClick={() => onOpenApp(folder.target)}
            className="flex flex-col items-start gap-2 rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] p-3 text-left transition-colors hover:bg-[var(--nx-surface-glass-strong)]"
          >
            <OsIcon name="folder" className="h-6 w-6 text-[var(--nx-accent-strong)]" />
            <div>
              <div className="text-sm font-medium">{folder.name}</div>
              <div className="text-[11px] text-[var(--nx-text-tertiary)]">{folder.items}</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

function CalendarApp() {
  const { now, dateFull } = useClock()
  const year = now.getFullYear()
  const month = now.getMonth()
  const today = now.getDate()
  const firstDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells = Array.from({ length: firstDay + daysInMonth }, (_, i) =>
    i < firstDay ? null : i - firstDay + 1,
  )

  return (
    <div className="p-5">
      <div className="mb-4">
        <div className="text-lg font-semibold">
          {now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
        </div>
        <div className="text-xs text-[var(--nx-accent-strong)]">{dateFull}</div>
      </div>
      <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] text-[var(--nx-text-tertiary)]">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
          <div key={d} className="py-1 font-medium">
            {d}
          </div>
        ))}
        {cells.map((day, index) => (
          <div
            key={index}
            className={`flex h-9 items-center justify-center rounded-lg text-xs ${
              day === today
                ? 'bg-[var(--nx-accent)] font-semibold text-[var(--nx-text-on-accent)]'
                : day
                  ? 'bg-[var(--nx-surface-glass)] text-[var(--nx-text-primary)]'
                  : ''
            }`}
          >
            {day ?? ''}
          </div>
        ))}
      </div>
    </div>
  )
}

function ClockApp() {
  const { secondsText, dateFull } = useClock()
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <div className="font-mono text-4xl font-semibold tracking-tight text-[var(--nx-text-primary)]">
        {secondsText}
      </div>
      <div className="text-sm text-[var(--nx-accent-strong)]">{dateFull}</div>
      <div className="mt-4 grid w-full max-w-sm grid-cols-3 gap-2 text-xs">
        {[
          { city: 'UTC', offset: 0 },
          { city: 'London', offset: 0 },
          { city: 'Tokyo', offset: 9 },
        ].map((zone) => (
          <div
            key={zone.city}
            className="rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] p-2.5"
          >
            <div className="text-[var(--nx-text-tertiary)]">{zone.city}</div>
            <div className="mt-1 font-mono font-medium">
              UTC{zone.offset >= 0 ? `+${zone.offset}` : zone.offset}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}


function RecycleBinApp() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
      <OsIcon name="trash" className="h-8 w-8 text-[var(--nx-text-tertiary)]" />
      <div className="text-sm font-medium">Recycle Bin is empty</div>
      <p className="text-xs text-[var(--nx-text-tertiary)]">
        Deleted items will appear here before permanent removal.
      </p>
    </div>
  )
}

function SettingsApp({
  settings,
  onSetTheme,
  onSetAccent,
  onSetWallpaper,
  onToggleTransparency,
  onToggleLabels,
}: {
  settings: ThemeSettings
  onSetTheme: (theme: ThemeMode) => void
  onSetAccent: (accent: AccentId) => void
  onSetWallpaper: (wallpaper: WallpaperPreset) => void
  onToggleTransparency: () => void
  onToggleLabels: () => void
}) {
  return (
    <div className="space-y-6 p-5 text-sm">
      <div>
        <h3 className="text-xs font-semibold tracking-wider text-[var(--nx-text-tertiary)] uppercase">
          Appearance Mode
        </h3>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {(['dark', 'light'] as ThemeMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => onSetTheme(mode)}
              className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium capitalize transition-colors ${
                settings.theme === mode
                  ? 'border-transparent bg-[var(--nx-accent)] text-[var(--nx-text-on-accent)]'
                  : 'border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] hover:bg-[var(--nx-surface-glass-strong)]'
              }`}
            >
              <OsIcon name={mode === 'dark' ? 'moon' : 'sun'} className="h-4 w-4" />
              {mode} Mode
            </button>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-xs font-semibold tracking-wider text-[var(--nx-text-tertiary)] uppercase">
          Wallpaper
        </h3>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {WALLPAPER_PRESETS.map((wp) => (
            <button
              key={wp.id}
              type="button"
              onClick={() => onSetWallpaper(wp.id)}
              className={`rounded-xl border p-2 text-left transition-all ${
                settings.wallpaper === wp.id
                  ? 'border-[var(--nx-accent)] ring-1 ring-[var(--nx-accent)]'
                  : 'border-[var(--nx-surface-border)] hover:border-[var(--nx-surface-border-strong)]'
              }`}
            >
              <div className={`h-10 w-full rounded-lg ${wp.className}`} />
              <div className="mt-1.5 text-xs font-medium">{wp.label}</div>
            </button>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-xs font-semibold tracking-wider text-[var(--nx-text-tertiary)] uppercase">
          Accent Color
        </h3>
        <div className="mt-2 flex flex-wrap gap-2.5">
          {ACCENT_PRESETS.map((preset) => {
            const swatch = settings.theme === 'light' ? preset.primaryLight : preset.primaryDark
            const active = settings.accent === preset.id
            return (
              <button
                key={preset.id}
                type="button"
                aria-label={preset.label}
                onClick={() => onSetAccent(preset.id)}
                style={{ backgroundColor: swatch }}
                className={`h-7 w-7 rounded-full border-2 transition-transform ${
                  active ? 'scale-110 border-[var(--nx-text-primary)]' : 'border-transparent'
                }`}
              />
            )
          })}
        </div>
      </div>

      <div className="space-y-2 border-t border-[var(--nx-surface-border)] pt-4">
        <button
          type="button"
          onClick={onToggleTransparency}
          className="flex w-full items-center justify-between rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-3.5 py-2.5 text-xs"
        >
          <span>Glass Transparency</span>
          <span className="font-semibold text-[var(--nx-accent-strong)]">
            {settings.transparency ? 'On' : 'Off'}
          </span>
        </button>
        <button
          type="button"
          onClick={onToggleLabels}
          className="flex w-full items-center justify-between rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-3.5 py-2.5 text-xs"
        >
          <span>Desktop Icon Labels</span>
          <span className="font-semibold text-[var(--nx-accent-strong)]">
            {settings.showDesktopLabels ? 'Shown' : 'Hidden'}
          </span>
        </button>
      </div>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { ACCENT_PRESETS, APP_REGISTRY, WALLPAPER_PRESETS } from '../data/apps'
import { useClock } from '../hooks/useClock'
import type { AccentId, AppId, ThemeMode, ThemeSettings, WallpaperPreset } from '../types/os'
import { OsIcon } from '../components/icons/OsIcons'
import { AboutApp } from './about/AboutApp'
import { NotepadApp } from './notepad/NotepadApp'
import { TerminalApp } from './terminal/TerminalApp'
import { FileExplorerApp } from './file-explorer/FileExplorerApp'
import { BackupRestorePanel } from './settings/BackupRestorePanel'
import { CalculatorApp } from './calculator/CalculatorApp'
import { RecycleBinApp } from './recycle-bin/RecycleBinApp'
import { SearchApp } from './search/SearchApp'
import { loadVfs } from '../vfs/fileSystem'

interface AppContentProps {
  appId: AppId
  isActive: boolean
  settings: ThemeSettings
  onOpenApp: (appId: AppId, filePath?: string) => void
  filePath?: string
  onCloseWindow: () => void
  onMinimizeWindow: () => void
  onToggleMaximizeWindow: () => void
  isWindowMaximized: boolean
  onSetTheme: (theme: ThemeMode) => void
  onSetAccent: (accent: AccentId) => void
  onSetWallpaper: (wallpaper: WallpaperPreset) => void
  onToggleTransparency: () => void
  onToggleLabels: () => void
  onToggleDesktopIcons: () => void
  onToggleConfirmBeforeDelete: () => void
  onEnvironmentRestored: () => Promise<void> | void
}

export function AppContent({
  appId,
  isActive,
  filePath,
  settings,
  onOpenApp,
  onCloseWindow,
  onMinimizeWindow,
  onToggleMaximizeWindow,
  isWindowMaximized,
  onSetTheme,
  onSetAccent,
  onSetWallpaper,
  onToggleTransparency,
  onToggleLabels,
  onToggleDesktopIcons,
  onToggleConfirmBeforeDelete,
  onEnvironmentRestored,
}: AppContentProps) {
  switch (appId) {
    case 'about':
      return <AboutApp settings={settings} onOpenApp={onOpenApp} />
    case 'search':
      return <SearchApp />
    case 'calculator':
      return <CalculatorApp isActive={isActive} />
    case 'notepad':
      return <NotepadApp filePath={filePath} />
    case 'file-explorer':
      return (
        <FileExplorerApp
          key={filePath ?? 'default'}
          onOpenApp={onOpenApp}
          confirmBeforeDelete={settings.confirmBeforeDelete}
          initialPath={filePath}
        />
      )
    case 'terminal':
      return (
        <TerminalApp
          settings={settings}
          onSetTheme={onSetTheme}
          onSetWallpaper={onSetWallpaper}
          onOpenApp={onOpenApp}
          onCloseTerminal={onCloseWindow}
          onMinimizeWindow={onMinimizeWindow}
          onToggleMaximizeWindow={onToggleMaximizeWindow}
          isWindowMaximized={isWindowMaximized}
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
          onToggleDesktopIcons={onToggleDesktopIcons}
          onToggleConfirmBeforeDelete={onToggleConfirmBeforeDelete}
          onOpenApp={onOpenApp}
          onEnvironmentRestored={onEnvironmentRestored}
        />
      )
  }
}

function CalendarApp() {
  const { now, dateFull } = useClock()
  const [viewOffset, setViewOffset] = useState(0)
  const [selectedDay, setSelectedDay] = useState<number | null>(null)

  const displayDate = new Date(now.getFullYear(), now.getMonth() + viewOffset, 1)
  const year = displayDate.getFullYear()
  const month = displayDate.getMonth()
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth()
  const today = now.getDate()
  const firstDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells = Array.from({ length: firstDay + daysInMonth }, (_, i) =>
    i < firstDay ? null : i - firstDay + 1,
  )

  const activeDay = selectedDay ?? (isCurrentMonth ? today : 1)
  const selectedDateLabel = new Date(year, month, activeDay).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })

  return (
    <div className="flex h-full flex-col p-5 select-none">
      <div className="mb-4 flex items-start justify-between gap-2">
        <div>
          <div className="text-lg font-semibold">
            {displayDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </div>
          <div className="text-xs text-[var(--nx-accent-strong)]">
            {viewOffset === 0 && selectedDay === null ? dateFull : selectedDateLabel}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => {
              setViewOffset((v) => v - 1)
              setSelectedDay(null)
            }}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] text-xs hover:bg-[var(--nx-surface-glass-strong)]"
          >
            &lsaquo;
          </button>
          <button
            type="button"
            onClick={() => {
              setViewOffset(0)
              setSelectedDay(null)
            }}
            disabled={viewOffset === 0 && selectedDay === null}
            className="rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-2.5 py-1 text-xs hover:bg-[var(--nx-surface-glass-strong)] disabled:opacity-40"
          >
            Today
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => {
              setViewOffset((v) => v + 1)
              setSelectedDay(null)
            }}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] text-xs hover:bg-[var(--nx-surface-glass-strong)]"
          >
            &rsaquo;
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] text-[var(--nx-text-tertiary)]">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
          <div key={d} className="py-1 font-medium">
            {d}
          </div>
        ))}
        {cells.map((day, index) => {
          const isToday = isCurrentMonth && day === today
          const isSelected = day !== null && day === selectedDay
          return (
            <button
              key={index}
              type="button"
              disabled={!day}
              onClick={() => day && setSelectedDay(day)}
              className={`flex h-9 items-center justify-center rounded-lg text-xs transition-colors ${
                !day
                  ? 'cursor-default'
                  : isToday
                    ? 'bg-[var(--nx-accent)] font-semibold text-[var(--nx-text-on-accent)] shadow-sm'
                    : isSelected
                      ? 'bg-[color-mix(in_srgb,var(--nx-accent)_22%,transparent)] font-medium text-[var(--nx-accent-strong)] ring-1 ring-[var(--nx-accent)]'
                      : 'bg-[var(--nx-surface-glass)] text-[var(--nx-text-primary)] hover:bg-[var(--nx-surface-glass-strong)]'
              }`}
            >
              {day ?? ''}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function formatStopwatch(ms: number): string {
  const totalCentiseconds = Math.floor(ms / 10)
  const cs = totalCentiseconds % 100
  const totalSeconds = Math.floor(totalCentiseconds / 100)
  const s = totalSeconds % 60
  const m = Math.floor(totalSeconds / 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`
}

function ClockApp() {
  const { now, secondsText, dateFull } = useClock()
  const [mode, setMode] = useState<'clock' | 'stopwatch'>('clock')
  const [running, setRunning] = useState(false)
  const [elapsedMs, setElapsedMs] = useState(0)
  const [laps, setLaps] = useState<number[]>([])
  const startRef = useRef<number | null>(null)

  useEffect(() => {
    if (!running) return
    startRef.current = performance.now() - elapsedMs
    const id = window.setInterval(() => {
      if (startRef.current !== null) {
        setElapsedMs(performance.now() - startRef.current)
      }
    }, 30)
    return () => window.clearInterval(id)
  }, [running, elapsedMs])

  const worldZones = [
    { city: 'UTC', timeZone: 'UTC' },
    { city: 'London', timeZone: 'Europe/London' },
    { city: 'New York', timeZone: 'America/New_York' },
    { city: 'Tokyo', timeZone: 'Asia/Tokyo' },
  ]

  return (
    <div className="flex h-full flex-col p-5">
      <div className="mx-auto mb-4 flex rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] p-0.5 text-xs">
        <button
          type="button"
          onClick={() => setMode('clock')}
          className={`rounded-lg px-3 py-1 transition-colors ${
            mode === 'clock'
              ? 'bg-[var(--nx-accent)] font-medium text-[var(--nx-text-on-accent)]'
              : 'text-[var(--nx-text-secondary)] hover:text-[var(--nx-text-primary)]'
          }`}
        >
          World Clock
        </button>
        <button
          type="button"
          onClick={() => setMode('stopwatch')}
          className={`rounded-lg px-3 py-1 transition-colors ${
            mode === 'stopwatch'
              ? 'bg-[var(--nx-accent)] font-medium text-[var(--nx-text-on-accent)]'
              : 'text-[var(--nx-text-secondary)] hover:text-[var(--nx-text-primary)]'
          }`}
        >
          Stopwatch
        </button>
      </div>

      {mode === 'clock' ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
          <div className="font-mono text-4xl font-semibold tracking-tight text-[var(--nx-text-primary)] tabular-nums">
            {secondsText}
          </div>
          <div className="text-sm text-[var(--nx-accent-strong)]">{dateFull}</div>
          <div className="mt-4 grid w-full max-w-md grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
            {worldZones.map((zone) => {
              const cityTime = new Intl.DateTimeFormat('en-US', {
                timeZone: zone.timeZone,
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              }).format(now)
              return (
                <div
                  key={zone.city}
                  className="rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] p-2.5"
                >
                  <div className="text-[11px] text-[var(--nx-text-tertiary)]">{zone.city}</div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums">{cityTime}</div>
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <div className="font-mono text-4xl font-semibold tracking-tight text-[var(--nx-text-primary)] tabular-nums">
            {formatStopwatch(elapsedMs)}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              className="rounded-xl bg-[var(--nx-accent)] px-4 py-2 font-medium text-[var(--nx-text-on-accent)] hover:opacity-90"
            >
              {running ? 'Pause' : elapsedMs > 0 ? 'Resume' : 'Start'}
            </button>
            <button
              type="button"
              disabled={!running}
              onClick={() => setLaps((prev) => [elapsedMs, ...prev])}
              className="rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-4 py-2 hover:bg-[var(--nx-surface-glass-strong)] disabled:opacity-40"
            >
              Lap
            </button>
            <button
              type="button"
              disabled={running || (elapsedMs === 0 && laps.length === 0)}
              onClick={() => {
                setElapsedMs(0)
                setLaps([])
              }}
              className="rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-4 py-2 hover:bg-[var(--nx-surface-glass-strong)] disabled:opacity-40"
            >
              Reset
            </button>
          </div>
          {laps.length > 0 && (
            <div className="nx-scroll max-h-28 w-full max-w-xs space-y-1 overflow-y-auto rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] p-2 text-xs">
              {laps.map((lapMs, index) => (
                <div key={index} className="flex justify-between px-2 py-0.5 font-mono">
                  <span className="text-[var(--nx-text-tertiary)]">Lap {laps.length - index}</span>
                  <span>{formatStopwatch(lapMs)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}


const SETTINGS_SECTIONS = [
  { id: 'system', label: 'System', icon: 'gear' as const },
  { id: 'personalization', label: 'Personalization', icon: 'sun' as const },
  { id: 'applications', label: 'Applications', icon: 'layers' as const },
  { id: 'storage', label: 'Storage', icon: 'folder' as const },
  { id: 'backup', label: 'Backup & Restore', icon: 'restart' as const },
  { id: 'about', label: 'About NexOS', icon: 'nexos' as const },
] as const

type SettingsSection = (typeof SETTINGS_SECTIONS)[number]['id']

function getStorageSummary() {
  const tree = loadVfs()
  const entries = Object.entries(tree).filter(([path]) => path !== '/')
  return {
    files: entries.filter(([, node]) => node.type === 'file').length,
    folders: entries.filter(([, node]) => node.type === 'dir').length,
    size: new Blob([JSON.stringify(tree)]).size,
  }
}

function formatStorageSize(size: number): string {
  return size < 1024 ? `${size} B` : `${(size / 1024).toFixed(1)} KB`
}

function SettingsToggle({
  label,
  description,
  enabled,
  onToggle,
}: {
  label: string
  description: string
  enabled: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={enabled}
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-4 rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-3.5 py-3 text-left hover:bg-[var(--nx-surface-glass-strong)]"
    >
      <span className="min-w-0">
        <span className="block text-xs font-medium">{label}</span>
        <span className="mt-1 block text-[11px] leading-relaxed text-[var(--nx-text-tertiary)]">
          {description}
        </span>
      </span>
      <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${enabled ? 'bg-[var(--nx-accent)]' : 'bg-[var(--nx-surface-border-strong)]'}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${enabled ? 'translate-x-4' : 'translate-x-0.5'}`} />
      </span>
    </button>
  )
}

function SettingsApp({
  settings,
  onSetTheme,
  onSetAccent,
  onSetWallpaper,
  onToggleTransparency,
  onToggleLabels,
  onToggleDesktopIcons,
  onToggleConfirmBeforeDelete,
  onOpenApp,
  onEnvironmentRestored,
}: {
  settings: ThemeSettings
  onSetTheme: (theme: ThemeMode) => void
  onSetAccent: (accent: AccentId) => void
  onSetWallpaper: (wallpaper: WallpaperPreset) => void
  onToggleTransparency: () => void
  onToggleLabels: () => void
  onToggleDesktopIcons: () => void
  onToggleConfirmBeforeDelete: () => void
  onOpenApp: (appId: AppId, filePath?: string) => void
  onEnvironmentRestored: () => Promise<void> | void
}) {
  const [section, setSection] = useState<SettingsSection>('system')
  const [storageSummary, setStorageSummary] = useState(getStorageSummary)
  const currentSection = SETTINGS_SECTIONS.find((item) => item.id === section)

  return (
    <div className="flex h-full min-h-0 text-xs">
      <aside className="w-40 shrink-0 border-r border-[var(--nx-surface-border)] bg-[color-mix(in_srgb,var(--nx-inset-bg)_45%,transparent)] p-2">
        <div className="mb-2 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--nx-text-tertiary)]">
          Settings
        </div>
        {SETTINGS_SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={section === item.id ? 'page' : undefined}
            onClick={() => setSection(item.id)}
            className={`mb-1 flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
              section === item.id
                ? 'bg-[var(--nx-accent)] font-medium text-[var(--nx-text-on-accent)] shadow-sm'
                : 'text-[var(--nx-text-secondary)] hover:bg-[var(--nx-surface-glass)] hover:text-[var(--nx-text-primary)]'
            }`}
          >
            <OsIcon name={item.icon} className="h-4 w-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </button>
        ))}
      </aside>

      <section className="nx-scroll min-w-0 flex-1 overflow-y-auto p-4">
        <h3 className="mb-1 text-base font-semibold">{currentSection?.label}</h3>
        {section === 'system' && (
          <div className="space-y-3">
            <p className="mb-4 text-[11px] leading-relaxed text-[var(--nx-text-secondary)]">
              Configure how the NexOS desktop and file operations behave.
            </p>
            <SettingsToggle
              label="Show desktop icons"
              description="Display shortcuts for NexOS apps on the desktop."
              enabled={settings.showDesktopIcons}
              onToggle={onToggleDesktopIcons}
            />
            <SettingsToggle
              label="Confirm before moving to Trash"
              description="Ask before moving a selected item from File Explorer to the Recycle Bin."
              enabled={settings.confirmBeforeDelete}
              onToggle={onToggleConfirmBeforeDelete}
            />
            <div className="rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] p-3">
              <div className="font-medium">Right-click menus</div>
              <p className="mt-1 leading-relaxed text-[var(--nx-text-tertiary)]">
                NexOS menus are used on the desktop and in File Explorer instead of browser menus.
              </p>
            </div>
          </div>
        )}

        {section === 'personalization' && (
          <div className="space-y-5 pt-3">
            <div>
              <div className="font-medium">Appearance mode</div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {(['dark', 'light'] as ThemeMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onSetTheme(mode)}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 font-medium capitalize transition-colors ${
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
              <div className="font-medium">Wallpaper</div>
              <div className="mt-2 grid grid-cols-2 gap-2">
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
                    <div className="mt-1.5 font-medium">{wp.label}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="font-medium">Accent color</div>
              <div className="mt-2 flex flex-wrap gap-2.5">
                {ACCENT_PRESETS.map((preset) => {
                  const swatch = settings.theme === 'light' ? preset.primaryLight : preset.primaryDark
                  const active = settings.accent === preset.id
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-label={preset.label}
                      aria-pressed={active}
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
              <SettingsToggle
                label="Glass transparency"
                description="Use translucent surfaces for windows, menus, and the dock."
                enabled={settings.transparency}
                onToggle={onToggleTransparency}
              />
              <SettingsToggle
                label="Desktop icon labels"
                description="Show app names beneath desktop icons."
                enabled={settings.showDesktopLabels}
                onToggle={onToggleLabels}
              />
            </div>
          </div>
        )}

        {section === 'applications' && (
          <div className="space-y-2 pt-3">
            <p className="mb-3 text-[11px] leading-relaxed text-[var(--nx-text-secondary)]">
              Launch and manage the apps installed in this NexOS workspace. App-specific options remain in each app.
            </p>
            {APP_REGISTRY.filter((app) => app.id !== 'settings').map((app) => (
              <div
                key={app.id}
                className="flex items-center gap-3 rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] p-3"
              >
                <OsIcon name={app.icon} className="h-5 w-5 shrink-0 text-[var(--nx-accent-strong)]" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{app.name}</div>
                  <div className="mt-0.5 truncate text-[10px] text-[var(--nx-text-tertiary)]">{app.description}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenApp(app.id)}
                  className="rounded-lg border border-[var(--nx-surface-border)] px-2.5 py-1.5 hover:bg-[var(--nx-surface-glass-strong)]"
                >
                  Open
                </button>
              </div>
            ))}
          </div>
        )}

        {section === 'storage' && (
          <div className="space-y-3 pt-3">
            <p className="text-[11px] leading-relaxed text-[var(--nx-text-secondary)]">
              NexOS files and preferences are stored locally in this browser using IndexedDB.
            </p>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Files', value: storageSummary.files },
                { label: 'Folders', value: storageSummary.folders },
                { label: 'Approx. data', value: formatStorageSize(storageSummary.size) },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] p-3">
                  <div className="text-[10px] text-[var(--nx-text-tertiary)]">{item.label}</div>
                  <div className="mt-1 truncate font-semibold">{item.value}</div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setStorageSummary(getStorageSummary())}
              className="rounded-lg border border-[var(--nx-surface-border)] px-3 py-2 hover:bg-[var(--nx-surface-glass)]"
            >
              Refresh storage details
            </button>
            <div className="flex gap-2 border-t border-[var(--nx-surface-border)] pt-3">
              <button
                type="button"
                onClick={() => onOpenApp('file-explorer')}
                className="rounded-lg bg-[var(--nx-accent)] px-3 py-2 font-medium text-[var(--nx-text-on-accent)]"
              >
                Open File Explorer
              </button>
              <button
                type="button"
                onClick={() => onOpenApp('recycle-bin')}
                className="rounded-lg border border-[var(--nx-surface-border)] px-3 py-2 hover:bg-[var(--nx-surface-glass)]"
              >
                Open Recycle Bin
              </button>
            </div>
          </div>
        )}

        {section === 'backup' && (
          <BackupRestorePanel onEnvironmentRestored={onEnvironmentRestored} />
        )}

        {section === 'about' && (
          <div className="space-y-4 pt-3">
            <div className="flex items-center gap-3 rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] p-4">
              <OsIcon name="nexos" className="h-8 w-8 text-[var(--nx-accent-strong)]" />
              <div>
                <div className="font-semibold">NexOS Desktop</div>
                <div className="mt-1 text-[11px] text-[var(--nx-text-tertiary)]">Version 1.0</div>
              </div>
            </div>
            <p className="leading-relaxed text-[var(--nx-text-secondary)]">
              NexOS is a browser-based desktop environment with independent app windows, a virtual filesystem, and settings saved locally in IndexedDB.
            </p>
            <button
              type="button"
              onClick={() => onOpenApp('about')}
              className="rounded-lg border border-[var(--nx-surface-border)] px-3 py-2 hover:bg-[var(--nx-surface-glass)]"
            >
              Open About NexOS
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

import { useState } from 'react'
import { ACCENT_PRESETS, APP_REGISTRY, WALLPAPER_PRESETS } from '../data/apps'
import { useClock } from '../hooks/useClock'
import type { AccentId, AppId, ThemeMode, ThemeSettings, WallpaperPreset } from '../types/os'
import { OsIcon } from '../components/icons/OsIcons'
import { DialogBox } from '../components/common/DialogBox'
import { NotepadApp } from './notepad/NotepadApp'
import { TerminalApp } from './terminal/TerminalApp'
import { FileExplorerApp } from './file-explorer/FileExplorerApp'
import { BackupRestorePanel } from './settings/BackupRestorePanel'
import {
  getDirectChildren,
  loadVfs,
  removePath,
  restoreFromTrash,
  TRASH_DIR,
} from '../vfs/fileSystem'

interface AppContentProps {
  appId: AppId
  settings: ThemeSettings
  onOpenApp: (appId: AppId, filePath?: string) => void
  filePath?: string
  onCloseWindow: () => void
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
  filePath,
  settings,
  onOpenApp,
  onCloseWindow,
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
      return <AboutApp onOpenApp={onOpenApp} />
    case 'calculator':
      return <CalculatorApp />
    case 'notepad':
      return <NotepadApp filePath={filePath} />
    case 'file-explorer':
      return (
        <FileExplorerApp
          onOpenApp={onOpenApp}
          confirmBeforeDelete={settings.confirmBeforeDelete}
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
  const [tree, setTree] = useState(() => loadVfs())
  const [confirmEmptyOpen, setConfirmEmptyOpen] = useState(false)
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const items = getDirectChildren(tree, TRASH_DIR)

  const restoreItem = (path: string) => {
    const next = loadVfs()
    const restored = restoreFromTrash(next, path)
    if (restored) {
      setTree(next)
      setRestoreError(null)
    } else {
      setRestoreError('Unable to restore this item. It may have moved already, or its destination may no longer be available.')
    }
  }

  const emptyTrash = () => {
    const next = loadVfs()
    let failedCount = 0
    for (const item of getDirectChildren(next, TRASH_DIR)) {
      if (!removePath(next, item.path, true)) failedCount++
    }
    setTree(next)
    setConfirmEmptyOpen(false)
    setRestoreError(
      failedCount > 0
        ? `Could not permanently remove ${failedCount} item${failedCount === 1 ? '' : 's'}. Refresh the Recycle Bin and try again.`
        : null,
    )
  }

  return (
    <>
    <div className="flex h-full flex-col p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <OsIcon name="trash" className="h-5 w-5 text-[var(--nx-text-tertiary)]" />
          <span className="text-sm font-medium">{items.length} items</span>
        </div>
        <button
          type="button"
          onClick={() => setConfirmEmptyOpen(true)}
          disabled={items.length === 0}
          className="rounded-lg border border-[var(--nx-surface-border)] px-3 py-1.5 text-xs hover:bg-[var(--nx-surface-glass)] disabled:opacity-40"
        >
          Empty Recycle Bin
        </button>
      </div>
      {restoreError && (
        <div role="alert" className="mb-3 flex items-start justify-between gap-3 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-[var(--nx-text-secondary)]">
          <span>{restoreError}</span>
          <button type="button" onClick={() => setRestoreError(null)} aria-label="Dismiss restore error" className="shrink-0 text-rose-300">
            ×
          </button>
        </div>
      )}
      {items.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-xs text-[var(--nx-text-tertiary)]">
          Recycle Bin is empty
        </div>
      ) : (
        <div className="space-y-1">
          {items.map((item) => (
            <div key={item.path} className="flex items-center rounded-lg border border-[var(--nx-surface-border)] px-3 py-2">
              <OsIcon name={item.node.type === 'dir' ? 'folder' : 'notepad'} className="mr-2 h-4 w-4 text-[var(--nx-accent-strong)]" />
              <span className="min-w-0 flex-1 truncate text-xs">{item.name}</span>
              <button
                type="button"
                onClick={() => restoreItem(item.path)}
                className="rounded px-2 py-1 text-xs hover:bg-[var(--nx-surface-glass)]"
              >
                Restore
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
    <DialogBox
      open={confirmEmptyOpen}
      kind="confirm"
      title="Empty Recycle Bin"
      message="Permanently remove all items in the Recycle Bin?"
      confirmLabel="Empty"
      onConfirm={emptyTrash}
      onCancel={() => setConfirmEmptyOpen(false)}
    />
    </>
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
      <aside className="w-36 shrink-0 border-r border-[var(--nx-surface-border)] p-2">
        <div className="mb-2 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--nx-text-tertiary)]">
          Settings
        </div>
        {SETTINGS_SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={section === item.id ? 'page' : undefined}
            onClick={() => setSection(item.id)}
            className={`mb-1 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left ${
              section === item.id
                ? 'bg-[var(--nx-accent)] text-[var(--nx-text-on-accent)]'
                : 'hover:bg-[var(--nx-surface-glass)]'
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

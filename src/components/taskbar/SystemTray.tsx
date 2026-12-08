import { useEffect, useRef, useState } from 'react'
import { ACCENT_PRESETS, WALLPAPER_PRESETS } from '../../data/apps'
import { useClock } from '../../hooks/useClock'
import type {
  AccentId,
  AppId,
  NotificationItem,
  ThemeMode,
  ThemeSettings,
  WallpaperPreset,
} from '../../types/os'
import { OsIcon } from '../icons/OsIcons'

export type TrayPanelId = 'quick' | 'notifications' | 'date' | null

interface SystemTrayProps {
  activePanel: TrayPanelId
  onTogglePanel: (panel: Exclude<TrayPanelId, null>) => void
  onClosePanel: () => void
  settings: ThemeSettings
  notifications: NotificationItem[]
  onDismissNotification: (id: string) => void
  onClearNotifications: () => void
  onOpenApp: (appId: AppId) => void
  onSetTheme: (theme: ThemeMode) => void
  onSetAccent: (accent: AccentId) => void
  onSetWallpaper: (wallpaper: WallpaperPreset) => void
  onToggleTransparency: () => void
  onToggleLabels: () => void
  onSetDim: (dim: number) => void
}

export function SystemTray({
  activePanel,
  onTogglePanel,
  onClosePanel,
  settings,
  notifications,
  onDismissNotification,
  onClearNotifications,
  onOpenApp,
  onSetTheme,
  onSetAccent,
  onSetWallpaper,
  onToggleTransparency,
  onToggleLabels,
  onSetDim,
}: SystemTrayProps) {
  const { timeText, dateShort, dateFull, secondsText, now } = useClock()
  const [dnd, setDnd] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)

  const unreadCount = notifications.filter((n) => n.unread).length

  useEffect(() => {
    if (!activePanel) return
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('[data-tray-trigger]')) return
      if (panelRef.current && !panelRef.current.contains(target)) {
        onClosePanel()
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClosePanel()
    }
    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [activePanel, onClosePanel])

  const year = now.getFullYear()
  const month = now.getMonth()
  const today = now.getDate()
  const firstDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const calendarCells = Array.from({ length: firstDay + daysInMonth }, (_, i) =>
    i < firstDay ? null : i - firstDay + 1,
  )

  return (
    <>
      {/* Tray triggers */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          data-tray-trigger="date"
          aria-label="Date and Clock"
          aria-expanded={activePanel === 'date'}
          onClick={() => onTogglePanel('date')}
          className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
            activePanel === 'date'
              ? 'bg-[var(--nx-surface-glass-strong)] text-[var(--nx-text-primary)]'
              : 'text-[var(--nx-text-primary)] hover:bg-[var(--nx-surface-glass)]'
          }`}
        >
          <span className="text-[var(--nx-text-secondary)]">{dateShort}</span>
          <span className="tabular-nums">{timeText}</span>
        </button>

        <button
          type="button"
          data-tray-trigger="notifications"
          aria-label="Notifications"
          aria-expanded={activePanel === 'notifications'}
          onClick={() => onTogglePanel('notifications')}
          className={`relative flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
            activePanel === 'notifications'
              ? 'bg-[var(--nx-surface-glass-strong)] text-[var(--nx-text-primary)]'
              : dnd
                ? 'text-[var(--nx-accent)] hover:bg-[var(--nx-surface-glass)]'
                : 'text-[var(--nx-text-secondary)] hover:bg-[var(--nx-surface-glass)] hover:text-[var(--nx-text-primary)]'
          }`}
        >
          <OsIcon name={dnd ? 'bell-off' : 'bell'} className="h-3.5 w-3.5" />
          {!dnd && unreadCount > 0 && (
            <span className="absolute top-0.5 right-0.5 h-2 w-2 rounded-full bg-[var(--nx-accent)]" />
          )}
        </button>

        <button
          type="button"
          data-tray-trigger="quick"
          aria-label="Quick Settings"
          aria-expanded={activePanel === 'quick'}
          onClick={() => onTogglePanel('quick')}
          className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
            activePanel === 'quick'
              ? 'bg-[var(--nx-surface-glass-strong)] text-[var(--nx-text-primary)]'
              : 'text-[var(--nx-text-secondary)] hover:bg-[var(--nx-surface-glass)] hover:text-[var(--nx-text-primary)]'
          }`}
        >
          <OsIcon name="sliders" className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Flyout panels anchored below top bar */}
      {activePanel === 'quick' && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Quick Settings"
          className="nx-glass-panel nx-flyout-in fixed top-11 right-3 z-[95] w-[min(350px,calc(100vw-24px))] overflow-hidden rounded-2xl"
        >
          <div className="flex items-center justify-between px-4 py-3">
            <h3 className="text-[14px] font-semibold">Quick Settings</h3>
            <button
              type="button"
              onClick={() => {
                onOpenApp('settings')
                onClosePanel()
              }}
              className="rounded-md px-2.5 py-1 text-xs font-medium text-[var(--nx-accent-strong)] hover:bg-[color-mix(in_srgb,var(--nx-accent)_14%,transparent)]"
            >
              All Settings
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 px-4 pb-3">
            <button
              type="button"
              onClick={() => onSetTheme(settings.theme === 'dark' ? 'light' : 'dark')}
              className="flex min-h-[74px] flex-col items-start justify-between rounded-xl border border-transparent bg-[var(--nx-accent)] p-2.5 text-left text-[var(--nx-text-on-accent)]"
            >
              <OsIcon name={settings.theme === 'dark' ? 'moon' : 'sun'} className="h-4 w-4" />
              <div>
                <div className="text-xs font-semibold">Theme</div>
                <div className="text-[10px] capitalize opacity-85">{settings.theme}</div>
              </div>
            </button>

            <button
              type="button"
              onClick={onToggleTransparency}
              className={`flex min-h-[74px] flex-col items-start justify-between rounded-xl border p-2.5 text-left transition-colors ${
                settings.transparency
                  ? 'border-transparent bg-[var(--nx-accent)] text-[var(--nx-text-on-accent)]'
                  : 'border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] text-[var(--nx-text-primary)]'
              }`}
            >
              <OsIcon name="layers" className="h-4 w-4" />
              <div>
                <div className="text-xs font-semibold">Glass</div>
                <div className="text-[10px] opacity-85">
                  {settings.transparency ? 'Blur On' : 'Opaque'}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={onToggleLabels}
              className={`flex min-h-[74px] flex-col items-start justify-between rounded-xl border p-2.5 text-left transition-colors ${
                settings.showDesktopLabels
                  ? 'border-transparent bg-[var(--nx-accent)] text-[var(--nx-text-on-accent)]'
                  : 'border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] text-[var(--nx-text-primary)]'
              }`}
            >
              <OsIcon name="eye" className="h-4 w-4" />
              <div>
                <div className="text-xs font-semibold">Labels</div>
                <div className="text-[10px] opacity-85">
                  {settings.showDesktopLabels ? 'Visible' : 'Hidden'}
                </div>
              </div>
            </button>
          </div>

          <div className="space-y-3 border-t border-[var(--nx-surface-border)] px-4 py-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold tracking-wider text-[var(--nx-text-secondary)] uppercase">
                <span>Wallpaper</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {WALLPAPER_PRESETS.map((wp) => (
                  <button
                    key={wp.id}
                    type="button"
                    onClick={() => onSetWallpaper(wp.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs transition-colors ${
                      settings.wallpaper === wp.id
                        ? 'bg-[var(--nx-accent)] font-semibold text-[var(--nx-text-on-accent)]'
                        : 'bg-[var(--nx-surface-glass)] text-[var(--nx-text-secondary)] hover:text-[var(--nx-text-primary)]'
                    }`}
                  >
                    {wp.label.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-[var(--nx-text-secondary)] uppercase">
                Accent
              </div>
              <div className="flex gap-2">
                {ACCENT_PRESETS.map((preset) => {
                  const swatch =
                    settings.theme === 'light' ? preset.primaryLight : preset.primaryDark
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-label={preset.label}
                      onClick={() => onSetAccent(preset.id)}
                      style={{ backgroundColor: swatch }}
                      className={`h-6 w-6 rounded-full border-2 transition-transform ${
                        settings.accent === preset.id
                          ? 'scale-110 border-[var(--nx-text-primary)]'
                          : 'border-transparent'
                      }`}
                    />
                  )
                })}
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px] font-semibold tracking-wider text-[var(--nx-text-secondary)] uppercase">
                <span>Wallpaper Dim</span>
                <span className="tabular-nums">{Math.round(settings.dim * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={0.6}
                step={0.05}
                value={settings.dim}
                onChange={(e) => onSetDim(Number(e.target.value))}
                className="w-full accent-[var(--nx-accent)]"
              />
            </div>
          </div>
        </div>
      )}

      {activePanel === 'notifications' && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Notification Center"
          className="nx-glass-panel nx-flyout-in fixed top-11 right-3 z-[95] flex max-h-[480px] w-[min(350px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl"
        >
          <div className="flex items-center justify-between px-4 py-3">
            <h3 className="text-[14px] font-semibold">Notifications</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDnd((prev) => !prev)}
                className={`rounded-md px-2 py-1 text-xs transition-colors ${
                  dnd
                    ? 'bg-[var(--nx-accent)] font-semibold text-[var(--nx-text-on-accent)]'
                    : 'bg-[var(--nx-surface-glass)] text-[var(--nx-text-secondary)]'
                }`}
              >
                {dnd ? 'DND On' : 'DND'}
              </button>
              <button
                type="button"
                disabled={notifications.length === 0}
                onClick={onClearNotifications}
                className="rounded-md px-2 py-1 text-xs text-[var(--nx-accent-strong)] disabled:opacity-40"
              >
                Clear all
              </button>
            </div>
          </div>

          <div className="nx-scroll flex-1 space-y-2 overflow-y-auto px-3 pb-3">
            {notifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <OsIcon name="bell" className="mb-2 h-7 w-7 text-[var(--nx-text-tertiary)]" />
                <div className="text-sm font-medium">All caught up</div>
                <div className="text-xs text-[var(--nx-text-tertiary)]">
                  No new notifications right now.
                </div>
              </div>
            ) : (
              notifications.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start gap-2.5 rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] p-2.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onOpenApp(item.appId)
                      onClosePanel()
                    }}
                    className="flex flex-1 items-start gap-2.5 text-left"
                  >
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_srgb,var(--nx-accent)_18%,transparent)] text-[var(--nx-accent-strong)]">
                      <OsIcon name="nexos" className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold">{item.title}</div>
                      <div className="text-xs leading-relaxed text-[var(--nx-text-secondary)]">
                        {item.message}
                      </div>
                      <div className="mt-1 text-[10px] text-[var(--nx-text-tertiary)]">
                        {item.timeLabel}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label="Dismiss notification"
                    onClick={() => onDismissNotification(item.id)}
                    className="flex h-6 w-6 items-center justify-center rounded-md text-xs text-[var(--nx-text-tertiary)] hover:bg-[var(--nx-surface-glass-strong)] hover:text-[var(--nx-text-primary)]"
                  >
                    &times;
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activePanel === 'date' && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Calendar and Clock"
          className="nx-glass-panel nx-flyout-in fixed top-11 right-3 z-[95] w-[min(310px,calc(100vw-24px))] overflow-hidden rounded-2xl p-4"
        >
          <div className="pb-3">
            <div className="font-mono text-[28px] leading-none font-semibold tabular-nums">
              {secondsText}
            </div>
            <div className="mt-1 text-xs text-[var(--nx-accent-strong)]">{dateFull}</div>
          </div>

          <div className="border-t border-[var(--nx-surface-border)] pt-3">
            <div className="mb-2 text-xs font-semibold">
              {now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-[11px]">
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                <div key={i} className="py-1 text-[var(--nx-text-tertiary)]">
                  {d}
                </div>
              ))}
              {calendarCells.map((day, idx) => (
                <div
                  key={idx}
                  className={`flex h-7 items-center justify-center rounded-md tabular-nums ${
                    day === today
                      ? 'bg-[var(--nx-accent)] font-semibold text-[var(--nx-text-on-accent)]'
                      : day
                        ? 'text-[var(--nx-text-primary)]'
                        : ''
                  }`}
                >
                  {day ?? ''}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

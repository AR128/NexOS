import type {
  AccentId,
  AppId,
  NotificationItem,
  ThemeMode,
  ThemeSettings,
  WallpaperPreset,
} from '../../types/os'
import { OsIcon } from '../icons/OsIcons'
import { SystemTray, type TrayPanelId } from './SystemTray'

interface TopBarProps {
  startMenuOpen: boolean
  activePanel: TrayPanelId
  activeWindowTitle: string | null
  settings: ThemeSettings
  notifications: NotificationItem[]
  onToggleStartMenu: () => void
  onToggleTrayPanel: (panel: Exclude<TrayPanelId, null>) => void
  onCloseTrayPanel: () => void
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

export function TopBar({
  startMenuOpen,
  activePanel,
  activeWindowTitle,
  settings,
  notifications,
  onToggleStartMenu,
  onToggleTrayPanel,
  onCloseTrayPanel,
  onDismissNotification,
  onClearNotifications,
  onOpenApp,
  onSetTheme,
  onSetAccent,
  onSetWallpaper,
  onToggleTransparency,
  onToggleLabels,
  onSetDim,
}: TopBarProps) {
  return (
    <header className="nx-glass-topbar relative z-20 flex h-9 shrink-0 items-center justify-between px-4">
      {/* Left: Brand launcher & active context */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          data-start-button
          aria-expanded={startMenuOpen}
          onClick={onToggleStartMenu}
          className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
            startMenuOpen
              ? 'bg-[var(--nx-surface-glass-strong)] text-[var(--nx-accent-strong)]'
              : 'text-[var(--nx-text-primary)] hover:bg-[var(--nx-surface-glass)]'
          }`}
        >
          <OsIcon name="nexos" className="h-3.5 w-3.5" />
          <span>NexOS</span>
        </button>

        <span className="hidden h-3.5 w-px bg-[var(--nx-surface-border)] sm:inline-block" />

        <span className="hidden max-w-48 truncate rounded-md bg-[var(--nx-surface-glass)] px-2 py-0.5 text-[11px] font-medium text-[var(--nx-text-secondary)] sm:inline-block">
          {activeWindowTitle ?? 'Desktop'}
        </span>
      </div>

      {/* Right + Center Clock & Tray Controls */}
      <SystemTray
        activePanel={activePanel}
        onTogglePanel={onToggleTrayPanel}
        onClosePanel={onCloseTrayPanel}
        settings={settings}
        notifications={notifications}
        onDismissNotification={onDismissNotification}
        onClearNotifications={onClearNotifications}
        onOpenApp={onOpenApp}
        onSetTheme={onSetTheme}
        onSetAccent={onSetAccent}
        onSetWallpaper={onSetWallpaper}
        onToggleTransparency={onToggleTransparency}
        onToggleLabels={onToggleLabels}
        onSetDim={onSetDim}
      />
    </header>
  )
}

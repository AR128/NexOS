import type { AccentId, AppId, ThemeMode, ThemeSettings, WallpaperPreset, WindowInstance } from '../../types/os'
import { AppContent } from '../../apps/AppContent'
import { ErrorBoundary } from '../common/ErrorBoundary'
import { AppWindow } from './AppWindow'

interface WindowLayerProps {
  windows: WindowInstance[]
  activeWindowId: string | null
  settings: ThemeSettings
  onFocus: (windowId: string) => void
  onMinimize: (windowId: string) => void
  onToggleMaximize: (windowId: string) => void
  onClose: (windowId: string) => void
  onMove: (windowId: string, x: number, y: number) => void
  onResize: (windowId: string, x: number, y: number, width: number, height: number) => void
  onOpenApp: (appId: AppId, filePath?: string) => void
  onSetTheme: (theme: ThemeMode) => void
  onSetAccent: (accent: AccentId) => void
  onSetWallpaper: (wallpaper: WallpaperPreset) => void
  onToggleTransparency: () => void
  onToggleLabels: () => void
  onToggleDesktopIcons: () => void
  onToggleConfirmBeforeDelete: () => void
  onEnvironmentRestored: () => Promise<void> | void
}

export function WindowLayer({
  windows,
  activeWindowId,
  settings,
  onFocus,
  onMinimize,
  onToggleMaximize,
  onClose,
  onMove,
  onResize,
  onOpenApp,
  onSetTheme,
  onSetAccent,
  onSetWallpaper,
  onToggleTransparency,
  onToggleLabels,
  onToggleDesktopIcons,
  onToggleConfirmBeforeDelete,
  onEnvironmentRestored,
}: WindowLayerProps) {
  return (
    <div
      role="group"
      aria-label="Open application windows"
      className="pointer-events-none absolute inset-x-0 top-9 bottom-0 z-[5]"
    >
      {windows.map((win) => (
        <AppWindow
          key={win.id}
          win={win}
          isActive={win.id === activeWindowId}
          onFocus={() => onFocus(win.id)}
          onMinimize={() => onMinimize(win.id)}
          onToggleMaximize={() => onToggleMaximize(win.id)}
          onClose={() => onClose(win.id)}
          onMove={(x, y) => onMove(win.id, x, y)}
          onResize={(x, y, width, height) => onResize(win.id, x, y, width, height)}
        >
          <ErrorBoundary area={win.title} onClose={() => onClose(win.id)}>
            <AppContent
              appId={win.appId}
              isActive={win.id === activeWindowId}
              filePath={win.filePath}
              settings={settings}
              onOpenApp={onOpenApp}
              onCloseWindow={() => onClose(win.id)}
              onMinimizeWindow={() => onMinimize(win.id)}
              onToggleMaximizeWindow={() => onToggleMaximize(win.id)}
              isWindowMaximized={win.maximized}
              onSetTheme={onSetTheme}
              onSetAccent={onSetAccent}
              onSetWallpaper={onSetWallpaper}
              onToggleTransparency={onToggleTransparency}
              onToggleLabels={onToggleLabels}
              onToggleDesktopIcons={onToggleDesktopIcons}
              onToggleConfirmBeforeDelete={onToggleConfirmBeforeDelete}
              onEnvironmentRestored={onEnvironmentRestored}
            />
          </ErrorBoundary>
        </AppWindow>
      ))}
    </div>
  )
}

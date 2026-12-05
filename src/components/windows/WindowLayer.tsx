import type { AccentId, AppId, ThemeMode, ThemeSettings, WallpaperPreset, WindowInstance } from '../../types/os'
import { AppContent } from '../../apps/AppContent'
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
  onOpenApp: (appId: AppId) => void
  onSetTheme: (theme: ThemeMode) => void
  onSetAccent: (accent: AccentId) => void
  onSetWallpaper: (wallpaper: WallpaperPreset) => void
  onToggleTransparency: () => void
  onToggleLabels: () => void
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
  onOpenApp,
  onSetTheme,
  onSetAccent,
  onSetWallpaper,
  onToggleTransparency,
  onToggleLabels,
}: WindowLayerProps) {
  return (
    <div
      role="group"
      aria-label="Open application windows"
      className="pointer-events-none absolute inset-x-0 top-9 bottom-[68px] z-[5]"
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
        >
          <AppContent
            appId={win.appId}
            settings={settings}
            onOpenApp={onOpenApp}
            onCloseWindow={() => onClose(win.id)}
            onSetTheme={onSetTheme}
            onSetAccent={onSetAccent}
            onSetWallpaper={onSetWallpaper}
            onToggleTransparency={onToggleTransparency}
            onToggleLabels={onToggleLabels}
          />
        </AppWindow>
      ))}
    </div>
  )
}

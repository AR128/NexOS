export type AppId =
  | 'about'
  | 'calculator'
  | 'notepad'
  | 'file-explorer'
  | 'terminal'
  | 'calendar'
  | 'clock'
  | 'recycle-bin'
  | 'settings'
  | 'search'

export type IconName =
  | 'nexos'
  | 'calculator'
  | 'notepad'
  | 'folder'
  | 'terminal'
  | 'calendar'
  | 'clock'
  | 'trash'
  | 'gear'
  | 'sliders'
  | 'bell'
  | 'bell-off'
  | 'sun'
  | 'moon'
  | 'search'
  | 'power'
  | 'restart'
  | 'layers'
  | 'eye'
  | 'check'

export type WallpaperPreset = 'emerald' | 'nebula' | 'ocean' | 'sunset' | 'graphite'

export type ThemeMode = 'dark' | 'light'

export type AccentId = 'teal' | 'violet' | 'sky' | 'amber' | 'rose'

export interface AccentPreset {
  id: AccentId
  label: string
  primaryDark: string
  strongDark: string
  primaryLight: string
  strongLight: string
  textOnAccentDark: string
  textOnAccentLight: string
}

export interface AppDefinition {
  id: AppId
  name: string
  icon: IconName
  tint: string
  description: string
  category: 'System' | 'Productivity' | 'Utilities' | 'Internet' | 'Development'
  pinned?: boolean
  defaultSize: { width: number; height: number }
  desktopPosition?: { col: number; row: number }
}

export interface WindowInstance {
  id: string
  appId: AppId
  filePath?: string
  title: string
  icon: IconName
  x: number
  y: number
  width: number
  height: number
  minimized: boolean
  maximized: boolean
  zIndex: number
}

export interface NotificationItem {
  id: string
  appId: AppId
  title: string
  message: string
  timeLabel: string
  unread: boolean
}

export interface ThemeSettings {
  theme: ThemeMode
  accent: AccentId
  wallpaper: WallpaperPreset
  transparency: boolean
  showDesktopLabels: boolean
  showDesktopIcons: boolean
  confirmBeforeDelete: boolean
  dim: number
}

export interface ContextMenuItem {
  id: string
  label: string
  shortcut?: string
  disabled?: boolean
  separatorBefore?: boolean
  children?: ContextMenuItem[]
  onSelect: () => void
}

export interface DesktopIconPosition {
  col: number
  row: number
}

export interface DesktopLayoutSettings {
  iconPositions: Partial<Record<string, DesktopIconPosition>>
  hiddenItems?: string[]
  appShortcuts?: DesktopAppShortcut[]
}

export interface DesktopAppShortcut {
  id: string
  appId: AppId
}

export interface TaskbarSettings {
  pinnedAppIds: AppId[]
}

export interface WindowLayoutState {
  windows: WindowInstance[]
  activeWindowId: string | null
  recentAppIds: AppId[]
}

import { APP_REGISTRY, DESKTOP_APPS } from '../data/apps'
import type { AppId, DesktopIconPosition, DesktopLayoutSettings, TaskbarSettings } from '../types/os'
import { getStoredValue, notifyStoredValueChanged, persistStoredValue } from './indexedDb'

export const DESKTOP_LAYOUT_KEY = 'nexos:desktop-layout'
export const TASKBAR_SETTINGS_KEY = 'nexos:taskbar-settings'
export const WINDOW_LAYOUT_KEY = 'nexos:window-layout'

export const DEFAULT_PINNED_DOCK_IDS: AppId[] = [
  'terminal',
  'file-explorer',
  'notepad',
  'calculator',
  'calendar',
  'settings',
]

export function getDefaultDesktopLayout(): DesktopLayoutSettings {
  const iconPositions: Partial<Record<AppId, DesktopIconPosition>> = {}
  for (const app of DESKTOP_APPS) {
    if (app.desktopPosition) {
      iconPositions[app.id] = { ...app.desktopPosition }
    }
  }
  return { iconPositions }
}

export function getDefaultTaskbarSettings(): TaskbarSettings {
  return { pinnedAppIds: [...DEFAULT_PINNED_DOCK_IDS] }
}

export async function loadDesktopLayout(): Promise<DesktopLayoutSettings> {
  const defaults = getDefaultDesktopLayout()
  const stored = await getStoredValue<
    Partial<DesktopLayoutSettings> | Partial<Record<AppId, DesktopIconPosition>>
  >(DESKTOP_LAYOUT_KEY)
  if (!stored || typeof stored !== 'object') {
    return defaults
  }
  const positions =
    'iconPositions' in stored && stored.iconPositions && typeof stored.iconPositions === 'object'
      ? stored.iconPositions
      : (stored as Partial<Record<AppId, DesktopIconPosition>>)
  return {
    iconPositions: { ...defaults.iconPositions, ...positions },
  }
}

export function saveDesktopLayout(layout: DesktopLayoutSettings): void {
  persistStoredValue(DESKTOP_LAYOUT_KEY, layout, () =>
    notifyStoredValueChanged(DESKTOP_LAYOUT_KEY),
  )
}

export async function loadTaskbarSettings(): Promise<TaskbarSettings> {
  const stored = await getStoredValue<Partial<TaskbarSettings>>(TASKBAR_SETTINGS_KEY)
  if (!stored || !Array.isArray(stored.pinnedAppIds)) {
    return getDefaultTaskbarSettings()
  }
  const validIds = stored.pinnedAppIds.filter((id): id is AppId =>
    APP_REGISTRY.some((app) => app.id === id),
  )
  return { pinnedAppIds: validIds.length > 0 ? validIds : [...DEFAULT_PINNED_DOCK_IDS] }
}

export function saveTaskbarSettings(settings: TaskbarSettings): void {
  persistStoredValue(TASKBAR_SETTINGS_KEY, settings, () =>
    notifyStoredValueChanged(TASKBAR_SETTINGS_KEY),
  )
}

import { useEffect, useState } from 'react'
import { ACCENT_PRESETS } from '../data/apps'
import type { AccentId, ThemeMode, ThemeSettings, WallpaperPreset } from '../types/os'

const STORAGE_KEY = 'nexos:theme-settings'

const DEFAULT_SETTINGS: ThemeSettings = {
  theme: 'dark',
  accent: 'teal',
  wallpaper: 'emerald',
  transparency: true,
  showDesktopLabels: true,
  dim: 0,
}

function loadSettings(): ThemeSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_SETTINGS
    const parsed = JSON.parse(raw) as Partial<ThemeSettings>
    return { ...DEFAULT_SETTINGS, ...parsed }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function useThemeSettings() {
  const [settings, setSettings] = useState<ThemeSettings>(loadSettings)

  useEffect(() => {
    const root = document.documentElement
    root.setAttribute('data-theme', settings.theme)
    root.setAttribute('data-transparency', settings.transparency ? 'on' : 'off')

    const preset = ACCENT_PRESETS.find((item) => item.id === settings.accent) ?? ACCENT_PRESETS[0]
    const isLight = settings.theme === 'light'
    root.style.setProperty('--nx-accent', isLight ? preset.primaryLight : preset.primaryDark)
    root.style.setProperty('--nx-accent-strong', isLight ? preset.strongLight : preset.strongDark)
    root.style.setProperty(
      '--nx-text-on-accent',
      isLight ? preset.textOnAccentLight : preset.textOnAccentDark,
    )

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
    } catch {
      // Ignore storage quota errors in private contexts
    }
  }, [settings])

  const setTheme = (theme: ThemeMode) => setSettings((prev) => ({ ...prev, theme }))
  const setAccent = (accent: AccentId) => setSettings((prev) => ({ ...prev, accent }))
  const setWallpaper = (wallpaper: WallpaperPreset) =>
    setSettings((prev) => ({ ...prev, wallpaper }))
  const toggleTransparency = () =>
    setSettings((prev) => ({ ...prev, transparency: !prev.transparency }))
  const toggleDesktopLabels = () =>
    setSettings((prev) => ({ ...prev, showDesktopLabels: !prev.showDesktopLabels }))
  const setDim = (dim: number) => setSettings((prev) => ({ ...prev, dim }))

  return {
    settings,
    setTheme,
    setAccent,
    setWallpaper,
    toggleTransparency,
    toggleDesktopLabels,
    setDim,
  }
}

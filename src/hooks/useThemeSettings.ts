import { useEffect, useState } from 'react'
import { ACCENT_PRESETS } from '../data/apps'
import {
  getStoredValue,
  notifyStoredValueChanged,
  notifyStorageFailure,
  persistStoredValue,
} from '../storage/indexedDb'
import type { AccentId, ThemeMode, ThemeSettings, WallpaperPreset } from '../types/os'
import { logSystemEvent } from '../utils/devLogger'

export const THEME_SETTINGS_KEY = 'nexos:theme-settings'

const DEFAULT_SETTINGS: ThemeSettings = {
  theme: 'dark',
  accent: 'teal',
  wallpaper: 'emerald',
  transparency: true,
  showDesktopLabels: true,
  showDesktopIcons: true,
  confirmBeforeDelete: true,
  dim: 0,
}

export function useThemeSettings() {
  const [settings, setSettings] = useState<ThemeSettings>(DEFAULT_SETTINGS)
  const [isLoaded, setIsLoaded] = useState(false)
  const [canPersist, setCanPersist] = useState(false)

  useEffect(() => {
    let active = true
    void getStoredValue<Partial<ThemeSettings>>(THEME_SETTINGS_KEY)
      .then((stored) => {
        if (active) {
          if (stored) setSettings({ ...DEFAULT_SETTINGS, ...stored })
          setCanPersist(true)
        }
      })
      .catch((error: unknown) => notifyStorageFailure(error))
      .finally(() => {
        if (active) setIsLoaded(true)
      })
    return () => {
      active = false
    }
  }, [])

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

    if (isLoaded && canPersist) {
      persistStoredValue(THEME_SETTINGS_KEY, settings, () =>
        notifyStoredValueChanged(THEME_SETTINGS_KEY),
      )
    }
  }, [settings, isLoaded, canPersist])

  const setTheme = (theme: ThemeMode) => {
    logSystemEvent('SETTINGS', `theme=${theme}`)
    setSettings((prev) => ({ ...prev, theme }))
  }
  const setAccent = (accent: AccentId) => {
    logSystemEvent('SETTINGS', `accent=${accent}`)
    setSettings((prev) => ({ ...prev, accent }))
  }
  const setWallpaper = (wallpaper: WallpaperPreset) => {
    logSystemEvent('SETTINGS', `wallpaper=${wallpaper}`)
    setSettings((prev) => ({ ...prev, wallpaper }))
  }
  const toggleTransparency = () =>
    setSettings((prev) => {
      logSystemEvent('SETTINGS', `transparency=${!prev.transparency}`)
      return { ...prev, transparency: !prev.transparency }
    })
  const toggleDesktopLabels = () =>
    setSettings((prev) => {
      logSystemEvent('SETTINGS', `showDesktopLabels=${!prev.showDesktopLabels}`)
      return { ...prev, showDesktopLabels: !prev.showDesktopLabels }
    })
  const toggleDesktopIcons = () =>
    setSettings((prev) => {
      logSystemEvent('SETTINGS', `showDesktopIcons=${!prev.showDesktopIcons}`)
      return { ...prev, showDesktopIcons: !prev.showDesktopIcons }
    })
  const toggleConfirmBeforeDelete = () =>
    setSettings((prev) => {
      logSystemEvent('SETTINGS', `confirmBeforeDelete=${!prev.confirmBeforeDelete}`)
      return { ...prev, confirmBeforeDelete: !prev.confirmBeforeDelete }
    })
  const setDim = (dim: number) => {
    logSystemEvent('SETTINGS', `dim=${dim}`)
    setSettings((prev) => ({ ...prev, dim }))
  }

  const reloadThemeSettings = async () => {
    const stored = await getStoredValue<Partial<ThemeSettings>>(THEME_SETTINGS_KEY)
    setSettings(stored ? { ...DEFAULT_SETTINGS, ...stored } : DEFAULT_SETTINGS)
  }

  return {
    settings,
    isLoaded,
    setTheme,
    setAccent,
    setWallpaper,
    toggleTransparency,
    toggleDesktopLabels,
    toggleDesktopIcons,
    toggleConfirmBeforeDelete,
    setDim,
    reloadThemeSettings,
  }
}

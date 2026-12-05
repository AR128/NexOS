import { WALLPAPER_PRESETS } from '../../data/apps'
import type { WallpaperPreset } from '../../types/os'

interface DesktopWallpaperProps {
  preset: WallpaperPreset
  dim: number
}

export function DesktopWallpaper({ preset, dim }: DesktopWallpaperProps) {
  const activePreset =
    WALLPAPER_PRESETS.find((item) => item.id === preset) ?? WALLPAPER_PRESETS[0]

  return (
    <div
      className={`pointer-events-none absolute inset-0 z-0 transition-all duration-500 ${activePreset.className}`}
      aria-hidden="true"
    >
      <div
        className="absolute inset-0 transition-opacity duration-200"
        style={{
          backgroundColor: 'var(--nx-dim-color)',
          opacity: dim,
        }}
      />
    </div>
  )
}

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { OsIcon } from '../../components/icons/OsIcons'
import { ACCENT_PRESETS, APP_REGISTRY, WALLPAPER_PRESETS } from '../../data/apps'
import { CORE_CONTRIBUTORS } from '../../data/contributors'
import type { AppId, ThemeSettings } from '../../types/os'
import { formatBytes, getBrowserInfo, getStorageInfo, type StorageInfo } from '../../utils/browserInfo'
import { loadVfs } from '../../vfs/fileSystem'

type AboutTabId = 'overview' | 'system' | 'applications' | 'credits'

interface AboutAppProps {
  settings: ThemeSettings
  onOpenApp: (appId: AppId) => void
}

const TABS: ReadonlyArray<{ id: AboutTabId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'system', label: 'System' },
  { id: 'applications', label: 'Applications' },
  { id: 'credits', label: 'Credits' },
]

const ARCHITECTURE: ReadonlyArray<{
  icon: Parameters<typeof OsIcon>[0]['name']
  title: string
  description: string
}> = [
  {
    icon: 'layers',
    title: 'Shell & Window Manager',
    description:
      'Top status bar, grid-snapping draggable desktop icons, customizable bottom dock, Start menu, and draggable/resizable glass windows.',
  },
  {
    icon: 'folder',
    title: 'Virtual File System',
    description:
      'Persistent browser filesystem stored in IndexedDB with Trash, atomic rename/copy/move, and cross-tab BroadcastChannel synchronization.',
  },
  {
    icon: 'terminal',
    title: 'Terminal & Applications',
    description:
      'Interactive xterm.js terminal connected to the VFS, alongside Notepad, File Explorer, Calculator, Calendar, Clock, and Settings.',
  },
  {
    icon: 'sliders',
    title: 'Preferences & Telemetry',
    description:
      'Persisted theme, accent, wallpaper, and dock configurations with live Vite dev-server access and system event logging.',
  },
]

function formatBuildTimestamp(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export function AboutApp({ settings, onOpenApp }: AboutAppProps) {
  const [activeTab, setActiveTab] = useState<AboutTabId>('overview')
  const [windowSize, setWindowSize] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }))
  const [online, setOnline] = useState(() => navigator.onLine)
  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(null)
  const tabRefs = useRef<Partial<Record<AboutTabId, HTMLButtonElement | null>>>({})

  useEffect(() => {
    const handleResize = () => {
      setWindowSize({ width: window.innerWidth, height: window.innerHeight })
    }
    const handleOnline = () => setOnline(true)
    const handleOffline = () => setOnline(false)

    window.addEventListener('resize', handleResize)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('resize', handleResize)
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  useEffect(() => {
    if (activeTab !== 'system') return
    let active = true
    void getStorageInfo().then((info) => {
      if (active) setStorageInfo(info)
    })
    return () => {
      active = false
    }
  }, [activeTab])

  const browserInfo = useMemo(() => getBrowserInfo(), [])
  const sortedApps = useMemo(
    () => [...APP_REGISTRY].sort((a, b) => a.name.localeCompare(b.name)),
    [],
  )

  const vfsStats = useMemo(() => {
    const nodes = Object.values(loadVfs())
    let files = 0
    let dirs = 0
    for (const node of nodes) {
      if (node.type === 'file') files++
      else dirs++
    }
    return { files, dirs }
  }, [])

  const accentLabel =
    ACCENT_PRESETS.find((preset) => preset.id === settings.accent)?.label ?? settings.accent
  const wallpaperLabel =
    WALLPAPER_PRESETS.find((preset) => preset.id === settings.wallpaper)?.label ??
    settings.wallpaper

  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const index = TABS.findIndex((tab) => tab.id === activeTab)
    let nextIndex: number | null = null
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length
    else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length
    else if (e.key === 'Home') nextIndex = 0
    else if (e.key === 'End') nextIndex = TABS.length - 1
    if (nextIndex === null) return

    e.preventDefault()
    const nextTab = TABS[nextIndex].id
    setActiveTab(nextTab)
    tabRefs.current[nextTab]?.focus()
  }

  const notReported = 'Not reported by this browser'

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <header className="flex items-center gap-4 px-6 pt-5 pb-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass-strong)] text-[var(--nx-text-primary)]">
          <OsIcon name="nexos" className="h-7 w-7" />
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--nx-text-primary)]">
            NexOS
          </h1>
          <p className="mt-0.5 text-xs text-[var(--nx-text-secondary)]">
            Version {__NEXOS_BUILD__.version} &middot; {__NEXOS_BUILD__.mode} &middot; Built{' '}
            {formatBuildTimestamp(__NEXOS_BUILD__.builtAt)}
          </p>
        </div>
      </header>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="About NexOS"
        onKeyDown={handleTabKeyDown}
        className="flex gap-1 border-b border-[var(--nx-surface-border)] px-5"
      >
        {TABS.map((tab) => {
          const selected = tab.id === activeTab
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el
              }}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              className={`relative rounded-t-md px-3 pt-2 pb-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-accent)] ${
                selected
                  ? 'text-[var(--nx-text-primary)]'
                  : 'text-[var(--nx-text-secondary)] hover:text-[var(--nx-text-primary)]'
              }`}
            >
              {tab.label}
              {selected && (
                <span className="absolute right-3 -bottom-px left-3 h-0.5 rounded-full bg-[var(--nx-accent)]" />
              )}
            </button>
          )
        })}
      </div>

      {/* Panel */}
      <div role="tabpanel" className="nx-scroll min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {activeTab === 'overview' && (
          <div className="max-w-2xl space-y-5">
            <p className="text-sm leading-relaxed text-[var(--nx-text-secondary)]">
              NexOS is a desktop environment that runs inside your browser: movable windows, a
              persistent virtual file system, an interactive xterm.js terminal, and built-in
              productivity apps crafted with React, TypeScript, and Tailwind CSS. Everything it
              stores remains local to this browser.
            </p>

            <div>
              <h2 className="mb-3 text-[11px] font-semibold tracking-wider text-[var(--nx-text-tertiary)] uppercase">
                How it is built
              </h2>
              <ul className="space-y-3">
                {ARCHITECTURE.map((item) => (
                  <li key={item.title} className="flex gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--nx-surface-glass-strong)] text-[var(--nx-accent-strong)]">
                      <OsIcon name={item.icon} className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-xs font-semibold text-[var(--nx-text-primary)]">
                        {item.title}
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-[var(--nx-text-secondary)]">
                        {item.description}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => setActiveTab('system')}
                className="rounded-lg bg-[var(--nx-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--nx-text-on-accent)] transition-opacity hover:opacity-90"
              >
                Inspect System Info
              </button>
              <button
                type="button"
                onClick={() => onOpenApp('settings')}
                className="rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-3.5 py-2 text-xs font-medium text-[var(--nx-text-primary)] hover:bg-[var(--nx-surface-glass-strong)]"
              >
                Open Settings
              </button>
            </div>
          </div>
        )}

        {activeTab === 'system' && (
          <div className="max-w-2xl space-y-5">
            <FactGroup
              title="NexOS"
              rows={[
                ['Version', __NEXOS_BUILD__.version],
                ['Environment', __NEXOS_BUILD__.mode],
                ['Built at', formatBuildTimestamp(__NEXOS_BUILD__.builtAt)],
                ['Applications', `${APP_REGISTRY.length} installed`],
                ['Virtual filesystem', `${vfsStats.files} files, ${vfsStats.dirs} folders`],
                ['Theme', settings.theme === 'dark' ? 'Dark' : 'Light'],
                ['Accent color', accentLabel],
                ['Wallpaper', wallpaperLabel],
                ['Glass transparency', settings.transparency ? 'Enabled' : 'Disabled'],
              ]}
            />

            <FactGroup
              title="Reported by your browser"
              rows={[
                ['Browser', browserInfo.browser ?? notReported],
                ['Rendering engine', browserInfo.engine ?? notReported],
                [
                  'Operating system',
                  browserInfo.platform
                    ? `${browserInfo.platform}${browserInfo.mobile ? ' (mobile)' : ''}`
                    : notReported,
                ],
                ['Language', browserInfo.language ?? notReported],
                ['Time zone', browserInfo.timeZone ?? notReported],
                ['Network', online ? 'Online' : 'Offline'],
                [
                  'Screen',
                  browserInfo.screen
                    ? `${browserInfo.screen.width} × ${browserInfo.screen.height} at ${Math.round(browserInfo.screen.pixelRatio * 100) / 100}× pixel ratio`
                    : notReported,
                ],
                ['Window', `${windowSize.width} × ${windowSize.height}`],
                [
                  'Logical processors',
                  browserInfo.logicalProcessors === null
                    ? notReported
                    : String(browserInfo.logicalProcessors),
                ],
                [
                  'Device memory',
                  browserInfo.deviceMemoryGb === null
                    ? notReported
                    : `${browserInfo.deviceMemoryGb} GB (approx.)`,
                ],
              ]}
            />

            <FactGroup
              title="Storage for this site"
              rows={[
                [
                  'Used',
                  storageInfo === null
                    ? 'Checking…'
                    : storageInfo.usage === null
                      ? notReported
                      : storageInfo.quota !== null
                        ? `${formatBytes(storageInfo.usage)} used of ${formatBytes(storageInfo.quota)} available`
                        : `${formatBytes(storageInfo.usage)} used`,
                ],
                [
                  'Persistent',
                  storageInfo === null
                    ? 'Checking…'
                    : storageInfo.persisted === null
                      ? notReported
                      : storageInfo.persisted
                        ? "Yes: the browser won't clear it to free space"
                        : 'No: the browser may clear it when space runs low',
                ],
              ]}
            />

            <p className="text-[11px] leading-relaxed text-[var(--nx-text-tertiary)]">
              These values are fetched live from standard Web APIs (User-Agent / Client Hints,
              Intl, Screen, Network, and Storage Manager). Browsers may round or omit hardware
              details for privacy.
            </p>
          </div>
        )}

        {activeTab === 'applications' && (
          <div className="max-w-2xl space-y-4">
            <p className="text-xs text-[var(--nx-text-secondary)]">
              {sortedApps.length} applications are registered in NexOS.
            </p>
            <ul className="divide-y divide-[var(--nx-surface-border)] rounded-2xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)]">
              {sortedApps.map((app) => (
                <li key={app.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--nx-surface-glass-strong)] text-[var(--nx-accent-strong)]">
                    <OsIcon name={app.icon} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[var(--nx-text-primary)]">
                      {app.name}
                    </div>
                    <div className="truncate text-[11px] text-[var(--nx-text-secondary)]">
                      {app.description}
                    </div>
                  </div>
                  <span className="hidden rounded-full bg-[var(--nx-surface-glass-strong)] px-2.5 py-0.5 text-[10px] text-[var(--nx-text-secondary)] sm:inline">
                    {app.category}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenApp(app.id)}
                    className="rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--nx-text-primary)] hover:border-[var(--nx-accent)]"
                  >
                    Open
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {activeTab === 'credits' && (
          <div className="max-w-3xl space-y-6">
            <p className="text-sm leading-relaxed text-[var(--nx-text-secondary)]">
              NexOS is built and maintained by its core contributors, inspired by clean spatial
              browser desktop architectures.
            </p>

            <div>
              <h2 className="mb-3 text-[11px] font-semibold tracking-wider text-[var(--nx-text-tertiary)] uppercase">
                Contributors
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {CORE_CONTRIBUTORS.map((person) => (
                  <div
                    key={person.name}
                    className="flex flex-col justify-between gap-3.5 rounded-2xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] p-3.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--nx-accent)_20%,transparent)] text-[11px] font-bold text-[var(--nx-accent-strong)]">
                        {person.initials}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[13px] leading-tight font-semibold text-[var(--nx-text-primary)]">
                          {person.name}
                        </div>      
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <a
                        href={person.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass-strong)] px-2 py-1.5 text-[11px] font-medium text-[var(--nx-text-primary)] transition-colors hover:border-[var(--nx-accent)]"
                      >
                        <GitHubGlyph />
                        GitHub
                      </a>
                      <a
                        href={person.linkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass-strong)] px-2 py-1.5 text-[11px] font-medium text-[var(--nx-text-primary)] transition-colors hover:border-[var(--nx-accent)]"
                      >
                        <LinkedInGlyph />
                        LinkedIn
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h2 className="mb-2 text-[11px] font-semibold tracking-wider text-[var(--nx-text-tertiary)] uppercase">
                Runtime Dependencies (package.json)
              </h2>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-2xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] p-4 text-xs sm:grid-cols-3">
                {Object.entries(__NEXOS_BUILD__.dependencies).map(([pkgName, pkgVersion]) => (
                  <div key={pkgName} className="min-w-0">
                    <dt className="truncate text-[var(--nx-text-tertiary)]">{pkgName}</dt>
                    <dd className="font-mono text-[var(--nx-text-primary)]">{pkgVersion}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function FactGroup({ title, rows }: { title: string; rows: Array<[string, string]> }) {
  return (
    <section className="space-y-2">
      <h2 className="text-[11px] font-semibold tracking-wider text-[var(--nx-text-tertiary)] uppercase">
        {title}
      </h2>
      <dl className="grid grid-cols-1 gap-x-5 gap-y-2 rounded-2xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] p-4 text-xs sm:grid-cols-[minmax(140px,max-content)_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-[var(--nx-text-tertiary)]">{label}</dt>
            <dd className="break-words text-[var(--nx-text-primary)] tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function GitHubGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
      <path d="M12 2C6.48 2 2 6.58 2 12.23c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.49 0-.24-.01-1.05-.01-1.91-2.78.62-3.37-1.2-3.37-1.2-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.63.07-.63 1 .07 1.53 1.05 1.53 1.05.9 1.57 2.35 1.12 2.92.85.09-.66.35-1.12.64-1.38-2.22-.26-4.56-1.14-4.56-5.06 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.27 2.75 1.05A9.36 9.36 0 0 1 12 6.84c.85 0 1.71.12 2.51.35 1.91-1.32 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.93-2.34 4.8-4.57 5.05.36.32.68.94.68 1.9 0 1.37-.01 2.47-.01 2.81 0 .27.18.6.69.49A10.22 10.22 0 0 0 22 12.23C22 6.58 17.52 2 12 2z" />
    </svg>
  )
}

function LinkedInGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
    </svg>
  )
}

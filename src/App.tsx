import { useCallback, useEffect, useRef, useState } from 'react'
import { DesktopGrid } from './components/desktop/DesktopGrid'
import { DesktopWallpaper } from './components/desktop/DesktopWallpaper'
import { OsIcon } from './components/icons/OsIcons'
import { StartMenu } from './components/taskbar/StartMenu'
import type { TrayPanelId } from './components/taskbar/SystemTray'
import { Taskbar } from './components/taskbar/Taskbar'
import { TopBar } from './components/taskbar/TopBar'
import { WindowLayer } from './components/windows/WindowLayer'
import { APP_REGISTRY, INITIAL_NOTIFICATIONS, WALLPAPER_PRESETS } from './data/apps'
import { useThemeSettings } from './hooks/useThemeSettings'
import { useWindowManager } from './hooks/useWindowManager'
import { notifyStoredValueChanged, getStoredValue, setStoredValue } from './storage/indexedDb'
import {
  getDefaultDesktopLayout,
  getDefaultTaskbarSettings,
  loadDesktopLayout,
  loadTaskbarSettings,
} from './storage/shellSettings'
import { initializeVfs, refreshVfs } from './vfs/fileSystem'
import type { DesktopLayoutSettings, NotificationItem, TaskbarSettings } from './types/os'
import { APP_ERROR_EVENT, reportAppError, type AppErrorDetail } from './errorHandling'

type PowerState = 'running' | 'restarting' | 'shutdown'

const NOTIFICATIONS_STORAGE_KEY = 'nexos:notifications'

function isNotificationList(value: unknown): value is NotificationItem[] {
  return (
    Array.isArray(value) &&
    value.every((item) => {
      if (!item || typeof item !== 'object') return false
      const notification = item as Record<string, unknown>
      return (
        typeof notification.id === 'string' &&
        APP_REGISTRY.some((app) => app.id === notification.appId) &&
        typeof notification.title === 'string' &&
        typeof notification.message === 'string' &&
        typeof notification.timeLabel === 'string' &&
        typeof notification.unread === 'boolean'
      )
    })
  )
}

export default function App() {
  const {
    settings,
    isLoaded: themeSettingsLoaded,
    setTheme,
    setAccent,
    setWallpaper,
    toggleTransparency,
    toggleDesktopLabels,
    toggleDesktopIcons,
    toggleConfirmBeforeDelete,
    setDim,
    reloadThemeSettings,
  } = useThemeSettings()

  const {
    windows,
    activeWindowId,
    recentAppIds,
    openApp,
    focusWindow,
    toggleTaskbarWindow,
    minimizeWindow,
    toggleMaximizeWindow,
    moveWindow,
    resizeWindow,
    closeWindow,
    reloadWindowLayout,
  } = useWindowManager()

  const [startMenuOpen, setStartMenuOpen] = useState(false)
  const [activeTrayPanel, setActiveTrayPanel] = useState<TrayPanelId>(null)
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [notificationsLoaded, setNotificationsLoaded] = useState(false)
  const [errorToast, setErrorToast] = useState<(AppErrorDetail & { id: string }) | null>(null)
  const [powerState, setPowerState] = useState<PowerState>('running')
  const [vfsReady, setVfsReady] = useState(false)
  const [desktopLayout, setDesktopLayout] = useState<DesktopLayoutSettings>(getDefaultDesktopLayout)
  const [taskbarSettings, setTaskbarSettings] = useState<TaskbarSettings>(getDefaultTaskbarSettings)
  const errorCounter = useRef(0)
  const pendingNotifications = useRef<NotificationItem[]>([])
  const notificationsRef = useRef<NotificationItem[]>([])
  const notificationsLoadedRef = useRef(false)
  const notificationsPersistenceReadyRef = useRef(false)

  const persistNotifications = useCallback((items: NotificationItem[]) => {
    if (!notificationsPersistenceReadyRef.current) return
    void setStoredValue(NOTIFICATIONS_STORAGE_KEY, items)
      .then(() => notifyStoredValueChanged(NOTIFICATIONS_STORAGE_KEY))
      .catch((error: unknown) => {
        notificationsPersistenceReadyRef.current = false
        reportAppError(error, 'Notification storage')
      })
  }, [])

  const updateNotifications = useCallback((items: NotificationItem[]) => {
    notificationsRef.current = items
    setNotifications(items)
    persistNotifications(items)
  }, [persistNotifications])

  useEffect(() => {
    let active = true
    void getStoredValue<unknown>(NOTIFICATIONS_STORAGE_KEY)
      .then((stored) => {
        if (!active) return
        let savedNotifications: NotificationItem[]
        if (stored === undefined) {
          savedNotifications = INITIAL_NOTIFICATIONS
        } else if (isNotificationList(stored)) {
          savedNotifications = stored
        } else {
          reportAppError(new Error('Saved notifications were invalid and have been cleared.'), 'Notification storage')
          savedNotifications = []
        }
        const loadedNotifications = [...pendingNotifications.current, ...savedNotifications].slice(0, 20)
        notificationsRef.current = loadedNotifications
        setNotifications(loadedNotifications)
        pendingNotifications.current = []
        notificationsLoadedRef.current = true
        notificationsPersistenceReadyRef.current = true
        setNotificationsLoaded(true)
        if (stored === undefined || !isNotificationList(stored)) {
          persistNotifications(loadedNotifications)
        }
      })
      .catch((error: unknown) => {
        if (!active) return
        reportAppError(error, 'Notification storage')
        notificationsRef.current = pendingNotifications.current
        setNotifications(pendingNotifications.current)
        pendingNotifications.current = []
        notificationsLoadedRef.current = true
        setNotificationsLoaded(true)
      })
    return () => {
      active = false
    }
  }, [persistNotifications])

  useEffect(() => {
    let active = true
    void Promise.all([
      initializeVfs(),
      loadDesktopLayout(),
      loadTaskbarSettings(),
    ])
      .then(([, loadedDesktop, loadedTaskbar]) => {
        if (!active) return
        setDesktopLayout(loadedDesktop)
        setTaskbarSettings(loadedTaskbar)
        setVfsReady(true)
      })
      .catch((error: unknown) => {
        if (active) setVfsReady(true)
        reportAppError(error, 'Filesystem initialization')
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const handleAppError = (event: Event) => {
      const detail = (event as CustomEvent<AppErrorDetail>).detail
      if (!detail || typeof detail.source !== 'string' || typeof detail.message !== 'string') return
      const id = `app-error-${Date.now()}-${++errorCounter.current}`
      const notification: NotificationItem = {
        id,
        appId: 'settings',
        title: `${detail.source} error`,
        message: detail.message,
        timeLabel: 'Just now',
        unread: true,
      }
      if (!notificationsLoadedRef.current) {
        pendingNotifications.current = [notification, ...pendingNotifications.current].slice(0, 20)
      }
      updateNotifications([notification, ...notificationsRef.current.slice(0, 19)])
      setErrorToast({ ...detail, id })
    }
    const handleRuntimeError = (event: ErrorEvent) => {
      if (event.error || event.message) {
        reportAppError(event.error ?? event.message, 'Runtime')
      }
    }
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      event.preventDefault()
      reportAppError(event.reason, 'Background operation')
    }
    window.addEventListener(APP_ERROR_EVENT, handleAppError)
    window.addEventListener('error', handleRuntimeError)
    window.addEventListener('unhandledrejection', handleUnhandledRejection)
    return () => {
      window.removeEventListener(APP_ERROR_EVENT, handleAppError)
      window.removeEventListener('error', handleRuntimeError)
      window.removeEventListener('unhandledrejection', handleUnhandledRejection)
    }
  }, [updateNotifications])

  useEffect(() => {
    if (!errorToast) return
    const timeout = window.setTimeout(() => {
      setErrorToast((current) => current?.id === errorToast.id ? null : current)
    }, 8000)
    return () => window.clearTimeout(timeout)
  }, [errorToast])

  const handleToggleStartMenu = useCallback(() => {
    setActiveTrayPanel(null)
    setStartMenuOpen((prev) => !prev)
  }, [])

  const handleToggleTrayPanel = useCallback((panel: Exclude<TrayPanelId, null>) => {
    setStartMenuOpen(false)
    setActiveTrayPanel((prev) => (prev === panel ? null : panel))
  }, [])

  const handleCycleWallpaper = useCallback(() => {
    const idx = WALLPAPER_PRESETS.findIndex((wp) => wp.id === settings.wallpaper)
    const next = WALLPAPER_PRESETS[(idx + 1) % WALLPAPER_PRESETS.length]
    setWallpaper(next.id)
  }, [settings.wallpaper, setWallpaper])

  const handlePowerAction = useCallback((action: 'restart' | 'shutdown') => {
    setStartMenuOpen(false)
    setActiveTrayPanel(null)
    if (action === 'restart') {
      setPowerState('restarting')
      window.setTimeout(() => setPowerState('running'), 900)
    } else {
      setPowerState('shutdown')
    }
  }, [])

  const handleEnvironmentRestored = useCallback(async () => {
    setStartMenuOpen(false)
    setActiveTrayPanel(null)
    setPowerState('restarting')
    await Promise.all([
      refreshVfs(),
      reloadThemeSettings(),
      reloadWindowLayout(),
      loadDesktopLayout().then(setDesktopLayout),
      loadTaskbarSettings().then(setTaskbarSettings),
    ])
    window.setTimeout(() => setPowerState('running'), 650)
  }, [reloadThemeSettings, reloadWindowLayout])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 't') {
        e.preventDefault()
        openApp('terminal')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [openApp])

  const activeWindowTitle =
    windows.find((w) => w.id === activeWindowId && !w.minimized)?.title ?? null

  if (!vfsReady || !themeSettingsLoaded || !notificationsLoaded) {
    return (
      <main className="relative flex h-screen w-screen items-center justify-center overflow-hidden bg-[var(--nx-bg-base)] text-[var(--nx-text-primary)]">
        <DesktopWallpaper preset={settings.wallpaper} dim={settings.dim} />
        <div className="nx-glass-panel relative z-10 rounded-2xl px-6 py-4 text-sm">
          Starting NexOS...
        </div>
      </main>
    )
  }

  if (powerState !== 'running') {
    return (
      <main className="relative flex h-screen w-screen flex-col items-center justify-center gap-5 overflow-hidden bg-[var(--nx-bg-base)] text-[var(--nx-text-primary)]">
        <DesktopWallpaper preset={settings.wallpaper} dim={0.35} />
        <div className="nx-glass-panel relative z-10 flex flex-col items-center gap-4 rounded-2xl p-8 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass-strong)]">
            <OsIcon name="nexos" className="h-9 w-9" />
          </div>
          <h1 className="text-xl font-semibold">
            {powerState === 'restarting' ? 'Restarting NexOS...' : 'NexOS is shut down'}
          </h1>
          <p className="max-w-sm text-sm text-[var(--nx-text-secondary)]">
            {powerState === 'restarting'
              ? 'Saving your preferences and reloading the desktop workspace.'
              : 'Your session is paused. Click below to start NexOS again.'}
          </p>
          {powerState === 'shutdown' && (
            <button
              type="button"
              onClick={() => setPowerState('running')}
              className="mt-1 rounded-xl bg-[var(--nx-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--nx-text-on-accent)] transition-opacity hover:opacity-90"
            >
              Start NexOS
            </button>
          )}
        </div>
      </main>
    )
  }

  return (
    <main className="relative flex h-screen w-screen flex-col overflow-hidden">
      <DesktopWallpaper preset={settings.wallpaper} dim={settings.dim} />

      <TopBar
        startMenuOpen={startMenuOpen}
        activePanel={activeTrayPanel}
        activeWindowTitle={activeWindowTitle}
        settings={settings}
        notifications={notifications}
        onToggleStartMenu={handleToggleStartMenu}
        onToggleTrayPanel={handleToggleTrayPanel}
        onCloseTrayPanel={() => setActiveTrayPanel(null)}
        onDismissNotification={(id) =>
          updateNotifications(notificationsRef.current.filter((item) => item.id !== id))
        }
        onClearNotifications={() => updateNotifications([])}
        onOpenApp={openApp}
        onSetTheme={setTheme}
        onSetAccent={setAccent}
        onSetWallpaper={setWallpaper}
        onToggleTransparency={toggleTransparency}
        onToggleLabels={toggleDesktopLabels}
        onSetDim={setDim}
      />

      <DesktopGrid
        showLabels={settings.showDesktopLabels}
        showIcons={settings.showDesktopIcons}
        desktopLayout={desktopLayout}
        onOpenApp={openApp}
        onToggleLabels={toggleDesktopLabels}
        onToggleTheme={() => setTheme(settings.theme === 'dark' ? 'light' : 'dark')}
        onCycleWallpaper={handleCycleWallpaper}
      />

      <WindowLayer
        windows={windows}
        activeWindowId={activeWindowId}
        settings={settings}
        onFocus={focusWindow}
        onMinimize={minimizeWindow}
        onToggleMaximize={toggleMaximizeWindow}
        onClose={closeWindow}
        onMove={moveWindow}
        onResize={resizeWindow}
        onOpenApp={openApp}
        onSetTheme={setTheme}
        onSetAccent={setAccent}
        onSetWallpaper={setWallpaper}
        onToggleTransparency={toggleTransparency}
        onToggleLabels={toggleDesktopLabels}
        onToggleDesktopIcons={toggleDesktopIcons}
        onToggleConfirmBeforeDelete={toggleConfirmBeforeDelete}
        onEnvironmentRestored={handleEnvironmentRestored}
      />

      <StartMenu
        open={startMenuOpen}
        recentAppIds={recentAppIds}
        onClose={() => setStartMenuOpen(false)}
        onOpenApp={openApp}
        onPowerAction={handlePowerAction}
      />

      <Taskbar
        windows={windows}
        activeWindowId={activeWindowId}
        pinnedAppIds={taskbarSettings.pinnedAppIds}
        onOpenApp={openApp}
        onSelectTaskbarWindow={toggleTaskbarWindow}
      />

      {errorToast && (
        <aside
          role="alert"
          className="fixed top-12 right-4 z-[400] flex w-[min(24rem,calc(100vw-2rem))] items-start gap-3 rounded-xl border border-rose-400/40 bg-[var(--nx-panel-bg-solid)] p-3 text-[var(--nx-text-primary)] shadow-xl"
        >
          <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full bg-rose-400" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold">{errorToast.source}</div>
            <p className="mt-1 break-words text-xs text-[var(--nx-text-secondary)]">
              {errorToast.message}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setErrorToast(null)}
            aria-label="Dismiss error notification"
            className="shrink-0 rounded px-1 text-[var(--nx-text-tertiary)] hover:bg-[var(--nx-surface-glass)]"
          >
            ×
          </button>
        </aside>
      )}
    </main>
  )
}

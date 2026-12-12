import { NOTEPAD_SETTINGS_KEY } from '../apps/notepad/notepadSettings'
import { sanitizeSearchStoreState, SEARCH_HISTORY_KEY } from '../apps/search/searchStorage'
import { THEME_SETTINGS_KEY } from '../hooks/useThemeSettings'
import { notifyStoredValueChanged, setStoredValues } from '../storage/indexedDb'
import {
  DESKTOP_LAYOUT_KEY,
  TASKBAR_SETTINGS_KEY,
  WINDOW_LAYOUT_KEY,
} from '../storage/shellSettings'
import { isVfsTree, refreshVfs, VFS_STORAGE_KEY, waitForPendingVfsWrites, type VfsTree } from '../vfs/fileSystem'
import { withSnapshotLock } from './SnapshotManager'
import type { NexOSEnvironmentConfig } from './types'

export interface StagedEnvironment {
  vfs: VfsTree
  config: NexOSEnvironmentConfig
}

export function validateStagedEnvironment(staged: StagedEnvironment): void {
  if (!isVfsTree(staged.vfs)) {
    throw new Error('Staged filesystem is missing required root or home directories.')
  }
  if (!staged.config || typeof staged.config !== 'object') {
    throw new Error('Staged environment configuration is invalid.')
  }
  if (!staged.config.themeSettings || typeof staged.config.themeSettings !== 'object') {
    throw new Error('Staged theme settings are missing or invalid.')
  }
  if (
    staged.config.searchHistory !== undefined &&
    (typeof staged.config.searchHistory !== 'object' || staged.config.searchHistory === null)
  ) {
    throw new Error('Staged search history is invalid.')
  }
}

export async function commitStagedEnvironment(staged: StagedEnvironment): Promise<void> {
  validateStagedEnvironment(staged)

  await withSnapshotLock(async () => {
    await waitForPendingVfsWrites()

    const sanitizedSearchHistory = sanitizeSearchStoreState(staged.config.searchHistory)

    await setStoredValues([
      { key: VFS_STORAGE_KEY, value: staged.vfs },
      { key: THEME_SETTINGS_KEY, value: staged.config.themeSettings },
      { key: NOTEPAD_SETTINGS_KEY, value: staged.config.notepadSettings },
      { key: DESKTOP_LAYOUT_KEY, value: staged.config.desktopLayout },
      { key: TASKBAR_SETTINGS_KEY, value: staged.config.taskbarSettings },
      { key: WINDOW_LAYOUT_KEY, value: staged.config.windowLayout },
      { key: SEARCH_HISTORY_KEY, value: sanitizedSearchHistory },
    ])

    await refreshVfs()

    notifyStoredValueChanged(VFS_STORAGE_KEY)
    notifyStoredValueChanged(THEME_SETTINGS_KEY)
    notifyStoredValueChanged(NOTEPAD_SETTINGS_KEY)
    notifyStoredValueChanged(DESKTOP_LAYOUT_KEY)
    notifyStoredValueChanged(TASKBAR_SETTINGS_KEY)
    notifyStoredValueChanged(WINDOW_LAYOUT_KEY)
    notifyStoredValueChanged(SEARCH_HISTORY_KEY)
  })
}

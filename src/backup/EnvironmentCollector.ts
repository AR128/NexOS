import { loadNotepadSettings } from '../apps/notepad/notepadSettings'
import { loadSearchHistory } from '../apps/search/searchStorage'
import { THEME_SETTINGS_KEY } from '../hooks/useThemeSettings'
import { getStoredValue } from '../storage/indexedDb'
import {
  loadDesktopLayout,
  loadTaskbarSettings,
  WINDOW_LAYOUT_KEY,
} from '../storage/shellSettings'
import type { ThemeSettings, WindowLayoutState } from '../types/os'
import type { VfsNode, VfsTree } from '../vfs/fileSystem'
import { fromBase64, toBase64 } from './EncryptionService'
import type {
  ManifestDirectoryEntry,
  ManifestFileEntry,
  NexOSEnvironmentConfig,
} from './types'
import { VFS_ENTRY_PREFIX } from './types'

const DEFAULT_THEME_SETTINGS: ThemeSettings = {
  theme: 'dark',
  accent: 'teal',
  wallpaper: 'emerald',
  transparency: true,
  showDesktopLabels: true,
  showDesktopIcons: true,
  confirmBeforeDelete: true,
  dim: 0,
}

const DEFAULT_WINDOW_LAYOUT: WindowLayoutState = {
  windows: [],
  activeWindowId: null,
  recentAppIds: ['terminal', 'file-explorer', 'notepad'],
}

const DATA_URL_BASE64_RE = /^data:([^;,]*);base64,([A-Za-z0-9+/=]+)$/

export async function collectEnvironmentConfig(): Promise<NexOSEnvironmentConfig> {
  const [storedTheme, notepadSettings, desktopLayout, taskbarSettings, storedWindows, searchHistory] =
    await Promise.all([
      getStoredValue<Partial<ThemeSettings>>(THEME_SETTINGS_KEY),
      loadNotepadSettings(),
      loadDesktopLayout(),
      loadTaskbarSettings(),
      getStoredValue<Partial<WindowLayoutState>>(WINDOW_LAYOUT_KEY),
      loadSearchHistory(),
    ])

  const themeSettings: ThemeSettings = {
    ...DEFAULT_THEME_SETTINGS,
    ...storedTheme,
  }

  const windowLayout: WindowLayoutState = {
    windows: Array.isArray(storedWindows?.windows) ? storedWindows.windows : DEFAULT_WINDOW_LAYOUT.windows,
    activeWindowId:
      typeof storedWindows?.activeWindowId === 'string' ? storedWindows.activeWindowId : null,
    recentAppIds: Array.isArray(storedWindows?.recentAppIds)
      ? storedWindows.recentAppIds
      : DEFAULT_WINDOW_LAYOUT.recentAppIds,
  }

  return {
    themeSettings,
    notepadSettings,
    desktopLayout,
    taskbarSettings,
    windowLayout,
    searchHistory,
  }
}

export interface CollectedVfsDirectory {
  vfsPath: string
  archivePath: string
  updatedAt: number
  originalPath?: string
}

export interface CollectedVfsFile {
  vfsPath: string
  archivePath: string
  bytes: Uint8Array
  mime: string
  updatedAt: number
  encoding: 'utf8' | 'base64-data-url'
  originalPath?: string
}

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder('utf-8', { fatal: false })

export function encodeVfsNodeToBytes(node: VfsNode): {
  bytes: Uint8Array
  encoding: 'utf8' | 'base64-data-url'
  mime: string
} {
  const rawContent = node.content ?? ''
  const match = DATA_URL_BASE64_RE.exec(rawContent)
  if (match) {
    const mime = node.mime || match[1] || 'application/octet-stream'
    return {
      bytes: fromBase64(match[2]),
      encoding: 'base64-data-url',
      mime,
    }
  }
  return {
    bytes: textEncoder.encode(rawContent),
    encoding: 'utf8',
    mime: node.mime || 'text/plain',
  }
}

export function decodeBytesToVfsContent(
  bytes: Uint8Array,
  entry: Pick<ManifestFileEntry, 'encoding' | 'mime'>,
): string {
  if (entry.encoding === 'base64-data-url') {
    const mime = entry.mime || 'application/octet-stream'
    return `data:${mime};base64,${toBase64(bytes)}`
  }
  return textDecoder.decode(bytes)
}

export function vfsPathToArchivePath(vfsPath: string, isDirectory: boolean): string {
  const stripped = vfsPath.replace(/^\/+/, '')
  const base = `${VFS_ENTRY_PREFIX}${stripped}`
  if (isDirectory) {
    return base.endsWith('/') ? base : `${base}/`
  }
  return base
}

export function collectVfsEntries(vfs: VfsTree): {
  directories: CollectedVfsDirectory[]
  files: CollectedVfsFile[]
} {
  const directories: CollectedVfsDirectory[] = []
  const files: CollectedVfsFile[] = []

  const sortedPaths = Object.keys(vfs).sort((a, b) => a.localeCompare(b))
  for (const vfsPath of sortedPaths) {
    if (vfsPath === '/') continue
    const node = vfs[vfsPath]
    if (!node) continue

    if (node.type === 'dir') {
      directories.push({
        vfsPath,
        archivePath: vfsPathToArchivePath(vfsPath, true),
        updatedAt: node.updatedAt,
        ...(node.originalPath ? { originalPath: node.originalPath } : {}),
      })
    } else if (node.type === 'file') {
      const encoded = encodeVfsNodeToBytes(node)
      files.push({
        vfsPath,
        archivePath: vfsPathToArchivePath(vfsPath, false),
        bytes: encoded.bytes,
        mime: encoded.mime,
        updatedAt: node.updatedAt,
        encoding: encoded.encoding,
        ...(node.originalPath ? { originalPath: node.originalPath } : {}),
      })
    }
  }

  return { directories, files }
}

export function toManifestDirectoryEntry(dir: CollectedVfsDirectory): ManifestDirectoryEntry {
  return {
    vfsPath: dir.vfsPath,
    archivePath: dir.archivePath,
    updatedAt: dir.updatedAt,
    ...(dir.originalPath ? { originalPath: dir.originalPath } : {}),
  }
}

export function toManifestFileEntry(
  file: CollectedVfsFile,
  sha256: string,
): ManifestFileEntry {
  return {
    vfsPath: file.vfsPath,
    archivePath: file.archivePath,
    size: file.bytes.byteLength,
    sha256,
    mime: file.mime,
    updatedAt: file.updatedAt,
    encoding: file.encoding,
    ...(file.originalPath ? { originalPath: file.originalPath } : {}),
  }
}

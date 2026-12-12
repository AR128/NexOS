import type {
  DesktopLayoutSettings,
  TaskbarSettings,
  ThemeSettings,
  WindowLayoutState,
} from '../types/os'
import type { NotepadSettings } from '../apps/notepad/notepadSettings'
import type { SearchStoreState } from '../apps/search/types'
import type { VfsTree } from '../vfs/fileSystem'

export const BACKUP_FORMAT_VERSION = '1.0'
export const MANIFEST_ENTRY_NAME = 'manifest.json'
export const CONFIG_ENTRY_NAME = 'config/environment.json'
export const ENCRYPTED_PAYLOAD_ENTRY_NAME = 'payload.enc'
export const VFS_ENTRY_PREFIX = 'vfs/'

export interface BackupProgress {
  stage:
    | 'preparing'
    | 'snapshotting'
    | 'collecting'
    | 'hashing'
    | 'packaging'
    | 'encrypting'
    | 'downloading'
    | 'validating'
    | 'awaiting-pin'
    | 'decrypting'
    | 'verifying'
    | 'staging'
    | 'restoring'
    | 'complete'
  percent: number
  message: string
}

export type ProgressCallback = (progress: BackupProgress) => void

export interface EncryptionMetadata {
  algorithm: 'AES-256-GCM'
  kdf: 'PBKDF2-SHA256'
  iterations: number
  salt: string
  pinHash?: string
  chunkSize: number
  payloadFile: string
}

export interface ManifestFileEntry {
  vfsPath: string
  archivePath: string
  size: number
  sha256: string
  mime: string
  updatedAt: number
  encoding: 'utf8' | 'base64-data-url'
  originalPath?: string
}

export interface ManifestDirectoryEntry {
  vfsPath: string
  archivePath: string
  updatedAt: number
  originalPath?: string
}

export interface NexOSEnvironmentConfig {
  themeSettings: ThemeSettings
  notepadSettings: NotepadSettings
  desktopLayout: DesktopLayoutSettings
  taskbarSettings: TaskbarSettings
  windowLayout: WindowLayoutState
  searchHistory?: SearchStoreState
}

export interface NexOSManifest {
  formatVersion: string
  nexosVersion: string
  createdAt: string
  encrypted: boolean
  encryption?: EncryptionMetadata
  metadata: {
    fileCount: number
    directoryCount: number
    totalBytes: number
    configIncluded: boolean
  }
  configEntry?: {
    archivePath: string
    size: number
    sha256: string
  }
  directories: ManifestDirectoryEntry[]
  files: ManifestFileEntry[]
}

export interface EnvironmentSnapshot {
  capturedAt: string
  vfs: VfsTree
  config: NexOSEnvironmentConfig
}

export interface ExportOptions {
  pin?: string
  onProgress?: ProgressCallback
}

export interface ExportResult {
  fileName: string
  blob: Blob
  manifest: NexOSManifest
  byteSize: number
}

export interface InspectedBackup {
  manifest: NexOSManifest
  encrypted: boolean
  fileCount: number
  directoryCount: number
  totalBytes: number
  createdAt: string
}

export interface ImportOptions {
  file: Blob
  pin?: string
  onProgress?: ProgressCallback
}

export interface ImportResult {
  manifest: NexOSManifest
  restoredFiles: number
  restoredDirectories: number
}

import type {
  EncryptionMetadata,
  ManifestDirectoryEntry,
  ManifestFileEntry,
  NexOSManifest,
} from './types'
import { BACKUP_FORMAT_VERSION, CONFIG_ENTRY_NAME } from './types'

export const NEXOS_VERSION = '1.0'

export function generateManifest(params: {
  createdAt: string
  directories: ManifestDirectoryEntry[]
  files: ManifestFileEntry[]
  configSize: number
  configSha256: string
}): NexOSManifest {
  const totalBytes = params.files.reduce((sum, f) => sum + f.size, 0) + params.configSize
  return {
    formatVersion: BACKUP_FORMAT_VERSION,
    nexosVersion: NEXOS_VERSION,
    createdAt: params.createdAt,
    encrypted: false,
    metadata: {
      fileCount: params.files.length,
      directoryCount: params.directories.length,
      totalBytes,
      configIncluded: true,
    },
    configEntry: {
      archivePath: CONFIG_ENTRY_NAME,
      size: params.configSize,
      sha256: params.configSha256,
    },
    directories: params.directories,
    files: params.files,
  }
}

export function generateEncryptedOuterManifest(
  innerManifest: NexOSManifest,
  encryption: EncryptionMetadata,
): NexOSManifest {
  return {
    formatVersion: innerManifest.formatVersion,
    nexosVersion: innerManifest.nexosVersion,
    createdAt: innerManifest.createdAt,
    encrypted: true,
    encryption,
    metadata: { ...innerManifest.metadata },
    directories: [],
    files: [],
  }
}

export function serializeManifest(manifest: NexOSManifest): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(manifest, null, 2))
}

export function parseManifestJson(rawText: string): NexOSManifest {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    throw new Error('Backup manifest is not valid JSON.')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Backup manifest must be a JSON object.')
  }
  return parsed as NexOSManifest
}

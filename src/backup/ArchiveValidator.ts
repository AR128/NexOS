import type { ZipEntryInfo } from './ZipCodec'
import { vfsPathToArchivePath } from './EnvironmentCollector'
import type { NexOSManifest } from './types'
import {
  BACKUP_FORMAT_VERSION,
  CONFIG_ENTRY_NAME,
  ENCRYPTED_PAYLOAD_ENTRY_NAME,
  MANIFEST_ENTRY_NAME,
  VFS_ENTRY_PREFIX,
} from './types'

export const MAX_ARCHIVE_ENTRIES = 10_000
export const MAX_SINGLE_FILE_BYTES = 64 * 1024 * 1024 // 64 MiB
export const MAX_TOTAL_UNCOMPRESSED_BYTES = 256 * 1024 * 1024 // 256 MiB
const SHA256_HEX_RE = /^[a-f0-9]{64}$/i

export class ArchiveValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ArchiveValidationError'
  }
}

export function validateNoNestedArchives(entries: ZipEntryInfo[]): void {
  const nestedArchiveExtension = /\.(zip|rar|7z|tar|gz)$/i

  for (const entry of entries) {
    if (!entry.isDirectory && nestedArchiveExtension.test(entry.name)) {
      throw new ArchiveValidationError('Nested archive files are not allowed.')
    }
  }
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
}

export function validateArchiveEntryPath(rawPath: string, isDirectory: boolean): void {
  if (!rawPath || typeof rawPath !== 'string') {
    throw new ArchiveValidationError('Archive contains an empty or invalid entry path.')
  }
  if (rawPath.includes('\0') || hasControlChar(rawPath)) {
    throw new ArchiveValidationError(`Unsafe control character in archive path: "${rawPath}".`)
  }
  if (rawPath.includes('\\')) {
    throw new ArchiveValidationError(`Backslashes are not permitted in archive path: "${rawPath}".`)
  }
  if (rawPath.startsWith('/') || /^[a-zA-Z]:/.test(rawPath)) {
    throw new ArchiveValidationError(`Absolute path is not permitted in archive: "${rawPath}".`)
  }

  const trimmed = isDirectory && rawPath.endsWith('/') ? rawPath.slice(0, -1) : rawPath
  if (!trimmed) {
    throw new ArchiveValidationError(`Invalid empty archive path: "${rawPath}".`)
  }

  const segments = trimmed.split('/')
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') {
      throw new ArchiveValidationError(`Unsafe path traversal or empty segment in archive path: "${rawPath}".`)
    }
  }
}

export function validateVfsPath(vfsPath: string): void {
  if (!vfsPath || typeof vfsPath !== 'string') {
    throw new ArchiveValidationError('VFS path must be a non-empty string.')
  }
  if (!vfsPath.startsWith('/') || vfsPath === '/') {
    throw new ArchiveValidationError(`Invalid VFS path: "${vfsPath}".`)
  }
  if (vfsPath.includes('\\') || vfsPath.includes('\0') || vfsPath.includes('//')) {
    throw new ArchiveValidationError(`Unsafe characters in VFS path: "${vfsPath}".`)
  }
  const segments = vfsPath.slice(1).split('/')
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') {
      throw new ArchiveValidationError(`Path traversal segment in VFS path: "${vfsPath}".`)
    }
  }
}

export function validateZipEntries(
  entries: ZipEntryInfo[],
  mode: 'outer-encrypted' | 'payload',
): void {
  if (entries.length === 0) {
    throw new ArchiveValidationError('Backup archive is empty.')
  }
  if (entries.length > MAX_ARCHIVE_ENTRIES) {
    throw new ArchiveValidationError(
      `Backup archive has too many entries (${entries.length} > ${MAX_ARCHIVE_ENTRIES}).`,
    )
  }

  const seen = new Set<string>()
  let totalUncompressed = 0

  for (const entry of entries) {
    if (entry.isSymlink) {
      throw new ArchiveValidationError(`Symbolic links are not allowed in backup archives: "${entry.name}".`)
    }
    validateArchiveEntryPath(entry.name, entry.isDirectory)

    if (seen.has(entry.name)) {
      throw new ArchiveValidationError(`Duplicate archive entry detected: "${entry.name}".`)
    }
    seen.add(entry.name)

    if (entry.uncompressedSize > MAX_SINGLE_FILE_BYTES && mode !== 'outer-encrypted') {
      throw new ArchiveValidationError(
        `File "${entry.name}" exceeds maximum allowed size (${MAX_SINGLE_FILE_BYTES} bytes).`,
      )
    }

    totalUncompressed += entry.uncompressedSize
    if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED_BYTES && mode !== 'outer-encrypted') {
      throw new ArchiveValidationError(
        `Archive uncompressed size exceeds maximum limit (${MAX_TOTAL_UNCOMPRESSED_BYTES} bytes).`,
      )
    }

    if (mode === 'outer-encrypted') {
      if (entry.name !== MANIFEST_ENTRY_NAME && entry.name !== ENCRYPTED_PAYLOAD_ENTRY_NAME) {
        throw new ArchiveValidationError(`Unexpected entry in encrypted backup archive: "${entry.name}".`)
      }
    } else {
      const allowed =
        entry.name === MANIFEST_ENTRY_NAME ||
        entry.name === CONFIG_ENTRY_NAME ||
        entry.name === VFS_ENTRY_PREFIX ||
        entry.name.startsWith(VFS_ENTRY_PREFIX)
      if (!allowed) {
        throw new ArchiveValidationError(`Unexpected entry in backup archive: "${entry.name}".`)
      }
    }
  }

  if (!seen.has(MANIFEST_ENTRY_NAME)) {
    throw new ArchiveValidationError('Backup archive is missing manifest.json.')
  }
  if (mode === 'outer-encrypted' && !seen.has(ENCRYPTED_PAYLOAD_ENTRY_NAME)) {
    throw new ArchiveValidationError('Encrypted backup archive is missing payload.enc.')
  }
}

export function validateManifest(
  manifest: NexOSManifest,
  expectedEncrypted: boolean | null = null,
): void {
  if (manifest.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw new ArchiveValidationError(
      `Unsupported backup format version "${String(manifest.formatVersion)}". Expected "${BACKUP_FORMAT_VERSION}".`,
    )
  }
  if (typeof manifest.encrypted !== 'boolean') {
    throw new ArchiveValidationError('Manifest is missing a valid "encrypted" flag.')
  }
  if (expectedEncrypted !== null && manifest.encrypted !== expectedEncrypted) {
    throw new ArchiveValidationError(
      expectedEncrypted
        ? 'Expected an encrypted outer manifest.'
        : 'Inner backup manifest must not be marked as encrypted.',
    )
  }
  if (typeof manifest.createdAt !== 'string' || Number.isNaN(Date.parse(manifest.createdAt))) {
    throw new ArchiveValidationError('Manifest contains an invalid creation timestamp.')
  }
  if (!manifest.metadata || typeof manifest.metadata !== 'object') {
    throw new ArchiveValidationError('Manifest is missing metadata.')
  }

  if (manifest.encrypted) {
    const enc = manifest.encryption
    if (!enc || typeof enc !== 'object') {
      throw new ArchiveValidationError('Encrypted backup manifest is missing encryption metadata.')
    }
    if (enc.algorithm !== 'AES-256-GCM' || enc.kdf !== 'PBKDF2-SHA256') {
      throw new ArchiveValidationError(`Unsupported encryption configuration in manifest.`)
    }
    if (enc.payloadFile !== ENCRYPTED_PAYLOAD_ENTRY_NAME) {
      throw new ArchiveValidationError(`Invalid encrypted payload filename in manifest.`)
    }
    if (typeof enc.salt !== 'string' || !enc.salt) {
      throw new ArchiveValidationError('Encrypted backup manifest is missing key derivation salt.')
    }
    if (enc.pinHash !== undefined && (typeof enc.pinHash !== 'string' || !enc.pinHash.startsWith('$2'))) {
      throw new ArchiveValidationError('Encrypted backup manifest contains an invalid bcrypt PIN hash.')
    }
    return
  }

  if (!Array.isArray(manifest.directories) || !Array.isArray(manifest.files)) {
    throw new ArchiveValidationError('Manifest must contain directories and files arrays.')
  }
  if (manifest.files.length > MAX_ARCHIVE_ENTRIES || manifest.directories.length > MAX_ARCHIVE_ENTRIES) {
    throw new ArchiveValidationError('Manifest entry count exceeds maximum limit.')
  }

  if (!manifest.configEntry || manifest.configEntry.archivePath !== CONFIG_ENTRY_NAME) {
    throw new ArchiveValidationError('Manifest is missing a valid configuration entry.')
  }
  if (!SHA256_HEX_RE.test(manifest.configEntry.sha256)) {
    throw new ArchiveValidationError('Manifest contains an invalid SHA-256 checksum for configuration.')
  }

  const seenVfsPaths = new Set<string>()
  for (const dir of manifest.directories) {
    validateVfsPath(dir.vfsPath)
    validateArchiveEntryPath(dir.archivePath, true)
    if (dir.archivePath !== vfsPathToArchivePath(dir.vfsPath, true)) {
      throw new ArchiveValidationError(`Mismatched directory archive path for "${dir.vfsPath}".`)
    }
    if (seenVfsPaths.has(dir.vfsPath)) {
      throw new ArchiveValidationError(`Duplicate VFS directory in manifest: "${dir.vfsPath}".`)
    }
    seenVfsPaths.add(dir.vfsPath)
  }

  for (const file of manifest.files) {
    validateVfsPath(file.vfsPath)
    validateArchiveEntryPath(file.archivePath, false)
    if (file.archivePath !== vfsPathToArchivePath(file.vfsPath, false)) {
      throw new ArchiveValidationError(`Mismatched file archive path for "${file.vfsPath}".`)
    }
    if (seenVfsPaths.has(file.vfsPath)) {
      throw new ArchiveValidationError(`Duplicate VFS path in manifest: "${file.vfsPath}".`)
    }
    seenVfsPaths.add(file.vfsPath)

    if (!Number.isFinite(file.size) || file.size < 0 || file.size > MAX_SINGLE_FILE_BYTES) {
      throw new ArchiveValidationError(`Invalid file size for "${file.vfsPath}".`)
    }
    if (!SHA256_HEX_RE.test(file.sha256)) {
      throw new ArchiveValidationError(`Invalid SHA-256 checksum in manifest for "${file.vfsPath}".`)
    }
    if (file.encoding !== 'utf8' && file.encoding !== 'base64-data-url') {
      throw new ArchiveValidationError(`Unsupported encoding "${String(file.encoding)}" for "${file.vfsPath}".`)
    }
  }
}

export function validatePayloadCompleteness(
  manifest: NexOSManifest,
  entries: ZipEntryInfo[],
): void {
  const entryMap = new Map(entries.map((e) => [e.name, e]))

  if (!manifest.configEntry || !entryMap.has(manifest.configEntry.archivePath)) {
    throw new ArchiveValidationError('Backup archive is missing environment configuration file.')
  }

  for (const file of manifest.files) {
    const entry = entryMap.get(file.archivePath)
    if (!entry) {
      throw new ArchiveValidationError(`Backup archive is missing file "${file.vfsPath}".`)
    }
    if (entry.isDirectory) {
      throw new ArchiveValidationError(`Expected file but found directory for "${file.vfsPath}".`)
    }
    if (entry.uncompressedSize !== file.size) {
      throw new ArchiveValidationError(`File size mismatch for "${file.vfsPath}".`)
    }
  }
}

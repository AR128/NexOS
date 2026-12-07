import type { VfsTree } from '../vfs/fileSystem'
import {
  MAX_SINGLE_FILE_BYTES,
  validateManifest,
  validateNoNestedArchives,
  validatePayloadCompleteness,
  validateZipEntries,
} from './ArchiveValidator'
import { constantTimeEqualHex, sha256Blob } from './ChecksumService'
import { decryptBlob } from './EncryptionService'
import { decodeBytesToVfsContent } from './EnvironmentCollector'
import { parseManifestJson } from './ManifestGenerator'
import {
  commitStagedEnvironment,
  validateStagedEnvironment,
  type StagedEnvironment,
} from './RestoreManager'
import { ZipReader } from './ZipCodec'
import type {
  ImportOptions,
  ImportResult,
  InspectedBackup,
  NexOSEnvironmentConfig,
  NexOSManifest,
} from './types'
import {
  CONFIG_ENTRY_NAME,
  ENCRYPTED_PAYLOAD_ENTRY_NAME,
  MANIFEST_ENTRY_NAME,
} from './types'

export class PinRequiredError extends Error {
  constructor(message = 'This backup archive is PIN-protected. Please enter the PIN to continue.') {
    super(message)
    this.name = 'PinRequiredError'
  }
}

export async function inspectBackupArchive(file: Blob): Promise<InspectedBackup> {
  const reader = await ZipReader.open(file)
  validateNoNestedArchives(reader.entries)

  const manifestEntry = reader.getEntry(MANIFEST_ENTRY_NAME)
  if (!manifestEntry) {
    throw new Error('Selected archive is not a valid NexOS backup (missing manifest.json).')
  }

  const manifestText = await reader.readEntryText(manifestEntry)
  const manifest = parseManifestJson(manifestText)
  validateManifest(manifest, null)
  validateZipEntries(reader.entries, manifest.encrypted ? 'outer-encrypted' : 'payload')

  return {
    manifest,
    encrypted: manifest.encrypted,
    fileCount: manifest.metadata.fileCount,
    directoryCount: manifest.metadata.directoryCount,
    totalBytes: manifest.metadata.totalBytes,
    createdAt: manifest.createdAt,
  }
}

export async function importEnvironment(options: ImportOptions): Promise<ImportResult> {
  const { file, pin, onProgress } = options

  onProgress?.({
    stage: 'validating',
    percent: 10,
    message: 'Reading and validating backup archive...',
  })

  const outerReader = await ZipReader.open(file)
  validateNoNestedArchives(outerReader.entries)

  const outerManifestEntry = outerReader.getEntry(MANIFEST_ENTRY_NAME)
  if (!outerManifestEntry) {
    throw new Error('Backup archive is missing manifest.json.')
  }

  const outerManifest = parseManifestJson(await outerReader.readEntryText(outerManifestEntry))
  validateManifest(outerManifest, null)
  validateZipEntries(outerReader.entries, outerManifest.encrypted ? 'outer-encrypted' : 'payload')

  let payloadReader = outerReader
  let innerManifest: NexOSManifest = outerManifest

  if (outerManifest.encrypted) {
    if (!pin) {
      throw new PinRequiredError()
    }
    if (!outerManifest.encryption) {
      throw new Error('Encrypted backup manifest is missing encryption parameters.')
    }

    const payloadEntry = outerReader.getEntry(ENCRYPTED_PAYLOAD_ENTRY_NAME)
    if (!payloadEntry) {
      throw new Error('Encrypted backup archive is missing payload.enc.')
    }

    onProgress?.({
      stage: 'decrypting',
      percent: 25,
      message: 'Decrypting backup archive...',
    })

    const encryptedPayloadBlob = await outerReader.readEntryBlob(payloadEntry, 512 * 1024 * 1024)
    const decryptedZipBlob = await decryptBlob(
      encryptedPayloadBlob,
      pin,
      outerManifest.encryption,
      (done, total) => {
        const ratio = total > 0 ? done / total : 1
        onProgress?.({
          stage: 'decrypting',
          percent: 25 + Math.round(ratio * 15),
          message: 'Decrypting backup archive...',
        })
      },
    )

    payloadReader = await ZipReader.open(decryptedZipBlob)
    validateNoNestedArchives(payloadReader.entries)

    const innerManifestEntry = payloadReader.getEntry(MANIFEST_ENTRY_NAME)
    if (!innerManifestEntry) {
      throw new Error('Decrypted backup payload is missing manifest.json.')
    }
    innerManifest = parseManifestJson(await payloadReader.readEntryText(innerManifestEntry))
    validateManifest(innerManifest, false)
    validateZipEntries(payloadReader.entries, 'payload')
  }

  onProgress?.({
    stage: 'validating',
    percent: 45,
    message: 'Validating archive structure and paths...',
  })

  validatePayloadCompleteness(innerManifest, payloadReader.entries)

  onProgress?.({
    stage: 'verifying',
    percent: 55,
    message: 'Verifying configuration checksum...',
  })

  const configEntry = payloadReader.getEntry(CONFIG_ENTRY_NAME)
  if (!configEntry || !innerManifest.configEntry) {
    throw new Error('Backup archive is missing environment configuration.')
  }

  const configBlob = await payloadReader.readEntryBlob(configEntry)
  const actualConfigSha = await sha256Blob(configBlob)
  if (!constantTimeEqualHex(actualConfigSha, innerManifest.configEntry.sha256)) {
    throw new Error('Configuration checksum verification failed. The backup may be corrupted or tampered with.')
  }

  let parsedConfig: NexOSEnvironmentConfig
  try {
    parsedConfig = JSON.parse(await configBlob.text()) as NexOSEnvironmentConfig
  } catch {
    throw new Error('Environment configuration in backup is not valid JSON.')
  }

  onProgress?.({
    stage: 'staging',
    percent: 65,
    message: 'Staging virtual filesystem and verifying file checksums...',
  })

  const stagedVfs: VfsTree = {
    '/': { type: 'dir', updatedAt: Date.now() },
  }

  for (const dir of innerManifest.directories) {
    stagedVfs[dir.vfsPath] = {
      type: 'dir',
      updatedAt: typeof dir.updatedAt === 'number' ? dir.updatedAt : Date.now(),
      ...(dir.originalPath ? { originalPath: dir.originalPath } : {}),
    }
  }

  const totalFiles = innerManifest.files.length
  for (let i = 0; i < totalFiles; i++) {
    const fileMeta = innerManifest.files[i]
    const entry = payloadReader.getEntry(fileMeta.archivePath)
    if (!entry) {
      throw new Error(`Missing file "${fileMeta.vfsPath}" in backup archive.`)
    }

    const fileBlob = await payloadReader.readEntryBlob(entry, MAX_SINGLE_FILE_BYTES)
    const actualSha = await sha256Blob(fileBlob)
    if (!constantTimeEqualHex(actualSha, fileMeta.sha256)) {
      throw new Error(
        `Checksum verification failed for "${fileMeta.vfsPath}". The backup may be corrupted or tampered with.`,
      )
    }

    const fileBytes = new Uint8Array(await fileBlob.arrayBuffer())
    const content = decodeBytesToVfsContent(fileBytes, fileMeta)

    stagedVfs[fileMeta.vfsPath] = {
      type: 'file',
      content,
      mime: fileMeta.mime || 'text/plain',
      size: content.length,
      updatedAt: typeof fileMeta.updatedAt === 'number' ? fileMeta.updatedAt : Date.now(),
      ...(fileMeta.originalPath ? { originalPath: fileMeta.originalPath } : {}),
    }

    if (totalFiles > 0 && (i % 10 === 0 || i === totalFiles - 1)) {
      const pct = 65 + Math.round(((i + 1) / totalFiles) * 20)
      onProgress?.({
        stage: 'staging',
        percent: pct,
        message: `Verified and staged ${i + 1} of ${totalFiles} files...`,
      })
    }
  }

  const staged: StagedEnvironment = {
    vfs: stagedVfs,
    config: parsedConfig,
  }
  validateStagedEnvironment(staged)

  onProgress?.({
    stage: 'restoring',
    percent: 92,
    message: 'Applying restored environment to NexOS...',
  })

  await commitStagedEnvironment(staged)

  onProgress?.({
    stage: 'complete',
    percent: 100,
    message: 'Environment restored successfully.',
  })

  return {
    manifest: innerManifest,
    restoredFiles: innerManifest.files.length,
    restoredDirectories: innerManifest.directories.length,
  }
}

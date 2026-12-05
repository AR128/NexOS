import { sha256Bytes } from './ChecksumService'
import { encryptBlob, validatePin } from './EncryptionService'
import {
  collectVfsEntries,
  toManifestDirectoryEntry,
  toManifestFileEntry,
} from './EnvironmentCollector'
import {
  generateEncryptedOuterManifest,
  generateManifest,
  serializeManifest,
} from './ManifestGenerator'
import { captureEnvironmentSnapshot } from './SnapshotManager'
import { ZipExporter } from './ZipCodec'
import type {
  ExportOptions,
  ExportResult,
  ManifestFileEntry,
} from './types'
import {
  CONFIG_ENTRY_NAME,
  ENCRYPTED_PAYLOAD_ENTRY_NAME,
  MANIFEST_ENTRY_NAME,
} from './types'

function formatBackupFileName(isoTimestamp: string): string {
  const safe = isoTimestamp.replace(/[:.]/g, '-').slice(0, 19)
  return `nexos-backup-${safe}.zip`
}

export async function exportEnvironment(options: ExportOptions = {}): Promise<ExportResult> {
  const { pin, onProgress } = options
  const useEncryption = typeof pin === 'string' && pin.length > 0

  onProgress?.({
    stage: 'preparing',
    percent: 5,
    message: 'Preparing environment export...',
  })

  if (useEncryption) {
    validatePin(pin)
  }

  onProgress?.({
    stage: 'snapshotting',
    percent: 15,
    message: 'Coordinating filesystem writes and capturing snapshot...',
  })

  const snapshot = await captureEnvironmentSnapshot()

  onProgress?.({
    stage: 'collecting',
    percent: 30,
    message: 'Collecting NexOS configuration and virtual filesystem...',
  })

  const { directories, files } = collectVfsEntries(snapshot.vfs)
  const configBytes = new TextEncoder().encode(JSON.stringify(snapshot.config, null, 2))

  onProgress?.({
    stage: 'hashing',
    percent: 45,
    message: `Computing SHA-256 checksums for ${files.length} file${files.length === 1 ? '' : 's'}...`,
  })

  const configSha256 = await sha256Bytes(configBytes)
  const manifestFiles: ManifestFileEntry[] = []

  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    const digest = await sha256Bytes(file.bytes)
    manifestFiles.push(toManifestFileEntry(file, digest))
    if (files.length > 0 && (i % 10 === 0 || i === files.length - 1)) {
      const pct = 45 + Math.round(((i + 1) / files.length) * 15)
      onProgress?.({
        stage: 'hashing',
        percent: pct,
        message: `Hashed ${i + 1} of ${files.length} files...`,
      })
    }
  }

  const manifestDirs = directories.map(toManifestDirectoryEntry)
  const innerManifest = generateManifest({
    createdAt: snapshot.capturedAt,
    directories: manifestDirs,
    files: manifestFiles,
    configSize: configBytes.byteLength,
    configSha256,
  })

  onProgress?.({
    stage: 'packaging',
    percent: 65,
    message: 'Packaging files and configuration into ZIP archive...',
  })

  const payloadZip = new ZipExporter()
  await payloadZip.addFile(MANIFEST_ENTRY_NAME, serializeManifest(innerManifest), {
    compress: true,
    updatedAt: Date.now(),
  })
  await payloadZip.addFile(CONFIG_ENTRY_NAME, configBytes, {
    compress: true,
    updatedAt: Date.now(),
  })

  for (const dir of directories) {
    payloadZip.addDirectory(dir.archivePath, dir.updatedAt)
  }

  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    await payloadZip.addFile(file.archivePath, file.bytes, {
      compress: true,
      updatedAt: file.updatedAt,
    })
    if (files.length > 0 && (i % 10 === 0 || i === files.length - 1)) {
      const pct = 65 + Math.round(((i + 1) / files.length) * 15)
      onProgress?.({
        stage: 'packaging',
        percent: pct,
        message: `Packaged ${i + 1} of ${files.length} files...`,
      })
    }
  }

  let finalBlob = payloadZip.finalize()
  let finalManifest = innerManifest

  if (useEncryption) {
    onProgress?.({
      stage: 'encrypting',
      percent: 82,
      message: 'Encrypting backup archive with AES-256-GCM...',
    })

    const { encryptedBlob, metadata } = await encryptBlob(finalBlob, pin, (done, total) => {
      const ratio = total > 0 ? done / total : 1
      onProgress?.({
        stage: 'encrypting',
        percent: 82 + Math.round(ratio * 10),
        message: 'Encrypting backup archive...',
      })
    })

    const outerManifest = generateEncryptedOuterManifest(innerManifest, metadata)
    const outerZip = new ZipExporter()
    await outerZip.addFile(MANIFEST_ENTRY_NAME, serializeManifest(outerManifest), {
      compress: true,
    })
    await outerZip.addFile(ENCRYPTED_PAYLOAD_ENTRY_NAME, encryptedBlob, {
      compress: false, // Ciphertext is incompressible
    })

    finalBlob = outerZip.finalize()
    finalManifest = outerManifest
  }

  const fileName = formatBackupFileName(snapshot.capturedAt)

  onProgress?.({
    stage: 'complete',
    percent: 100,
    message: 'Environment backup ready.',
  })

  return {
    fileName,
    blob: finalBlob,
    manifest: finalManifest,
    byteSize: finalBlob.size,
  }
}

export function triggerBackupDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = fileName
    anchor.style.display = 'none'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
}

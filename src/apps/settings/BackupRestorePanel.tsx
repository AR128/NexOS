import { useRef, useState, type ChangeEvent } from 'react'
import { exportEnvironment, triggerBackupDownload } from '../../backup/BackupManager'
import { importEnvironment, inspectBackupArchive } from '../../backup/ImportManager'
import type { BackupProgress, InspectedBackup } from '../../backup/types'
import { DialogBox } from '../../components/common/DialogBox'

interface BackupRestorePanelProps {
  onEnvironmentRestored: () => Promise<void> | void
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function BackupRestorePanel({ onEnvironmentRestored }: BackupRestorePanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Export state
  const [usePinProtection, setUsePinProtection] = useState(false)
  const [exportPin, setExportPin] = useState('')
  const [exportPinConfirm, setExportPinConfirm] = useState('')
  const [exportBusy, setExportBusy] = useState(false)
  const [exportProgress, setExportProgress] = useState<BackupProgress | null>(null)
  const [exportSuccess, setExportSuccess] = useState<string | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)

  // Import state
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [inspected, setInspected] = useState<InspectedBackup | null>(null)
  const [importPin, setImportPin] = useState('')
  const [confirmRestoreOpen, setConfirmRestoreOpen] = useState(false)
  const [importBusy, setImportBusy] = useState(false)
  const [importProgress, setImportProgress] = useState<BackupProgress | null>(null)
  const [importSuccess, setImportSuccess] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)

  const handleExport = async () => {
    setExportError(null)
    setExportSuccess(null)

    if (usePinProtection) {
      if (exportPin.length < 4) {
        setExportError('PIN must be at least 4 characters long.')
        return
      }
      if (exportPin !== exportPinConfirm) {
        setExportError('PIN confirmation does not match.')
        return
      }
    }

    const pinToUse = usePinProtection ? exportPin : undefined
    setExportPin('')
    setExportPinConfirm('')
    setExportBusy(true)
    setExportProgress({ stage: 'preparing', percent: 0, message: 'Starting export...' })

    try {
      const result = await exportEnvironment({
        pin: pinToUse,
        onProgress: (progress) => setExportProgress(progress),
      })
      triggerBackupDownload(result.blob, result.fileName)
      setExportSuccess(
        `Exported "${result.fileName}" (${formatBytes(result.byteSize)}, ${result.manifest.metadata.fileCount} files, ${result.manifest.metadata.directoryCount} folders).`,
      )
    } catch (error: unknown) {
      setExportError(error instanceof Error ? error.message : 'Failed to export NexOS environment.')
    } finally {
      setExportBusy(false)
    }
  }

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    setImportError(null)
    setImportSuccess(null)
    setImportProgress(null)
    setImportPin('')
    setInspected(null)
    setSelectedFile(null)

    if (!file) return

    try {
      const info = await inspectBackupArchive(file)
      setSelectedFile(file)
      setInspected(info)
    } catch (error: unknown) {
      setSelectedFile(null)
      setInspected(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      setImportError(error instanceof Error ? error.message : 'Unable to read backup archive.')
    }
  }

  const requestRestore = () => {
    setImportError(null)
    setImportSuccess(null)
    if (!selectedFile || !inspected) {
      setImportError('Please select a valid NexOS backup ZIP file first.')
      return
    }
    if (inspected.encrypted && !importPin) {
      setImportError('Please enter the backup PIN to decrypt this archive.')
      return
    }
    setConfirmRestoreOpen(true)
  }

  const handleConfirmedRestore = async () => {
    setConfirmRestoreOpen(false)
    if (!selectedFile || !inspected) return

    const pinToUse = inspected.encrypted ? importPin : undefined
    setImportPin('')
    setImportBusy(true)
    setImportProgress({ stage: 'validating', percent: 5, message: 'Starting restore...' })

    try {
      const result = await importEnvironment({
        file: selectedFile,
        pin: pinToUse,
        onProgress: (progress) => setImportProgress(progress),
      })
      setImportSuccess(
        `Restored ${result.restoredFiles} files and ${result.restoredDirectories} folders. Relaunching NexOS...`,
      )
      setSelectedFile(null)
      setInspected(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      await onEnvironmentRestored()
    } catch (error: unknown) {
      setSelectedFile(null)
      setInspected(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      setImportError(error instanceof Error ? error.message : 'Failed to restore backup archive.')
    } finally {
      setImportBusy(false)
    }
  }

  return (
    <div className="space-y-5 pt-3">
      <p className="text-[11px] leading-relaxed text-[var(--nx-text-secondary)]">
        Export your NexOS filesystem, theme, desktop layout, taskbar, and window state to a ZIP archive, or restore a previous backup.
      </p>

      {/* Export Section */}
      <div className="space-y-3 rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] p-3.5">
        <div>
          <div className="text-xs font-semibold">Export Environment</div>
          <p className="mt-0.5 text-[11px] text-[var(--nx-text-tertiary)]">
            Captures a consistent snapshot with SHA-256 checksums and optional AES-256-GCM encryption.
          </p>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] px-3 py-2">
          <span>
            <span className="block text-xs font-medium">Protect backup with PIN</span>
            <span className="block text-[10px] text-[var(--nx-text-tertiary)]">
              Encrypts the archive using AES-256-GCM with PBKDF2 key derivation.
            </span>
          </span>
          <input
            type="checkbox"
            checked={usePinProtection}
            disabled={exportBusy}
            onChange={(e) => {
              setUsePinProtection(e.target.checked)
              setExportError(null)
            }}
            className="h-4 w-4 accent-[var(--nx-accent)]"
          />
        </label>

        {usePinProtection && (
          <div className="grid grid-cols-2 gap-2">
            <input
              type="password"
              value={exportPin}
              disabled={exportBusy}
              onChange={(e) => setExportPin(e.target.value)}
              placeholder="Enter PIN (min 4 chars)"
              aria-label="Backup PIN"
              autoComplete="new-password"
              className="rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] px-2.5 py-1.5 text-xs text-[var(--nx-text-primary)] outline-none focus:border-[var(--nx-accent)]"
            />
            <input
              type="password"
              value={exportPinConfirm}
              disabled={exportBusy}
              onChange={(e) => setExportPinConfirm(e.target.value)}
              placeholder="Confirm PIN"
              aria-label="Confirm backup PIN"
              autoComplete="new-password"
              className="rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] px-2.5 py-1.5 text-xs text-[var(--nx-text-primary)] outline-none focus:border-[var(--nx-accent)]"
            />
          </div>
        )}

        {exportProgress && exportBusy && (
          <div className="space-y-1">
            <div className="flex justify-between text-[10px] text-[var(--nx-text-secondary)]">
              <span>{exportProgress.message}</span>
              <span>{exportProgress.percent}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--nx-surface-border)]">
              <div
                className="h-full bg-[var(--nx-accent)] transition-all duration-150"
                style={{ width: `${exportProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        {exportError && (
          <div role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
            {exportError}
          </div>
        )}

        {exportSuccess && (
          <div role="status" className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
            {exportSuccess}
          </div>
        )}

        <button
          type="button"
          disabled={exportBusy || importBusy}
          onClick={() => void handleExport()}
          className="rounded-lg bg-[var(--nx-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--nx-text-on-accent)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {exportBusy ? 'Exporting...' : 'Export Environment'}
        </button>
      </div>

      {/* Import Section */}
      <div className="space-y-3 rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] p-3.5">
        <div>
          <div className="text-xs font-semibold">Import Environment</div>
          <p className="mt-0.5 text-[11px] text-[var(--nx-text-tertiary)]">
            Validates archive paths, verifies SHA-256 checksums, and stages data safely before replacing your current environment.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,application/zip"
            disabled={importBusy || exportBusy}
            onChange={(e) => void handleFileChange(e)}
            aria-label="Select NexOS backup ZIP file"
            className="block w-full text-[11px] text-[var(--nx-text-secondary)] file:mr-3 file:rounded-lg file:border file:border-[var(--nx-surface-border)] file:bg-[var(--nx-inset-bg)] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[var(--nx-text-primary)] hover:file:bg-[var(--nx-surface-glass-strong)]"
          />
        </div>

        {inspected && (
          <div className="space-y-2 rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] p-2.5 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[var(--nx-text-primary)]">
                Backup from {new Date(inspected.createdAt).toLocaleString()}
              </span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                  inspected.encrypted
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {inspected.encrypted ? 'PIN Protected' : 'Unencrypted'}
              </span>
            </div>
            <div className="text-[10px] text-[var(--nx-text-tertiary)]">
              {inspected.fileCount} files &middot; {inspected.directoryCount} folders &middot;{' '}
              {formatBytes(inspected.totalBytes)}
            </div>

            {inspected.encrypted && (
              <input
                type="password"
                value={importPin}
                disabled={importBusy}
                onChange={(e) => setImportPin(e.target.value)}
                placeholder="Enter backup PIN to decrypt"
                aria-label="Import backup PIN"
                autoComplete="current-password"
                className="mt-1 w-full rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-2.5 py-1.5 text-xs text-[var(--nx-text-primary)] outline-none focus:border-[var(--nx-accent)]"
              />
            )}
          </div>
        )}

        {importProgress && importBusy && (
          <div className="space-y-1">
            <div className="flex justify-between text-[10px] text-[var(--nx-text-secondary)]">
              <span>{importProgress.message}</span>
              <span>{importProgress.percent}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--nx-surface-border)]">
              <div
                className="h-full bg-[var(--nx-accent)] transition-all duration-150"
                style={{ width: `${importProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        {importError && (
          <div role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
            {importError}
          </div>
        )}

        {importSuccess && (
          <div role="status" className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
            {importSuccess}
          </div>
        )}

        <button
          type="button"
          disabled={!inspected || importBusy || exportBusy}
          onClick={requestRestore}
          className="rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass-strong)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--nx-accent)] hover:text-[var(--nx-text-on-accent)] disabled:opacity-40"
        >
          {importBusy ? 'Restoring...' : 'Restore Environment'}
        </button>
      </div>

      <DialogBox
        open={confirmRestoreOpen}
        kind="confirm"
        title="Replace current NexOS environment?"
        message="Restoring this backup will replace your current virtual filesystem, theme, wallpaper, desktop icons, taskbar settings, and window layouts. If restoration fails, your existing environment will be preserved."
        confirmLabel="Restore"
        onConfirm={() => void handleConfirmedRestore()}
        onCancel={() => setConfirmRestoreOpen(false)}
      />
    </div>
  )
}

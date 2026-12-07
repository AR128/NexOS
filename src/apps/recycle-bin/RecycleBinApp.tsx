import { useEffect, useState, type DragEvent } from 'react'
import { DialogBox } from '../../components/common/DialogBox'
import { OsIcon } from '../../components/icons/OsIcons'
import { notifyStorageFailure, subscribeToStoredValue } from '../../storage/indexedDb'
import { hasVfsDragPayload, readVfsDragPayload } from '../../vfs/dragDrop'
import {
  getBaseName,
  getDirectChildren,
  getParentPath,
  loadVfs,
  moveToTrash,
  removePath,
  refreshVfs,
  restoreFromTrash,
  TRASH_DIR,
  VFS_STORAGE_KEY,
} from '../../vfs/fileSystem'

export function RecycleBinApp() {
  const [tree, setTree] = useState(() => loadVfs())
  const [confirmEmptyOpen, setConfirmEmptyOpen] = useState(false)
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [isDropTarget, setIsDropTarget] = useState(false)
  const items = getDirectChildren(tree, TRASH_DIR)

  useEffect(() => {
    let active = true
    const refresh = () => {
      void refreshVfs()
        .then((next) => {
          if (active) setTree(next)
        })
        .catch(notifyStorageFailure)
    }
    const unsubscribe = subscribeToStoredValue(VFS_STORAGE_KEY, refresh)
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const restoreItem = (path: string) => {
    const next = loadVfs()
    const restored = restoreFromTrash(next, path)
    if (restored) {
      setTree(next)
      setRestoreError(null)
    } else {
      setRestoreError('Unable to restore this item. It may have moved already, or its destination may no longer be available.')
    }
  }

  const emptyTrash = () => {
    const next = loadVfs()
    let failedCount = 0
    for (const item of getDirectChildren(next, TRASH_DIR)) {
      if (!removePath(next, item.path, true)) failedCount++
    }
    setTree(next)
    setConfirmEmptyOpen(false)
    setRestoreError(
      failedCount > 0
        ? `Could not permanently remove ${failedCount} item${failedCount === 1 ? '' : 's'}. Refresh the Recycle Bin and try again.`
        : null,
    )
  }

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasVfsDragPayload(event.dataTransfer)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setIsDropTarget(true)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    const payload = readVfsDragPayload(event.dataTransfer)
    setIsDropTarget(false)
    if (!payload) return
    event.preventDefault()
    const next = loadVfs()
    let failedCount = 0
    for (const path of payload.paths) {
      if (!moveToTrash(next, path)) failedCount++
    }
    setTree({ ...next })
    setRestoreError(
      failedCount > 0
        ? `Could not move ${failedCount} item${failedCount === 1 ? '' : 's'} to the Recycle Bin.`
        : null,
    )
  }

  return (
    <>
      <div
        onDragOver={handleDragOver}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setIsDropTarget(false)
          }
        }}
        onDrop={handleDrop}
        className={`flex h-full flex-col p-4 ${isDropTarget ? 'ring-2 ring-inset ring-[var(--nx-accent)]' : ''}`}
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <OsIcon name="trash" className="h-5 w-5 text-[var(--nx-text-tertiary)]" />
            <span className="text-sm font-medium">{items.length} items</span>
          </div>
          <button
            type="button"
            onClick={() => setConfirmEmptyOpen(true)}
            disabled={items.length === 0}
            className="rounded-lg border border-[var(--nx-surface-border)] px-3 py-1.5 text-xs hover:bg-[var(--nx-surface-glass)] disabled:opacity-40"
          >
            Empty Recycle Bin
          </button>
        </div>
        {restoreError && (
          <div role="alert" className="mb-3 flex items-start justify-between gap-3 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-[var(--nx-text-secondary)]">
            <span>{restoreError}</span>
            <button type="button" onClick={() => setRestoreError(null)} aria-label="Dismiss restore error" className="shrink-0 text-rose-300">
              ×
            </button>
          </div>
        )}
        {items.length === 0 ? (
          <div className="flex flex-1 items-center justify-center text-xs text-[var(--nx-text-tertiary)]">
            Recycle Bin is empty
          </div>
        ) : (
          <div className="space-y-1">
            {items.map((item) => (
              <div key={item.path} className="flex items-center rounded-lg border border-[var(--nx-surface-border)] px-3 py-2">
                <OsIcon name={item.node.type === 'dir' ? 'folder' : 'notepad'} className="mr-2 h-4 w-4 text-[var(--nx-accent-strong)]" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs">
                      {item.node.originalPath ? getBaseName(item.node.originalPath) : item.name}
                    </div>
                    <div className="truncate text-[10px] text-[var(--nx-text-tertiary)]">
                      Location: {item.node.originalPath ? getParentPath(item.node.originalPath) : 'Unknown'}
                    </div>
                    <div className="text-[10px] text-[var(--nx-text-tertiary)]">
                      Moved: {new Date(item.node.updatedAt).toLocaleString()}
                    </div>
                  </div>
                <button
                  type="button"
                  onClick={() => restoreItem(item.path)}
                  className="rounded px-2 py-1 text-xs hover:bg-[var(--nx-surface-glass)]"
                >
                  Restore
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      <DialogBox
        open={confirmEmptyOpen}
        kind="confirm"
        title="Empty Recycle Bin"
        message="Permanently remove all items in the Recycle Bin?"
        confirmLabel="Empty"
        onConfirm={emptyTrash}
        onCancel={() => setConfirmEmptyOpen(false)}
      />
    </>
  )
}

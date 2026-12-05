import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { notifyStorageFailure, subscribeToStoredValue } from '../../storage/indexedDb'
import {
  getBaseName,
  getDirectChildren,
  getParentPath,
  HOME_DIR,
  loadVfs,
  refreshVfs,
  VFS_STORAGE_KEY,
} from '../../vfs/fileSystem'

interface VirtualFilePickerProps {
  mode: 'open' | 'save'
  initialDirectory?: string
  initialFileName?: string
  onOpen: (path: string) => void
  onSave: (directory: string, fileName: string) => void
  onCancel: () => void
}

export function VirtualFilePicker({
  mode,
  initialDirectory = HOME_DIR,
  initialFileName = 'untitled.txt',
  onOpen,
  onSave,
  onCancel,
}: VirtualFilePickerProps) {
  const [tree, setTree] = useState(() => loadVfs())
  const [directory, setDirectory] = useState(initialDirectory)
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [fileName, setFileName] = useState(initialFileName)
  const [error, setError] = useState('')

  useEffect(
    () =>
      subscribeToStoredValue(VFS_STORAGE_KEY, () => {
        void refreshVfs().then(setTree).catch(notifyStorageFailure)
      }),
    [],
  )

  const entries = useMemo(() => getDirectChildren(tree, directory), [tree, directory])
  const folders = entries.filter((entry) => entry.node.type === 'dir')
  const files = entries.filter((entry) => entry.node.type === 'file')
  const breadcrumbs = directory === '/'
    ? [{ label: 'Root', path: '/' }]
    : [
        { label: 'Root', path: '/' },
        ...directory.split('/').filter(Boolean).map((label, index, parts) => ({
          label,
          path: `/${parts.slice(0, index + 1).join('/')}`,
        })),
      ]

  const openSelected = () => {
    if (!selectedPath || tree[selectedPath]?.type !== 'file') {
      setError('Select a file to open.')
      return
    }
    onOpen(selectedPath)
  }

  const saveSelected = () => {
    const name = fileName.trim()
    if (!name || name === '.' || name === '..' || name.includes('/')) {
      setError('Enter a valid file name.')
      return
    }
    onSave(directory, name)
  }

  const activateEntry = (path: string, type: 'dir' | 'file') => {
    if (type === 'dir') {
      setDirectory(path)
      setSelectedPath(null)
      setError('')
    } else {
      setSelectedPath(path)
      if (mode === 'open') onOpen(path)
      else setFileName(getBaseName(path))
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[250] flex items-center justify-center bg-black/45 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="notepad-picker-title"
        className="nx-glass-panel flex max-h-[min(34rem,90vh)] w-full max-w-xl flex-col overflow-hidden rounded-2xl"
      >
        <header className="border-b border-[var(--nx-surface-border)] px-4 py-3">
          <h2 id="notepad-picker-title" className="text-sm font-semibold">
            {mode === 'open' ? 'Open from NexOS' : 'Save in NexOS'}
          </h2>
          <div className="mt-2 flex min-w-0 items-center gap-1 overflow-x-auto text-xs text-[var(--nx-text-secondary)]">
            {breadcrumbs.map((crumb, index) => (
              <span key={crumb.path} className="flex shrink-0 items-center gap-1">
                {index > 0 && <span>/</span>}
                <button
                  type="button"
                  onClick={() => {
                    setDirectory(crumb.path)
                    setSelectedPath(null)
                    setError('')
                  }}
                  className="hover:text-[var(--nx-accent-strong)]"
                >
                  {crumb.label}
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={() => {
                if (directory !== '/') setDirectory(getParentPath(directory))
                setSelectedPath(null)
                setError('')
              }}
              disabled={directory === '/'}
              className="ml-auto shrink-0 rounded px-2 py-1 hover:bg-[var(--nx-surface-glass)] disabled:opacity-30"
            >
              Up
            </button>
            <button
              type="button"
              onClick={() => {
                void refreshVfs().then(setTree).catch(notifyStorageFailure)
              }}
              className="shrink-0 rounded px-2 py-1 hover:bg-[var(--nx-surface-glass)]"
            >
              Refresh
            </button>
          </div>
        </header>

        <div className="nx-scroll min-h-0 flex-1 overflow-auto p-2">
          {folders.map((entry) => (
            <button
              key={entry.path}
              type="button"
              onDoubleClick={() => activateEntry(entry.path, 'dir')}
              onClick={() => setSelectedPath(entry.path)}
              className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs ${
                selectedPath === entry.path ? 'bg-[var(--nx-surface-glass-strong)]' : 'hover:bg-[var(--nx-surface-glass)]'
              }`}
            >
              <span className="text-[var(--nx-accent-strong)]">📁</span>
              <span className="truncate">{entry.name}</span>
            </button>
          ))}
          {files.map((entry) => (
            <button
              key={entry.path}
              type="button"
              onDoubleClick={() => activateEntry(entry.path, 'file')}
              onClick={() => {
                setSelectedPath(entry.path)
                if (mode === 'save') setFileName(entry.name)
              }}
              className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs ${
                selectedPath === entry.path ? 'bg-[var(--nx-surface-glass-strong)]' : 'hover:bg-[var(--nx-surface-glass)]'
              }`}
            >
              <span className="text-[var(--nx-text-tertiary)]">▤</span>
              <span className="truncate">{entry.name}</span>
              <span className="ml-auto shrink-0 text-[10px] text-[var(--nx-text-tertiary)]">
                {entry.node.mime ?? 'file'}
              </span>
            </button>
          ))}
          {entries.length === 0 && (
            <p className="p-6 text-center text-xs text-[var(--nx-text-tertiary)]">This folder is empty.</p>
          )}
        </div>

        {mode === 'save' && (
          <label className="flex items-center gap-3 border-t border-[var(--nx-surface-border)] px-4 py-3 text-xs">
            <span className="shrink-0">File name</span>
            <input
              value={fileName}
              onChange={(event) => setFileName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') saveSelected()
              }}
              className="min-w-0 flex-1 rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] px-3 py-2 outline-none focus:border-[var(--nx-accent)]"
            />
          </label>
        )}

        <footer className="flex items-center justify-between border-t border-[var(--nx-surface-border)] px-4 py-3">
          <span role="alert" className="text-xs text-rose-400">{error}</span>
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-[var(--nx-surface-border)] px-3 py-1.5 text-xs hover:bg-[var(--nx-surface-glass)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={mode === 'open' ? openSelected : saveSelected}
              className="rounded-lg bg-[var(--nx-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--nx-text-on-accent)]"
            >
              {mode === 'open' ? 'Open' : 'Save'}
            </button>
          </div>
        </footer>
      </section>
    </div>,
    document.body,
  )
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, MouseEvent as ReactMouseEvent } from 'react'
import { OsIcon } from '../../components/icons/OsIcons'
import { DialogBox, type DialogKind } from '../../components/common/DialogBox'
import { getErrorMessage, reportAppError } from '../../errorHandling'
import { notifyStorageFailure, subscribeToStoredValue } from '../../storage/indexedDb'
import {
  copyPath,
  createDirectory,
  createFile,
  getBaseName,
  getDirectChildren,
  getParentPath,
  loadVfs,
  movePath,
  moveToTrash,
  removePath,
  refreshVfs,
  renamePath,
  TRASH_DIR,
  VFS_STORAGE_KEY,
  writeFile,
  type VfsNode,
  type VfsTree,
} from '../../vfs/fileSystem'

const SIDEBAR_ITEMS = [
  { label: 'Home', path: '/home/nexos', icon: 'nexos' as const },
  { label: 'Desktop', path: '/home/nexos/Desktop', icon: 'folder' as const },
  { label: 'Documents', path: '/home/nexos/Documents', icon: 'folder' as const },
  { label: 'Downloads', path: '/home/nexos/Downloads', icon: 'folder' as const },
  { label: 'Projects', path: '/home/nexos/Projects', icon: 'folder' as const },
  { label: 'Trash', path: TRASH_DIR, icon: 'trash' as const },
]

function isEditable(node: VfsNode | undefined): boolean {
  if (!node || node.type !== 'file') return false
  if (node.mime?.startsWith('text/') || node.mime?.includes('javascript') || node.mime?.includes('typescript')) return true
  const name = ''
  return !node.mime && name === ''
}

function formatSize(node: VfsNode): string {
  const size = node.size ?? node.content?.length ?? 0
  if (node.type === 'dir') return ''
  if (size < 1024) return `${size} B`
  return `${(size / 1024).toFixed(1)} KB`
}

interface FileExplorerAppProps {
  onOpenApp: (appId: 'notepad', filePath?: string) => void
  confirmBeforeDelete: boolean
}

export function FileExplorerApp({ onOpenApp, confirmBeforeDelete }: FileExplorerAppProps) {
  const [tree, setTree] = useState<VfsTree>(() => loadVfs())
  const [cwd, setCwd] = useState('/home/nexos')
  const [selected, setSelected] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [editorContent, setEditorContent] = useState('')
  const [editorDirty, setEditorDirty] = useState(false)
  const [clipboard, setClipboard] = useState<{ path: string; mode: 'copy' | 'cut' } | null>(null)
  const [history, setHistory] = useState(['/home/nexos'])
  const [historyIndex, setHistoryIndex] = useState(0)
  const [view, setView] = useState<'grid' | 'list'>('grid')
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; path: string | null } | null>(null)
  const [dialog, setDialog] = useState<{
    open: boolean
    kind: DialogKind
    title: string
    message?: string
    defaultValue?: string
    confirmLabel?: string
    onConfirm: (value?: string) => void
  }>({
    open: false,
    kind: 'message',
    title: '',
    onConfirm: () => undefined,
  })
  const fileInputRef = useRef<HTMLInputElement>(null)
  const explorerRef = useRef<HTMLDivElement>(null)
  const contextMenuRef = useRef<HTMLDivElement>(null)

  const closeDialog = () => setDialog((current) => ({ ...current, open: false }))

  const showMessage = (title: string, message: string) => {
    setDialog({
      open: true,
      kind: 'message',
      title,
      message,
      onConfirm: closeDialog,
    })
  }

  const refresh = useCallback(() => {
    void refreshVfs().then(setTree).catch(notifyStorageFailure)
  }, [])

  useEffect(() => {
    return subscribeToStoredValue(VFS_STORAGE_KEY, refresh)
  }, [refresh])

  useEffect(() => {
    if (!contextMenu) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !contextMenuRef.current?.contains(event.target)) {
        setContextMenu(null)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setContextMenu(null)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [contextMenu])

  const entries = useMemo(() => {
    const all = getDirectChildren(tree, cwd)
    const visible = cwd === TRASH_DIR ? all : all.filter((entry) => !entry.name.startsWith('.'))
    if (!search.trim()) return visible
    const term = search.trim().toLowerCase()
    return visible.filter((entry) => entry.name.toLowerCase().includes(term))
  }, [tree, cwd, search])

  const selectedNode = selected ? tree[selected] : undefined

  const selectPath = (path: string, sourceTree = tree) => {
    setSelected(path)
    const node = sourceTree[path]
    setEditorContent(node?.type === 'file' ? node.content ?? '' : '')
    setEditorDirty(false)
  }

  const navigate = (path: string, addHistory = true) => {
    if (tree[path]?.type !== 'dir') return
    setCwd(path)
    setSelected(null)
    setSearch('')
    if (addHistory) {
      const next = history.slice(0, historyIndex + 1)
      next.push(path)
      setHistory(next)
      setHistoryIndex(next.length - 1)
    }
  }

  const goBack = () => {
    if (historyIndex <= 0) return
    const index = historyIndex - 1
    setHistoryIndex(index)
    navigate(history[index], false)
  }

  const goForward = () => {
    if (historyIndex >= history.length - 1) return
    const index = historyIndex + 1
    setHistoryIndex(index)
    navigate(history[index], false)
  }

  const breadcrumbs = cwd === '/'
    ? [{ name: 'Root', path: '/' }]
    : [
        { name: 'Root', path: '/' },
        ...cwd
          .split('/')
          .filter(Boolean)
          .map((name, index, parts) => ({
            name,
            path: `/${parts.slice(0, index + 1).join('/')}`,
          })),
      ]

  const createFolder = () => {
    setDialog({
      open: true,
      kind: 'input',
      title: 'Create folder',
      defaultValue: '',
      confirmLabel: 'Create',
      onConfirm: (name) => {
        closeDialog()
        if (!name) return
        const next = loadVfs()
        if (!createDirectory(next, cwd, name)) {
          showMessage('Unable to create folder', 'A folder or file with that name already exists, or the location is invalid.')
          return
        }
        setTree(next)
      },
    })
  }

  const createTextFile = () => {
    setDialog({
      open: true,
      kind: 'input',
      title: 'Create text file',
      defaultValue: 'untitled.txt',
      confirmLabel: 'Create',
      onConfirm: (name) => {
        closeDialog()
        if (!name) return
        const next = loadVfs()
        const created = createFile(next, cwd, name, '', name.endsWith('.md') ? 'text/markdown' : 'text/plain')
        if (!created) {
          showMessage('Unable to create file', 'A folder or file with that name already exists, or the location is invalid.')
          return
        }
        setTree(next)
        selectPath(created, next)
      },
    })
  }

  const renameSelected = (path = selected) => {
    if (!path) return
    setDialog({
      open: true,
      kind: 'input',
      title: 'Rename item',
      defaultValue: getBaseName(path),
      confirmLabel: 'Rename',
      onConfirm: (name) => {
        closeDialog()
        if (!name) return
        const next = loadVfs()
        const renamed = renamePath(next, path, name)
        if (!renamed) {
          showMessage('Rename failed', 'The name may be invalid or already exist.')
          return
        }
        setTree(next)
        selectPath(renamed, next)
      },
    })
  }

  const deleteSelected = (path = selected) => {
    if (!path) return
    const name = getBaseName(path)
    const performDelete = () => {
      closeDialog()
      const next = loadVfs()
      if (!moveToTrash(next, path)) {
        showMessage('Unable to move item', 'This item cannot be moved to Trash.')
        return
      }
      setTree(next)
      setSelected(null)
    }

    if (!confirmBeforeDelete) {
      performDelete()
      return
    }

    setDialog({
      open: true,
      kind: 'confirm',
      title: 'Move to Trash',
      message: `Move "${name}" to the Recycle Bin?`,
      confirmLabel: 'Move',
      onConfirm: performDelete,
    })
  }

  const deletePermanently = (path = selected) => {
    if (!path) return
    const name = getBaseName(path)
    setDialog({
      open: true,
      kind: 'confirm',
      title: 'Delete permanently?',
      message: `Permanently delete "${name}"? This cannot be undone and it will not be sent to the Recycle Bin.`,
      confirmLabel: 'Delete permanently',
      onConfirm: () => {
        closeDialog()
        const next = loadVfs()
        if (!removePath(next, path, true)) {
          showMessage('Unable to delete item', 'The item may have already been removed or cannot be deleted.')
          return
        }
        setTree(next)
        setSelected(null)
        if (clipboard && (clipboard.path === path || clipboard.path.startsWith(`${path}/`))) {
          setClipboard(null)
        }
      },
    })
  }

  const copySelected = (path = selected) => {
    if (path) setClipboard({ path, mode: 'copy' })
  }

  const cutSelected = (path = selected) => {
    if (path) setClipboard({ path, mode: 'cut' })
  }

  const pasteClipboard = (destinationDir = cwd) => {
    if (!clipboard) return
    const next = loadVfs()
    const result = clipboard.mode === 'copy'
      ? copyPath(next, clipboard.path, destinationDir)
      : movePath(next, clipboard.path, destinationDir)
    if (!result) {
      showMessage('Paste failed', 'Check the destination and item type.')
      return
    }
    setTree(next)
    selectPath(result, next)
    if (clipboard.mode === 'cut') setClipboard(null)
  }

  const saveEditor = () => {
    if (!selected) return
    const next = loadVfs()
    if (writeFile(next, selected, editorContent)) {
      setTree(next)
      setEditorDirty(false)
    } else {
      showMessage('Unable to save file', 'The selected file is no longer available in the NexOS filesystem.')
    }
  }

  const downloadSelected = () => {
    if (!selected || !selectedNode || selectedNode.type !== 'file') return
    let url: string | null = null
    try {
      const content = selectedNode.content ?? ''
      let blob: Blob
      if (/^data:[^;]+;base64,/.test(content)) {
        const byteString = atob(content.split(',')[1])
        const bytes = new Uint8Array(byteString.length)
        for (let i = 0; i < byteString.length; i++) bytes[i] = byteString.charCodeAt(i)
        blob = new Blob([bytes], { type: selectedNode.mime })
      } else {
        blob = new Blob([content], { type: selectedNode.mime ?? 'text/plain' })
      }
      url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = getBaseName(selected)
      link.click()
    } catch (error) {
      reportAppError(error, 'File download')
    } finally {
      if (url) URL.revokeObjectURL(url)
    }
  }

  const importFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    const input = event.currentTarget
    try {
      const imported = await Promise.all(files.map(async (file) => {
        let content: string
        if (file.type.startsWith('text/') || /\.(txt|md|json|js|jsx|ts|tsx|css|html|xml|csv)$/i.test(file.name)) {
          content = await file.text()
        } else {
          content = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result ?? ''))
            reader.onerror = () => reject(reader.error ?? new Error(`Unable to read "${file.name}".`))
            reader.readAsDataURL(file)
          })
        }
        return { file, content }
      }))
      const next = loadVfs()
      const conflicts: string[] = []
      for (const { file, content } of imported) {
        if (!createFile(next, cwd, file.name, content, file.type || 'application/octet-stream')) {
          conflicts.push(file.name)
        }
      }
      setTree(next)
      if (conflicts.length > 0) {
        showMessage('Some files were not imported', `These names already exist or are invalid: ${conflicts.join(', ')}`)
      }
    } catch (error) {
      reportAppError(new Error(`Unable to import files: ${getErrorMessage(error)}`), 'File import')
    } finally {
      input.value = ''
    }
  }

  const up = () => navigate(getParentPath(cwd))
  const openEntry = (entry: { name: string; path: string; node: VfsNode }) => {
    if (entry.node.type === 'dir') {
      navigate(entry.path)
      return
    }
    if (entry.name.toLowerCase().endsWith('.txt')) {
      onOpenApp('notepad', entry.path)
    }
  }

  const openContextMenu = (event: ReactMouseEvent<HTMLElement>, path: string | null) => {
    event.preventDefault()
    event.stopPropagation()
    if (path) selectPath(path)
    const bounds = explorerRef.current?.getBoundingClientRect()
    if (!bounds) return
    const hasPasteTarget = Boolean(clipboard && (!path || tree[path]?.type === 'dir'))
    const menuHeight = path ? (hasPasteTarget ? 245 : 205) : 48
    setContextMenu({
      x: Math.max(0, Math.min(event.clientX - bounds.left, bounds.width - 180)),
      y: Math.max(0, Math.min(event.clientY - bounds.top, bounds.height - menuHeight)),
      path,
    })
  }

  const handleExplorerContextMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault()
    if (clipboard) openContextMenu(event, null)
    else setContextMenu(null)
  }

  const runContextAction = (action: 'copy' | 'cut' | 'rename' | 'delete' | 'delete-permanently') => {
    const path = contextMenu?.path
    setContextMenu(null)
    if (!path) return
    if (action === 'copy') copySelected(path)
    if (action === 'cut') cutSelected(path)
    if (action === 'rename') renameSelected(path)
    if (action === 'delete') deleteSelected(path)
    if (action === 'delete-permanently') deletePermanently(path)
  }

  return (
    <>
    <div
      ref={explorerRef}
      onContextMenu={handleExplorerContextMenu}
      className="relative flex h-full min-h-0 text-xs text-[var(--nx-text-primary)]"
    >
      <aside className="w-36 shrink-0 border-r border-[var(--nx-surface-border)] p-2">
        <div className="mb-2 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--nx-text-tertiary)]">
          Locations
        </div>
        {SIDEBAR_ITEMS.map((item) => (
          <button
            key={item.path}
            type="button"
            onClick={() => navigate(item.path)}
            className={`mb-1 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left ${
              cwd === item.path ? 'bg-[var(--nx-accent)] text-[var(--nx-text-on-accent)]' : 'hover:bg-[var(--nx-surface-glass)]'
            }`}
          >
            <OsIcon name={item.icon} className="h-4 w-4" />
            <span>{item.label}</span>
          </button>
        ))}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-1 border-b border-[var(--nx-surface-border)] px-2 py-1.5">
          <button type="button" onClick={goBack} disabled={historyIndex <= 0} className="rounded px-2 py-1 hover:bg-[var(--nx-surface-glass)] disabled:opacity-30" title="Back">←</button>
          <button type="button" onClick={goForward} disabled={historyIndex >= history.length - 1} className="rounded px-2 py-1 hover:bg-[var(--nx-surface-glass)] disabled:opacity-30" title="Forward">→</button>
          <button type="button" onClick={up} disabled={cwd === '/'} className="rounded px-2 py-1 hover:bg-[var(--nx-surface-glass)] disabled:opacity-30" title="Up">↑</button>
          <div className="ml-1 flex min-w-0 flex-1 items-center overflow-hidden rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] px-2 py-1">
            {breadcrumbs.map((crumb, index) => (
              <span key={`${crumb.path}-${index}`} className="flex items-center">
                {index > 0 && <span className="px-1 text-[var(--nx-text-tertiary)]">/</span>}
                <button type="button" onClick={() => navigate(crumb.path)} className="truncate hover:text-[var(--nx-accent-strong)]">
                  {crumb.name}
                </button>
              </span>
            ))}
          </div>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search"
            className="w-28 rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] px-2 py-1 outline-none focus:border-[var(--nx-accent)]"
          />
        </div>

        <div className="flex items-center gap-1 border-b border-[var(--nx-surface-border)] px-2 py-1.5">
          <button type="button" onClick={createFolder} className="rounded-lg border border-[var(--nx-surface-border)] px-2 py-1 hover:bg-[var(--nx-surface-glass)]">New folder</button>
          <button type="button" onClick={createTextFile} className="rounded-lg border border-[var(--nx-surface-border)] px-2 py-1 hover:bg-[var(--nx-surface-glass)]">New file</button>
          <button type="button" onClick={() => fileInputRef.current?.click()} className="rounded-lg border border-[var(--nx-surface-border)] px-2 py-1 hover:bg-[var(--nx-surface-glass)]">Import</button>
          <input ref={fileInputRef} type="file" multiple className="hidden" onChange={importFiles} />
          <button type="button" onClick={refresh} className="ml-auto rounded px-2 py-1 hover:bg-[var(--nx-surface-glass)]">Refresh</button>
          <button type="button" onClick={() => setView(view === 'grid' ? 'list' : 'grid')} className="rounded px-2 py-1 hover:bg-[var(--nx-surface-glass)]">
            {view === 'grid' ? 'List' : 'Grid'}
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          <div className="nx-scroll min-w-0 flex-1 overflow-auto p-3">
            {entries.length === 0 ? (
              <div className="flex h-full items-center justify-center text-[var(--nx-text-tertiary)]">
                {search ? 'No matching files or folders' : 'This folder is empty'}
              </div>
            ) : view === 'grid' ? (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
                {entries.map((entry) => (
                  <button
                    key={entry.path}
                    type="button"
                    onClick={() => selectPath(entry.path)}
                    onDoubleClick={() => openEntry(entry)}
                    onContextMenu={(event) => openContextMenu(event, entry.path)}
                    className={`flex min-h-20 flex-col items-center justify-center gap-2 rounded-xl border p-2 text-center ${
                      selected === entry.path ? 'border-[var(--nx-accent)] bg-[var(--nx-surface-glass-strong)]' : 'border-transparent hover:border-[var(--nx-surface-border)] hover:bg-[var(--nx-surface-glass)]'
                    }`}
                  >
                    <OsIcon name={entry.node.type === 'dir' ? 'folder' : 'notepad'} className="h-7 w-7 text-[var(--nx-accent-strong)]" />
                    <span className="max-w-full truncate">{entry.name}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div>
                {entries.map((entry) => (
                  <button
                    key={entry.path}
                    type="button"
                    onClick={() => selectPath(entry.path)}
                    onDoubleClick={() => openEntry(entry)}
                    onContextMenu={(event) => openContextMenu(event, entry.path)}
                    className={`grid w-full grid-cols-[28px_minmax(0,1fr)_80px] items-center rounded-lg px-2 py-1.5 text-left ${
                      selected === entry.path ? 'bg-[var(--nx-surface-glass-strong)]' : 'hover:bg-[var(--nx-surface-glass)]'
                    }`}
                  >
                    <OsIcon name={entry.node.type === 'dir' ? 'folder' : 'notepad'} className="h-4 w-4 text-[var(--nx-accent-strong)]" />
                    <span className="truncate">{entry.name}</span>
                    <span className="text-right text-[var(--nx-text-tertiary)]">{formatSize(entry.node)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {selectedNode?.type === 'file' && (
            <aside className="flex w-56 shrink-0 flex-col border-l border-[var(--nx-surface-border)]">
              <div className="border-b border-[var(--nx-surface-border)] px-3 py-2">
                <div className="truncate font-medium">{selected ? getBaseName(selected) : ''}</div>
                <div className="mt-1 text-[10px] text-[var(--nx-text-tertiary)]">
                  {selectedNode.mime ?? 'application/octet-stream'} · {formatSize(selectedNode)}
                </div>
              </div>
              {isEditable(selectedNode) ? (
                <>
                  <textarea
                    value={editorContent}
                    onChange={(event) => {
                      setEditorContent(event.target.value)
                      setEditorDirty(true)
                    }}
                    spellCheck={false}
                    className="nx-scroll min-h-0 flex-1 resize-none bg-[var(--nx-inset-bg)] p-3 font-mono text-[11px] leading-relaxed outline-none"
                  />
                  <div className="flex justify-end border-t border-[var(--nx-surface-border)] p-2">
                    <button type="button" onClick={saveEditor} disabled={!editorDirty} className="rounded-lg bg-[var(--nx-accent)] px-3 py-1.5 font-medium text-[var(--nx-text-on-accent)] disabled:opacity-40">
                      Save
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 p-4 text-center text-[var(--nx-text-tertiary)]">
                  <OsIcon name="notepad" className="h-8 w-8" />
                  <span>Binary or imported file</span>
                </div>
              )}
              <button type="button" onClick={downloadSelected} className="m-2 rounded-lg border border-[var(--nx-surface-border)] px-2 py-1.5 hover:bg-[var(--nx-surface-glass)]">
                Download
              </button>
            </aside>
          )}
        </div>
      </div>
    {contextMenu && (
      <div
        ref={contextMenuRef}
        role="menu"
        aria-label="File actions"
        className="absolute z-50 min-w-44 rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass-strong)] p-1 shadow-xl backdrop-blur-xl"
        style={{ left: contextMenu.x, top: contextMenu.y }}
      >
        {contextMenu.path ? (
          <>
            <button type="button" role="menuitem" onClick={() => runContextAction('copy')} className="w-full rounded px-3 py-2 text-left hover:bg-[var(--nx-surface-glass)]">COPY</button>
            <button type="button" role="menuitem" onClick={() => runContextAction('cut')} className="w-full rounded px-3 py-2 text-left hover:bg-[var(--nx-surface-glass)]">CUT</button>
            <button type="button" role="menuitem" onClick={() => runContextAction('rename')} className="w-full rounded px-3 py-2 text-left hover:bg-[var(--nx-surface-glass)]">RENAME</button>
            <button type="button" role="menuitem" disabled={cwd === TRASH_DIR} onClick={() => runContextAction('delete')} className="w-full rounded px-3 py-2 text-left text-[var(--nx-accent-strong)] hover:bg-[var(--nx-surface-glass)] disabled:opacity-40">DELETE</button>
            <button type="button" role="menuitem" onClick={() => runContextAction('delete-permanently')} className="w-full rounded px-3 py-2 text-left text-rose-300 hover:bg-[var(--nx-surface-glass)]">DELETE PERMANENTLY</button>
          </>
        ) : null}
        {clipboard && (!contextMenu.path || tree[contextMenu.path]?.type === 'dir') && (
          <>
            {contextMenu.path && <div className="my-1 border-t border-[var(--nx-surface-border)]" />}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const destination = contextMenu.path && tree[contextMenu.path]?.type === 'dir'
                  ? contextMenu.path
                  : cwd
                setContextMenu(null)
                pasteClipboard(destination)
              }}
              className="w-full rounded px-3 py-2 text-left hover:bg-[var(--nx-surface-glass)]"
            >
              PASTE
            </button>
          </>
        )}
      </div>
    )}
    </div>
    <DialogBox
      key={`${dialog.title}-${dialog.defaultValue ?? ''}`}
      open={dialog.open}
      kind={dialog.kind}
      title={dialog.title}
      message={dialog.message}
      defaultValue={dialog.defaultValue}
      confirmLabel={dialog.confirmLabel}
      onConfirm={dialog.onConfirm}
      onCancel={closeDialog}
    />
    </>
  )
}

export default FileExplorerApp

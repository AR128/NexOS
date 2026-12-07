import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent as ReactDragEvent, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { OsIcon } from '../../components/icons/OsIcons'
import { DialogBox, type DialogKind } from '../../components/common/DialogBox'
import { getErrorMessage, reportAppError } from '../../errorHandling'
import { notifyStorageFailure, subscribeToStoredValue } from '../../storage/indexedDb'
import { hasVfsDragPayload, readVfsDragPayload, writeVfsDragPayload } from '../../vfs/dragDrop'
import {
  copyPath,
  createDirectory,
  createFile,
  getAvailableFileName,
  getBaseName,
  getDirectChildren,
  getParentPath,
  isPathInTrash,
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

function isEditable(node: VfsNode | undefined, path?: string): boolean {
  if (!node || node.type !== 'file') return false
  if (
    node.mime?.startsWith('text/') ||
    node.mime?.includes('javascript') ||
    node.mime?.includes('typescript') ||
    node.mime?.includes('json') ||
    node.mime?.includes('xml')
  ) {
    return true
  }
  if (path && /\.(txt|md|json|js|jsx|ts|tsx|css|html|xml|csv)$/i.test(path)) return true
  return !node.mime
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
  initialPath?: string
}

interface MarqueeState {
  startX: number
  startY: number
  currentX: number
  currentY: number
}

export function FileExplorerApp({ onOpenApp, confirmBeforeDelete, initialPath }: FileExplorerAppProps) {
  const [tree, setTree] = useState<VfsTree>(() => loadVfs())
  const initialDirectory =
    initialPath && loadVfs()[initialPath]?.type === 'dir' ? initialPath : '/home/nexos'
  const [cwd, setCwd] = useState(initialDirectory)
  const [selectedPaths, setSelectedPaths] = useState<string[]>([])
  const [anchorPath, setAnchorPath] = useState<string | null>(null)
  const [previewDismissed, setPreviewDismissed] = useState(false)
  const [search, setSearch] = useState('')
  const [editorContent, setEditorContent] = useState('')
  const [editorDirty, setEditorDirty] = useState(false)
  const [clipboard, setClipboard] = useState<{ paths: string[]; mode: 'copy' | 'cut' } | null>(null)
  const [history, setHistory] = useState([initialDirectory])
  const [historyIndex, setHistoryIndex] = useState(0)
  const [view, setView] = useState<'grid' | 'list'>('grid')
  const [marquee, setMarquee] = useState<MarqueeState | null>(null)
  const [dragOverPath, setDragOverPath] = useState<string | null>(null)
  const [newSubmenuOpen, setNewSubmenuOpen] = useState(false)
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    path: string | null
    newSubmenuOpensLeft: boolean
  } | null>(null)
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
  const listPaneRef = useRef<HTMLDivElement>(null)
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
    const directChildren = getDirectChildren(tree, cwd)
    const all = cwd === TRASH_DIR
      ? directChildren.map((entry) => ({
          ...entry,
          name: entry.node.originalPath ? getBaseName(entry.node.originalPath) : entry.name,
        }))
      : directChildren
    const visible = cwd === TRASH_DIR ? all : all.filter((entry) => !entry.name.startsWith('.'))
    if (!search.trim()) return visible
    const term = search.trim().toLowerCase()
    return visible.filter((entry) => entry.name.toLowerCase().includes(term))
  }, [tree, cwd, search])

  const primarySelected = selectedPaths.length === 1 ? selectedPaths[0] : null
  const selectedNode = primarySelected ? tree[primarySelected] : undefined
  const showPreview = !previewDismissed && selectedNode?.type === 'file'
  const isTrashLocation = isPathInTrash(cwd)
  const selectedIsReadOnly = isPathInTrash(primarySelected ?? undefined)

  const setSingleSelection = (path: string, sourceTree = tree) => {
    setSelectedPaths([path])
    setAnchorPath(path)
    setPreviewDismissed(false)
    const node = sourceTree[path]
    setEditorContent(node?.type === 'file' ? node.content ?? '' : '')
    setEditorDirty(false)
  }

  const handleItemClick = (event: ReactMouseEvent<HTMLButtonElement>, path: string) => {
    event.stopPropagation()
    setContextMenu(null)

    if (event.shiftKey && anchorPath) {
      const anchorIdx = entries.findIndex((entry) => entry.path === anchorPath)
      const targetIdx = entries.findIndex((entry) => entry.path === path)
      if (anchorIdx !== -1 && targetIdx !== -1) {
        const start = Math.min(anchorIdx, targetIdx)
        const end = Math.max(anchorIdx, targetIdx)
        const range = entries.slice(start, end + 1).map((entry) => entry.path)
        if (event.ctrlKey || event.metaKey) {
          setSelectedPaths((prev) => Array.from(new Set([...prev, ...range])))
        } else {
          setSelectedPaths(range)
        }
        return
      }
    }

    if (event.ctrlKey || event.metaKey) {
      setAnchorPath(path)
      setSelectedPaths((prev) => {
        const exists = prev.includes(path)
        const next = exists ? prev.filter((p) => p !== path) : [...prev, path]
        if (next.length === 1) {
          const node = tree[next[0]]
          setEditorContent(node?.type === 'file' ? node.content ?? '' : '')
          setEditorDirty(false)
          setPreviewDismissed(false)
        }
        return next
      })
      return
    }

    setSingleSelection(path)
  }

  const navigate = (path: string, addHistory = true) => {
    if (tree[path]?.type !== 'dir') return
    setCwd(path)
    setSelectedPaths([])
    setAnchorPath(null)
    setPreviewDismissed(false)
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

  const createFolder = (directory = cwd) => {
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
        if (!createDirectory(next, directory, name)) {
          showMessage('Unable to create folder', 'A folder or file with that name already exists, or the location is invalid.')
          return
        }
        setTree(next)
      },
    })
  }

  const createTextFile = (directory = cwd) => {
    setDialog({
      open: true,
      kind: 'input',
      title: 'Create text file',
      defaultValue: getAvailableFileName(loadVfs(), directory, 'untitled.txt'),
      confirmLabel: 'Create',
      onConfirm: (name) => {
        closeDialog()
        if (!name) return
        const next = loadVfs()
        const created = createFile(next, directory, name, '', name.endsWith('.md') ? 'text/markdown' : 'text/plain')
        if (!created) {
          showMessage('Unable to create file', 'A folder or file with that name already exists, or the location is invalid.')
          return
        }
        setTree(next)
        if (directory === cwd) setSingleSelection(created, next)
      },
    })
  }

  const renameSelected = (path = primarySelected) => {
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
        setSingleSelection(renamed, next)
      },
    })
  }

  const deletePaths = (targets: string[]) => {
    if (targets.length === 0) return
    const label =
      targets.length === 1 ? `"${getBaseName(targets[0])}"` : `${targets.length} selected items`

    const performDelete = () => {
      closeDialog()
      const next = loadVfs()
      let failed = 0
      for (const target of targets) {
        if (!moveToTrash(next, target)) failed++
      }
      setTree(next)
      setSelectedPaths([])
      setAnchorPath(null)
      if (failed > 0) {
        showMessage('Some items could not be moved', `${failed} item(s) could not be moved to Trash.`)
      }
    }

    if (!confirmBeforeDelete) {
      performDelete()
      return
    }

    setDialog({
      open: true,
      kind: 'confirm',
      title: 'Move to Trash',
      message: `Move ${label} to the Recycle Bin?`,
      confirmLabel: 'Move',
      onConfirm: performDelete,
    })
  }

  const deletePermanentlyPaths = (targets: string[]) => {
    if (targets.length === 0) return
    const label =
      targets.length === 1 ? `"${getBaseName(targets[0])}"` : `${targets.length} selected items`

    setDialog({
      open: true,
      kind: 'confirm',
      title: 'Delete permanently?',
      message: `Permanently delete ${label}? This cannot be undone and items will not be sent to the Recycle Bin.`,
      confirmLabel: 'Delete permanently',
      onConfirm: () => {
        closeDialog()
        const next = loadVfs()
        let failed = 0
        for (const target of targets) {
          if (!removePath(next, target, true)) failed++
        }
        setTree(next)
        setSelectedPaths([])
        setAnchorPath(null)
        if (clipboard) {
          const remaining = clipboard.paths.filter(
            (clipPath) => !targets.some((t) => clipPath === t || clipPath.startsWith(`${t}/`)),
          )
          setClipboard(remaining.length > 0 ? { ...clipboard, paths: remaining } : null)
        }
        if (failed > 0) {
          showMessage('Some items were not deleted', `${failed} item(s) could not be removed.`)
        }
      },
    })
  }

  const copyPaths = (paths: string[]) => {
    if (paths.length > 0 && !paths.some(isPathInTrash)) setClipboard({ paths, mode: 'copy' })
  }

  const cutPaths = (paths: string[]) => {
    if (paths.length > 0 && !paths.some(isPathInTrash)) setClipboard({ paths, mode: 'cut' })
  }

  const pasteClipboard = (destinationDir = cwd) => {
    if (
      !clipboard ||
      clipboard.paths.length === 0 ||
      isPathInTrash(destinationDir) ||
      clipboard.paths.some(isPathInTrash)
    ) return
    const next = loadVfs()
    const created: string[] = []
    let failed = 0
    for (const sourcePath of clipboard.paths) {
      const result = clipboard.mode === 'copy'
        ? copyPath(next, sourcePath, destinationDir)
        : movePath(next, sourcePath, destinationDir)
      if (result) created.push(result)
      else failed++
    }
    setTree(next)
    if (created.length === 1) {
      setSingleSelection(created[0], next)
    } else if (created.length > 1) {
      setSelectedPaths(created)
      setAnchorPath(created[0])
    }
    if (clipboard.mode === 'cut') setClipboard(null)
    if (failed > 0) {
      showMessage('Some items failed to paste', `${failed} item(s) could not be pasted. Check destination and item type.`)
    }
  }

  const saveEditor = () => {
    if (!primarySelected) return
    if (isPathInTrash(primarySelected)) {
      showMessage('Read-only file', 'Restore this file from the Recycle Bin before editing it.')
      return
    }
    const next = loadVfs()
    if (writeFile(next, primarySelected, editorContent)) {
      setTree(next)
      setEditorDirty(false)
    } else {
      showMessage('Unable to save file', 'The selected file is no longer available in the NexOS filesystem.')
    }
  }

  const downloadSelected = () => {
    if (!primarySelected || !selectedNode || selectedNode.type !== 'file') return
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
      link.download = getBaseName(primarySelected)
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
    if (/\.(txt|md)$/i.test(entry.name)) {
      onOpenApp('notepad', entry.path)
    } else {
      setSingleSelection(entry.path)
    }
  }

  const getDropDestination = (event: ReactDragEvent<HTMLElement>): string | null => {
    const sidebarFolder = (event.target as HTMLElement)
      .closest<HTMLElement>('[data-explorer-folder]')
    const sidebarPath = sidebarFolder?.dataset.explorerFolder
    if (sidebarPath === TRASH_DIR) return TRASH_DIR
    if (isTrashLocation) return null
    if (sidebarPath) {
      return tree[sidebarPath]?.type === 'dir' && !isPathInTrash(sidebarPath)
        ? sidebarPath
        : null
    }
    if (event.currentTarget.tagName === 'ASIDE') return null
    const item = (event.target as HTMLElement).closest<HTMLElement>('[data-explorer-item]')
    if (!item) return cwd
    const path = item.dataset.explorerItem
    if (!path) return cwd
    return tree[path]?.type === 'dir' && !isPathInTrash(path) ? path : null
  }

  const handleDragOver = (event: ReactDragEvent<HTMLElement>) => {
    const destination = getDropDestination(event)
    if (!destination || !hasVfsDragPayload(event.dataTransfer)) {
      setDragOverPath(null)
      return
    }
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setDragOverPath(destination)
  }

  const handleDrop = (event: ReactDragEvent<HTMLElement>) => {
    const destination = getDropDestination(event)
    const payload = readVfsDragPayload(event.dataTransfer)
    setDragOverPath(null)
    if (!destination || !payload) return
    event.preventDefault()
    event.stopPropagation()

    const next = loadVfs()
    const movedPaths: string[] = []
    let failed = 0
    for (const source of payload.paths) {
      if (next[source] && (source === destination || getParentPath(source) === destination)) continue
      const movedPath = destination === TRASH_DIR
        ? moveToTrash(next, source)
        : movePath(next, source, destination)
      if (movedPath) movedPaths.push(movedPath)
      else failed++
    }
    setTree({ ...next })
    if (movedPaths.length > 0) {
      if (destination === cwd) {
        setSelectedPaths(movedPaths)
        setAnchorPath(movedPaths[0])
      } else {
        setSelectedPaths([])
        setAnchorPath(null)
      }
    }
    if (failed > 0) {
      showMessage(
        'Some items could not be moved',
        `${failed} item(s) could not be moved to this location.`,
      )
    }
  }

  const handleDragStart = (event: ReactDragEvent<HTMLButtonElement>, path: string) => {
    if (isTrashLocation) {
      event.preventDefault()
      return
    }
    const paths = selectedPaths.includes(path) ? selectedPaths : [path]
    writeVfsDragPayload(event.dataTransfer, { source: 'explorer', paths })
  }

  // Marquee drag selection in the files pane
  const handlePanePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    if ((event.target as HTMLElement).closest('[data-explorer-item]')) return
    setContextMenu(null)
    if (!event.ctrlKey && !event.metaKey) {
      setSelectedPaths([])
      setAnchorPath(null)
    }
    const pane = listPaneRef.current
    if (!pane) return
    const rect = pane.getBoundingClientRect()
    const x = event.clientX - rect.left + pane.scrollLeft
    const y = event.clientY - rect.top + pane.scrollTop
    setMarquee({ startX: x, startY: y, currentX: x, currentY: y })
  }

  useEffect(() => {
    if (!marquee) return

    const handlePointerMove = (event: globalThis.PointerEvent) => {
      const pane = listPaneRef.current
      if (!pane) return
      const rect = pane.getBoundingClientRect()
      const currentX = Math.max(0, Math.min(pane.scrollWidth, event.clientX - rect.left + pane.scrollLeft))
      const currentY = Math.max(0, Math.min(pane.scrollHeight, event.clientY - rect.top + pane.scrollTop))

      setMarquee((prev) => (prev ? { ...prev, currentX, currentY } : null))

      const left = Math.min(marquee.startX, currentX)
      const right = Math.max(marquee.startX, currentX)
      const top = Math.min(marquee.startY, currentY)
      const bottom = Math.max(marquee.startY, currentY)

      if (Math.abs(right - left) < 4 && Math.abs(bottom - top) < 4) return

      const itemEls = pane.querySelectorAll<HTMLElement>('[data-explorer-item]')
      const hits: string[] = []
      itemEls.forEach((el) => {
        const path = el.dataset.explorerItem
        if (!path) return
        const elRect = el.getBoundingClientRect()
        const elLeft = elRect.left - rect.left + pane.scrollLeft
        const elTop = elRect.top - rect.top + pane.scrollTop
        const elRight = elLeft + elRect.width
        const elBottom = elTop + elRect.height
        if (elLeft < right && elRight > left && elTop < bottom && elBottom > top) {
          hits.push(path)
        }
      })

      setSelectedPaths(hits)
      if (hits.length > 0) {
        setAnchorPath(hits[0])
      }
    }

    const handlePointerUp = () => setMarquee(null)

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
    }
  }, [marquee])

  const openContextMenu = (event: ReactMouseEvent<HTMLElement>, path: string | null) => {
    event.preventDefault()
    event.stopPropagation()
    if (path && !selectedPaths.includes(path)) {
      setSingleSelection(path)
    }
    setNewSubmenuOpen(false)
    const bounds = explorerRef.current?.getBoundingClientRect()
    if (!bounds) return
    const hasPasteTarget = Boolean(clipboard && (!path || tree[path]?.type === 'dir'))
    const hasNewMenu = Boolean(path && tree[path]?.type === 'dir' && !isPathInTrash(path))
    const menuHeight = path ? (hasPasteTarget ? 245 : 205) + (hasNewMenu ? 40 : 0) : 48
    const x = Math.max(0, Math.min(event.clientX - bounds.left, bounds.width - 180))
    setContextMenu({
      x,
      y: Math.max(0, Math.min(event.clientY - bounds.top, bounds.height - menuHeight)),
      path,
      newSubmenuOpensLeft: x + 360 > bounds.width,
    })
  }

  const handleExplorerContextMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault()
    if (clipboard) openContextMenu(event, null)
    else setContextMenu(null)
  }

  const handleExplorerKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault()
      const allPaths = entries.map((entry) => entry.path)
      setSelectedPaths(allPaths)
      if (allPaths.length > 0) setAnchorPath(allPaths[0])
      return
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c' && selectedPaths.length > 0) {
      event.preventDefault()
      copyPaths(selectedPaths)
      return
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'x' && selectedPaths.length > 0) {
      event.preventDefault()
      cutPaths(selectedPaths)
      return
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v' && clipboard) {
      event.preventDefault()
      pasteClipboard(cwd)
      return
    }
    if (event.key === 'Delete' && selectedPaths.length > 0) {
      event.preventDefault()
      if (isTrashLocation) deletePermanentlyPaths(selectedPaths)
      else deletePaths(selectedPaths)
      return
    }
    if (event.key === 'Escape' && selectedPaths.length > 0) {
      setSelectedPaths([])
      setAnchorPath(null)
    }
  }

  const runContextAction = (action: 'copy' | 'cut' | 'rename' | 'delete' | 'delete-permanently') => {
    const path = contextMenu?.path
    setContextMenu(null)
    if (!path) return
    const targets = selectedPaths.includes(path) ? selectedPaths : [path]
    if (action === 'copy') copyPaths(targets)
    if (action === 'cut') cutPaths(targets)
    if (action === 'rename') renameSelected(path)
    if (action === 'delete') deletePaths(targets)
    if (action === 'delete-permanently') deletePermanentlyPaths(targets)
  }

  const marqueeRect = marquee
    ? {
        left: Math.min(marquee.startX, marquee.currentX),
        top: Math.min(marquee.startY, marquee.currentY),
        width: Math.abs(marquee.currentX - marquee.startX),
        height: Math.abs(marquee.currentY - marquee.startY),
      }
    : null

  const contextTargets = contextMenu?.path
    ? (selectedPaths.includes(contextMenu.path) ? selectedPaths : [contextMenu.path])
    : []
  const contextDirectory =
    contextMenu?.path && tree[contextMenu.path]?.type === 'dir' ? contextMenu.path : null
  const newSubmenuOpensLeft = contextMenu?.newSubmenuOpensLeft ?? false
  const createInContextFolder = (type: 'folder' | 'text-file') => {
    if (!contextDirectory || isPathInTrash(contextDirectory)) return
    setContextMenu(null)
    setNewSubmenuOpen(false)
    if (type === 'folder') createFolder(contextDirectory)
    else createTextFile(contextDirectory)
  }

  return (
    <>
    <div
      ref={explorerRef}
      tabIndex={-1}
      onKeyDown={handleExplorerKeyDown}
      onContextMenu={handleExplorerContextMenu}
      className="relative flex h-full min-h-0 text-xs text-[var(--nx-text-primary)] outline-none"
    >
      <aside
        onDragOver={handleDragOver}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setDragOverPath(null)
          }
        }}
        onDrop={handleDrop}
        className="w-36 shrink-0 border-r border-[var(--nx-surface-border)] p-2"
      >
        <div className="mb-2 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--nx-text-tertiary)]">
          Locations
        </div>
        {SIDEBAR_ITEMS.map((item) => (
          <button
            key={item.path}
            type="button"
            data-explorer-folder={item.path}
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

        <div className="flex flex-wrap items-center gap-1 border-b border-[var(--nx-surface-border)] px-2 py-1.5">
          <button type="button"           onClick={() => createFolder()} disabled={isTrashLocation} className="rounded-lg border border-[var(--nx-surface-border)] px-2 py-1 hover:bg-[var(--nx-surface-glass)] disabled:opacity-40">New folder</button>
          <button type="button"           onClick={() => createTextFile()} disabled={isTrashLocation} className="rounded-lg border border-[var(--nx-surface-border)] px-2 py-1 hover:bg-[var(--nx-surface-glass)] disabled:opacity-40">New file</button>
          <button type="button" onClick={() => fileInputRef.current?.click()} disabled={isTrashLocation} className="rounded-lg border border-[var(--nx-surface-border)] px-2 py-1 hover:bg-[var(--nx-surface-glass)] disabled:opacity-40">Import</button>
          <input ref={fileInputRef} type="file" multiple className="hidden" onChange={importFiles} />

          {selectedPaths.length > 1 && (
            <div className="ml-2 flex items-center gap-1 rounded-lg border border-[color-mix(in_srgb,var(--nx-accent)_40%,transparent)] bg-[color-mix(in_srgb,var(--nx-accent)_12%,transparent)] px-2 py-0.5 text-[11px]">
              <span className="font-medium text-[var(--nx-accent-strong)]">
                {selectedPaths.length} selected
              </span>
              <button type="button" onClick={() => copyPaths(selectedPaths)} disabled={isTrashLocation} className="rounded px-1.5 py-0.5 hover:bg-white/10 disabled:opacity-40">Copy</button>
              <button type="button" onClick={() => cutPaths(selectedPaths)} disabled={isTrashLocation} className="rounded px-1.5 py-0.5 hover:bg-white/10 disabled:opacity-40">Cut</button>
              <button
                type="button"
                onClick={() => isTrashLocation ? deletePermanentlyPaths(selectedPaths) : deletePaths(selectedPaths)}
                className="rounded px-1.5 py-0.5 text-rose-300 hover:bg-white/10"
              >
                {isTrashLocation ? 'Delete' : 'Trash'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedPaths([])
                  setAnchorPath(null)
                }}
                className="rounded px-1 py-0.5 text-[var(--nx-text-tertiary)] hover:bg-white/10"
                title="Clear selection"
              >
                ×
              </button>
            </div>
          )}

          <button type="button" onClick={refresh} className="ml-auto rounded px-2 py-1 hover:bg-[var(--nx-surface-glass)]">Refresh</button>
          <button type="button" onClick={() => setView(view === 'grid' ? 'list' : 'grid')} className="rounded px-2 py-1 hover:bg-[var(--nx-surface-glass)]">
            {view === 'grid' ? 'List' : 'Grid'}
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          <div
            ref={listPaneRef}
            onPointerDown={handlePanePointerDown}
            onDragOver={handleDragOver}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setDragOverPath(null)
              }
            }}
            onDrop={handleDrop}
            className="nx-scroll relative min-w-0 flex-1 overflow-auto p-3 select-none"
          >
            {entries.length === 0 ? (
              <div className="flex h-full items-center justify-center text-[var(--nx-text-tertiary)]">
                {search ? 'No matching files or folders' : 'This folder is empty'}
              </div>
            ) : view === 'grid' ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(94px,1fr))] gap-2.5">
                {entries.map((entry) => {
                  const isSelected = selectedPaths.includes(entry.path)
                  return (
                    <button
                      key={entry.path}
                      type="button"
                      data-explorer-item={entry.path}
                      draggable={!isTrashLocation}
                      title={entry.name}
                      onClick={(event) => handleItemClick(event, entry.path)}
                      onDoubleClick={() => openEntry(entry)}
                      onDragStart={(event) => handleDragStart(event, entry.path)}
                      onContextMenu={(event) => openContextMenu(event, entry.path)}
                      className={`flex min-h-[88px] min-w-0 flex-col items-center justify-start gap-1.5 rounded-xl border px-2 py-2.5 text-center transition-colors ${
                        isSelected
                          ? 'border-[var(--nx-accent)] bg-[var(--nx-surface-glass-strong)]'
                          : dragOverPath === entry.path
                            ? 'border-[var(--nx-accent)] bg-[var(--nx-surface-glass-strong)]'
                            : 'border-transparent hover:border-[var(--nx-surface-border)] hover:bg-[var(--nx-surface-glass)]'
                      }`}
                    >
                      <OsIcon
                        name={entry.node.type === 'dir' ? 'folder' : 'notepad'}
                        className="h-7 w-7 shrink-0 text-[var(--nx-accent-strong)]"
                      />
                      <span className="line-clamp-2 w-full break-words text-[11px] leading-tight">
                        {entry.name}
                      </span>
                      {cwd === TRASH_DIR && (
                        <span className="w-full truncate text-[9px] text-[var(--nx-text-tertiary)]">
                          {entry.node.originalPath
                            ? `${getParentPath(entry.node.originalPath)} · ${new Date(entry.node.updatedAt).toLocaleString()}`
                            : `Unknown location · ${new Date(entry.node.updatedAt).toLocaleString()}`}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="space-y-0.5">
                {entries.map((entry) => {
                  const isSelected = selectedPaths.includes(entry.path)
                  return (
                    <button
                      key={entry.path}
                      type="button"
                      data-explorer-item={entry.path}
                      draggable={!isTrashLocation}
                      onClick={(event) => handleItemClick(event, entry.path)}
                      onDoubleClick={() => openEntry(entry)}
                      onDragStart={(event) => handleDragStart(event, entry.path)}
                      onContextMenu={(event) => openContextMenu(event, entry.path)}
                      className={`grid w-full grid-cols-[28px_minmax(0,1fr)_80px] items-center rounded-lg px-2 py-1.5 text-left ${
                        isSelected
                          ? 'bg-[var(--nx-surface-glass-strong)] ring-1 ring-[color-mix(in_srgb,var(--nx-accent)_50%,transparent)]'
                          : dragOverPath === entry.path
                            ? 'bg-[var(--nx-surface-glass-strong)] ring-1 ring-[var(--nx-accent)]'
                            : 'hover:bg-[var(--nx-surface-glass)]'
                      }`}
                    >
                      <OsIcon name={entry.node.type === 'dir' ? 'folder' : 'notepad'} className="h-4 w-4 text-[var(--nx-accent-strong)]" />
                      <div className="min-w-0">
                        <span className="block truncate">{entry.name}</span>
                        {cwd === TRASH_DIR && (
                          <span className="block truncate text-[9px] text-[var(--nx-text-tertiary)]">
                            {entry.node.originalPath
                              ? `${getParentPath(entry.node.originalPath)} · ${new Date(entry.node.updatedAt).toLocaleString()}`
                              : `Unknown location · ${new Date(entry.node.updatedAt).toLocaleString()}`}
                          </span>
                        )}
                      </div>
                      <span className="text-right text-[var(--nx-text-tertiary)]">{formatSize(entry.node)}</span>
                    </button>
                  )
                })}
              </div>
            )}

            {marqueeRect && (marqueeRect.width > 4 || marqueeRect.height > 4) && (
              <div
                className="pointer-events-none absolute z-10 rounded border border-[var(--nx-accent)] bg-[color-mix(in_srgb,var(--nx-accent)_16%,transparent)]"
                style={{
                  left: `${marqueeRect.left}px`,
                  top: `${marqueeRect.top}px`,
                  width: `${marqueeRect.width}px`,
                  height: `${marqueeRect.height}px`,
                }}
              />
            )}
          </div>

          {showPreview && (
            <aside className="flex w-56 shrink-0 flex-col border-l border-[var(--nx-surface-border)]">
              <div className="flex items-start justify-between gap-2 border-b border-[var(--nx-surface-border)] px-3 py-2">
                <div className="min-w-0">
                  <div className="truncate font-medium">{primarySelected ? getBaseName(primarySelected) : ''}</div>
                  <div className="mt-1 text-[10px] text-[var(--nx-text-tertiary)]">
                    {selectedNode.mime ?? 'application/octet-stream'} · {formatSize(selectedNode)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewDismissed(true)}
                  aria-label="Close preview"
                  className="shrink-0 rounded px-1 text-[var(--nx-text-tertiary)] hover:bg-[var(--nx-surface-glass)] hover:text-[var(--nx-text-primary)]"
                >
                  ×
                </button>
              </div>
              {isEditable(selectedNode, primarySelected ?? undefined) ? (
                <>
                  <textarea
                    value={editorContent}
                    readOnly={selectedIsReadOnly}
                    onChange={(event) => {
                      setEditorContent(event.target.value)
                      setEditorDirty(true)
                    }}
                    spellCheck={false}
                    className="nx-scroll min-h-0 flex-1 resize-none bg-[var(--nx-inset-bg)] p-3 font-mono text-[11px] leading-relaxed outline-none"
                  />
                  <div className="flex justify-end border-t border-[var(--nx-surface-border)] p-2">
                    <button type="button" onClick={saveEditor} disabled={!editorDirty || selectedIsReadOnly} className="rounded-lg bg-[var(--nx-accent)] px-3 py-1.5 font-medium text-[var(--nx-text-on-accent)] disabled:opacity-40">
                      Save
                    </button>
                  </div>
                  {selectedIsReadOnly && (
                    <div className="border-t border-[var(--nx-surface-border)] px-3 py-2 text-[10px] text-[var(--nx-text-tertiary)]">
                      Read-only. Restore this file to edit it.
                    </div>
                  )}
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
            <button type="button" role="menuitem" disabled={contextTargets.some(isPathInTrash)} onClick={() => runContextAction('copy')} className="w-full rounded px-3 py-2 text-left hover:bg-[var(--nx-surface-glass)] disabled:opacity-40">
              COPY {contextTargets.length > 1 ? `(${contextTargets.length})` : ''}
            </button>
            <button type="button" role="menuitem" disabled={contextTargets.some(isPathInTrash)} onClick={() => runContextAction('cut')} className="w-full rounded px-3 py-2 text-left hover:bg-[var(--nx-surface-glass)] disabled:opacity-40">
              CUT {contextTargets.length > 1 ? `(${contextTargets.length})` : ''}
            </button>
            {contextTargets.length === 1 && (
              <button type="button" role="menuitem" disabled={isPathInTrash(contextMenu.path)} onClick={() => runContextAction('rename')} className="w-full rounded px-3 py-2 text-left hover:bg-[var(--nx-surface-glass)] disabled:opacity-40">RENAME</button>
            )}
            <button type="button" role="menuitem" disabled={isTrashLocation} onClick={() => runContextAction('delete')} className="w-full rounded px-3 py-2 text-left text-[var(--nx-accent-strong)] hover:bg-[var(--nx-surface-glass)] disabled:opacity-40">
              DELETE {contextTargets.length > 1 ? `(${contextTargets.length})` : ''}
            </button>
            <button type="button" role="menuitem" onClick={() => runContextAction('delete-permanently')} className="w-full rounded px-3 py-2 text-left text-rose-300 hover:bg-[var(--nx-surface-glass)]">
              DELETE PERMANENTLY {contextTargets.length > 1 ? `(${contextTargets.length})` : ''}
            </button>
            {contextDirectory && !isPathInTrash(contextDirectory) && (
              <>
                <div className="my-1 border-t border-[var(--nx-surface-border)]" />
                <div
                  className="relative"
                  onPointerEnter={() => setNewSubmenuOpen(true)}
                  onPointerLeave={() => setNewSubmenuOpen(false)}
                >
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={newSubmenuOpen}
                    onFocus={() => setNewSubmenuOpen(true)}
                    onClick={() => setNewSubmenuOpen(true)}
                    className="flex w-full items-center justify-between rounded px-3 py-2 text-left hover:bg-[var(--nx-surface-glass)]"
                  >
                    <span>NEW</span>
                    <span aria-hidden="true">›</span>
                  </button>
                  {newSubmenuOpen && (
                    <div
                      role="menu"
                      className="absolute top-0 z-[60] min-w-44 rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass-strong)] p-1 shadow-xl backdrop-blur-xl"
                      style={{
                        left: newSubmenuOpensLeft ? 'auto' : 'calc(100% - 4px)',
                        right: newSubmenuOpensLeft ? 'calc(100% - 4px)' : 'auto',
                      }}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => createInContextFolder('folder')}
                        className="w-full rounded px-3 py-2 text-left hover:bg-[var(--nx-surface-glass)]"
                      >
                        NEW FOLDER
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => createInContextFolder('text-file')}
                        className="w-full rounded px-3 py-2 text-left hover:bg-[var(--nx-surface-glass)]"
                      >
                        NEW TEXT FILE
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        ) : null}
        {clipboard &&
          (!contextMenu.path || tree[contextMenu.path]?.type === 'dir') &&
          !isPathInTrash(contextMenu.path ?? cwd) &&
          !clipboard.paths.some(isPathInTrash) && (
          <>
            {contextMenu.path && <div className="my-1 border-t border-[var(--nx-surface-border)]" />}
            <button
              type="button"
              role="menuitem"
              disabled={
                isPathInTrash(
                  contextMenu.path && tree[contextMenu.path]?.type === 'dir'
                    ? contextMenu.path
                    : cwd,
                )
              }
              onClick={() => {
                const destination = contextMenu.path && tree[contextMenu.path]?.type === 'dir'
                  ? contextMenu.path
                  : cwd
                setContextMenu(null)
                pasteClipboard(destination)
              }}
              className="w-full rounded px-3 py-2 text-left hover:bg-[var(--nx-surface-glass)]"
            >
              PASTE {clipboard.paths.length > 1 ? `(${clipboard.paths.length})` : ''}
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

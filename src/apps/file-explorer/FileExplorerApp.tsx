import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent as ReactDragEvent, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { OsIcon } from '../../components/icons/OsIcons'
import { DialogBox, type DialogKind } from '../../components/common/DialogBox'
import { getErrorMessage, reportAppError } from '../../errorHandling'
import {
  getLocationIcon,
  getLocationLabel,
  useExplorerSidebarPins,
} from '../../hooks/useExplorerSidebarPins'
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

function getFileExtension(name: string): string | null {
  const idx = name.lastIndexOf('.')
  if (idx <= 0 || idx === name.length - 1) return null
  return name.slice(idx + 1).toUpperCase().slice(0, 4)
}

function formatModifiedDate(timestamp: number | undefined): string {
  if (!timestamp) return '—'
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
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
  const {
    pinnedLocations,
    isPinned,
    pinLocation,
    unpinLocation,
    togglePinLocation,
    renameLocationLabel,
    moveLocation,
    reorderLocation,
    resetPinnedLocations,
  } = useExplorerSidebarPins()
  const [draggingSidebarPath, setDraggingSidebarPath] = useState<string | null>(null)
  const [sidebarDropTarget, setSidebarDropTarget] = useState<string | null>(null)
  const [sidebarPinZoneActive, setSidebarPinZoneActive] = useState(false)
  const [sidebarMenu, setSidebarMenu] = useState<{
    x: number
    y: number
    path: string | null
  } | null>(null)

  const sidebarItems = useMemo(
    () =>
      pinnedLocations
        .filter((loc) => tree[loc.path]?.type === 'dir')
        .map((loc) => ({
          path: loc.path,
          label: getLocationLabel(loc),
          icon: getLocationIcon(loc.path),
        })),
    [pinnedLocations, tree],
  )

  const [sortBy, setSortBy] = useState<'name' | 'size' | 'modified'>('name')
  const [sortAsc, setSortAsc] = useState(true)
  const [showHidden, setShowHidden] = useState(false)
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
  const searchInputRef = useRef<HTMLInputElement>(null)
  const explorerRef = useRef<HTMLDivElement>(null)
  const listPaneRef = useRef<HTMLDivElement>(null)
  const contextMenuRef = useRef<HTMLDivElement>(null)
  const sidebarMenuRef = useRef<HTMLDivElement>(null)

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
    if (!contextMenu && !sidebarMenu) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !contextMenuRef.current?.contains(event.target) &&
        !sidebarMenuRef.current?.contains(event.target)
      ) {
        setContextMenu(null)
        setSidebarMenu(null)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setContextMenu(null)
        setSidebarMenu(null)
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [contextMenu, sidebarMenu])

  const entries = useMemo(() => {
    const directChildren = getDirectChildren(tree, cwd)
    const all = cwd === TRASH_DIR
      ? directChildren.map((entry) => ({
          ...entry,
          name: entry.node.originalPath ? getBaseName(entry.node.originalPath) : entry.name,
        }))
      : directChildren
    const visible =
      cwd === TRASH_DIR || showHidden
        ? all
        : all.filter((entry) => !entry.name.startsWith('.'))
    const filtered = !search.trim()
      ? visible
      : visible.filter((entry) =>
          entry.name.toLowerCase().includes(search.trim().toLowerCase()),
        )

    return [...filtered].sort((a, b) => {
      // Folders always appear before files
      if (a.node.type !== b.node.type) {
        return a.node.type === 'dir' ? -1 : 1
      }
      let cmp: number
      if (sortBy === 'size') {
        const sizeA = a.node.size ?? a.node.content?.length ?? 0
        const sizeB = b.node.size ?? b.node.content?.length ?? 0
        cmp = sizeA - sizeB
      } else if (sortBy === 'modified') {
        cmp = (a.node.updatedAt ?? 0) - (b.node.updatedAt ?? 0)
      } else {
        cmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      }
      return sortAsc ? cmp : -cmp
    })
  }, [tree, cwd, search, showHidden, sortBy, sortAsc])

  const toggleSort = (column: 'name' | 'size' | 'modified') => {
    if (sortBy === column) {
      setSortAsc((prev) => !prev)
    } else {
      setSortBy(column)
      setSortAsc(column === 'name')
    }
  }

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

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault()
      searchInputRef.current?.focus()
      searchInputRef.current?.select()
      return
    }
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

  const openSidebarMenu = (event: ReactMouseEvent, path: string | null) => {
    event.preventDefault()
    event.stopPropagation()
    setContextMenu(null)
    const bounds = explorerRef.current?.getBoundingClientRect()
    if (!bounds) return
    const menuHeight = path ? 200 : 100
    const x = Math.max(8, Math.min(event.clientX - bounds.left, bounds.width - 190))
    const y = Math.max(8, Math.min(event.clientY - bounds.top, bounds.height - menuHeight))
    setSidebarMenu({ x, y, path })
  }

  const handleSidebarDrop = (event: ReactDragEvent<HTMLElement>) => {
    if (draggingSidebarPath) {
      event.preventDefault()
      event.stopPropagation()
      setDraggingSidebarPath(null)
      setSidebarDropTarget(null)
      return
    }
    const folderTarget = (event.target as HTMLElement).closest<HTMLElement>('[data-explorer-folder]')
    if (folderTarget) {
      handleDrop(event)
      return
    }
    const payload = readVfsDragPayload(event.dataTransfer)
    setSidebarPinZoneActive(false)
    setDragOverPath(null)
    if (!payload) return
    const dirPaths = payload.paths.filter((p) => tree[p]?.type === 'dir')
    if (dirPaths.length > 0) {
      event.preventDefault()
      event.stopPropagation()
      for (const dirPath of dirPaths) {
        pinLocation(dirPath)
      }
    }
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
        onContextMenu={(event) => openSidebarMenu(event, null)}
        onDragOver={(event) => {
          if (draggingSidebarPath) {
            event.preventDefault()
            event.dataTransfer.dropEffect = 'move'
            return
          }
          const folderTarget = (event.target as HTMLElement).closest<HTMLElement>('[data-explorer-folder]')
          if (folderTarget) {
            setSidebarPinZoneActive(false)
            handleDragOver(event)
            return
          }
          if (hasVfsDragPayload(event.dataTransfer)) {
            event.preventDefault()
            event.dataTransfer.dropEffect = 'link'
            setDragOverPath(null)
            setSidebarPinZoneActive(true)
          }
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setDragOverPath(null)
            setSidebarDropTarget(null)
            setSidebarPinZoneActive(false)
          }
        }}
        onDrop={handleSidebarDrop}
        className={`flex w-44 shrink-0 flex-col border-r border-[var(--nx-surface-border)] bg-[color-mix(in_srgb,var(--nx-inset-bg)_45%,transparent)] p-2 transition-colors ${
          sidebarPinZoneActive ? 'ring-2 ring-inset ring-[var(--nx-accent)]' : ''
        }`}
      >
        <div className="mb-1.5 flex items-center justify-between px-2 py-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--nx-text-tertiary)]">
            Locations
          </span>
          <button
            type="button"
            onClick={() => togglePinLocation(cwd)}
            title={isPinned(cwd) ? 'Unpin current folder' : 'Pin current folder'}
            className="flex h-5 w-5 items-center justify-center rounded text-xs text-[var(--nx-text-tertiary)] transition-colors hover:bg-[var(--nx-surface-glass)] hover:text-[var(--nx-text-primary)]"
          >
            {isPinned(cwd) ? '✓' : '+'}
          </button>
        </div>

        <div className="nx-scroll min-h-0 flex-1 space-y-0.5 overflow-y-auto">
          {sidebarItems.length === 0 ? (
            <div className="px-2 py-4 text-center text-[11px] text-[var(--nx-text-tertiary)]">
              No pinned folders.
              <button
                type="button"
                onClick={resetPinnedLocations}
                className="mt-2 block w-full rounded-lg border border-[var(--nx-surface-border)] px-2 py-1 text-[10px] text-[var(--nx-text-secondary)] hover:bg-[var(--nx-surface-glass)]"
              >
                Restore Defaults
              </button>
            </div>
          ) : (
            sidebarItems.map((item) => {
              const isCurrent = cwd === item.path
              const isDragTarget = dragOverPath === item.path || sidebarDropTarget === item.path
              return (
                <div
                  key={item.path}
                  draggable
                  onDragStart={(event) => {
                    setDraggingSidebarPath(item.path)
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.setData('text/plain', item.path)
                  }}
                  onDragOver={(event) => {
                    if (draggingSidebarPath && draggingSidebarPath !== item.path) {
                      event.preventDefault()
                      event.stopPropagation()
                      setSidebarDropTarget(item.path)
                    }
                  }}
                  onDrop={(event) => {
                    if (draggingSidebarPath && draggingSidebarPath !== item.path) {
                      event.preventDefault()
                      event.stopPropagation()
                      reorderLocation(draggingSidebarPath, item.path)
                      setDraggingSidebarPath(null)
                      setSidebarDropTarget(null)
                    }
                  }}
                  onDragEnd={() => {
                    setDraggingSidebarPath(null)
                    setSidebarDropTarget(null)
                  }}
                  onContextMenu={(event) => openSidebarMenu(event, item.path)}
                  className={`group flex items-center rounded-lg transition-colors ${
                    isCurrent
                      ? 'bg-[var(--nx-accent)] font-medium text-[var(--nx-text-on-accent)] shadow-sm'
                      : isDragTarget
                        ? 'bg-[var(--nx-surface-glass-strong)] ring-1 ring-[var(--nx-accent)]'
                        : 'text-[var(--nx-text-secondary)] hover:bg-[var(--nx-surface-glass)] hover:text-[var(--nx-text-primary)]'
                  } ${draggingSidebarPath === item.path ? 'opacity-45' : ''}`}
                >
                  <button
                    type="button"
                    data-explorer-folder={item.path}
                    onClick={() => navigate(item.path)}
                    title={item.path}
                    className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pl-2.5 pr-1 text-left"
                  >
                    <OsIcon name={item.icon} className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Unpin ${item.label}`}
                    title="Unpin from sidebar"
                    onClick={(event) => {
                      event.stopPropagation()
                      unpinLocation(item.path)
                    }}
                    className={`mr-1 flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] opacity-0 transition-opacity group-hover:opacity-100 ${
                      isCurrent ? 'hover:bg-black/15' : 'hover:bg-[var(--nx-surface-glass-strong)]'
                    }`}
                  >
                    &times;
                  </button>
                </div>
              )
            })
          )}
        </div>

        <button
          type="button"
          onClick={() => togglePinLocation(cwd)}
          className={`mt-2 flex shrink-0 items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] transition-colors ${
            sidebarPinZoneActive
              ? 'border-[var(--nx-accent)] bg-[color-mix(in_srgb,var(--nx-accent)_16%,transparent)] text-[var(--nx-accent-strong)]'
              : 'border-dashed border-[var(--nx-surface-border)] text-[var(--nx-text-tertiary)] hover:border-[var(--nx-surface-border-strong)] hover:text-[var(--nx-text-primary)]'
          }`}
        >
          <span>{sidebarPinZoneActive ? 'Drop folder to pin' : isPinned(cwd) ? 'Unpin this folder' : '+ Pin this folder'}</span>
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-1.5 border-b border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-2.5 py-1.5">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={goBack}
              disabled={historyIndex <= 0}
              className="flex h-7 w-7 items-center justify-center rounded-md text-sm transition-colors hover:bg-[var(--nx-surface-glass-strong)] disabled:opacity-30"
              title="Back"
            >
              &larr;
            </button>
            <button
              type="button"
              onClick={goForward}
              disabled={historyIndex >= history.length - 1}
              className="flex h-7 w-7 items-center justify-center rounded-md text-sm transition-colors hover:bg-[var(--nx-surface-glass-strong)] disabled:opacity-30"
              title="Forward"
            >
              &rarr;
            </button>
            <button
              type="button"
              onClick={up}
              disabled={cwd === '/'}
              className="flex h-7 w-7 items-center justify-center rounded-md text-sm transition-colors hover:bg-[var(--nx-surface-glass-strong)] disabled:opacity-30"
              title="Up one folder"
            >
              &uarr;
            </button>
          </div>

          <div className="flex min-w-0 flex-1 items-center justify-between overflow-hidden rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] px-2.5 py-1">
            <div className="flex min-w-0 items-center overflow-hidden">
              {breadcrumbs.map((crumb, index) => (
                <span key={`${crumb.path}-${index}`} className="flex min-w-0 items-center">
                  {index > 0 && <span className="px-1 text-[var(--nx-text-tertiary)]">&rsaquo;</span>}
                  <button
                    type="button"
                    onClick={() => navigate(crumb.path)}
                    className={`truncate rounded px-1 py-0.5 transition-colors hover:bg-[var(--nx-surface-glass)] hover:text-[var(--nx-accent-strong)] ${
                      index === breadcrumbs.length - 1 ? 'font-medium text-[var(--nx-text-primary)]' : 'text-[var(--nx-text-secondary)]'
                    }`}
                  >
                    {crumb.name}
                  </button>
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => togglePinLocation(cwd)}
              title={isPinned(cwd) ? 'Unpin current folder from sidebar' : 'Pin current folder to sidebar'}
              className={`ml-1.5 shrink-0 rounded px-1.5 py-0.5 text-[10px] transition-colors ${
                isPinned(cwd)
                  ? 'bg-[color-mix(in_srgb,var(--nx-accent)_18%,transparent)] text-[var(--nx-accent-strong)]'
                  : 'text-[var(--nx-text-tertiary)] hover:bg-[var(--nx-surface-glass)] hover:text-[var(--nx-text-primary)]'
              }`}
            >
              {isPinned(cwd) ? 'Pinned' : 'Pin'}
            </button>
          </div>

          <div className="relative flex items-center">
            <input
              ref={searchInputRef}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search (Ctrl+F)"
              className="w-36 rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] py-1 pl-2.5 pr-6 text-xs outline-none transition-colors focus:border-[var(--nx-accent)]"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch('')}
                className="absolute right-1.5 flex h-4 w-4 items-center justify-center rounded text-[11px] text-[var(--nx-text-tertiary)] hover:bg-[var(--nx-surface-glass)] hover:text-[var(--nx-text-primary)]"
              >
                &times;
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--nx-surface-border)] px-2.5 py-1.5">
          <button
            type="button"
            onClick={() => createFolder()}
            disabled={isTrashLocation}
            className="rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-2.5 py-1 font-medium transition-colors hover:bg-[var(--nx-surface-glass-strong)] disabled:opacity-40"
          >
            + Folder
          </button>
          <button
            type="button"
            onClick={() => createTextFile()}
            disabled={isTrashLocation}
            className="rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-2.5 py-1 font-medium transition-colors hover:bg-[var(--nx-surface-glass-strong)] disabled:opacity-40"
          >
            + File
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isTrashLocation}
            className="rounded-lg border border-[var(--nx-surface-border)] px-2.5 py-1 transition-colors hover:bg-[var(--nx-surface-glass)] disabled:opacity-40"
          >
            Import
          </button>
          <input ref={fileInputRef} type="file" multiple className="hidden" onChange={importFiles} />

          {selectedPaths.length > 1 && (
            <div className="ml-1 flex items-center gap-1 rounded-lg border border-[color-mix(in_srgb,var(--nx-accent)_40%,transparent)] bg-[color-mix(in_srgb,var(--nx-accent)_12%,transparent)] px-2 py-0.5 text-[11px]">
              <span className="font-medium text-[var(--nx-accent-strong)]">
                {selectedPaths.length} selected
              </span>
              <button type="button" onClick={() => copyPaths(selectedPaths)} disabled={isTrashLocation} className="rounded px-1.5 py-0.5 hover:bg-white/10 disabled:opacity-40">Copy</button>
              <button type="button" onClick={() => cutPaths(selectedPaths)} disabled={isTrashLocation} className="rounded px-1.5 py-0.5 hover:bg-white/10 disabled:opacity-40">Cut</button>
              <button
                type="button"
                onClick={() => isTrashLocation ? deletePermanentlyPaths(selectedPaths) : deletePaths(selectedPaths)}
                className="rounded px-1.5 py-0.5 text-rose-400 hover:bg-white/10"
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
                &times;
              </button>
            </div>
          )}

          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowHidden((prev) => !prev)}
              title="Toggle hidden files"
              className={`rounded-md px-2 py-1 text-[11px] transition-colors ${
                showHidden
                  ? 'bg-[color-mix(in_srgb,var(--nx-accent)_18%,transparent)] text-[var(--nx-accent-strong)]'
                  : 'text-[var(--nx-text-secondary)] hover:bg-[var(--nx-surface-glass)]'
              }`}
            >
              .*
            </button>
            <button
              type="button"
              onClick={() => toggleSort(sortBy)}
              title={`Sort by ${sortBy} (${sortAsc ? 'ascending' : 'descending'})`}
              className="rounded-md px-2 py-1 text-[11px] text-[var(--nx-text-secondary)] transition-colors hover:bg-[var(--nx-surface-glass)] hover:text-[var(--nx-text-primary)]"
            >
              Sort: {sortBy} {sortAsc ? '↑' : '↓'}
            </button>
            <button
              type="button"
              onClick={refresh}
              title="Refresh"
              className="rounded-md px-2 py-1 text-[var(--nx-text-secondary)] transition-colors hover:bg-[var(--nx-surface-glass)] hover:text-[var(--nx-text-primary)]"
            >
              Refresh
            </button>
            <div className="flex items-center rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] p-0.5">
              <button
                type="button"
                onClick={() => setView('grid')}
                className={`rounded-md px-2 py-0.5 text-[11px] transition-colors ${
                  view === 'grid'
                    ? 'bg-[var(--nx-accent)] font-medium text-[var(--nx-text-on-accent)]'
                    : 'text-[var(--nx-text-secondary)] hover:text-[var(--nx-text-primary)]'
                }`}
              >
                Grid
              </button>
              <button
                type="button"
                onClick={() => setView('list')}
                className={`rounded-md px-2 py-0.5 text-[11px] transition-colors ${
                  view === 'list'
                    ? 'bg-[var(--nx-accent)] font-medium text-[var(--nx-text-on-accent)]'
                    : 'text-[var(--nx-text-secondary)] hover:text-[var(--nx-text-primary)]'
                }`}
              >
                List
              </button>
            </div>
          </div>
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
              <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-[var(--nx-text-tertiary)]">
                <OsIcon name="folder" className="h-10 w-10 opacity-40" />
                <div>
                  <div className="text-sm font-medium text-[var(--nx-text-secondary)]">
                    {search ? 'No matching files or folders' : 'This folder is empty'}
                  </div>
                  <div className="mt-1 text-[11px]">
                    {search
                      ? 'Try a different search term or clear the filter.'
                      : isTrashLocation
                        ? 'Deleted items will appear here.'
                        : 'Create a folder, text file, or drag files here.'}
                  </div>
                </div>
                {search ? (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-3 py-1.5 text-xs text-[var(--nx-text-primary)] hover:bg-[var(--nx-surface-glass-strong)]"
                  >
                    Clear search
                  </button>
                ) : !isTrashLocation ? (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => createFolder()}
                      className="rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-3 py-1.5 text-xs text-[var(--nx-text-primary)] hover:bg-[var(--nx-surface-glass-strong)]"
                    >
                      + New Folder
                    </button>
                    <button
                      type="button"
                      onClick={() => createTextFile()}
                      className="rounded-lg border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-3 py-1.5 text-xs text-[var(--nx-text-primary)] hover:bg-[var(--nx-surface-glass-strong)]"
                    >
                      + New File
                    </button>
                  </div>
                ) : null}
              </div>
            ) : view === 'grid' ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(98px,1fr))] gap-2.5">
                {entries.map((entry) => {
                  const isSelected = selectedPaths.includes(entry.path)
                  const ext = entry.node.type === 'file' ? getFileExtension(entry.name) : null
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
                      className={`group relative flex min-h-[92px] min-w-0 flex-col items-center justify-start gap-1.5 rounded-xl border px-2 py-2.5 text-center transition-all duration-150 ${
                        isSelected
                          ? 'border-[var(--nx-accent)] bg-[color-mix(in_srgb,var(--nx-accent)_14%,transparent)] shadow-sm'
                          : dragOverPath === entry.path
                            ? 'border-[var(--nx-accent)] bg-[var(--nx-surface-glass-strong)]'
                            : 'border-transparent hover:-translate-y-0.5 hover:border-[var(--nx-surface-border)] hover:bg-[var(--nx-surface-glass)]'
                      }`}
                    >
                      <div className="relative">
                        <OsIcon
                          name={entry.node.type === 'dir' ? 'folder' : 'notepad'}
                          className="h-8 w-8 shrink-0 text-[var(--nx-accent-strong)]"
                        />
                        {ext && (
                          <span className="absolute -bottom-1 -right-2 rounded bg-[var(--nx-panel-bg-solid)] px-1 py-0.2 font-mono text-[8px] font-semibold text-[var(--nx-text-secondary)] ring-1 ring-[var(--nx-surface-border)]">
                            {ext}
                          </span>
                        )}
                      </div>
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
                <div className="mb-1 grid grid-cols-[28px_minmax(0,1fr)_120px_76px] items-center border-b border-[var(--nx-surface-border)] px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--nx-text-tertiary)]">
                  <span />
                  <button
                    type="button"
                    onClick={() => toggleSort('name')}
                    className="flex items-center gap-1 text-left hover:text-[var(--nx-text-primary)]"
                  >
                    <span>Name</span>
                    {sortBy === 'name' && <span>{sortAsc ? '↑' : '↓'}</span>}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSort('modified')}
                    className="hidden items-center justify-end gap-1 text-right hover:text-[var(--nx-text-primary)] sm:flex"
                  >
                    <span>Modified</span>
                    {sortBy === 'modified' && <span>{sortAsc ? '↑' : '↓'}</span>}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSort('size')}
                    className="flex items-center justify-end gap-1 text-right hover:text-[var(--nx-text-primary)]"
                  >
                    <span>Size</span>
                    {sortBy === 'size' && <span>{sortAsc ? '↑' : '↓'}</span>}
                  </button>
                </div>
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
                      className={`grid w-full grid-cols-[28px_minmax(0,1fr)_76px] items-center rounded-lg px-2 py-1.5 text-left transition-colors sm:grid-cols-[28px_minmax(0,1fr)_120px_76px] ${
                        isSelected
                          ? 'bg-[color-mix(in_srgb,var(--nx-accent)_16%,transparent)] ring-1 ring-[color-mix(in_srgb,var(--nx-accent)_50%,transparent)]'
                          : dragOverPath === entry.path
                            ? 'bg-[var(--nx-surface-glass-strong)] ring-1 ring-[var(--nx-accent)]'
                            : 'hover:bg-[var(--nx-surface-glass)]'
                      }`}
                    >
                      <OsIcon name={entry.node.type === 'dir' ? 'folder' : 'notepad'} className="h-4 w-4 text-[var(--nx-accent-strong)]" />
                      <div className="min-w-0 pr-2">
                        <span className="block truncate">{entry.name}</span>
                        {cwd === TRASH_DIR && (
                          <span className="block truncate text-[9px] text-[var(--nx-text-tertiary)]">
                            {entry.node.originalPath
                              ? `${getParentPath(entry.node.originalPath)} · ${new Date(entry.node.updatedAt).toLocaleString()}`
                              : `Unknown location · ${new Date(entry.node.updatedAt).toLocaleString()}`}
                          </span>
                        )}
                      </div>
                      <span className="hidden text-right text-[11px] text-[var(--nx-text-tertiary)] sm:block">
                        {formatModifiedDate(entry.node.updatedAt)}
                      </span>
                      <span className="text-right text-[11px] text-[var(--nx-text-tertiary)]">
                        {entry.node.type === 'dir' ? 'Folder' : formatSize(entry.node)}
                      </span>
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
            <aside className="flex w-56 shrink-0 flex-col border-l border-[var(--nx-surface-border)] bg-[color-mix(in_srgb,var(--nx-inset-bg)_35%,transparent)]">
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
                    value={editorDirty ? editorContent : selectedNode.content ?? ''}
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

        {/* Status Bar */}
        <div className="flex h-6 shrink-0 items-center justify-between border-t border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-3 text-[11px] text-[var(--nx-text-tertiary)] select-none">
          <div className="flex items-center gap-2">
            <span>
              {entries.length} {entries.length === 1 ? 'item' : 'items'}
            </span>
            {selectedPaths.length > 0 && (
              <span>
                · {selectedPaths.length} selected
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {clipboard && !isTrashLocation && (
              <button
                type="button"
                onClick={() => pasteClipboard(cwd)}
                className="rounded bg-[color-mix(in_srgb,var(--nx-accent)_16%,transparent)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--nx-accent-strong)] hover:bg-[color-mix(in_srgb,var(--nx-accent)_26%,transparent)]"
              >
                Paste {clipboard.paths.length} {clipboard.mode === 'cut' ? '(moved)' : ''}
              </button>
            )}
            <span className="hidden sm:inline">Ctrl+F Search · Del Trash</span>
          </div>
        </div>
      </div>
    {contextMenu && (
      <div
        ref={contextMenuRef}
        role="menu"
        aria-label="File actions"
        className="absolute z-50 min-w-48 rounded-xl border border-[var(--nx-surface-border-strong)] bg-[var(--nx-panel-bg)] p-1 shadow-2xl backdrop-blur-xl"
        style={{ left: contextMenu.x, top: contextMenu.y }}
      >
        {contextMenu.path ? (
          <>
            <button type="button" role="menuitem" disabled={contextTargets.some(isPathInTrash)} onClick={() => runContextAction('copy')} className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left hover:bg-[var(--nx-surface-glass-strong)] disabled:opacity-40">
              <span>Copy {contextTargets.length > 1 ? `(${contextTargets.length})` : ''}</span>
              <span className="text-[10px] text-[var(--nx-text-tertiary)]">Ctrl+C</span>
            </button>
            <button type="button" role="menuitem" disabled={contextTargets.some(isPathInTrash)} onClick={() => runContextAction('cut')} className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left hover:bg-[var(--nx-surface-glass-strong)] disabled:opacity-40">
              <span>Cut {contextTargets.length > 1 ? `(${contextTargets.length})` : ''}</span>
              <span className="text-[10px] text-[var(--nx-text-tertiary)]">Ctrl+X</span>
            </button>
            {contextTargets.length === 1 && (
              <button type="button" role="menuitem" disabled={isPathInTrash(contextMenu.path)} onClick={() => runContextAction('rename')} className="w-full rounded-lg px-3 py-1.5 text-left hover:bg-[var(--nx-surface-glass-strong)] disabled:opacity-40">
                Rename
              </button>
            )}
            <button type="button" role="menuitem" disabled={isTrashLocation} onClick={() => runContextAction('delete')} className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-[var(--nx-accent-strong)] hover:bg-[var(--nx-surface-glass-strong)] disabled:opacity-40">
              <span>Move to Trash {contextTargets.length > 1 ? `(${contextTargets.length})` : ''}</span>
              <span className="text-[10px] text-[var(--nx-text-tertiary)]">Del</span>
            </button>
            <button type="button" role="menuitem" onClick={() => runContextAction('delete-permanently')} className="w-full rounded-lg px-3 py-1.5 text-left text-rose-400 hover:bg-[var(--nx-surface-glass-strong)]">
              Delete Permanently {contextTargets.length > 1 ? `(${contextTargets.length})` : ''}
            </button>
            {contextDirectory && !isPathInTrash(contextDirectory) && (
              <>
                <div className="my-1 border-t border-[var(--nx-surface-border)]" />
                {contextTargets.length === 1 && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      togglePinLocation(contextDirectory)
                      setContextMenu(null)
                    }}
                    className="w-full rounded-lg px-3 py-1.5 text-left hover:bg-[var(--nx-surface-glass-strong)]"
                  >
                    {isPinned(contextDirectory) ? 'Unpin from Sidebar' : 'Pin to Sidebar'}
                  </button>
                )}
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
                    className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left hover:bg-[var(--nx-surface-glass-strong)]"
                  >
                    <span>New</span>
                    <span aria-hidden="true">&rsaquo;</span>
                  </button>
                  {newSubmenuOpen && (
                    <div
                      role="menu"
                      className="absolute top-0 z-[60] min-w-44 rounded-xl border border-[var(--nx-surface-border-strong)] bg-[var(--nx-panel-bg)] p-1 shadow-2xl backdrop-blur-xl"
                      style={{
                        left: newSubmenuOpensLeft ? 'auto' : 'calc(100% - 4px)',
                        right: newSubmenuOpensLeft ? 'calc(100% - 4px)' : 'auto',
                      }}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => createInContextFolder('folder')}
                        className="w-full rounded-lg px-3 py-1.5 text-left hover:bg-[var(--nx-surface-glass-strong)]"
                      >
                        New Folder
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => createInContextFolder('text-file')}
                        className="w-full rounded-lg px-3 py-1.5 text-left hover:bg-[var(--nx-surface-glass-strong)]"
                      >
                        New Text File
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
              className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left hover:bg-[var(--nx-surface-glass-strong)]"
            >
              <span>Paste {clipboard.paths.length > 1 ? `(${clipboard.paths.length})` : ''}</span>
              <span className="text-[10px] text-[var(--nx-text-tertiary)]">Ctrl+V</span>
            </button>
          </>
        )}
      </div>
    )}
    {sidebarMenu && (
      <div
        ref={sidebarMenuRef}
        role="menu"
        aria-label="Sidebar location actions"
        className="nx-flyout-in absolute z-50 min-w-48 rounded-xl border border-[var(--nx-surface-border-strong)] bg-[var(--nx-panel-bg)] p-1 shadow-2xl backdrop-blur-xl"
        style={{ left: sidebarMenu.x, top: sidebarMenu.y }}
      >
        {sidebarMenu.path ? (
          <>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                navigate(sidebarMenu.path!)
                setSidebarMenu(null)
              }}
              className="w-full rounded-lg px-3 py-1.5 text-left hover:bg-[var(--nx-surface-glass-strong)]"
            >
              Open
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const targetPath = sidebarMenu.path!
                const currentItem = sidebarItems.find((item) => item.path === targetPath)
                setSidebarMenu(null)
                setDialog({
                  open: true,
                  kind: 'input',
                  title: 'Rename sidebar label',
                  message: `Custom label for ${targetPath}:`,
                  defaultValue: currentItem?.label ?? getBaseName(targetPath),
                  confirmLabel: 'Save',
                  onConfirm: (value) => {
                    closeDialog()
                    if (value !== undefined) renameLocationLabel(targetPath, value)
                  },
                })
              }}
              className="w-full rounded-lg px-3 py-1.5 text-left hover:bg-[var(--nx-surface-glass-strong)]"
            >
              Rename Label
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                moveLocation(sidebarMenu.path!, -1)
                setSidebarMenu(null)
              }}
              className="w-full rounded-lg px-3 py-1.5 text-left hover:bg-[var(--nx-surface-glass-strong)]"
            >
              Move Up
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                moveLocation(sidebarMenu.path!, 1)
                setSidebarMenu(null)
              }}
              className="w-full rounded-lg px-3 py-1.5 text-left hover:bg-[var(--nx-surface-glass-strong)]"
            >
              Move Down
            </button>
            <div className="my-1 border-t border-[var(--nx-surface-border)]" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                unpinLocation(sidebarMenu.path!)
                setSidebarMenu(null)
              }}
              className="w-full rounded-lg px-3 py-1.5 text-left text-rose-400 hover:bg-[var(--nx-surface-glass-strong)]"
            >
              Unpin from Sidebar
            </button>
          </>
        ) : (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              togglePinLocation(cwd)
              setSidebarMenu(null)
            }}
            className="w-full rounded-lg px-3 py-1.5 text-left hover:bg-[var(--nx-surface-glass-strong)]"
          >
            {isPinned(cwd) ? 'Unpin Current Folder' : 'Pin Current Folder'}
          </button>
        )}
        <div className="my-1 border-t border-[var(--nx-surface-border)]" />
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            resetPinnedLocations()
            setSidebarMenu(null)
          }}
          className="w-full rounded-lg px-3 py-1.5 text-left hover:bg-[var(--nx-surface-glass-strong)]"
        >
          Reset Default Locations
        </button>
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

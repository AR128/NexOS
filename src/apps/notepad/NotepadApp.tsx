import { useCallback, useEffect, useRef, useState } from 'react'
import { DialogBox } from '../../components/common/DialogBox'
import { getErrorMessage, reportAppError } from '../../errorHandling'
import { notifyStorageFailure } from '../../storage/indexedDb'
import { createFile, getAvailableFileName, getBaseName, HOME_DIR, isPathInTrash, loadVfs, writeFile } from '../../vfs/fileSystem'
import {
  DEFAULT_NOTEPAD_SETTINGS,
  loadNotepadSettings,
  saveNotepadSettings,
  type NotepadSettings,
} from './notepadSettings'
import { VirtualFilePicker } from './VirtualFilePicker'

interface NotepadAppProps {
  filePath?: string
}

export function NotepadApp({ filePath }: NotepadAppProps) {
  const [content, setContent] = useState(() => {
    const initialTree = loadVfs()
    return filePath && initialTree[filePath]?.type === 'file'
      ? initialTree[filePath].content ?? ''
      : ''
  })
  const [currentPath, setCurrentPath] = useState(filePath)
  const [dirty, setDirty] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settings, setSettings] = useState<NotepadSettings>(DEFAULT_NOTEPAD_SETTINGS)
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [settingsPersistReady, setSettingsPersistReady] = useState(false)
  const [saveAsOpen, setSaveAsOpen] = useState(false)
  const [openFilePicker, setOpenFilePicker] = useState(false)
  const [dialog, setDialog] = useState<{
    kind: 'confirm' | 'message'
    title: string
    message: string
    onConfirm: () => void
  } | null>(null)
  const [cursorLine, setCursorLine] = useState(1)
  const [cursorColumn, setCursorColumn] = useState(1)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const lineNumbersRef = useRef<HTMLDivElement>(null)
  const isReadOnly = isPathInTrash(currentPath)

  const showOperationError = useCallback((source: string, title: string, error: unknown) => {
    reportAppError(error, source)
    setDialog({
      kind: 'message',
      title,
      message: getErrorMessage(error),
      onConfirm: () => setDialog(null),
    })
  }, [])

  useEffect(() => {
    let active = true
    void loadNotepadSettings()
      .then((loaded) => {
        if (active) {
          setSettings(loaded)
          setSettingsPersistReady(true)
        }
      })
      .catch((error: unknown) => notifyStorageFailure(error))
      .finally(() => {
        if (active) setSettingsLoaded(true)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (settingsLoaded && settingsPersistReady) saveNotepadSettings(settings)
  }, [settings, settingsLoaded, settingsPersistReady])

  const saveFile = useCallback(() => {
    if (isPathInTrash(currentPath)) {
      setDialog({
        kind: 'message',
        title: 'Read-only file',
        message: 'Restore this file from the Recycle Bin before editing it.',
        onConfirm: () => setDialog(null),
      })
      return
    }

    try {
      const tree = loadVfs()
      if (currentPath) {
        if (writeFile(tree, currentPath, content)) {
          setDirty(false)
        } else {
          setDialog({
            kind: 'message',
            title: 'Unable to save file',
            message: 'This file no longer exists in the NexOS filesystem. Use Save As to create a copy.',
            onConfirm: () => setDialog(null),
          })
        }
        return
      }
      setSaveAsOpen(true)
    } catch (error) {
      showOperationError('Notepad save', 'Unable to save file', error)
    }
  }, [content, currentPath, showOperationError])

  useEffect(() => {
    if (!settingsLoaded || !settings.autoSave || !dirty || !currentPath || isReadOnly) return

    const timeout = window.setTimeout(() => {
      try {
        const tree = loadVfs()
        if (writeFile(tree, currentPath, content)) {
          setDirty(false)
        } else {
          setDialog({
            kind: 'message',
            title: 'Unable to save file',
            message: 'This file no longer exists in the NexOS filesystem. Use Save As to create a copy.',
            onConfirm: () => setDialog(null),
          })
        }
      } catch (error) {
        showOperationError('Notepad auto save', 'Unable to save file', error)
      }
    }, 600)

    return () => window.clearTimeout(timeout)
  }, [content, currentPath, dirty, isReadOnly, settings.autoSave, settingsLoaded, showOperationError])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        saveFile()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [saveFile])

  const saveAs = (directory: string, name: string) => {
    if (isPathInTrash(currentPath)) {
      setSaveAsOpen(false)
      setDialog({
        kind: 'message',
        title: 'Read-only file',
        message: 'Restore this file from the Recycle Bin before saving changes.',
        onConfirm: () => setDialog(null),
      })
      return
    }

    try {
      setSaveAsOpen(false)
      const tree = loadVfs()
      const path = `${directory === '/' ? '' : directory}/${name}`
      const existing = tree[path]
      if (existing) {
        if (existing.type === 'dir') {
          setDialog({
            kind: 'message',
            title: 'Unable to save file',
            message: 'A folder with that name already exists in the selected location.',
            onConfirm: () => setDialog(null),
          })
          return
        }
        setDialog({
          kind: 'confirm',
          title: 'Replace existing file?',
          message: `${name} already exists in this folder. Replace its contents?`,
          onConfirm: () => {
            try {
              const latest = loadVfs()
              if (writeFile(latest, path, content)) {
                setCurrentPath(path)
                setDirty(false)
              } else {
                setDialog({
                  kind: 'message',
                  title: 'Unable to save file',
                  message: 'The existing file could not be updated.',
                  onConfirm: () => setDialog(null),
                })
              }
            } catch (error) {
              showOperationError('Notepad save', 'Unable to replace file', error)
            }
          },
        })
        return
      }

      const created = createFile(tree, directory, name, content, 'text/plain')
      if (!created) {
        setDialog({
          kind: 'message',
          title: 'Unable to save file',
          message: 'The file could not be created in the selected folder.',
          onConfirm: () => setDialog(null),
        })
        return
      }
      setCurrentPath(created)
      setDirty(false)
    } catch (error) {
      showOperationError('Notepad save', 'Unable to save file', error)
    }
  }

  const openFile = (path: string) => {
    if (dirty) {
      setDialog({
        kind: 'confirm',
        title: 'Discard unsaved changes?',
        message: 'Your current edits have not been saved. Open another file and discard them?',
        onConfirm: () => {
          const tree = loadVfs()
          const node = tree[path]
          if (node?.type === 'file') {
            setContent(node.content ?? '')
            setCurrentPath(path)
            setDirty(false)
          }
        },
      })
      return
    }
    const tree = loadVfs()
    const node = tree[path]
    if (!node || node.type !== 'file') {
      setDialog({
        kind: 'message',
        title: 'Unable to open file',
        message: 'The selected file is no longer available in the NexOS filesystem.',
        onConfirm: () => setDialog(null),
      })
      return
    }
    setContent(node.content ?? '')
    setCurrentPath(path)
    setDirty(false)
  }

  const newFile = () => {
    if (dirty) {
      setDialog({
        kind: 'confirm',
        title: 'Discard unsaved changes?',
        message: 'Your current edits have not been saved. Create a new file and discard them?',
        onConfirm: () => {
          setContent('')
          setCurrentPath(undefined)
          setDirty(false)
        },
      })
      return
    }
    setContent('')
    setCurrentPath(undefined)
    setDirty(false)
  }

  const lineCount = content ? content.split('\n').length : 1
  const words = content.trim() ? content.trim().split(/\s+/).length : 0

  const updateCursor = () => {
    const textarea = textareaRef.current
    if (!textarea) return
    const before = content.slice(0, textarea.selectionStart)
    const lines = before.split('\n')
    setCursorLine(lines.length)
    setCursorColumn(lines[lines.length - 1].length + 1)
  }

  const updateSetting = <K extends keyof NotepadSettings>(key: K, value: NotepadSettings[K]) => {
    setSettings((current) => ({ ...current, [key]: value }))
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col text-[var(--nx-text-primary)]">
      <div className="flex items-center gap-1 border-b border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-2.5 py-1.5">
        <button type="button" onClick={() => setOpenFilePicker(true)} className="rounded-md px-2.5 py-1 text-xs transition-colors hover:bg-[var(--nx-surface-glass-strong)]">
          Open
        </button>
        <button type="button" onClick={newFile} className="rounded-md px-2.5 py-1 text-xs transition-colors hover:bg-[var(--nx-surface-glass-strong)]">
          New
        </button>
        <button type="button" onClick={saveFile} disabled={isReadOnly} className="rounded-md px-2.5 py-1 text-xs font-medium transition-colors hover:bg-[var(--nx-surface-glass-strong)] disabled:opacity-40">
          Save
        </button>
        <button type="button" onClick={() => setSaveAsOpen(true)} disabled={isReadOnly} className="rounded-md px-2.5 py-1 text-xs transition-colors hover:bg-[var(--nx-surface-glass-strong)] disabled:opacity-40">
          Save As
        </button>
        <div className="mx-1.5 h-4 w-px bg-[var(--nx-surface-border)]" />
        <span className="truncate font-mono text-[11px] text-[var(--nx-text-secondary)]">
          {currentPath ? currentPath : 'Untitled'}
        </span>
        {dirty && (
          <span className="shrink-0 rounded-full bg-[color-mix(in_srgb,var(--nx-accent)_18%,transparent)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--nx-accent-strong)]">
            Unsaved
          </span>
        )}
        {isReadOnly && (
          <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-300">
            Read-only · restore to edit
          </span>
        )}
        <button
          type="button"
          onClick={() => setSettingsOpen((open) => !open)}
          className={`ml-auto rounded-md px-2.5 py-1 text-xs transition-colors ${
            settingsOpen
              ? 'bg-[var(--nx-accent)] font-medium text-[var(--nx-text-on-accent)]'
              : 'hover:bg-[var(--nx-surface-glass-strong)]'
          }`}
        >
          Settings
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        {settings.lineNumbers && (
          <div
            ref={lineNumbersRef}
            style={{ fontSize: settings.fontSize }}
            className="select-none overflow-hidden border-r border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] px-2.5 py-3 text-right font-mono leading-[1.55] text-[var(--nx-text-tertiary)]"
            aria-hidden="true"
          >
            {Array.from({ length: lineCount }, (_, index) => (
              <div key={index}>{index + 1}</div>
            ))}
          </div>
        )}
        <textarea
          ref={textareaRef}
          value={content}
          readOnly={isReadOnly}
          onFocus={() => setSettingsOpen(false)}
          onScroll={(event) => {
            if (lineNumbersRef.current) {
              lineNumbersRef.current.scrollTop = event.currentTarget.scrollTop
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Tab' && !isReadOnly) {
              event.preventDefault()
              const target = event.currentTarget
              const start = target.selectionStart
              const end = target.selectionEnd
              const spaces = ' '.repeat(settings.tabSize)
              const next = `${content.slice(0, start)}${spaces}${content.slice(end)}`
              setContent(next)
              setDirty(true)
              window.requestAnimationFrame(() => {
                target.selectionStart = target.selectionEnd = start + spaces.length
                updateCursor()
              })
            }
          }}
          onChange={(event) => {
            setContent(event.target.value)
            setDirty(true)
          }}
          onClick={updateCursor}
          onKeyUp={updateCursor}
          onSelect={updateCursor}
          spellCheck
          wrap={settings.wordWrap ? 'soft' : 'off'}
          style={{ fontSize: settings.fontSize, tabSize: settings.tabSize }}
          className={`nx-scroll flex-1 resize-none bg-transparent px-4 py-3 font-mono leading-[1.55] text-[var(--nx-text-primary)] outline-none ${isReadOnly ? 'cursor-default' : ''}`}
        />
      </div>

      {settings.showStatusBar && (
        <div className="flex items-center justify-between border-t border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-3 py-1 text-[11px] text-[var(--nx-text-tertiary)] select-none">
          <span>{words} words · {lineCount} lines · {content.length} chars</span>
          <span className="font-mono">Ln {cursorLine}, Col {cursorColumn}</span>
        </div>
      )}

      {settingsOpen && (
        <aside className="nx-flyout-in absolute right-2 top-11 z-20 w-56 rounded-xl border border-[var(--nx-surface-border-strong)] bg-[var(--nx-panel-bg)] p-3.5 shadow-2xl backdrop-blur-xl">
          <div className="mb-3 text-xs font-semibold">Notepad settings</div>
          <label className="flex cursor-pointer items-center justify-between py-1.5 text-xs">
            <span>Word wrap</span>
            <input type="checkbox" checked={settings.wordWrap} onChange={(event) => updateSetting('wordWrap', event.target.checked)} />
          </label>
          <label className="flex cursor-pointer items-center justify-between py-1.5 text-xs">
            <span>Status bar</span>
            <input type="checkbox" checked={settings.showStatusBar} onChange={(event) => updateSetting('showStatusBar', event.target.checked)} />
          </label>
          <label className="flex cursor-pointer items-center justify-between py-1.5 text-xs">
            <span>Line numbers</span>
            <input type="checkbox" checked={settings.lineNumbers} onChange={(event) => updateSetting('lineNumbers', event.target.checked)} />
          </label>
          <label className="flex cursor-pointer items-center justify-between py-1.5 text-xs">
            <span>Auto save</span>
            <input type="checkbox" checked={settings.autoSave} onChange={(event) => updateSetting('autoSave', event.target.checked)} />
          </label>
          <p className="text-[10px] leading-relaxed text-[var(--nx-text-tertiary)]">
            Saves edits to the current file after a short pause. Untitled files still need to be saved manually.
          </p>
          <label className="mt-2 flex items-center justify-between text-xs">
            <span>Font size</span>
            <input
              type="number"
              min={10}
              max={24}
              value={settings.fontSize}
              onChange={(event) => updateSetting('fontSize', Math.min(24, Math.max(10, Number(event.target.value))))}
              className="w-16 rounded border border-[var(--nx-surface-border)] bg-[var(--nx-inset-bg)] px-2 py-1"
            />
          </label>
          <label className="mt-2 flex items-center justify-between text-xs">
            <span>Tab size</span>
            <select
              value={settings.tabSize}
              onChange={(event) => updateSetting('tabSize', Number(event.target.value))}
              className="rounded border border-[var(--nx-surface-border)] bg-[var(--nx-panel-bg-solid)] px-2 py-1"
            >
              <option value={2}>2</option>
              <option value={4}>4</option>
              <option value={8}>8</option>
            </select>
          </label>
        </aside>
      )}

      {openFilePicker && (
        <VirtualFilePicker
          mode="open"
          initialDirectory={currentPath ? currentPath.slice(0, currentPath.lastIndexOf('/')) || '/' : undefined}
          onOpen={(path) => {
            setOpenFilePicker(false)
            openFile(path)
          }}
          onSave={() => undefined}
          onCancel={() => setOpenFilePicker(false)}
        />
      )}
      {saveAsOpen && (
        <VirtualFilePicker
          mode="save"
          initialDirectory={currentPath ? currentPath.slice(0, currentPath.lastIndexOf('/')) || '/' : undefined}
          initialFileName={
            currentPath
              ? getBaseName(currentPath)
              : getAvailableFileName(loadVfs(), HOME_DIR, 'Untitled.txt')
          }
          onOpen={() => undefined}
          onSave={saveAs}
          onCancel={() => setSaveAsOpen(false)}
        />
      )}
      <DialogBox
        open={dialog !== null}
        kind={dialog?.kind ?? 'message'}
        title={dialog?.title ?? ''}
        message={dialog?.message}
        confirmLabel={dialog?.kind === 'confirm' ? 'Continue' : 'OK'}
        onConfirm={() => {
          const confirm = dialog?.onConfirm
          setDialog(null)
          confirm?.()
        }}
        onCancel={() => {
          setDialog(null)
        }}
      />
    </div>
  )
}

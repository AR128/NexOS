import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getErrorMessage, reportAppError } from '../../errorHandling'
import type { AppId, ThemeMode, ThemeSettings, WallpaperPreset } from '../../types/os'
import { logSystemEvent } from '../../utils/devLogger'
import type { ShellResult } from './shellEngine'
import { useWindowDragHandlers } from '../../components/windows/WindowDragContext'
import {
  executeShellCommand,
  formatPromptPath,
  getAutocompleteCandidates,
  loadVfs,
  saveVfs,
} from './shellEngine'

interface TerminalAppProps {
  settings: ThemeSettings
  onSetTheme: (theme: ThemeMode) => void
  onSetWallpaper: (wallpaper: WallpaperPreset) => void
  onOpenApp: (appId: AppId) => void
  onCloseTerminal: () => void
  onMinimizeWindow: () => void
  onToggleMaximizeWindow: () => void
  isWindowMaximized: boolean
}

interface TerminalTab {
  id: number
  label: string
  subtitle?: string
}

interface NanoEditorState {
  filePath: string
  lines: string[]
  cursorRow: number
  cursorColumn: number
  modified: boolean
  mode: 'editing' | 'confirm-exit' | 'help'
  message: string
}

interface SearchMatch {
  row: number
  col: number
  length: number
}

interface ContextMenuState {
  x: number
  y: number
  hasSelection: boolean
}

const DEFAULT_FONT_SIZE = 13
const MIN_FONT_SIZE = 10
const MAX_FONT_SIZE = 22
const ESC = String.fromCharCode(0x1b)
const ANSI_CSI_RE = new RegExp(`${ESC}\\[[0-9;]*[A-Za-z]`, 'g')
const ANSI_CSI_SPLIT_RE = new RegExp(`(${ESC}\\[[0-9;]*[A-Za-z])`, 'g')

function stripAnsi(text: string): string {
  return text.replace(ANSI_CSI_RE, '')
}

/**
 * Wraps a single line of ANSI-styled text at word boundaries to fit within `maxCols`.
 * Preserves ANSI SGR color/style codes across wrapped lines and falls back to
 * character-level wrapping only for single tokens wider than `maxCols`.
 */
function wrapAnsiLine(text: string, maxCols: number): string[] {
  if (maxCols <= 1 || !text) return [text]
  if (stripAnsi(text).length <= maxCols) return [text]

  const result: string[] = []
  let currentLine = ''
  let currentWidth = 0
  let activeSgr = ''

  const pushCurrentLine = () => {
    result.push(activeSgr ? `${currentLine}\x1b[0m` : currentLine)
    currentLine = activeSgr
    currentWidth = 0
  }

  // Split text into ANSI escape sequences and plain text chunks
  const parts = text.split(ANSI_CSI_SPLIT_RE)

  for (const part of parts) {
    if (!part) continue
    if (part.startsWith('\x1b[')) {
      currentLine += part
      if (part === '\x1b[0m' || part === '\x1b[m') {
        activeSgr = ''
      } else if (part.endsWith('m')) {
        activeSgr += part
      }
      continue
    }

    // Tokenize plain text into whitespace runs and non-whitespace words
    const tokens = part.match(/\s+|[^\s]+/g) ?? []
    for (const token of tokens) {
      const isSpace = /^\s+$/.test(token)
      const chars = Array.from(token)

      if (isSpace) {
        if (currentWidth === 0) continue
        if (currentWidth + chars.length <= maxCols) {
          currentLine += token
          currentWidth += chars.length
        } else {
          pushCurrentLine()
        }
        continue
      }

      // Word fits on the remaining space of the current line
      if (currentWidth + chars.length <= maxCols) {
        currentLine += token
        currentWidth += chars.length
        continue
      }

      // Word fits on a fresh line
      if (chars.length <= maxCols) {
        if (currentWidth > 0) pushCurrentLine()
        currentLine += token
        currentWidth += chars.length
        continue
      }

      // Word itself exceeds maxCols: fill current line or start fresh, then split
      if (currentWidth > 0) pushCurrentLine()
      let offset = 0
      while (offset < chars.length) {
        const remaining = maxCols - currentWidth
        const slice = chars.slice(offset, offset + remaining).join('')
        currentLine += slice
        currentWidth += slice.length
        offset += slice.length
        if (offset < chars.length) {
          pushCurrentLine()
        }
      }
    }
  }

  if (currentWidth > 0 || result.length === 0) {
    result.push(currentLine)
  }

  return result
}

export function TerminalApp(props: TerminalAppProps) {
  const windowDragHandlers = useWindowDragHandlers()
  const [tabs, setTabs] = useState<TerminalTab[]>([{ id: 1, label: 'Terminal 1', subtitle: '~' }])
  const [activeTabId, setActiveTabId] = useState(1)
  const [fontSize, setFontSize] = useState(DEFAULT_FONT_SIZE)
  const nextTabIdRef = useRef(2)
  const sessionActionsRef = useRef(
    new Map<number, { toggleSearch: () => void; clear: () => void }>(),
  )

  const addTab = useCallback(() => {
    const id = nextTabIdRef.current++
    setTabs((currentTabs) => [...currentTabs, { id, label: `Terminal ${id}`, subtitle: '~' }])
    setActiveTabId(id)
  }, [])

  const closeTab = useCallback(
    (id: number) => {
      setTabs((currentTabs) => {
        const tabIndex = currentTabs.findIndex((tab) => tab.id === id)
        if (tabIndex < 0) return currentTabs
        if (currentTabs.length === 1) {
          props.onCloseTerminal()
          return currentTabs
        }

        const remainingTabs = currentTabs.filter((tab) => tab.id !== id)
        if (activeTabId === id) {
          setActiveTabId(remainingTabs[Math.max(0, tabIndex - 1)].id)
        }
        return remainingTabs
      })
    },
    [activeTabId, props],
  )

  const updateTabSubtitle = useCallback((id: number, subtitle: string) => {
    setTabs((currentTabs) =>
      currentTabs.map((tab) => (tab.id === id && tab.subtitle !== subtitle ? { ...tab, subtitle } : tab)),
    )
  }, [])

  const zoomIn = useCallback(() => {
    setFontSize((prev) => Math.min(MAX_FONT_SIZE, prev + 1))
  }, [])

  const zoomOut = useCallback(() => {
    setFontSize((prev) => Math.max(MIN_FONT_SIZE, prev - 1))
  }, [])

  const resetZoom = useCallback(() => {
    setFontSize(DEFAULT_FONT_SIZE)
  }, [])

  // Global terminal window shortcuts (tabs, zoom, search)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 't') {
        event.preventDefault()
        addTab()
      } else if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'w') {
        event.preventDefault()
        closeTab(activeTabId)
      } else if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        sessionActionsRef.current.get(activeTabId)?.toggleSearch()
      } else if (event.ctrlKey && event.key === 'Tab') {
        event.preventDefault()
        setTabs((currentTabs) => {
          if (currentTabs.length <= 1) return currentTabs
          const idx = currentTabs.findIndex((t) => t.id === activeTabId)
          const step = event.shiftKey ? -1 : 1
          const nextIdx = (idx + step + currentTabs.length) % currentTabs.length
          setActiveTabId(currentTabs[nextIdx].id)
          return currentTabs
        })
      } else if (event.ctrlKey && (event.key === '=' || event.key === '+')) {
        event.preventDefault()
        zoomIn()
      } else if (event.ctrlKey && event.key === '-') {
        event.preventDefault()
        zoomOut()
      } else if (event.ctrlKey && event.key === '0') {
        event.preventDefault()
        resetZoom()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeTabId, addTab, closeTab, resetZoom, zoomIn, zoomOut])

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#090e16]/90 text-slate-100">
      <div
        onPointerDown={windowDragHandlers.onPointerDown}
        onPointerMove={windowDragHandlers.onPointerMove}
        onPointerUp={windowDragHandlers.onPointerUp}
        onDoubleClick={windowDragHandlers.onDoubleClick}
        className="flex h-10 shrink-0 items-stretch border-b border-white/10 bg-[#060a10]/70 px-2 pt-1 backdrop-blur-md"
      >
        <div
          role="tablist"
          aria-label="Terminal sessions"
          className="nx-tablist-scroll flex min-w-0 flex-1 items-stretch gap-1 overflow-x-auto"
        >
          {tabs.map((tab) => {
            const active = tab.id === activeTabId
            return (
              <div
                key={tab.id}
                onAuxClick={(e) => {
                  if (e.button === 1) {
                    e.preventDefault()
                    closeTab(tab.id)
                  }
                }}
                className={`group flex min-w-0 max-w-56 shrink-0 items-center rounded-t-lg border-t-2 transition-colors ${
                  active
                    ? 'border-sky-400 bg-[#0e1623] text-slate-100 shadow-sm'
                    : 'border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'
                }`}
              >
                <button
                  type="button"
                  role="tab"
                  id={`terminal-tab-${tab.id}`}
                  aria-controls={`terminal-panel-${tab.id}`}
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  onClick={() => setActiveTabId(tab.id)}
                  className="flex min-w-0 items-center gap-2 py-1.5 pl-3 pr-1.5 text-xs"
                >
                  <span
                    aria-hidden="true"
                    className={`font-mono text-[11px] ${active ? 'text-sky-400' : 'text-slate-500'}`}
                  >
                    {'>_'}
                  </span>
                  <span className="truncate font-medium">{tab.label}</span>
                  {tab.subtitle && (
                    <span className="hidden truncate rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 sm:inline">
                      {tab.subtitle}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`Close ${tab.label}`}
                  onClick={() => closeTab(tab.id)}
                  className="mr-1 flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs text-slate-500 opacity-70 transition-all hover:bg-white/10 hover:text-white group-hover:opacity-100"
                >
                  &times;
                </button>
              </div>
            )
          })}
          <button
            type="button"
            aria-label="New terminal"
            title="New terminal (Ctrl+Shift+T)"
            onClick={addTab}
            className="my-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-base text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            +
          </button>
        </div>

        {/* Quick-action toolbar + window controls */}
        <div className="ml-2 flex shrink-0 items-center gap-1">
          <div className="hidden items-center gap-0.5 rounded-md border border-white/10 bg-white/[0.03] px-1 py-0.5 sm:flex">
            <button
              type="button"
              aria-label="Decrease font size"
              title="Zoom out (Ctrl+-)"
              onClick={zoomOut}
              disabled={fontSize <= MIN_FONT_SIZE}
              className="flex h-5 w-5 items-center justify-center rounded text-xs text-slate-400 transition-colors hover:bg-white/10 hover:text-slate-100 disabled:opacity-30"
            >
              &minus;
            </button>
            <button
              type="button"
              aria-label="Reset font size"
              title="Reset zoom (Ctrl+0)"
              onClick={resetZoom}
              className="px-1 font-mono text-[10px] text-slate-400 transition-colors hover:text-slate-100"
            >
              {fontSize}px
            </button>
            <button
              type="button"
              aria-label="Increase font size"
              title="Zoom in (Ctrl+=)"
              onClick={zoomIn}
              disabled={fontSize >= MAX_FONT_SIZE}
              className="flex h-5 w-5 items-center justify-center rounded text-xs text-slate-400 transition-colors hover:bg-white/10 hover:text-slate-100 disabled:opacity-30"
            >
              +
            </button>
          </div>

          <button
            type="button"
            aria-label="Find in terminal"
            title="Find (Ctrl+Shift+F)"
            onClick={() => sessionActionsRef.current.get(activeTabId)?.toggleSearch()}
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/10 hover:text-slate-100"
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6">
              <circle cx="7" cy="7" r="4.5" />
              <path d="M10.5 10.5L14 14" strokeLinecap="round" />
            </svg>
          </button>

          <button
            type="button"
            aria-label="Clear terminal"
            title="Clear output (Ctrl+L)"
            onClick={() => sessionActionsRef.current.get(activeTabId)?.clear()}
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/10 hover:text-slate-100"
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M3 4.5h10M5.5 4.5V3h5v1.5M4.5 6.5v6.5h7V6.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          <div className="mx-1 h-4 w-px bg-white/10" />

          <button
            type="button"
            aria-label="Minimize Terminal"
            onClick={props.onMinimizeWindow}
            className="flex h-7 w-7 items-center justify-center rounded-md text-xs text-slate-400 transition-colors hover:bg-white/10 hover:text-slate-100"
          >
            &#x2212;
          </button>
          <button
            type="button"
            aria-label={props.isWindowMaximized ? 'Restore Terminal' : 'Maximize Terminal'}
            onClick={props.onToggleMaximizeWindow}
            className="flex h-7 w-7 items-center justify-center rounded-md text-xs text-slate-400 transition-colors hover:bg-white/10 hover:text-slate-100"
          >
            {props.isWindowMaximized ? '\u29c9' : '\u25a1'}
          </button>
          <button
            type="button"
            aria-label="Close Terminal"
            onClick={props.onCloseTerminal}
            className="flex h-7 w-7 items-center justify-center rounded-md text-sm text-slate-400 transition-colors hover:bg-rose-500/80 hover:text-white"
          >
            &times;
          </button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 bg-[#0b121d]/75">
        {tabs.map((tab) => (
          <TerminalSession
            key={tab.id}
            {...props}
            active={tab.id === activeTabId}
            onCloseTerminal={() => closeTab(tab.id)}
            onUpdateSubtitle={(subtitle) => updateTabSubtitle(tab.id, subtitle)}
            onNewTab={addTab}
            registerActions={(actions) => {
              if (actions) sessionActionsRef.current.set(tab.id, actions)
              else sessionActionsRef.current.delete(tab.id)
            }}
            fontSize={fontSize}
            tab={tab}
          />
        ))}
      </div>
    </div>
  )
}

interface TerminalSessionProps extends TerminalAppProps {
  active: boolean
  tab: TerminalTab
  fontSize: number
  onUpdateSubtitle: (subtitle: string) => void
  onNewTab: () => void
  registerActions: (actions: { toggleSearch: () => void; clear: () => void } | null) => void
}

function TerminalSession({
  settings,
  onSetTheme,
  onSetWallpaper,
  onOpenApp,
  onCloseTerminal,
  onUpdateSubtitle,
  onNewTab,
  registerActions,
  active,
  tab,
  fontSize,
}: TerminalSessionProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const terminalRef = useRef<Terminal | null>(null)
  const fitAddonRef = useRef<FitAddon | null>(null)
  const scrollHideTimerRef = useRef<number | null>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const [isScrolling, setIsScrolling] = useState(false)
  const [isScrolledUp, setIsScrolledUp] = useState(false)
  const [dimensions, setDimensions] = useState({ cols: 80, rows: 24 })
  const [cwdDisplay, setCwdDisplay] = useState('~')
  const [nanoFile, setNanoFile] = useState<string | null>(null)

  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [matches, setMatches] = useState<SearchMatch[]>([])
  const [activeMatchIndex, setActiveMatchIndex] = useState(-1)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)

  const clearTerminalRef = useRef<(() => void) | null>(null)

  const latestPropsRef = useRef({
    settings,
    onSetTheme,
    onSetWallpaper,
    onOpenApp,
    onCloseTerminal,
    onUpdateSubtitle,
  })

  useEffect(() => {
    latestPropsRef.current = {
      settings,
      onSetTheme,
      onSetWallpaper,
      onOpenApp,
      onCloseTerminal,
      onUpdateSubtitle,
    }
  }, [settings, onSetTheme, onSetWallpaper, onOpenApp, onCloseTerminal, onUpdateSubtitle])

  const triggerScrollingIndicator = useCallback((term: Terminal) => {
    const buffer = term.buffer.active
    const hasOverflow = buffer.baseY > 0
    setIsScrolledUp(hasOverflow && buffer.viewportY < buffer.baseY)

    if (!hasOverflow) {
      setIsScrolling(false)
      return
    }

    setIsScrolling(true)
    if (scrollHideTimerRef.current !== null) {
      window.clearTimeout(scrollHideTimerRef.current)
    }
    scrollHideTimerRef.current = window.setTimeout(() => {
      setIsScrolling(false)
      scrollHideTimerRef.current = null
    }, 1100)
  }, [])

  const runSearch = useCallback(
    (query: string, matchCase: boolean) => {
      const term = terminalRef.current
      if (!term || !query) {
        setMatches([])
        setActiveMatchIndex(-1)
        term?.clearSelection()
        return
      }

      const buffer = term.buffer.active
      const needle = matchCase ? query : query.toLowerCase()
      const found: SearchMatch[] = []

      for (let row = 0; row < buffer.length; row++) {
        const lineText = buffer.getLine(row)?.translateToString(true) ?? ''
        const haystack = matchCase ? lineText : lineText.toLowerCase()
        let startIndex = 0
        while (startIndex <= haystack.length - needle.length) {
          const idx = haystack.indexOf(needle, startIndex)
          if (idx === -1) break
          found.push({ row, col: idx, length: query.length })
          startIndex = idx + Math.max(1, needle.length)
        }
      }

      setMatches(found)
      if (found.length > 0) {
        const lastIndex = found.length - 1
        setActiveMatchIndex(lastIndex)
        const match = found[lastIndex]
        term.select(match.col, match.row, match.length)
        term.scrollToLine(Math.max(0, match.row - Math.floor(term.rows / 3)))
      } else {
        setActiveMatchIndex(-1)
        term.clearSelection()
      }
    },
    [],
  )

  const openSearchBar = useCallback(() => {
    setSearchOpen(true)
    if (searchQuery) {
      runSearch(searchQuery, caseSensitive)
    }
  }, [caseSensitive, runSearch, searchQuery])

  const closeSearchBar = useCallback(() => {
    setSearchOpen(false)
    terminalRef.current?.clearSelection()
  }, [])

  useEffect(() => {
    registerActions({
      toggleSearch: () => {
        setSearchOpen((prev) => {
          const next = !prev
          if (!next) {
            terminalRef.current?.clearSelection()
          }
          return next
        })
      },
      clear: () => clearTerminalRef.current?.(),
    })
    return () => registerActions(null)
  }, [registerActions])

  useEffect(() => {
    if (searchOpen && active) {
      window.requestAnimationFrame(() => {
        searchInputRef.current?.focus()
        searchInputRef.current?.select()
      })
    } else if (!searchOpen && active) {
      terminalRef.current?.focus()
    }
  }, [active, searchOpen])

  // Update font size dynamically
  useEffect(() => {
    const term = terminalRef.current
    const fitAddon = fitAddonRef.current
    const host = containerRef.current
    if (!term || !fitAddon || !host) return
    term.options.fontSize = fontSize
    if (host.clientWidth > 0 && host.clientHeight > 0) {
      fitAddon.fit()
      window.requestAnimationFrame(() => {
        setDimensions({ cols: term.cols, rows: term.rows })
      })
    }
  }, [fontSize])

  const jumpToMatch = useCallback(
    (direction: 1 | -1) => {
      const term = terminalRef.current
      if (!term || matches.length === 0) return
      const nextIndex = (activeMatchIndex + direction + matches.length) % matches.length
      setActiveMatchIndex(nextIndex)
      const match = matches[nextIndex]
      term.select(match.col, match.row, match.length)
      term.scrollToLine(Math.max(0, match.row - Math.floor(term.rows / 3)))
    },
    [activeMatchIndex, matches],
  )

  useEffect(() => {
    const host = containerRef.current
    if (!host) return

    let term: Terminal
    let fitAddon: FitAddon
    let partialTerm: Terminal | null = null
    try {
      term = partialTerm = new Terminal({
        cursorBlink: true,
        cursorStyle: 'bar',
        allowTransparency: true,
        fontFamily: '"JetBrains Mono", "Cascadia Code", ui-monospace, monospace',
        fontSize,
        lineHeight: 1.45,
        scrollback: 2000,
        smoothScrollDuration: 120,
        theme: {
          background: '#00000000',
          foreground: '#e2e8f0',
          cursor: '#38bdf8',
          cursorAccent: '#090e16',
          selectionBackground: 'rgba(56, 189, 248, 0.28)',
          scrollbarSliderBackground: 'rgba(148, 163, 184, 0.28)',
          scrollbarSliderHoverBackground: 'rgba(148, 163, 184, 0.48)',
          scrollbarSliderActiveBackground: 'rgba(56, 189, 248, 0.6)',
          black: '#0f172a',
          red: '#f87171',
          green: '#34d399',
          yellow: '#fbbf24',
          blue: '#60a5fa',
          magenta: '#c084fc',
          cyan: '#2dd4bf',
          white: '#f1f5f9',
          brightBlack: '#64748b',
          brightRed: '#fca5a5',
          brightGreen: '#6ee7b7',
          brightYellow: '#fde68a',
          brightBlue: '#93c5fd',
          brightMagenta: '#d8b4fe',
          brightCyan: '#5eead4',
          brightWhite: '#ffffff',
        },
      })

      fitAddon = new FitAddon()
      term.loadAddon(fitAddon)
      term.open(host)
      fitAddon.fit()
      terminalRef.current = term
      fitAddonRef.current = fitAddon
      window.requestAnimationFrame(() => {
        setDimensions({ cols: term.cols, rows: term.rows })
      })
    } catch (error) {
      partialTerm?.dispose()
      reportAppError(error, 'Terminal startup')
      host.textContent = `Terminal could not start: ${getErrorMessage(error)}`
      return
    }

    const vfsTree = loadVfs()
    let cwd = '/home/nexos'
    let line = ''
    let cursor = 0
    const history: string[] = []
    let historyIndex = -1
    let nano: NanoEditorState | null = null

    const promptString = () =>
      `\x1b[92mnexos@web\x1b[0m:\x1b[94m${formatPromptPath(cwd)}\x1b[0m$ `

    const getPromptVisibleLength = () => `nexos@web:${formatPromptPath(cwd)}$ `.length

    const writeWrappedLine = (text: string) => {
      const cols = Math.max(10, term.cols)
      const wrapped = wrapAnsiLine(text, cols)
      for (const segment of wrapped) {
        term.writeln(segment)
      }
    }

    const renderPrompt = () => {
      term.write(promptString())
    }

    /**
     * Redraws the current input line cleanly, including when the prompt + input
     * wraps across multiple terminal rows.
     */
    const redrawLine = (nextLine: string, nextCursor = nextLine.length) => {
      const cols = Math.max(1, term.cols)
      const promptLen = getPromptVisibleLength()

      const prevCursorOffset = promptLen + cursor
      const prevCursorRow = Math.floor(prevCursorOffset / cols)

      line = nextLine
      cursor = nextCursor

      // Move back to the prompt's starting row and clear everything below
      if (prevCursorRow > 0) {
        term.write(`\x1b[${prevCursorRow}A`)
      }
      term.write('\r\x1b[J')
      term.write(`${promptString()}${line}`)

      const endTotal = promptLen + line.length
      const endRow = endTotal === 0 ? 0 : Math.floor((endTotal - (endTotal % cols === 0 ? 1 : 0)) / cols)
      const targetTotal = promptLen + cursor
      const targetRow = Math.floor(targetTotal / cols)
      const targetCol = targetTotal % cols

      if (endRow > targetRow) {
        term.write(`\x1b[${endRow - targetRow}A`)
      }
      term.write(`\x1b[${targetCol + 1}G`)
    }

    clearTerminalRef.current = () => {
      if (nano) return
      term.clear()
      setIsScrolling(false)
      setIsScrolledUp(false)
      redrawLine(line, cursor)
      term.focus()
    }

    const runCommand = (cmd: string) => {
      const props = latestPropsRef.current
      return executeShellCommand(
        cmd,
        {
          cwd,
          history,
          settings: props.settings,
          onSetTheme: props.onSetTheme,
          onSetWallpaper: props.onSetWallpaper,
          onOpenApp: props.onOpenApp,
          onCloseTerminal: props.onCloseTerminal,
        },
        vfsTree,
      )
    }

    const renderNano = () => {
      if (!nano) return

      const rows = Math.max(term.rows, 4)
      const columns = Math.max(term.cols, 1)
      const contentRows = rows - 3
      const writeRow = (row: number, text: string, reverse = false) => {
        const content = text.replaceAll('\x1b', '^[').slice(0, columns).padEnd(columns, ' ')
        term.write(
          `\x1b[${row};1H\x1b[2K${reverse ? '\x1b[7m' : ''}${content}\x1b[0m`,
        )
      }

      term.write('\x1b[?25l\x1b[2J')
      writeRow(
        1,
        ` GNU nano 7.2    ${nano.filePath}${nano.modified ? ' [Modified]' : ''}`,
        true,
      )

      const firstVisibleRow = Math.max(
        0,
        Math.min(nano.cursorRow - contentRows + 1, nano.lines.length - contentRows),
      )
      if (nano.mode === 'help') {
        const helpLines = [
          'Nano keyboard shortcuts',
          '',
          '  Ctrl+O  Save the current file',
          '  Ctrl+X  Exit the editor',
          '  Ctrl+G  Close this help screen',
          '  Arrow keys move the cursor; type to edit.',
        ]
        for (let index = 0; index < contentRows; index++) {
          writeRow(index + 2, helpLines[index] ?? '')
        }
      } else {
        const horizontalOffset = Math.max(0, nano.cursorColumn - columns + 1)
        for (let index = 0; index < contentRows; index++) {
          const text = nano.lines[firstVisibleRow + index] ?? ''
          writeRow(index + 2, Array.from(text).slice(horizontalOffset).join(''))
        }
      }

      writeRow(rows - 1, nano.message || ` ${nano.cursorRow + 1},${nano.cursorColumn + 1}`)
      const footer =
        nano.mode === 'confirm-exit'
          ? ' Save modified buffer? (Y)es / (N)o / (C)ancel'
          : nano.mode === 'help'
            ? ' Press any key to return to the editor'
            : ' ^G Help   ^O Write Out   ^X Exit'
      writeRow(rows, footer, true)

      if (nano.mode === 'editing') {
        const screenRow = nano.cursorRow - firstVisibleRow + 2
        const screenColumn = Math.min(nano.cursorColumn + 1, columns)
        term.write(`\x1b[${screenRow};${screenColumn}H\x1b[?25h`)
      } else {
        term.write('\x1b[?25h')
      }
    }

    const saveNanoFile = (): boolean => {
      if (!nano) return false
      const parentPath = nano.filePath.slice(0, nano.filePath.lastIndexOf('/')) || '/'
      if (vfsTree[parentPath]?.type !== 'dir') {
        nano.message = `Cannot save: ${formatPromptPath(parentPath)} does not exist`
        return false
      }
      if (vfsTree[nano.filePath]?.type === 'dir') {
        nano.message = 'Cannot save: target is a directory'
        return false
      }

      const content = nano.lines.join('\n')
      vfsTree[nano.filePath] = {
        ...vfsTree[nano.filePath],
        type: 'file',
        content,
        size: content.length,
        updatedAt: Date.now(),
      }
      saveVfs(vfsTree)
      nano.modified = false
      nano.message = `Wrote ${nano.lines.length} line${nano.lines.length === 1 ? '' : 's'}`
      return true
    }

    const leaveNano = () => {
      nano = null
      setNanoFile(null)
      latestPropsRef.current.onUpdateSubtitle(formatPromptPath(cwd))
      term.write('\x1b[?25h\x1b[2J\x1b[H')
      renderPrompt()
    }

    const insertNanoText = (text: string) => {
      if (!nano) return
      const currentLine = Array.from(nano.lines[nano.cursorRow] ?? '')
      const inserted = Array.from(text)
      nano.lines[nano.cursorRow] = [
        ...currentLine.slice(0, nano.cursorColumn),
        ...inserted,
        ...currentLine.slice(nano.cursorColumn),
      ].join('')
      nano.cursorColumn += inserted.length
      nano.modified = true
      nano.message = ''
    }

    const handleNanoData = (data: string) => {
      if (!nano) return
      if (nano.mode === 'help') {
        nano.mode = 'editing'
        renderNano()
        return
      }
      if (nano.mode === 'confirm-exit') {
        const answer = data.toLowerCase()
        if (answer === 'y') {
          if (saveNanoFile()) leaveNano()
          else renderNano()
        } else if (answer === 'n') {
          leaveNano()
        } else if (answer === 'c' || answer === '\x1b') {
          nano.mode = 'editing'
          renderNano()
        }
        return
      }

      if (data === '\x0f' || data === '\x13') {
        saveNanoFile()
        renderNano()
        return
      }
      if (data === '\x18') {
        if (nano.modified) {
          nano.mode = 'confirm-exit'
          nano.message = ''
          renderNano()
        } else {
          leaveNano()
        }
        return
      }
      if (data === '\x07') {
        nano.mode = 'help'
        nano.message = ''
        renderNano()
        return
      }
      if (data === '\x1b[A') {
        nano.cursorRow = Math.max(0, nano.cursorRow - 1)
        nano.cursorColumn = Math.min(
          nano.cursorColumn,
          Array.from(nano.lines[nano.cursorRow]).length,
        )
      } else if (data === '\x1b[B') {
        nano.cursorRow = Math.min(nano.lines.length - 1, nano.cursorRow + 1)
        nano.cursorColumn = Math.min(
          nano.cursorColumn,
          Array.from(nano.lines[nano.cursorRow]).length,
        )
      } else if (data === '\x1b[C') {
        if (nano.cursorColumn < Array.from(nano.lines[nano.cursorRow]).length) {
          nano.cursorColumn++
        } else if (nano.cursorRow < nano.lines.length - 1) {
          nano.cursorRow++
          nano.cursorColumn = 0
        }
      } else if (data === '\x1b[D') {
        if (nano.cursorColumn > 0) {
          nano.cursorColumn--
        } else if (nano.cursorRow > 0) {
          nano.cursorRow--
          nano.cursorColumn = Array.from(nano.lines[nano.cursorRow]).length
        }
      } else if (data === '\x1b[H' || data === '\x1b[1~' || data === '\x01') {
        nano.cursorColumn = 0
      } else if (data === '\x1b[F' || data === '\x1b[4~' || data === '\x05') {
        nano.cursorColumn = Array.from(nano.lines[nano.cursorRow]).length
      } else if (data === '\x1b[3~') {
        const currentLine = Array.from(nano.lines[nano.cursorRow])
        if (nano.cursorColumn < currentLine.length) {
          currentLine.splice(nano.cursorColumn, 1)
          nano.lines[nano.cursorRow] = currentLine.join('')
          nano.modified = true
        } else if (nano.cursorRow < nano.lines.length - 1) {
          nano.lines[nano.cursorRow] += nano.lines[nano.cursorRow + 1]
          nano.lines.splice(nano.cursorRow + 1, 1)
          nano.modified = true
        }
      } else {
        for (const character of data) {
          if (character === '\r') {
            const currentLine = Array.from(nano.lines[nano.cursorRow])
            nano.lines[nano.cursorRow] = currentLine.slice(0, nano.cursorColumn).join('')
            nano.lines.splice(
              nano.cursorRow + 1,
              0,
              currentLine.slice(nano.cursorColumn).join(''),
            )
            nano.cursorRow++
            nano.cursorColumn = 0
            nano.modified = true
          } else if (character === '\n') {
            continue
          } else if (character === '\x7f' || character === '\b') {
            if (nano.cursorColumn > 0) {
              const currentLine = Array.from(nano.lines[nano.cursorRow])
              currentLine.splice(nano.cursorColumn - 1, 1)
              nano.lines[nano.cursorRow] = currentLine.join('')
              nano.cursorColumn--
              nano.modified = true
            } else if (nano.cursorRow > 0) {
              const previousLine = Array.from(nano.lines[nano.cursorRow - 1])
              nano.cursorColumn = previousLine.length
              nano.lines[nano.cursorRow - 1] += nano.lines[nano.cursorRow]
              nano.lines.splice(nano.cursorRow, 1)
              nano.cursorRow--
              nano.modified = true
            }
          } else if (character === '\t') {
            insertNanoText('  ')
          } else if (character >= ' ') {
            insertNanoText(character)
          }
        }
      }
      renderNano()
    }

    try {
      const introResult = runCommand('neofetch')
      for (const outLine of introResult.output) {
        writeWrappedLine(outLine)
      }
    } catch (error) {
      reportAppError(error, 'Terminal startup banner')
    }
    writeWrappedLine('\x1b[90mType \x1b[32mhelp\x1b[90m to list available commands.\x1b[0m')
    renderPrompt()

    // Intercept Ctrl+C when text is selected to copy instead of sending SIGINT,
    // and support Ctrl+Shift+C / Ctrl+Shift+V for copy/paste.
    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown') return true

      if (event.ctrlKey && event.key.toLowerCase() === 'c') {
        if (event.shiftKey || term.hasSelection()) {
          const selection = term.getSelection()
          if (selection) {
            void navigator.clipboard?.writeText(selection)
            term.clearSelection()
          }
          return false
        }
      }

      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'v') {
        void navigator.clipboard?.readText().then((text) => {
          if (text) term.paste(text)
        })
        return false
      }

      return true
    })

    const handleCommand = () => {
      const cmd = line
      term.write('\r\n')
      if (cmd.trim()) {
        history.push(cmd)
        logSystemEvent('SHELL', `EXEC "${cmd.trim()}"`, { cwd })
      }
      historyIndex = -1
      line = ''
      cursor = 0

      let result: ShellResult
      try {
        result = runCommand(cmd)
      } catch (error) {
        reportAppError(error, 'Terminal command')
        writeWrappedLine(`\x1b[31mCommand failed: ${getErrorMessage(error)}\x1b[0m`)
        renderPrompt()
        return
      }

      cwd = result.nextCwd
      const formattedCwd = formatPromptPath(cwd)
      setCwdDisplay(formattedCwd)

      if (result.editor) {
        nano = {
          filePath: result.editor.filePath,
          lines: result.editor.content.split('\n'),
          cursorRow: 0,
          cursorColumn: 0,
          modified: false,
          mode: 'editing',
          message: '',
        }
        const fileName = result.editor.filePath.split('/').pop() || result.editor.filePath
        setNanoFile(fileName)
        latestPropsRef.current.onUpdateSubtitle(`nano:${fileName}`)
        renderNano()
        return
      }

      latestPropsRef.current.onUpdateSubtitle(formattedCwd)
      if (result.clearScreen) {
        term.clear()
        setIsScrolling(false)
        setIsScrolledUp(false)
      }
      for (const outLine of result.output) {
        writeWrappedLine(outLine)
      }
      renderPrompt()
    }

    const handleTerminalData = (data: string) => {
      if (nano) {
        handleNanoData(data)
        return
      }
      if (data === '\x1b[A') {
        if (history.length === 0) return
        if (historyIndex === -1) historyIndex = history.length - 1
        else if (historyIndex > 0) historyIndex--
        redrawLine(history[historyIndex])
        return
      }
      if (data === '\x1b[B') {
        if (historyIndex === -1) return
        if (historyIndex < history.length - 1) {
          historyIndex++
          redrawLine(history[historyIndex])
        } else {
          historyIndex = -1
          redrawLine('')
        }
        return
      }
      if (data === '\x1b[D') {
        if (cursor > 0) {
          redrawLine(line, cursor - 1)
        }
        return
      }
      if (data === '\x1b[C') {
        if (cursor < line.length) {
          redrawLine(line, cursor + 1)
        }
        return
      }
      if (data === '\x1b[H' || data === '\x01') {
        redrawLine(line, 0)
        return
      }
      if (data === '\x1b[F' || data === '\x05') {
        redrawLine(line, line.length)
        return
      }
      if (data === '\x03') {
        term.write('^C\r\n')
        line = ''
        cursor = 0
        historyIndex = -1
        renderPrompt()
        return
      }
      if (data === '\x0c') {
        term.clear()
        setIsScrolling(false)
        setIsScrolledUp(false)
        redrawLine(line, cursor)
        return
      }
      if (data === '\t') {
        const candidates = getAutocompleteCandidates(line, cwd, vfsTree)
        if (candidates.length === 1) {
          const endsWithSpace = line.endsWith(' ')
          const parts = line.trimStart().split(/\s+/)
          const prefix = endsWithSpace ? '' : (parts[parts.length - 1] ?? '')
          const base = prefix ? line.slice(0, line.length - prefix.length) : line
          redrawLine(`${base}${candidates[0]}`)
        } else if (candidates.length > 1) {
          term.write('\r\n')
          writeWrappedLine(candidates.join('  '))
          redrawLine(line, cursor)
        }
        return
      }

      // Process character-by-character (supports typing & pasting)
      for (const ch of data) {
        if (ch === '\r') {
          handleCommand()
        } else if (ch === '\n') {
          continue
        } else if (ch === '\x7f') {
          if (cursor > 0) {
            const next = line.slice(0, cursor - 1) + line.slice(cursor)
            redrawLine(next, cursor - 1)
          }
        } else if (ch >= ' ') {
          const next = line.slice(0, cursor) + ch + line.slice(cursor)
          redrawLine(next, cursor + 1)
        }
      }
    }

    const dataDisposable = term.onData((data) => {
      try {
        handleTerminalData(data)
      } catch (error) {
        reportAppError(error, 'Terminal input')
        if (nano) {
          nano.message = `Input failed: ${getErrorMessage(error)}`
          renderNano()
          return
        }
        writeWrappedLine(`\r\n\x1b[31mInput failed: ${getErrorMessage(error)}\x1b[0m`)
        line = ''
        cursor = 0
        historyIndex = -1
        renderPrompt()
      }
    })

    const scrollDisposable = term.onScroll(() => {
      triggerScrollingIndicator(term)
    })

    const handleWheel = () => {
      triggerScrollingIndicator(term)
    }
    host.addEventListener('wheel', handleWheel, { passive: true })

    let resizeObserver: ResizeObserver | null = null
    let resizeFailureReported = false
    let fitFrameId: number | null = null
    try {
      resizeObserver = new ResizeObserver(() => {
        if (fitFrameId !== null) {
          window.cancelAnimationFrame(fitFrameId)
        }
        fitFrameId = window.requestAnimationFrame(() => {
          fitFrameId = null
          if (host.clientWidth === 0 || host.clientHeight === 0) return
          try {
            fitAddon.fit()
            setDimensions({ cols: term.cols, rows: term.rows })
            const buffer = term.buffer.active
            setIsScrolledUp(buffer.baseY > 0 && buffer.viewportY < buffer.baseY)
            if (nano) renderNano()
            resizeFailureReported = false
          } catch (error) {
            if (!resizeFailureReported) reportAppError(error, 'Terminal resize')
            resizeFailureReported = true
          }
        })
      })
      resizeObserver.observe(host)
    } catch (error) {
      reportAppError(error, 'Terminal resize observer')
    }

    return () => {
      if (fitFrameId !== null) {
        window.cancelAnimationFrame(fitFrameId)
      }
      if (scrollHideTimerRef.current !== null) {
        window.clearTimeout(scrollHideTimerRef.current)
      }
      host.removeEventListener('wheel', handleWheel)
      resizeObserver?.disconnect()
      scrollDisposable.dispose()
      dataDisposable.dispose()
      term.dispose()
      terminalRef.current = null
      fitAddonRef.current = null
      clearTerminalRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!active) return
    const terminal = terminalRef.current
    const fitAddon = fitAddonRef.current
    const host = containerRef.current
    if (terminal && fitAddon && host?.clientWidth && host.clientHeight) {
      fitAddon.fit()
      setDimensions({ cols: terminal.cols, rows: terminal.rows })
      terminal.focus()
    }
  }, [active])

  // Dismiss context menu on outside click or Escape
  useEffect(() => {
    if (!contextMenu) return
    const closeMenu = () => setContextMenu(null)
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null)
    }
    window.addEventListener('pointerdown', closeMenu)
    window.addEventListener('keydown', handleEsc)
    return () => {
      window.removeEventListener('pointerdown', closeMenu)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [contextMenu])

  const handleContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault()
    const panelRect = panelRef.current?.getBoundingClientRect()
    const term = terminalRef.current
    if (!panelRect || !term) return

    const menuWidth = 176
    const menuHeight = 192
    const relX = Math.min(
      Math.max(8, event.clientX - panelRect.left),
      Math.max(8, panelRect.width - menuWidth - 8),
    )
    const relY = Math.min(
      Math.max(8, event.clientY - panelRect.top),
      Math.max(8, panelRect.height - menuHeight - 32),
    )

    setContextMenu({
      x: relX,
      y: relY,
      hasSelection: term.hasSelection(),
    })
  }

  return (
    <div
      ref={panelRef}
      id={`terminal-panel-${tab.id}`}
      role="tabpanel"
      aria-labelledby={`terminal-tab-${tab.id}`}
      aria-hidden={!active}
      onContextMenu={handleContextMenu}
      onClick={() => {
        if (contextMenu) return
        if (!searchOpen) {
          const textarea = containerRef.current?.querySelector('textarea')
          textarea?.focus()
        }
      }}
      className={`absolute inset-0 flex flex-col ${active ? 'visible' : 'invisible pointer-events-none'}`}
    >
      {/* Floating Find in Terminal bar */}
      {searchOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-4 top-3 z-20 flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0f172a]/95 px-2.5 py-1.5 shadow-xl backdrop-blur-md"
        >
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => {
              const nextQuery = e.target.value
              setSearchQuery(nextQuery)
              runSearch(nextQuery, caseSensitive)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                closeSearchBar()
              } else if (e.key === 'Enter') {
                e.preventDefault()
                jumpToMatch(e.shiftKey ? -1 : 1)
              }
            }}
            placeholder="Find in output..."
            className="w-44 bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
          />
          <span className="min-w-[3.2rem] text-right font-mono text-[10px] text-slate-400">
            {searchQuery
              ? matches.length > 0
                ? `${activeMatchIndex + 1}/${matches.length}`
                : '0/0'
              : ''}
          </span>
          <button
            type="button"
            title="Match case"
            onClick={() => {
              const nextCase = !caseSensitive
              setCaseSensitive(nextCase)
              runSearch(searchQuery, nextCase)
            }}
            className={`rounded px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
              caseSensitive
                ? 'bg-sky-500/25 text-sky-300'
                : 'text-slate-400 hover:bg-white/10 hover:text-slate-200'
            }`}
          >
            Aa
          </button>
          <button
            type="button"
            aria-label="Previous match"
            title="Previous match (Shift+Enter)"
            onClick={() => jumpToMatch(-1)}
            disabled={matches.length === 0}
            className="flex h-6 w-6 items-center justify-center rounded text-xs text-slate-300 hover:bg-white/10 disabled:opacity-30"
          >
            &uarr;
          </button>
          <button
            type="button"
            aria-label="Next match"
            title="Next match (Enter)"
            onClick={() => jumpToMatch(1)}
            disabled={matches.length === 0}
            className="flex h-6 w-6 items-center justify-center rounded text-xs text-slate-300 hover:bg-white/10 disabled:opacity-30"
          >
            &darr;
          </button>
          <button
            type="button"
            aria-label="Close find bar"
            title="Close (Esc)"
            onClick={closeSearchBar}
            className="flex h-6 w-6 items-center justify-center rounded text-sm text-slate-400 hover:bg-white/10 hover:text-white"
          >
            &times;
          </button>
        </div>
      )}

      {/* Terminal viewport */}
      <div className="relative min-h-0 flex-1 overflow-hidden p-3">
        <div
          ref={containerRef}
          className={`nx-terminal h-full w-full overflow-hidden ${isScrolling ? 'nx-term-scrolling' : ''}`}
        />

        {/* Scroll-to-bottom pill when reading scrollback */}
        {isScrolledUp && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              const term = terminalRef.current
              if (term) {
                term.scrollToBottom()
                term.focus()
                setIsScrolledUp(false)
              }
            }}
            className="absolute bottom-4 right-5 z-10 flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-[#0f172a]/90 px-3 py-1 text-[11px] font-medium text-sky-300 shadow-lg backdrop-blur-md transition-all hover:border-sky-400/60 hover:bg-sky-500/20 hover:text-white"
          >
            <span aria-hidden="true">&darr;</span>
            <span>Bottom</span>
          </button>
        )}
      </div>

      {/* Subtle status bar */}
      <div className="flex h-6 shrink-0 items-center justify-between border-t border-white/5 bg-black/30 px-3 text-[11px] text-slate-400 select-none">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${
              nanoFile
                ? 'bg-amber-500/15 text-amber-300'
                : 'bg-emerald-500/15 text-emerald-300'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                nanoFile ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
            />
            {nanoFile ? `NANO • ${nanoFile}` : 'SHELL'}
          </span>
          <span className="truncate font-mono text-slate-300" title={cwdDisplay}>
            {cwdDisplay}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-3 font-mono text-[10px] text-slate-500">
          <span className="hidden md:inline">Ctrl+Shift+F Find · Ctrl+L Clear</span>
          <span>
            {dimensions.cols}&times;{dimensions.rows}
          </span>
        </div>
      </div>

      {/* Right-click context menu */}
      {contextMenu && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="absolute z-30 w-44 rounded-lg border border-white/15 bg-[#0f172a]/95 p-1 text-xs text-slate-200 shadow-2xl backdrop-blur-md"
        >
          <button
            type="button"
            disabled={!contextMenu.hasSelection}
            onClick={() => {
              const selection = terminalRef.current?.getSelection()
              if (selection) {
                void navigator.clipboard?.writeText(selection)
                terminalRef.current?.clearSelection()
              }
              setContextMenu(null)
              terminalRef.current?.focus()
            }}
            className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left hover:bg-white/10 disabled:opacity-35"
          >
            <span>Copy</span>
            <span className="font-mono text-[10px] text-slate-400">Ctrl+C</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.readText().then((text) => {
                if (text) terminalRef.current?.paste(text)
              })
              setContextMenu(null)
              terminalRef.current?.focus()
            }}
            className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left hover:bg-white/10"
          >
            <span>Paste</span>
            <span className="font-mono text-[10px] text-slate-400">Ctrl+Shift+V</span>
          </button>
          <button
            type="button"
            onClick={() => {
              terminalRef.current?.selectAll()
              setContextMenu(null)
              terminalRef.current?.focus()
            }}
            className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left hover:bg-white/10"
          >
            <span>Select All</span>
          </button>
          <div className="my-1 h-px bg-white/10" />
          <button
            type="button"
            onClick={() => {
              setContextMenu(null)
              openSearchBar()
            }}
            className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left hover:bg-white/10"
          >
            <span>Find...</span>
            <span className="font-mono text-[10px] text-slate-400">Ctrl+Shift+F</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setContextMenu(null)
              clearTerminalRef.current?.()
            }}
            className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left hover:bg-white/10"
          >
            <span>Clear Terminal</span>
            <span className="font-mono text-[10px] text-slate-400">Ctrl+L</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setContextMenu(null)
              onNewTab()
            }}
            className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left hover:bg-white/10"
          >
            <span>New Tab</span>
            <span className="font-mono text-[10px] text-slate-400">Ctrl+Shift+T</span>
          </button>
        </div>
      )}
    </div>
  )
}

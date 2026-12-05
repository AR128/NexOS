import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { useEffect, useRef } from 'react'
import { getErrorMessage, reportAppError } from '../../errorHandling'
import type { AppId, ThemeMode, ThemeSettings, WallpaperPreset } from '../../types/os'
import { logSystemEvent } from '../../utils/devLogger'
import type { ShellResult } from './shellEngine'
import {
  executeShellCommand,
  formatPromptPath,
  getAutocompleteCandidates,
  loadVfs,
} from './shellEngine'

interface TerminalAppProps {
  settings: ThemeSettings
  onSetTheme: (theme: ThemeMode) => void
  onSetWallpaper: (wallpaper: WallpaperPreset) => void
  onOpenApp: (appId: AppId) => void
  onCloseTerminal: () => void
}

export function TerminalApp({
  settings,
  onSetTheme,
  onSetWallpaper,
  onOpenApp,
  onCloseTerminal,
}: TerminalAppProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const latestPropsRef = useRef({
    settings,
    onSetTheme,
    onSetWallpaper,
    onOpenApp,
    onCloseTerminal,
  })

  useEffect(() => {
    latestPropsRef.current = {
      settings,
      onSetTheme,
      onSetWallpaper,
      onOpenApp,
      onCloseTerminal,
    }
  }, [settings, onSetTheme, onSetWallpaper, onOpenApp, onCloseTerminal])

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
        fontSize: 13,
        lineHeight: 1.4,
        scrollback: 1000,
        theme: {
          background: '#00000000',
          foreground: '#e2e8f0',
          cursor: '#38bdf8',
          selectionBackground: 'rgba(56, 189, 248, 0.28)',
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
      term.focus()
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

    const promptString = () =>
      `\x1b[92mnexos@web\x1b[0m:\x1b[94m${formatPromptPath(cwd)}\x1b[0m$ `

    const renderPrompt = () => {
      term.write(promptString())
    }

    const redrawLine = (nextLine: string, nextCursor = nextLine.length) => {
      line = nextLine
      cursor = nextCursor
      term.write(`\r\x1b[2K${promptString()}${line}`)
      const back = line.length - cursor
      if (back > 0) {
        term.write(`\x1b[${back}D`)
      }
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

    try {
      const introResult = runCommand('neofetch')
      for (const outLine of introResult.output) {
        term.writeln(outLine)
      }
    } catch (error) {
      reportAppError(error, 'Terminal startup banner')
    }
    term.writeln('\x1b[90mType \x1b[32mhelp\x1b[90m to list available commands.\x1b[0m')
    renderPrompt()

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
        term.writeln(`\x1b[31mCommand failed: ${getErrorMessage(error)}\x1b[0m`)
        renderPrompt()
        return
      }

      cwd = result.nextCwd
      if (result.clearScreen) {
        term.clear()
      }
      for (const outLine of result.output) {
        term.writeln(outLine)
      }
      renderPrompt()
    }

    const handleTerminalData = (data: string) => {
      // Handle multi-char escape sequences first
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
          cursor--
          term.write('\x1b[D')
        }
        return
      }
      if (data === '\x1b[C') {
        if (cursor < line.length) {
          cursor++
          term.write('\x1b[C')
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
          term.write(`\r\n${candidates.join('  ')}\r\n`)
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
        term.writeln(`\r\n\x1b[31mInput failed: ${getErrorMessage(error)}\x1b[0m`)
        line = ''
        cursor = 0
        historyIndex = -1
        renderPrompt()
      }
    })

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
      resizeObserver?.disconnect()
      dataDisposable.dispose()
      term.dispose()
    }
  }, [])

  return (
    <div
      onClick={() => {
        const textarea = containerRef.current?.querySelector('textarea')
        textarea?.focus()
      }}
      className="h-full w-full bg-[#090e16]/85 p-3"
    >
      <div ref={containerRef} className="h-full w-full" />
    </div>
  )
}

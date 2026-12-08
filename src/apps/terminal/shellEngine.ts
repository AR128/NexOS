import { APP_REGISTRY, WALLPAPER_PRESETS } from '../../data/apps'
import type { AppId, ThemeMode, ThemeSettings, WallpaperPreset } from '../../types/os'
import {
  formatPromptPath,
  getDirectChildren,
  HOME_DIR,
  resolvePath,
  saveVfs,
  type VfsTree,
} from '../../vfs/fileSystem'

export { formatPromptPath, loadVfs, resolvePath } from '../../vfs/fileSystem'
export { saveVfs } from '../../vfs/fileSystem'
export type { VfsNode, VfsTree } from '../../vfs/fileSystem'

export interface ShellContext {
  cwd: string
  history: string[]
  sourceDepth?: number
  settings: ThemeSettings
  onSetTheme: (theme: ThemeMode) => void
  onSetWallpaper: (wallpaper: WallpaperPreset) => void
  onOpenApp: (appId: AppId) => void
  onCloseTerminal: () => void
}

export interface ShellResult {
  output: string[]
  nextCwd: string
  clearScreen?: boolean
  editor?: { filePath: string; content: string }
}

const BOOT_TIME = Date.now()

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  brightCyan: '\x1b[96m',
  green: '\x1b[32m',
  brightGreen: '\x1b[92m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  brightBlue: '\x1b[94m',
  magenta: '\x1b[35m',
  red: '\x1b[31m',
  gray: '\x1b[90m',
}


function tokenizeArgs(input: string): string[] {
  const tokens: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (quote) {
      if (ch === quote) {
        quote = null
      } else {
        current += ch
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch
    } else if (/\s/.test(ch)) {
      if (current) {
        tokens.push(current)
        current = ''
      }
    } else {
      current += ch
    }
  }
  if (current) tokens.push(current)
  return tokens
}

export const COMMAND_NAMES = [
  'help',
  'ls',
  'cd',
  'pwd',
  'cat',
  'nano',
  'touch',
  'mkdir',
  'rm',
  'echo',
  'tree',
  'clear',
  'source',
  'whoami',
  'hostname',
  'uname',
  'which',
  'uptime',
  'date',
  'neofetch',
  'history',
  'calc',
  'theme',
  'wallpaper',
  'open',
  'exit',
]

export function getAutocompleteCandidates(
  input: string,
  cwd: string,
  tree: VfsTree,
): string[] {
  const trimmedLeft = input.trimStart()
  const parts = trimmedLeft.split(/\s+/)

  if (parts.length <= 1 && !trimmedLeft.endsWith(' ')) {
    const prefix = parts[0] ?? ''
    return COMMAND_NAMES.filter((cmd) => cmd.startsWith(prefix))
  }

  const lastArg = trimmedLeft.endsWith(' ') ? '' : parts[parts.length - 1]
  const cmd = parts[0]

  if (cmd === 'open') {
    return APP_REGISTRY.map((a) => a.id).filter((id) => id.startsWith(lastArg))
  }
  if (cmd === 'theme') {
    return ['dark', 'light'].filter((t) => t.startsWith(lastArg))
  }
  if (cmd === 'wallpaper') {
    return WALLPAPER_PRESETS.map((w) => w.id).filter((w) => w.startsWith(lastArg))
  }

  const slashIdx = lastArg.lastIndexOf('/')
  const dirPart = slashIdx >= 0 ? lastArg.slice(0, slashIdx + 1) : ''
  const namePrefix = slashIdx >= 0 ? lastArg.slice(slashIdx + 1) : lastArg
  const targetDir = resolvePath(cwd, dirPart || '.')
  if (tree[targetDir]?.type !== 'dir') return []

  return getDirectChildren(tree, targetDir)
    .filter((child) => child.name.startsWith(namePrefix))
    .map((child) => `${dirPart}${child.name}${child.node.type === 'dir' ? '/' : ''}`)
}

export function executeShellCommand(
  rawInput: string,
  ctx: ShellContext,
  tree: VfsTree,
): ShellResult {
  const trimmed = rawInput.trim()
  if (!trimmed) return { output: [], nextCwd: ctx.cwd }

  const tokens = tokenizeArgs(trimmed)
  const cmd = tokens[0]
  const args = tokens.slice(1)

  if (cmd === 'clear') {
    return { output: [], nextCwd: ctx.cwd, clearScreen: true }
  }

  if (cmd === 'nano') {
    const fileArg = args.join(' ')
    if (!fileArg) {
      return {
        output: [`${ANSI.red}nano: missing filename${ANSI.reset}`],
        nextCwd: ctx.cwd,
      }
    }

    const filePath = resolvePath(ctx.cwd, fileArg)
    const parentPath = filePath.slice(0, filePath.lastIndexOf('/')) || '/'
    const node = tree[filePath]
    if (node?.type === 'dir') {
      return {
        output: [`${ANSI.red}nano: '${fileArg}' is a directory${ANSI.reset}`],
        nextCwd: ctx.cwd,
      }
    }
    if (tree[parentPath]?.type !== 'dir') {
      return {
        output: [`${ANSI.red}nano: '${fileArg}': No such directory${ANSI.reset}`],
        nextCwd: ctx.cwd,
      }
    }

    return {
      output: [],
      nextCwd: ctx.cwd,
      editor: { filePath, content: node?.content ?? '' },
    }
  }

  if (cmd === 'source') {
    const fileArg = args.join(' ')
    if (!fileArg) {
      return {
        output: [`${ANSI.red}source: filename argument required${ANSI.reset}`],
        nextCwd: ctx.cwd,
      }
    }

    if ((ctx.sourceDepth ?? 0) >= 16) {
      return {
        output: [`${ANSI.red}source: maximum script nesting depth exceeded${ANSI.reset}`],
        nextCwd: ctx.cwd,
      }
    }

    const filePath = resolvePath(ctx.cwd, fileArg)
    const node = tree[filePath]
    if (!node) {
      return {
        output: [`${ANSI.red}source: ${fileArg}: No such file or directory${ANSI.reset}`],
        nextCwd: ctx.cwd,
      }
    }
    if (node.type !== 'file') {
      return {
        output: [`${ANSI.red}source: ${fileArg}: Is a directory${ANSI.reset}`],
        nextCwd: ctx.cwd,
      }
    }

    const output: string[] = []
    let nextCwd = ctx.cwd
    let clearScreen = false
    const scriptContext = {
      ...ctx,
      sourceDepth: (ctx.sourceDepth ?? 0) + 1,
    }
    const scriptLines = (node.content ?? '').split(/\r?\n/)
    for (const [index, rawLine] of scriptLines.entries()) {
      const command = rawLine.trim()
      if (!command || command.startsWith('#')) continue

      const result = executeShellCommand(
        command,
        { ...scriptContext, cwd: nextCwd },
        tree,
      )
      nextCwd = result.nextCwd
      if (result.editor) {
        output.push(
          `${ANSI.red}source: line ${index + 1}: interactive editors cannot run from scripts${ANSI.reset}`,
        )
        continue
      }
      if (result.clearScreen) {
        output.length = 0
        clearScreen = true
      } else {
        output.push(...result.output)
      }
    }

    return { output, nextCwd, clearScreen }
  }

  if (cmd === 'help') {
    return {
      nextCwd: ctx.cwd,
      output: [
        `${ANSI.bold}${ANSI.brightCyan}NexOS Terminal Commands${ANSI.reset}`,
        `  ${ANSI.green}ls${ANSI.reset} [-l] [dir]        List directory contents`,
        `  ${ANSI.green}cd${ANSI.reset} [dir]             Change directory (~, .., / supported)`,
        `  ${ANSI.green}pwd${ANSI.reset}                  Print working directory`,
        `  ${ANSI.green}cat${ANSI.reset} <file>           Display file contents`,
        `  ${ANSI.green}nano${ANSI.reset} <file>          Edit or create a file`,
        `  ${ANSI.green}touch${ANSI.reset} <file>         Create an empty file`,
        `  ${ANSI.green}mkdir${ANSI.reset} <dir>          Create a new directory`,
        `  ${ANSI.green}rm${ANSI.reset} [-r] <path>       Remove a file or directory`,
        `  ${ANSI.green}echo${ANSI.reset} <text> [> file] Print text or write/append (>>) to a file`,
        `  ${ANSI.green}tree${ANSI.reset} [dir]           Show directory tree`,
        `  ${ANSI.green}clear${ANSI.reset}                Clear terminal screen`,
        `  ${ANSI.green}source${ANSI.reset} <file>        Run commands from a script in this session`,
        `  ${ANSI.green}date${ANSI.reset} / ${ANSI.green}uptime${ANSI.reset}        Show date or session uptime`,
        `  ${ANSI.green}whoami${ANSI.reset} / ${ANSI.green}uname${ANSI.reset}       Show user and system info`,
        `  ${ANSI.green}neofetch${ANSI.reset}             Display NexOS system summary`,
        `  ${ANSI.green}calc${ANSI.reset} <expr>          Evaluate arithmetic expression`,
        `  ${ANSI.green}theme${ANSI.reset} [dark|light]   View or switch desktop theme`,
        `  ${ANSI.green}wallpaper${ANSI.reset} [preset]   Switch desktop wallpaper`,
        `  ${ANSI.green}open${ANSI.reset} <app>           Launch a NexOS app (e.g. open notes)`,
        `  ${ANSI.green}history${ANSI.reset}              Show command history`,
        `  ${ANSI.green}which${ANSI.reset} <cmd>          Locate a command in PATH`,
        `  ${ANSI.green}exit${ANSI.reset}                 Close Terminal window`,
      ],
    }
  }

  if (cmd === 'pwd') {
    return { output: [ctx.cwd], nextCwd: ctx.cwd }
  }

  if (cmd === 'whoami') {
    return { output: ['nexos'], nextCwd: ctx.cwd }
  }

  if (cmd === 'hostname') {
    const etcHost = tree['/etc/hostname']?.type === 'file'
      ? tree['/etc/hostname'].content?.trim()
      : ''
    return { output: [etcHost || 'nexos-web'], nextCwd: ctx.cwd }
  }

  if (cmd === 'which') {
    const target = args[0]
    if (!target) {
      return { output: [`${ANSI.red}which: missing command argument${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    const pathDirs = ['/usr/local/bin', '/usr/bin', '/bin']
    for (const dir of pathDirs) {
      const candidate = `${dir}/${target}`
      if (tree[candidate]?.type === 'file') {
        return { output: [candidate], nextCwd: ctx.cwd }
      }
    }
    if (COMMAND_NAMES.includes(target)) {
      return { output: [`${target}: shell built-in command`], nextCwd: ctx.cwd }
    }
    return { output: [`${ANSI.red}${target} not found in /usr/local/bin:/usr/bin:/bin${ANSI.reset}`], nextCwd: ctx.cwd }
  }

  if (cmd === 'uname') {
    const all = args.includes('-a')
    return {
      output: [
        all
          ? 'NexOS 1.0.0 nexos-web xterm.js-shell React-19 browser-wasm'
          : 'NexOS',
      ],
      nextCwd: ctx.cwd,
    }
  }

  if (cmd === 'date') {
    return { output: [new Date().toString()], nextCwd: ctx.cwd }
  }

  if (cmd === 'uptime') {
    const secs = Math.max(1, Math.floor((Date.now() - BOOT_TIME) / 1000))
    const mins = Math.floor(secs / 60)
    const rem = secs % 60
    return { output: [`up ${mins}m ${rem}s`], nextCwd: ctx.cwd }
  }

  if (cmd === 'history') {
    if (ctx.history.length === 0) return { output: ['(no history yet)'], nextCwd: ctx.cwd }
    return {
      output: ctx.history.map((item, idx) => `  ${String(idx + 1).padStart(3, ' ')}  ${item}`),
      nextCwd: ctx.cwd,
    }
  }

  if (cmd === 'ls') {
    const longMode = args.includes('-l') || args.includes('-la') || args.includes('-al')
    const showAll = args.includes('-a') || args.includes('-la') || args.includes('-al')
    const pathArg = args.find((a) => !a.startsWith('-')) ?? '.'
    const targetPath = resolvePath(ctx.cwd, pathArg)
    const targetNode = tree[targetPath]

    if (!targetNode) {
      return { output: [`${ANSI.red}ls: cannot access '${pathArg}': No such file or directory${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    if (targetNode.type === 'file') {
      return { output: [pathArg], nextCwd: ctx.cwd }
    }

    const children = getDirectChildren(tree, targetPath)
    if (!longMode) {
      const names = [
        ...(showAll ? [`${ANSI.brightBlue}.${ANSI.reset}`, `${ANSI.brightBlue}..${ANSI.reset}`] : []),
        ...children.map((c) =>
          c.node.type === 'dir'
            ? `${ANSI.brightBlue}${c.name}/${ANSI.reset}`
            : c.name,
        ),
      ]
      return { output: names.length > 0 ? [names.join('   ')] : [], nextCwd: ctx.cwd }
    }

    const lines = children.map((c) => {
      const kind = c.node.type === 'dir' ? 'drwxr-xr-x' : '-rw-r--r--'
      const size = c.node.type === 'dir' ? 4096 : (c.node.content?.length ?? 0)
      const label =
        c.node.type === 'dir' ? `${ANSI.brightBlue}${c.name}/${ANSI.reset}` : c.name
      return `${ANSI.dim}${kind}  nexos${ANSI.reset}  ${String(size).padStart(5, ' ')}  ${label}`
    })
    return { output: lines, nextCwd: ctx.cwd }
  }

  if (cmd === 'cd') {
    const targetArg = args[0] ?? '~'
    const targetPath = resolvePath(ctx.cwd, targetArg)
    const node = tree[targetPath]
    if (!node) {
      return { output: [`${ANSI.red}cd: ${targetArg}: No such file or directory${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    if (node.type !== 'dir') {
      return { output: [`${ANSI.red}cd: ${targetArg}: Not a directory${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    return { output: [], nextCwd: targetPath }
  }

  if (cmd === 'cat') {
    if (!args[0]) {
      return { output: [`${ANSI.red}cat: missing file operand${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    const targetPath = resolvePath(ctx.cwd, args[0])
    const node = tree[targetPath]
    if (!node) {
      return { output: [`${ANSI.red}cat: ${args[0]}: No such file or directory${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    if (node.type === 'dir') {
      return { output: [`${ANSI.red}cat: ${args[0]}: Is a directory${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    return { output: (node.content ?? '').split('\n'), nextCwd: ctx.cwd }
  }

  if (cmd === 'touch') {
    if (!args[0]) {
      return { output: [`${ANSI.red}touch: missing file operand${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    const targetPath = resolvePath(ctx.cwd, args[0])
    const parent = targetPath.slice(0, targetPath.lastIndexOf('/')) || '/'
    if (tree[parent]?.type !== 'dir') {
      return { output: [`${ANSI.red}touch: cannot touch '${args[0]}': Parent directory does not exist${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    if (tree[targetPath]?.type === 'dir') {
      return { output: [`${ANSI.red}touch: '${args[0]}' is a directory${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    tree[targetPath] = {
      type: 'file',
      content: tree[targetPath]?.content ?? '',
      updatedAt: Date.now(),
    }
    saveVfs(tree)
    return { output: [], nextCwd: ctx.cwd }
  }

  if (cmd === 'mkdir') {
    if (!args[0]) {
      return { output: [`${ANSI.red}mkdir: missing operand${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    const targetPath = resolvePath(ctx.cwd, args[0])
    if (tree[targetPath]) {
      return { output: [`${ANSI.red}mkdir: cannot create directory '${args[0]}': File exists${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    const parent = targetPath.slice(0, targetPath.lastIndexOf('/')) || '/'
    if (tree[parent]?.type !== 'dir') {
      return { output: [`${ANSI.red}mkdir: cannot create directory '${args[0]}': No such parent directory${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    tree[targetPath] = { type: 'dir', updatedAt: Date.now() }
    saveVfs(tree)
    return { output: [], nextCwd: ctx.cwd }
  }

  if (cmd === 'rm') {
    const recursive = args.includes('-r') || args.includes('-rf')
    const targetArg = args.find((a) => !a.startsWith('-'))
    if (!targetArg) {
      return { output: [`${ANSI.red}rm: missing operand${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    const targetPath = resolvePath(ctx.cwd, targetArg)
    if (targetPath === '/' || targetPath === HOME_DIR) {
      return { output: [`${ANSI.red}rm: refusing to remove protected directory '${targetArg}'${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    const node = tree[targetPath]
    if (!node) {
      return { output: [`${ANSI.red}rm: cannot remove '${targetArg}': No such file or directory${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    if (node.type === 'dir') {
      const children = getDirectChildren(tree, targetPath)
      if (children.length > 0 && !recursive) {
        return { output: [`${ANSI.red}rm: cannot remove '${targetArg}': Directory not empty (use -r)${ANSI.reset}`], nextCwd: ctx.cwd }
      }
      const prefix = `${targetPath}/`
      for (const key of Object.keys(tree)) {
        if (key === targetPath || key.startsWith(prefix)) {
          delete tree[key]
        }
      }
    } else {
      delete tree[targetPath]
    }
    saveVfs(tree)
    return { output: [], nextCwd: ctx.cwd }
  }

  if (cmd === 'echo') {
    const appendIdx = args.indexOf('>>')
    const writeIdx = args.indexOf('>')
    const redirIdx = appendIdx >= 0 ? appendIdx : writeIdx

    if (redirIdx >= 0) {
      const text = args.slice(0, redirIdx).join(' ')
      const fileArg = args[redirIdx + 1]
      if (!fileArg) {
        return { output: [`${ANSI.red}echo: syntax error near unexpected token${ANSI.reset}`], nextCwd: ctx.cwd }
      }
      const targetPath = resolvePath(ctx.cwd, fileArg)
      const parent = targetPath.slice(0, targetPath.lastIndexOf('/')) || '/'
      if (tree[parent]?.type !== 'dir') {
        return { output: [`${ANSI.red}echo: ${fileArg}: No such directory${ANSI.reset}`], nextCwd: ctx.cwd }
      }
      const prevContent = tree[targetPath]?.content ?? ''
      tree[targetPath] = {
        type: 'file',
        content: appendIdx >= 0 && prevContent ? `${prevContent}\n${text}` : text,
        updatedAt: Date.now(),
      }
      saveVfs(tree)
      return { output: [], nextCwd: ctx.cwd }
    }

    return { output: [args.join(' ')], nextCwd: ctx.cwd }
  }

  if (cmd === 'tree') {
    const targetPath = resolvePath(ctx.cwd, args[0] ?? '.')
    if (tree[targetPath]?.type !== 'dir') {
      return { output: [`${ANSI.red}tree: '${args[0] ?? '.'}' is not a directory${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    const out: string[] = [`${ANSI.brightBlue}${formatPromptPath(targetPath)}${ANSI.reset}`]
    const walk = (dir: string, prefix: string) => {
      const children = getDirectChildren(tree, dir)
      children.forEach((child, idx) => {
        const isLast = idx === children.length - 1
        const connector = isLast ? '└── ' : '├── '
        const label =
          child.node.type === 'dir'
            ? `${ANSI.brightBlue}${child.name}/${ANSI.reset}`
            : child.name
        out.push(`${prefix}${connector}${label}`)
        if (child.node.type === 'dir') {
          walk(child.path, `${prefix}${isLast ? '    ' : '│   '}`)
        }
      })
    }
    walk(targetPath, '')
    return { output: out, nextCwd: ctx.cwd }
  }

  if (cmd === 'calc') {
    const expr = args.join(' ')
    if (!expr) {
      return { output: [`${ANSI.yellow}Usage: calc <expression>${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    try {
      const sanitized = expr.replace(/[^0-9+\-*/.%() ]/g, '')
      const result = Function(`"use strict"; return (${sanitized})`)()
      return {
        output: [Number.isFinite(result) ? `${ANSI.brightGreen}${result}${ANSI.reset}` : 'Error'],
        nextCwd: ctx.cwd,
      }
    } catch {
      return { output: [`${ANSI.red}calc: invalid expression${ANSI.reset}`], nextCwd: ctx.cwd }
    }
  }

  if (cmd === 'theme') {
    const target = args[0]
    if (!target) {
      return { output: [`Current theme: ${ANSI.brightCyan}${ctx.settings.theme}${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    if (target === 'dark' || target === 'light') {
      ctx.onSetTheme(target)
      return { output: [`Theme switched to ${ANSI.brightGreen}${target}${ANSI.reset}.`], nextCwd: ctx.cwd }
    }
    return { output: [`${ANSI.red}Usage: theme [dark|light]${ANSI.reset}`], nextCwd: ctx.cwd }
  }

  if (cmd === 'wallpaper') {
    const target = args[0]
    const valid = WALLPAPER_PRESETS.map((w) => w.id)
    if (!target) {
      return {
        output: [
          `Current wallpaper: ${ANSI.brightCyan}${ctx.settings.wallpaper}${ANSI.reset}`,
          `Available: ${valid.join(', ')}`,
        ],
        nextCwd: ctx.cwd,
      }
    }
    if (valid.includes(target as WallpaperPreset)) {
      ctx.onSetWallpaper(target as WallpaperPreset)
      return { output: [`Wallpaper set to ${ANSI.brightGreen}${target}${ANSI.reset}.`], nextCwd: ctx.cwd }
    }
    return { output: [`${ANSI.red}Unknown wallpaper '${target}'. Available: ${valid.join(', ')}${ANSI.reset}`], nextCwd: ctx.cwd }
  }

  if (cmd === 'open') {
    const target = args[0]
    if (!target) {
      return {
        output: [`Available apps: ${APP_REGISTRY.map((a) => a.id).join(', ')}`],
        nextCwd: ctx.cwd,
      }
    }
    const found = APP_REGISTRY.find(
      (a) => a.id === target || a.name.toLowerCase() === target.toLowerCase(),
    )
    if (!found) {
      return { output: [`${ANSI.red}open: app '${target}' not found${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    ctx.onOpenApp(found.id)
    return { output: [`Opening ${ANSI.brightCyan}${found.name}${ANSI.reset}...`], nextCwd: ctx.cwd }
  }

  if (cmd === 'neofetch') {
    const hostName =
      (tree['/etc/hostname']?.type === 'file' ? tree['/etc/hostname'].content?.trim() : '') ||
      'nexos-web'
    return {
      nextCwd: ctx.cwd,
      output: [
        `${ANSI.brightCyan}   _  __           ____  _____ ${ANSI.reset}  ${ANSI.bold}nexos@${hostName}${ANSI.reset}`,
        `${ANSI.brightCyan}  / |/ /___  _  __/ __ \\/ ___/ ${ANSI.reset}  ---------------`,
        `${ANSI.brightCyan} /    // -_)| |/_/ /_/ /\\__ \\  ${ANSI.reset}  ${ANSI.cyan}OS:${ANSI.reset} NexOS 1.0 (Browser Desktop)`,
        `${ANSI.brightCyan}/_/|_/ \\__/ />  <\\____/___/ /  ${ANSI.reset}  ${ANSI.cyan}Shell:${ANSI.reset} xterm.js + NexShell`,
        `${ANSI.brightCyan}           /_/|_|      /____/  ${ANSI.reset}  ${ANSI.cyan}Theme:${ANSI.reset} ${ctx.settings.theme} (${ctx.settings.accent})`,
        `                                 ${ANSI.cyan}Wallpaper:${ANSI.reset} ${ctx.settings.wallpaper}`,
        `                                 ${ANSI.cyan}UI Stack:${ANSI.reset} Vite + React  `,
      ],
    }
  }

  if (cmd === 'exit') {
    ctx.onCloseTerminal()
    return { output: [], nextCwd: ctx.cwd }
  }

  // Execute script by explicit path or from PATH (/usr/local/bin, /usr/bin, /bin)
  const scriptPath =
    cmd.startsWith('/') || cmd.startsWith('./') || cmd.startsWith('../')
      ? resolvePath(ctx.cwd, cmd)
      : ['/usr/local/bin', '/usr/bin', '/bin']
          .map((dir) => `${dir}/${cmd}`)
          .find((candidate) => tree[candidate]?.type === 'file')

  if (scriptPath && tree[scriptPath]?.type === 'file') {
    const content = tree[scriptPath].content ?? ''
    const depth = ctx.sourceDepth ?? 0
    if (depth >= 8) {
      return { output: [`${ANSI.red}${cmd}: maximum script recursion depth exceeded${ANSI.reset}`], nextCwd: ctx.cwd }
    }
    const lines = content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))

    if (lines.length === 0) {
      return {
        output: [`${ANSI.gray}${scriptPath}: NexOS built-in stub${ANSI.reset}`],
        nextCwd: ctx.cwd,
      }
    }

    let currentCwd = ctx.cwd
    const output: string[] = []
    let clearScreen = false
    for (const scriptLine of lines) {
      const res = executeShellCommand(
        scriptLine,
        { ...ctx, cwd: currentCwd, sourceDepth: depth + 1 },
        tree,
      )
      currentCwd = res.nextCwd
      if (res.clearScreen) {
        clearScreen = true
        output.length = 0
      }
      output.push(...res.output)
    }
    return { output, nextCwd: currentCwd, clearScreen }
  }

  return {
    output: [`${ANSI.red}${cmd}: command not found${ANSI.reset} — type ${ANSI.green}help${ANSI.reset} for commands.`],
    nextCwd: ctx.cwd,
  }
}

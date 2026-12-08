import {
  getStoredValue,
  notifyStoredValueChanged,
  setStoredValue,
} from '../storage/indexedDb'
import { reportAppError } from '../errorHandling'
import { logSystemEvent } from '../utils/devLogger'

export interface VfsNode {
  type: 'dir' | 'file'
  content?: string
  mime?: string
  size?: number
  updatedAt: number
  originalPath?: string
}

export type VfsTree = Record<string, VfsNode>

export const VFS_STORAGE_KEY = 'nexos:vfs-tree'
export const HOME_DIR = '/home/nexos'
export const TRASH_DIR = '/home/nexos/.Trash'

export function isPathInTrash(path: string | undefined): boolean {
  return path === TRASH_DIR || Boolean(path?.startsWith(`${TRASH_DIR}/`))
}

function containsTrashDirectory(path: string): boolean {
  return path === TRASH_DIR || TRASH_DIR.startsWith(`${path === '/' ? '' : path}/`)
}

let vfsCache: VfsTree = createInitialVfs()
let initialization: Promise<void> | null = null
let pendingWrite: Promise<void> = Promise.resolve()

export function isVfsTree(value: unknown): value is VfsTree {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const tree = value as Record<string, unknown>
  const root = tree['/']
  const home = tree[HOME_DIR]
  return (
    typeof root === 'object' &&
    root !== null &&
    'type' in root &&
    root.type === 'dir' &&
    typeof home === 'object' &&
    home !== null &&
    'type' in home &&
    home.type === 'dir'
  )
}

export function getParentPath(path: string): string {
  if (path === '/') return '/'
  const parent = path.slice(0, path.lastIndexOf('/'))
  return parent || '/'
}

export function getBaseName(path: string): string {
  return path === '/' ? '/' : path.slice(path.lastIndexOf('/') + 1)
}

export function getAvailableFileName(tree: VfsTree, directory: string, preferredName: string): string {
  const getPath = (name: string) => `${directory === '/' ? '' : directory}/${name}`
  if (!tree[getPath(preferredName)]) return preferredName

  const extensionIndex = preferredName.lastIndexOf('.')
  const stem = extensionIndex > 0 ? preferredName.slice(0, extensionIndex) : preferredName
  const extension = extensionIndex > 0 ? preferredName.slice(extensionIndex) : ''
  let suffix = 2
  while (tree[getPath(`${stem}${suffix}${extension}`)]) suffix++
  return `${stem}${suffix}${extension}`
}

export function resolvePath(cwd: string, target: string): string {
  let raw = target.trim()
  if (!raw || raw === '~') return HOME_DIR
  if (raw.startsWith('~/')) raw = `${HOME_DIR}/${raw.slice(2)}`
  const combined = raw.startsWith('/') ? raw : `${cwd === '/' ? '' : cwd}/${raw}`
  const stack: string[] = []
  for (const part of combined.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') stack.pop()
    else stack.push(part)
  }
  return `/${stack.join('/')}`
}

export function formatPromptPath(cwd: string): string {
  if (cwd === HOME_DIR) return '~'
  if (cwd.startsWith(`${HOME_DIR}/`)) return `~${cwd.slice(HOME_DIR.length)}`
  return cwd
}

export function createInitialVfs(): VfsTree {
  const now = Date.now()
  const dir = (): VfsNode => ({ type: 'dir', updatedAt: now })
  const file = (content: string, mime = 'text/plain'): VfsNode => ({
    type: 'file',
    content,
    mime,
    size: content.length,
    updatedAt: now,
  })
  const builtinStub = (name: string, summary: string) =>
    file(`#!/bin/sh\n# NexOS builtin command: ${name}\n# ${summary}\n`, 'text/x-shellscript')

  return {
    '/': dir(),
    '/bin': dir(),
    '/bin/sh': builtinStub('sh', 'NexOS interactive command shell'),
    '/bin/ls': builtinStub('ls', 'List directory contents'),
    '/bin/cat': builtinStub('cat', 'Concatenate and print files'),
    '/bin/echo': builtinStub('echo', 'Display a line of text'),
    '/bin/pwd': builtinStub('pwd', 'Print name of current/working directory'),
    '/bin/mkdir': builtinStub('mkdir', 'Create directories'),
    '/bin/rm': builtinStub('rm', 'Remove files or directories'),
    '/bin/touch': builtinStub('touch', 'Create empty files or update timestamps'),
    '/bin/tree': builtinStub('tree', 'List contents of directories in a tree-like format'),
    '/bin/clear': builtinStub('clear', 'Clear the terminal screen'),
    '/bin/nano': builtinStub('nano', 'Terminal text editor'),
    '/bin/neofetch': builtinStub('neofetch', 'System information tool'),
    '/bin/which': builtinStub('which', 'Locate a command in PATH'),
    '/bin/sysinfo': file(
      '#!/bin/sh\n# System summary script\nuname -a\nhostname\nwhoami\nuptime\n',
      'text/x-shellscript',
    ),
    '/etc': dir(),
    '/etc/os-release': file(
      'NAME="NexOS"\nVERSION="2.0"\nID=nexos\nPRETTY_NAME="NexOS Web Desktop 2.0"\nHOME_URL="https://nexos.local"\n',
    ),
    '/etc/hostname': file('nexos-web\n'),
    '/etc/hosts': file('127.0.0.1\tlocalhost\n127.0.1.1\tnexos-web\n::1\t\tlocalhost\n'),
    '/etc/passwd': file(
      'root:x:0:0:root:/root:/bin/sh\nnexos:x:1000:1000:NexOS User:/home/nexos:/bin/sh\n',
    ),
    '/etc/shells': file('/bin/sh\n/bin/nexsh\n'),
    '/etc/motd': file(
      'Welcome to NexOS 2.0 (Browser Desktop).\nType "help" for available commands, or run "sysinfo" for system details.\n',
    ),
    '/etc/profile': file(
      '# /etc/profile: system-wide environment for NexOS shell\nPATH=/usr/local/bin:/usr/bin:/bin\nHOME=/home/nexos\n',
      'text/x-shellscript',
    ),
    '/tmp': dir(),
    '/tmp/nexos-session.pid': file('1000\n'),
    '/tmp/README.tmp': file(
      'Temporary workspace (/tmp).\nFiles placed here are available to all NexOS apps.\n',
    ),
    '/usr': dir(),
    '/usr/bin': dir(),
    '/usr/bin/hello': file(
      '#!/bin/sh\n# Sample executable script in /usr/bin\necho Hello from /usr/bin/hello!\n',
      'text/x-shellscript',
    ),
    '/usr/bin/env': builtinStub('env', 'Print or run in modified environment'),
    '/usr/local': dir(),
    '/usr/local/bin': dir(),
    '/usr/share': dir(),
    '/usr/share/doc': dir(),
    '/usr/share/doc/nexos': dir(),
    '/usr/share/doc/nexos/README.md': file(
      '# NexOS System Documentation\n\n## Directory Hierarchy\n- `/bin` — Essential command binaries and scripts (e.g. `sysinfo`)\n- `/etc` — System configuration (`os-release`, `hostname`, `passwd`, `hosts`)\n- `/home/nexos` — User home directory (`Desktop`, `Documents`, `Downloads`, `Projects`)\n- `/tmp` — Temporary files\n- `/usr` — User programs (`/usr/bin`, `/usr/local/bin`) and documentation (`/usr/share/doc`)\n- `/var` — Variable data and system logs (`/var/log/syslog`, `/var/log/dmesg`)\n\n## Running Custom Scripts\nPlace any shell script inside `/usr/local/bin`, `/usr/bin`, or `/bin` and run it by name in Terminal!\n',
      'text/markdown',
    ),
    '/var': dir(),
    '/var/log': dir(),
    '/var/log/syslog': file(
      `[${new Date(now).toISOString()}] kernel: NexOS VFS mounted at /\n[${new Date(now).toISOString()}] systemd[1]: Started NexOS Desktop Shell\n[${new Date(now).toISOString()}] systemd[1]: Reached target Graphical Interface\n`,
    ),
    '/var/log/dmesg': file(
      '[    0.000000] NexOS kernel: WebAssembly/JS runtime initialized\n[    0.012400] vfs: IndexedDB persistent filesystem ready\n[    0.025100] display: Glass compositor active\n',
    ),
    '/var/tmp': dir(),
    '/home': dir(),
    '/home/nexos': dir(),
    '/home/nexos/.bashrc': file(
      '# ~/.bashrc - user shell configuration\n# Add commands here and run `source ~/.bashrc` to apply.\n',
      'text/x-shellscript',
    ),
    '/home/nexos/.profile': file(
      '# ~/.profile - user session defaults\n',
      'text/x-shellscript',
    ),
    '/home/nexos/Desktop': dir(),
    '/home/nexos/Documents': dir(),
    '/home/nexos/Downloads': dir(),
    '/home/nexos/Music': dir(),
    '/home/nexos/Pictures': dir(),
    '/home/nexos/Videos': dir(),
    '/home/nexos/Projects': dir(),
    '/home/nexos/.Trash': dir(),
    '/home/nexos/readme.txt': file(
      'Welcome to NexOS Terminal!\nThis is a persistent virtual filesystem stored in your browser.',
      'text/plain',
    ),
    '/home/nexos/Documents/notes.md': file(
      '# NexOS Notes\n\n- React + TypeScript\n- Persistent browser virtual filesystem\n- Shared with the terminal and File Explorer',
      'text/markdown',
    ),
    '/home/nexos/Documents/scratchpad.md': file(
      '# NexOS Scratchpad\n\n- Clean React + Tailwind CSS folder layout\n- Translucent desktop shell\n- Persistent virtual files\n',
      'text/markdown',
    ),
    '/home/nexos/Projects/hello.ts': file(
      'export function greet(name: string) {\n  return `Hello from NexOS, ${name}!`\n}',
      'text/typescript',
    ),
  }
}

export async function initializeVfs(): Promise<void> {
  if (initialization) return initialization
  initialization = (async () => {
    const stored = await getStoredValue<unknown>(VFS_STORAGE_KEY)
    const initial = createInitialVfs()
    if (stored === undefined) {
      vfsCache = initial
      await setStoredValue(VFS_STORAGE_KEY, vfsCache)
      return
    }
    if (!isVfsTree(stored)) {
      const backupKey = `${VFS_STORAGE_KEY}:recovery-${Date.now()}`
      await setStoredValue(backupKey, stored)
      vfsCache = initial
      await setStoredValue(VFS_STORAGE_KEY, vfsCache)
      reportAppError(
        new Error(`Saved filesystem data was invalid. A recovery copy was stored as "${backupKey}".`),
        'Filesystem recovery',
      )
      return
    }

    // Seed standard Linux system files if this existing VFS hasn't been populated yet
    if (!stored['/etc/os-release']) {
      let seeded = false
      const merged: VfsTree = { ...stored }
      for (const [path, node] of Object.entries(initial)) {
        const isSystemPath =
          path.startsWith('/bin/') ||
          path.startsWith('/etc/') ||
          path.startsWith('/tmp/') ||
          path.startsWith('/usr/') ||
          path.startsWith('/var/') ||
          path === '/home/nexos/.bashrc' ||
          path === '/home/nexos/.profile'
        if (isSystemPath && !merged[path]) {
          merged[path] = node
          seeded = true
        }
      }
      vfsCache = merged
      if (seeded) {
        await setStoredValue(VFS_STORAGE_KEY, vfsCache)
      }
      return
    }

    vfsCache = stored
  })().catch((error: unknown) => {
    initialization = null
    throw error
  })
  return initialization
}

export function loadVfs(): VfsTree {
  return vfsCache
}

export async function refreshVfs(): Promise<VfsTree> {
  const stored = await getStoredValue<unknown>(VFS_STORAGE_KEY)
  if (stored === undefined) return vfsCache
  if (!isVfsTree(stored)) {
    throw new Error('Saved filesystem data is invalid and could not be refreshed.')
  }
  vfsCache = stored
  return vfsCache
}

export function saveVfs(tree: VfsTree): void {
  vfsCache = tree
  const snapshot = cloneVfsTree(tree)
  pendingWrite = pendingWrite
    .catch(() => undefined)
    .then(() => setStoredValue(VFS_STORAGE_KEY, snapshot))
    .then(() => {
      notifyStoredValueChanged(VFS_STORAGE_KEY)
    })
    .catch((error: unknown) => {
      reportAppError(error, 'Browser storage')
    })
}

export function cloneVfsTree(tree: VfsTree): VfsTree {
  const copy: VfsTree = {}
  for (const [path, node] of Object.entries(tree)) {
    copy[path] = { ...node }
  }
  return copy
}

export async function waitForPendingVfsWrites(): Promise<void> {
  await pendingWrite
}

export async function captureVfsSnapshot(): Promise<VfsTree> {
  await waitForPendingVfsWrites()
  return cloneVfsTree(vfsCache)
}

export async function replaceVfs(tree: VfsTree): Promise<void> {
  if (!isVfsTree(tree)) {
    throw new Error('Cannot replace filesystem with an invalid VFS tree.')
  }
  await waitForPendingVfsWrites()
  const copy = cloneVfsTree(tree)
  await setStoredValue(VFS_STORAGE_KEY, copy)
  vfsCache = copy
  notifyStoredValueChanged(VFS_STORAGE_KEY)
}

export function getDirectChildren(tree: VfsTree, dirPath: string): Array<{ name: string; path: string; node: VfsNode }> {
  const prefix = dirPath === '/' ? '/' : `${dirPath}/`
  const children: Array<{ name: string; path: string; node: VfsNode }> = []
  for (const [path, node] of Object.entries(tree)) {
    if (path === dirPath || !path.startsWith(prefix)) continue
    if (path.slice(prefix.length).includes('/')) continue
    const name = path.slice(prefix.length)
    if (name) children.push({ name, path, node })
  }
  return children.sort((a, b) => {
    if (a.node.type !== b.node.type) return a.node.type === 'dir' ? -1 : 1
    return a.name.localeCompare(b.name)
  })
}

export function createDirectory(tree: VfsTree, cwd: string, name: string): string | null {
  const target = resolvePath(cwd, name)
  if (isPathInTrash(target) || tree[target]) return null
  const parent = getParentPath(target)
  if (tree[parent]?.type !== 'dir') return null
  tree[target] = { type: 'dir', updatedAt: Date.now() }
  saveVfs(tree)
  logSystemEvent('VFS', `MKDIR ${target}`)
  return target
}

export function createFile(tree: VfsTree, cwd: string, name: string, content = '', mime = 'text/plain'): string | null {
  const target = resolvePath(cwd, name)
  if (isPathInTrash(target) || tree[target]) return null
  const parent = getParentPath(target)
  if (tree[parent]?.type !== 'dir') return null
  tree[target] = { type: 'file', content, mime, size: content.length, updatedAt: Date.now() }
  saveVfs(tree)
  logSystemEvent('VFS', `CREATE ${target}`)
  return target
}

export function writeFile(tree: VfsTree, path: string, content: string, mime?: string): boolean {
  if (isPathInTrash(path)) return false
  const node = tree[path]
  if (!node || node.type !== 'file') return false
  node.content = content
  node.mime = mime ?? node.mime
  node.size = content.length
  node.updatedAt = Date.now()
  saveVfs(tree)
  logSystemEvent('VFS', `WRITE ${path} (${content.length}B)`)
  return true
}

export function removePath(tree: VfsTree, path: string, recursive = false): boolean {
  if (path === '/' || path === HOME_DIR || containsTrashDirectory(path)) return false
  const node = tree[path]
  if (!node) return false
  if (node.type === 'dir' && !recursive) {
    if (getDirectChildren(tree, path).length > 0) return false
  }
  const prefix = `${path}/`
  for (const key of Object.keys(tree)) {
    if (key === path || key.startsWith(prefix)) delete tree[key]
  }
  saveVfs(tree)
  logSystemEvent('VFS', `REMOVE ${path}`)
  return true
}

export function renamePath(tree: VfsTree, path: string, newName: string): string | null {
  const node = tree[path]
  if (
    isPathInTrash(path) ||
    containsTrashDirectory(path) ||
    !node ||
    !newName.trim() ||
    newName.includes('/') ||
    newName === '.' ||
    newName === '..'
  ) return null
  const destination = `${getParentPath(path) === '/' ? '' : getParentPath(path)}/${newName}`
  if (tree[destination] || destination === path) return null
  const prefix = `${path}/`
  const entries = Object.entries(tree).filter(([key]) => key === path || key.startsWith(prefix))
  for (const [key] of entries) delete tree[key]
  for (const [key, entry] of entries) {
    const movedKey = key === path ? destination : `${destination}${key.slice(path.length)}`
    const renamedNode = { ...entry, updatedAt: Date.now() }
    if (key === path && getParentPath(path) === TRASH_DIR && renamedNode.originalPath) {
      const originalParent = getParentPath(renamedNode.originalPath)
      renamedNode.originalPath = `${originalParent === '/' ? '' : originalParent}/${newName}`
    }
    tree[movedKey] = renamedNode
  }
  saveVfs(tree)
  logSystemEvent('VFS', `RENAME ${path} -> ${destination}`)
  return destination
}

export function copyPath(tree: VfsTree, source: string, destinationDir: string): string | null {
  if (
    isPathInTrash(source) ||
    containsTrashDirectory(source) ||
    isPathInTrash(destinationDir)
  ) return null
  const node = tree[source]
  if (!node) return null
  const parent = tree[destinationDir]
  if (parent?.type !== 'dir') return null
  if (destinationDir === source || destinationDir.startsWith(`${source}/`) && node.type === 'dir') return null
  const base = getBaseName(source)
  let destination = `${destinationDir === '/' ? '' : destinationDir}/${base}`
  let suffix = 1
  while (tree[destination]) {
    const dot = base.lastIndexOf('.')
    const name = node.type === 'file' && dot > 0 ? `${base.slice(0, dot)}-copy${suffix}${base.slice(dot)}` : `${base}-copy${suffix}`
    destination = `${destinationDir === '/' ? '' : destinationDir}/${name}`
    suffix++
  }
  const entries = Object.entries(tree).filter(([key]) => key === source || key.startsWith(`${source}/`))
  for (const [key, entry] of entries) {
    const copiedKey = key === source ? destination : `${destination}${key.slice(source.length)}`
    tree[copiedKey] = { ...entry, updatedAt: Date.now() }
  }
  saveVfs(tree)
  logSystemEvent('VFS', `COPY ${source} -> ${destination}`)
  return destination
}

function movePathInternal(
  tree: VfsTree,
  source: string,
  destinationDir: string,
  destinationName: string,
  allowTrashSource = false,
  allowTrashDestination = false,
): string | null {
  if (
    (!allowTrashSource && isPathInTrash(source)) ||
    (!allowTrashSource && containsTrashDirectory(source)) ||
    (!allowTrashDestination && isPathInTrash(destinationDir))
  ) return null

  const node = tree[source]
  if (!node || tree[destinationDir]?.type !== 'dir') return null
  if (
    !destinationName ||
    destinationName.includes('/') ||
    source === destinationDir ||
    destinationDir.startsWith(`${source}/`) ||
    source === '/' ||
    source === HOME_DIR
  ) return null
  const destination = `${destinationDir === '/' ? '' : destinationDir}/${destinationName}`
  if (tree[destination]) return null
  const entries = Object.entries(tree).filter(([key]) => key === source || key.startsWith(`${source}/`))
  for (const [key] of entries) delete tree[key]
  for (const [key, entry] of entries) {
    const movedKey = key === source ? destination : `${destination}${key.slice(source.length)}`
    const movedNode = { ...entry, updatedAt: Date.now() }
    if (key === source && getParentPath(source) === TRASH_DIR) {
      delete movedNode.originalPath
    }
    tree[movedKey] = movedNode
  }
  saveVfs(tree)
  logSystemEvent('VFS', `MOVE ${source} -> ${destination}`)
  return destination
}

export function movePath(
  tree: VfsTree,
  source: string,
  destinationDir: string,
  destinationName = getBaseName(source),
): string | null {
  return movePathInternal(tree, source, destinationDir, destinationName)
}

export function moveToTrash(tree: VfsTree, path: string): string | null {
  if (
    path === '/' ||
    path === HOME_DIR ||
    containsTrashDirectory(path) ||
    path.startsWith(`${TRASH_DIR}/`)
  ) return null
  const node = tree[path]
  if (!node) return null
  if (!tree[TRASH_DIR]) tree[TRASH_DIR] = { type: 'dir', updatedAt: Date.now() }
  const previousOriginalPath = node.originalPath
  const trashName = getAvailableFileName(tree, TRASH_DIR, getBaseName(path))
  node.originalPath = path
  const movedPath = movePathInternal(tree, path, TRASH_DIR, trashName, false, true)
  if (!movedPath) {
    if (previousOriginalPath === undefined) delete node.originalPath
    else node.originalPath = previousOriginalPath
  }
  return movedPath
}

export function restoreFromTrash(tree: VfsTree, path: string): string | null {
  const node = tree[path]
  if (!node || getParentPath(path) !== TRASH_DIR) return null

  const originalPath = node.originalPath
  let destinationDir = originalPath ? getParentPath(originalPath) : HOME_DIR
  if (tree[destinationDir]?.type !== 'dir') destinationDir = HOME_DIR
  const preferredName = originalPath ? getBaseName(originalPath) : getBaseName(path)
  const destinationName = getAvailableFileName(tree, destinationDir, preferredName)
  return movePathInternal(tree, path, destinationDir, destinationName, true)
}


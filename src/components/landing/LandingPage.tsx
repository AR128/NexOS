import { useEffect, useState } from 'react'
import { APP_REGISTRY } from '../../data/apps'
import { CORE_CONTRIBUTORS } from '../../data/contributors'
import { PixelArt, type PixelArtKind } from './PixelArt'
import { VoxelScene, type BiomeMode } from './VoxelScene'

type LandingTab = 'home' | 'features' | 'about'

interface LandingPageProps {
  biome: BiomeMode
  onCycleBiome: () => void
  onLaunch: () => void
}

const SPLASH_TEXTS = [
  '100% BROWSER POWERED!',
  'ZERO SERVER REQUIRED!',
  'CRAFT YOUR WORKSPACE!',
  'XTERM.JS NEOFETCH INSIDE!',
  'PERSISTENT INDEXEDDB VFS!',
  'TAVILY WEB SEARCH READY!',
  'ENCRYPTED BACKUP & RESTORE!',
]

const BIOME_LABELS: Record<BiomeMode, string> = {
  night: '☾ NIGHT',
  day: '☀ DAY',
  dusk: '◐ DUSK',
}

const DESKTOP_SHORTCUTS = [
  { shortcut: 'Ctrl+Alt+T', action: 'Open Terminal' },
  { shortcut: 'Ctrl+Alt+E', action: 'Open File Explorer' },
  { shortcut: 'Ctrl+Alt+C', action: 'Open Calculator' },
  { shortcut: 'Ctrl+Alt+N', action: 'Open Notepad' },
  { shortcut: 'Ctrl+Alt+S', action: 'Toggle Start menu' },
  { shortcut: 'Ctrl+Alt+M', action: 'Minimize active window' },
]

interface FeatureModule {
  id: string
  icon: PixelArtKind
  title: string
  tag: string
  xp: string
  recipe: string
  description: string
  highlights: string[]
}

const FEATURES: ReadonlyArray<FeatureModule> = [
  {
    id: 'windows',
    icon: 'window',
    title: 'Spatial Windows',
    tag: 'CORE',
    xp: '+25 XP',
    recipe: 'Glass Frame + 8-Edge Drag',
    description:
      'Drag windows freely, resize from any edge or corner, maximize to true full screen, and minimize with macOS-inspired dock animations.',
    highlights: [
      '8-direction edge & corner resize',
      '92% smart first-open sizing',
      'Auto-hiding dock in full screen',
    ],
  },
  {
    id: 'terminal',
    icon: 'terminal',
    title: 'xterm.js Shell',
    tag: 'CLI',
    xp: '+40 XP',
    recipe: 'xterm.js + VFS Bridge',
    description:
      'Interactive terminal with automatic neofetch intro, command history, tab autocomplete, and direct VFS + theme control.',
    highlights: [
      'Ctrl+Alt+T quick launch',
      'ls, cd, cat, nano, mkdir, tree',
      'Launch apps via open <app>',
    ],
  },
  {
    id: 'explorer',
    icon: 'chest',
    title: 'File Explorer',
    tag: 'VFS',
    xp: '+35 XP',
    recipe: 'IndexedDB + Grid Reflow',
    description:
      'Persistent IndexedDB filesystem with auto-reflow grid/list views, Ctrl/Shift/marquee multi-selection, and Recycle Bin.',
    highlights: [
      'Ctrl+A, Ctrl+C/X/V, Delete',
      'Side text preview & host import',
      'Cross-tab BroadcastChannel sync',
    ],
  },
  {
    id: 'search',
    icon: 'compass',
    title: 'Web Search',
    tag: 'WEB',
    xp: '+30 XP',
    recipe: 'Tavily API + Reader View',
    description:
      'Built-in Tavily-powered Search app right inside your desktop workspace with saved history and quick result previews.',
    highlights: [
      'Instant web answers & snippets',
      'Dedicated Search window',
      'Works alongside local VFS notes',
    ],
  },
  {
    id: 'notepad',
    icon: 'book',
    title: 'Notepad & Tools',
    tag: 'APPS',
    xp: '+20 XP',
    recipe: 'Markdown + Desktop Utils',
    description:
      'Create and edit VFS files in Notepad alongside Calculator, Calendar, Clock, Recycle Bin, and Personalization Settings.',
    highlights: [
      'Multi-window Notepad editing',
      '5 wallpapers & 5 accent themes',
      'Light & Dark glass modes',
    ],
  },
  {
    id: 'desktop',
    icon: 'grass-cube',
    title: 'Dynamic Desktop',
    tag: 'UI',
    xp: '+30 XP',
    recipe: 'Grid Snap + Custom Dock',
    description:
      'Drag and snap desktop icons to any grid cell across the screen, pin or unpin apps, and reorder your dock by dragging.',
    highlights: [
      'Saved layout in IndexedDB',
      'Pin from Desktop, Start, or Dock',
      'Marquee multi-icon movement',
    ],
  },
  {
    id: 'backup',
    icon: 'pickaxe',
    title: 'Backup & Restore',
    tag: 'DATA',
    xp: '+45 XP',
    recipe: 'ZIP Codec + AES Vault',
    description:
      'Export full encrypted NexOS snapshots with checksums and environment manifests, then restore or import anytime.',
    highlights: [
      'Zero-dependency ZIP archives',
      'Password-protected encryption',
      'SHA-256 manifest verification',
    ],
  },
  {
    id: 'session',
    icon: 'shield',
    title: 'Session Guard',
    tag: 'SAFE',
    xp: '+50 XP',
    recipe: 'Web Locks + BroadcastChannel',
    description:
      'Web Locks and BroadcastChannel guard keeps only one active NexOS tab open so multiple copies never overwrite saved files.',
    highlights: [
      'navigator.locks session lock',
      'One-click "Use NexOS here" handoff',
      'Auto-release on shutdown or close',
    ],
  },
]

export function LandingPage({ biome, onCycleBiome, onLaunch }: LandingPageProps) {
  const [page, setPage] = useState<LandingTab>('home')
  const [splashIdx, setSplashIdx] = useState(0)
  const [selectedFeatureId, setSelectedFeatureId] = useState(FEATURES[0].id)
  const [xpPoints, setXpPoints] = useState(1080)
  const [cubeBoost, setCubeBoost] = useState(false)
  const [xpBurstKey, setXpBurstKey] = useState(0)

  const level = Math.floor(xpPoints / 100)
  const levelProgress = xpPoints % 100

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === '1') setPage('home')
      if (e.key === '2') setPage('features')
      if (e.key === '3') setPage('about')
      if (e.key === 'Enter' && page === 'home') {
        onLaunch()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onLaunch, page])

  const handleCubeInteract = () => {
    setSplashIdx((prev) => (prev + 1) % SPLASH_TEXTS.length)
    setXpPoints((prev) => prev + 15)
    setXpBurstKey((prev) => prev + 1)
    setCubeBoost(true)
    window.setTimeout(() => setCubeBoost(false), 650)
  }

  const handleSelectFeature = (id: string) => {
    if (id !== selectedFeatureId) {
      setXpPoints((prev) => prev + 10)
    }
    setSelectedFeatureId(id)
  }

  const selectedFeature =
    FEATURES.find((item) => item.id === selectedFeatureId) ?? FEATURES[0]

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden text-slate-100">
      <VoxelScene biome={biome} />

      {/* Top Retro Bar */}
      <header className="relative z-20 shrink-0 px-4 pt-2.5">
        <div className="mc-panel mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => setPage('home')}
            className="flex items-center gap-2.5 text-left"
          >
            <PixelArt kind="grass-cube" className="h-8 w-8 shrink-0" />
            <div>
              <div className="mc-font-display text-xs tracking-wider text-white sm:text-sm">
                NEXOS
              </div>
              <div className="mc-font-ui text-[10px] text-[#7ae856]">
                WORLD v{__NEXOS_BUILD__.version}
              </div>
            </div>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onCycleBiome()
                setXpPoints((prev) => prev + 5)
              }}
              className="mc-btn-stone mc-font-ui px-2.5 py-1.5 text-[11px]"
              title="Cycle Night / Day / Dusk Biome"
            >
              {BIOME_LABELS[biome]}
            </button>

            <button
              type="button"
              onClick={() => setPage('home')}
              className={`mc-btn-stone mc-font-ui px-3 py-1.5 text-[11px] ${page === 'home' ? '!bg-[#323846] !text-[#fde047]' : ''
                }`}
            >
              HOME
            </button>
            <button
              type="button"
              onClick={() => setPage('features')}
              className={`mc-btn-stone mc-font-ui px-3 py-1.5 text-[11px] ${page === 'features' ? '!bg-[#323846] !text-[#fde047]' : ''
                }`}
            >
              FEATURES
            </button>
            <button
              type="button"
              onClick={() => setPage('about')}
              className={`mc-btn-stone mc-font-ui px-3 py-1.5 text-[11px] ${page === 'about' ? '!bg-[#323846] !text-[#fde047]' : ''
                }`}
            >
              ABOUT
            </button>

            {/* {page !== 'home' && (
              <button
                type="button"
                onClick={onLaunch}
                className="mc-btn-emerald mc-font-ui px-3.5 py-1.5 text-[11px] font-bold"
              >
                &#9654; LAUNCH
              </button>
            )} */}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="nx-scrollbar-hidden relative z-20 mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col overflow-y-auto px-4 py-2 sm:py-3">
        {page === 'home' && (
          <section className="my-auto flex flex-col items-center text-center">
            {/* Minecraft Advancement Banner */}
            <div className="mc-panel mb-5 inline-flex items-center gap-3 px-4 py-2 text-left">
              <PixelArt kind="torch" className="h-7 w-7 shrink-0" />
              <div>
                <div className="mc-font-ui text-[10px] tracking-wider text-[#fde047]">
                  ADVANCEMENT READY!
                </div>
                <div className="mc-font-ui text-xs text-white">
                  Click the 3D Grass Block for XP or Launch World
                </div>
              </div>
            </div>

            {/* Interactive 3D Rotating Minecraft Block + Extruded Title */}
            <div className="relative mb-5 flex flex-col items-center">
              <button
                type="button"
                onClick={handleCubeInteract}
                title="Click for +15 XP & next splash text!"
                className="group relative mb-5 cursor-pointer focus:outline-none"
              >
                <div className="mc-cube-scene transition-transform duration-150 group-hover:scale-110">
                  <div className={`mc-cube ${cubeBoost ? 'mc-cube-fast' : ''}`}>
                    <div className="mc-cube-face mc-cube-top" />
                    <div className="mc-cube-face mc-cube-bottom" />
                    <div className="mc-cube-face mc-cube-side mc-cube-front" />
                    <div className="mc-cube-face mc-cube-side mc-cube-back" />
                    <div className="mc-cube-face mc-cube-side mc-cube-right" />
                    <div className="mc-cube-face mc-cube-side mc-cube-left" />
                  </div>
                </div>
                {xpBurstKey > 0 && (
                  <span
                    key={xpBurstKey}
                    className="mc-font-ui mc-xp-burst pointer-events-none absolute -top-3 left-1/2 text-xs font-bold text-[#7ae856] drop-shadow-[1px_1px_0_#000]"
                  >
                    +15 XP
                  </span>
                )}
              </button>

              <h1 className="mc-font-display mc-title-block text-4xl tracking-widest text-white sm:text-6xl">
                NEXOS
              </h1>

              <button
                type="button"
                onClick={() => {
                  setSplashIdx((prev) => (prev + 1) % SPLASH_TEXTS.length)
                  setXpPoints((prev) => prev + 5)
                }}
                title="Click to cycle splash text"
                className="mc-font-ui mc-splash mt-3 inline-block cursor-pointer text-xs font-bold tracking-wide text-[#fde047] sm:text-sm"
              >
                {SPLASH_TEXTS[splashIdx]}
              </button>
            </div>

            {/* Wooden / Stone Signpost Intro */}
            <div className="mc-panel mb-6 max-w-xl p-4 sm:p-5">
              <p className="font-mono text-xs leading-relaxed text-slate-200 sm:text-sm">
                A retro-inspired browser OS with draggable windows, an interactive{' '}
                <span className="text-[#7ae856]">xterm.js</span> terminal, encrypted backups, and
                persistent IndexedDB storage — running locally in this tab.
              </p>

              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 border-t border-white/10 pt-3">
                <span className="mc-slot mc-font-ui px-2.5 py-1 text-[10px] text-[#7ae856]">
                  &#9679; REALM ONLINE
                </span>
                <span className="mc-slot mc-font-ui px-2.5 py-1 text-[10px] text-slate-300">
                  {APP_REGISTRY.length} APPS LOADED
                </span>
                <span className="mc-slot mc-font-ui px-2.5 py-1 text-[10px] text-[#38bdf8]">
                  SEED: 0xNEXOS26
                </span>
              </div>
            </div>

            {/* Single Centerpiece Launch Button */}
            <div className="w-full max-w-xs space-y-3">
              <button
                type="button"
                onClick={onLaunch}
                className="mc-btn-emerald mc-font-display w-full px-6 py-4 text-sm tracking-wider sm:py-5 sm:text-base"
              >
                &#9654; LAUNCH NEXOS
              </button>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPage('features')}
                  className="mc-btn-stone mc-font-ui py-2.5 text-xs"
                >
                  FEATURES
                </button>
                <button
                  type="button"
                  onClick={() => setPage('about')}
                  className="mc-btn-stone mc-font-ui py-2.5 text-xs"
                >
                  ABOUT
                </button>
              </div>
            </div>

            <div className="mc-panel mt-4 w-full max-w-xl p-3 text-left sm:p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-1">
                <h2 className="mc-font-ui text-[11px] font-bold tracking-wider text-[#fde047]">
                  DESKTOP KEYBOARD SHORTCUTS
                </h2>
                <span className="mc-font-ui text-[9px] text-slate-400">
                  Available after launch
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {DESKTOP_SHORTCUTS.map(({ shortcut, action }) => (
                  <div
                    key={shortcut}
                    className="mc-slot flex min-w-0 flex-col gap-1 px-2 py-1.5"
                  >
                    <kbd className="mc-font-ui whitespace-nowrap text-[9px] text-[#38bdf8] sm:text-[10px]">
                      {shortcut}
                    </kbd>
                    <span className="font-mono text-[10px] leading-tight text-slate-200">
                      {action}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {page === 'features' && (
          <section className="my-auto space-y-4">
            <div className="mc-panel flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
              <div>
                <h1 className="mc-font-display text-base text-white sm:text-lg">
                  CRAFTING BENCH &middot; FEATURES
                </h1>
                <p className="mc-font-ui mt-1.5 text-xs text-slate-300">
                  Select an inventory module slot to inspect its recipe and specs.
                </p>
              </div>
              <button
                type="button"
                onClick={onLaunch}
                className="mc-btn-emerald mc-font-ui shrink-0 px-5 py-2.5 text-xs font-bold"
              >
                &#9654; LAUNCH NEXOS
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.15fr_1fr]">
              {/* Interactive 4x2 Inventory Slot Grid */}
              <div className="mc-panel p-4">
                <div className="mc-font-ui mb-3 flex items-center justify-between text-[11px] text-slate-400">
                  <span>SYSTEM CHEST ({FEATURES.length} MODULES)</span>
                  <span className="text-[#7ae856]">{APP_REGISTRY.length} APPS TOTAL</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {FEATURES.map((feat) => {
                    const active = feat.id === selectedFeature.id
                    return (
                      <button
                        key={feat.id}
                        type="button"
                        onClick={() => handleSelectFeature(feat.id)}
                        className={`flex flex-col items-center gap-1.5 p-3 text-center transition-transform hover:-translate-y-0.5 ${active ? 'mc-slot-active' : 'mc-slot hover:brightness-110'
                          }`}
                      >
                        <PixelArt kind={feat.icon} className="h-9 w-9" />
                        <span className="mc-font-ui text-[10px] leading-tight text-white">
                          {feat.title}
                        </span>
                        <span className="mc-font-ui text-[9px] text-[#fde047]">[{feat.tag}]</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Minecraft Purple-Bordered Enchantment Tooltip Inspector */}
              <div className="mc-tooltip flex flex-col justify-between gap-4 p-5">
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="mc-slot p-2.5">
                      <PixelArt kind={selectedFeature.icon} className="h-10 w-10" />
                    </div>
                    <div>
                      <h2 className="mc-font-ui text-base font-bold text-[#c084fc]">
                        {selectedFeature.title}
                      </h2>
                      <div className="mc-font-ui mt-0.5 text-[11px] text-[#7ae856]">
                        {selectedFeature.xp} &middot; {selectedFeature.tag} MODULE
                      </div>
                    </div>
                  </div>

                  <div className="mc-slot px-3 py-2 font-mono text-[11px] text-[#38bdf8]">
                    RECIPE: {selectedFeature.recipe}
                  </div>

                  <p className="font-mono text-xs leading-relaxed text-slate-200">
                    {selectedFeature.description}
                  </p>

                  <div className="space-y-2 border-t border-purple-500/30 pt-3">
                    <div className="mc-font-ui text-[10px] tracking-wider text-[#fde047]">
                      ENCHANTMENTS &amp; SPECS
                    </div>
                    <ul className="space-y-1.5 font-mono text-xs text-slate-300">
                      {selectedFeature.highlights.map((item) => (
                        <li key={item} className="flex items-center gap-2">
                          <span className="text-[#7ae856]">+</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onLaunch}
                  className="mc-btn-emerald mc-font-ui w-full py-2.5 text-xs font-bold"
                >
                  &#9654; TRY IN NEXOS
                </button>
              </div>
            </div>
          </section>
        )}

        {page === 'about' && (
          <section className="my-auto space-y-3">
            <div className="mc-panel flex flex-col justify-between gap-2.5 p-3 sm:flex-row sm:items-center sm:px-4 sm:py-3">
              <div className="flex items-center gap-3">
                <div className="mc-slot p-1.5">
                  <PixelArt kind="book" className="h-8 w-8" />
                </div>
                <div>
                  <h1 className="mc-font-display text-sm text-white sm:text-base">
                    WORLD LORE &middot; ABOUT NEXOS
                  </h1>
                  <p className="mc-font-ui mt-0.5 text-[11px] text-[#7ae856]">
                    VERSION {__NEXOS_BUILD__.version} &middot; MODE {__NEXOS_BUILD__.mode.toUpperCase()}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onLaunch}
                className="mc-btn-emerald mc-font-ui shrink-0 px-4 py-2 text-xs font-bold"
              >
                &#9654; LAUNCH NEXOS
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="mc-panel flex flex-col justify-between gap-2.5 p-3.5 sm:p-4">
                <div className="space-y-2">
                  <h2 className="mc-font-ui text-xs font-bold tracking-wider text-[#fde047]">
                    HOW THIS WORLD WORKS
                  </h2>
                  <p className="font-mono text-xs leading-relaxed text-slate-200">
                    NexOS runs completely client-side inside your browser without an external
                    server. Your VFS tree, desktop layout, dock pins, wallpapers, and snapshots live
                    in local browser storage.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                  <div className="mc-slot flex items-center justify-between gap-2 px-2.5 py-1.5">
                    <span className="text-slate-400">Apps</span>
                    <span className="text-[#7ae856]">{APP_REGISTRY.length} Built-in</span>
                  </div>
                  <div className="mc-slot flex items-center justify-between gap-2 px-2.5 py-1.5">
                    <span className="text-slate-400">Session</span>
                    <span className="text-[#38bdf8]">Web Locks</span>
                  </div>
                </div>
              </div>

              <div className="mc-panel space-y-2.5 p-3.5 sm:p-4">
                <h2 className="mc-font-ui text-xs font-bold tracking-wider text-[#fde047]">
                  CRAFTING MATERIALS (PACKAGE.JSON)
                </h2>
                <div className="grid grid-cols-2 gap-1.5">
                  {Object.entries(__NEXOS_BUILD__.dependencies).map(([pkgName, pkgVersion]) => (
                    <div
                      key={pkgName}
                      className="mc-slot flex items-center justify-between gap-2 px-2.5 py-1.5 font-mono text-[11px]"
                    >
                      <span className="truncate text-slate-300">{pkgName}</span>
                      <span className="shrink-0 text-[#7ae856]">{pkgVersion}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="mc-panel space-y-2.5 p-3.5 sm:p-4">
              <h2 className="mc-font-ui text-xs font-bold tracking-wider text-[#fde047]">
                BUILDERS &amp; CONTRIBUTORS
              </h2>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {CORE_CONTRIBUTORS.map((person) => (
                  <div
                    key={person.name}
                    className="mc-slot flex flex-col justify-between gap-2.5 p-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="mc-btn-emerald mc-font-ui flex h-8 w-8 shrink-0 items-center justify-center text-[11px] font-bold">
                        {person.initials}
                      </div>
                      <div className="min-w-0 truncate font-mono text-xs font-semibold text-white">
                        {person.name}
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <a
                        href={person.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mc-btn-stone mc-font-ui flex-1 py-1 text-center text-[10px]"
                      >
                        GITHUB
                      </a>
                      <a
                        href={person.linkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mc-btn-stone mc-font-ui flex-1 py-1 text-center text-[10px]"
                      >
                        LINKEDIN
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Bottom Minecraft XP Bar + 9-Slot Interactive Hotbar */}
      <footer className="relative z-20 mt-auto shrink-0 px-4 pb-3">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-1.5">
          {/* Live XP Level Bar */}
          <div className="flex w-full items-center gap-2">
            <span className="mc-font-ui text-[10px] font-bold text-[#7ae856] drop-shadow-[1px_1px_0_#000]">
              LVL {level}
            </span>
            <div className="h-2.5 flex-1 border-2 border-[#0b0d12] bg-[#14171f] p-0.5">
              <div
                className="h-full bg-gradient-to-r from-[#3c8527] to-[#7ae856] transition-all duration-300"
                style={{ width: `${Math.max(12, levelProgress)}%` }}
              />
            </div>
            <span className="mc-font-ui hidden text-[10px] text-slate-300 drop-shadow-[1px_1px_0_#000] sm:inline">
              KEYS 1-3 &middot; ENTER
            </span>
          </div>

          {/* 9-Slot Hotbar */}
          <div className="mc-panel flex items-center gap-1.5 p-1.5">
            <button
              type="button"
              onClick={() => setPage('home')}
              title="1: Home"
              className={`flex h-11 w-11 flex-col items-center justify-center ${page === 'home' ? 'mc-slot-active' : 'mc-slot hover:brightness-110'
                }`}
            >
              <PixelArt kind="grass-cube" className="h-6 w-6" />
              <span className="mc-font-ui text-[8px] text-slate-300">1</span>
            </button>

            <button
              type="button"
              onClick={() => setPage('features')}
              title="2: Features"
              className={`flex h-11 w-11 flex-col items-center justify-center ${page === 'features' ? 'mc-slot-active' : 'mc-slot hover:brightness-110'
                }`}
            >
              <PixelArt kind="window" className="h-6 w-6" />
              <span className="mc-font-ui text-[8px] text-slate-300">2</span>
            </button>

            <button
              type="button"
              onClick={() => setPage('about')}
              title="3: About & Credits"
              className={`flex h-11 w-11 flex-col items-center justify-center ${page === 'about' ? 'mc-slot-active' : 'mc-slot hover:brightness-110'
                }`}
            >
              <PixelArt kind="book" className="h-6 w-6" />
              <span className="mc-font-ui text-[8px] text-slate-300">3</span>
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectFeature('terminal')
                setPage('features')
              }}
              title="Inspect Terminal"
              className={`hidden h-11 w-11 items-center justify-center sm:flex ${page === 'features' && selectedFeatureId === 'terminal'
                ? 'mc-slot-active'
                : 'mc-slot hover:brightness-110'
                }`}
            >
              <PixelArt kind="terminal" className="h-6 w-6" />
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectFeature('explorer')
                setPage('features')
              }}
              title="Inspect File Explorer"
              className={`hidden h-11 w-11 items-center justify-center sm:flex ${page === 'features' && selectedFeatureId === 'explorer'
                ? 'mc-slot-active'
                : 'mc-slot hover:brightness-110'
                }`}
            >
              <PixelArt kind="chest" className="h-6 w-6" />
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectFeature('search')
                setPage('features')
              }}
              title="Inspect Web Search"
              className={`hidden h-11 w-11 items-center justify-center sm:flex ${page === 'features' && selectedFeatureId === 'search'
                ? 'mc-slot-active'
                : 'mc-slot hover:brightness-110'
                }`}
            >
              <PixelArt kind="compass" className="h-6 w-6" />
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectFeature('backup')
                setPage('features')
              }}
              title="Inspect Backup & Restore"
              className={`hidden h-11 w-11 items-center justify-center sm:flex ${page === 'features' && selectedFeatureId === 'backup'
                ? 'mc-slot-active'
                : 'mc-slot hover:brightness-110'
                }`}
            >
              <PixelArt kind="pickaxe" className="h-6 w-6" />
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectFeature('session')
                setPage('features')
              }}
              title="Inspect Session Guard"
              className={`hidden h-11 w-11 items-center justify-center sm:flex ${page === 'features' && selectedFeatureId === 'session'
                ? 'mc-slot-active'
                : 'mc-slot hover:brightness-110'
                }`}
            >
              <PixelArt kind="shield" className="h-6 w-6" />
            </button>

            <button
              type="button"
              onClick={onLaunch}
              title="Launch NexOS"
              className="mc-btn-emerald mc-font-ui flex h-11 items-center gap-1.5 px-3.5 text-[11px] font-bold"
            >
              <span>&#9654; PLAY</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  )
}

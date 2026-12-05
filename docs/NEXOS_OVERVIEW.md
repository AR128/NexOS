# NexOS Documentation

Concise documentation for **NexOS**, a casual browser desktop environment built with **React**, **TypeScript**, and **Tailwind CSS v4**.

---

## 1. Tech Stack

- **Framework:** React `^19.3.1` + TypeScript `~6.0.3`
- **Styling:** Tailwind CSS `^4.3.5` (`@tailwindcss/vite`) + CSS custom properties in `src/index.css`
- **Terminal:** `@xterm/xterm` + `@xterm/addon-fit` (`src/apps/terminal/`)
- **Build Tool:** Vite `^8.4.0`

---

## 2. Folder Structure

```text
NexOS/
├── index.html                           # Root HTML entry (dark theme default, NexOS title)
├── README.md                            # Project README
├── public/
│   └── favicon.svg                      # NexOS emblem icon
├── docs/
│   └── NEXOS_OVERVIEW.md                # Architecture and UI overview
└── src/
    ├── main.tsx                         # React root mount
    ├── App.tsx                          # Top-level shell, power states, and persisted notifications
    ├── index.css                        # Tailwind v4 import, theme tokens, glass & wallpaper styles
    ├── types/
    │   └── os.ts                        # Shared TypeScript interfaces and union types
    ├── data/
    │   └── apps.ts                      # App registry, wallpaper presets, accent presets, notifications
    ├── hooks/
    │   ├── useClock.ts                  # Live clock & formatted date hook (1s interval)
    │   ├── useThemeSettings.ts          # Persisted theme/accent/wallpaper/glass state synced to <html>
    │   └── useWindowManager.ts          # Window open, focus, minimize, maximize, drag/move, close
    ├── apps/
    │   ├── AppContent.tsx               # Interactive starter views for registered apps
    │   ├── file-explorer/
    │   │   └── FileExplorerApp.tsx      # Persistent virtual filesystem browser
    │   ├── notepad/
    │   │   ├── NotepadApp.tsx           # Virtual-file editor with open/save workflows
    │   │   ├── VirtualFilePicker.tsx    # NexOS filesystem open/save picker
    │   │   └── notepadSettings.ts       # Persisted editor preferences
    │   └── terminal/
    │       ├── TerminalApp.tsx          # xterm.js + FitAddon terminal UI & line editing
    │       └── shellEngine.ts           # Command interpreter for the shared VFS
    ├── vfs/
    │   └── fileSystem.ts                # Shared IndexedDB-backed virtual filesystem; seed data is first-run only
    ├── storage/
    │   └── indexedDb.ts                 # IndexedDB persistence and legacy data migration
    └── components/
        ├── common/
        │   └── ContextMenu.tsx          # Floating right-click context menu
        ├── desktop/
        │   ├── DesktopWallpaper.tsx     # Wallpaper preset layer & dim overlay
        │   ├── DesktopGrid.tsx          # Right-aligned icon canvas, marquee select, context menu
        │   └── DesktopIcon.tsx          # Clean borderless desktop icon + label
        ├── icons/
        │   └── OsIcons.tsx              # Inline SVG vector icons and NexOS brand mark
        ├── taskbar/
        │   ├── TopBar.tsx               # Minimal top bar (NexOS launcher, active title, tray)
        │   ├── Taskbar.tsx              # Centered floating bottom glass dock
        │   ├── StartMenu.tsx            # App menu popover (search, pinned grid, recents, power)
        │   └── SystemTray.tsx           # Quick Settings, Notification Center, and Date/Calendar flyouts
        └── windows/
            ├── WindowLayer.tsx          # Window container layer between TopBar and Dock
            └── AppWindow.tsx            # Draggable frosted-glass window frame with titlebar controls
```

---

## 3. Layout & Design Summary

- **Top Menu Bar (`TopBar` + `SystemTray`):**
  - Clean `36px` translucent bar (`nx-glass-topbar`) at the top of the viewport.
  - **Left:** `NexOS` button toggling the app launcher (`StartMenu`) + active window/desktop title.
  - **Right:** Date & time trigger, Notification Center bell (with DND toggle and unread dot), and Quick Settings sliders.
- **Open Desktop Canvas (`DesktopGrid` + `DesktopIcon` + `DesktopWallpaper`):**
  - Box-free, calm gradient wallpaper (`emerald`, `nebula`, `ocean`, `sunset`, `graphite`).
  - Clean desktop icons (`About NexOS`, `Calculator`, `Notepad`, `File Explorer`, `Terminal`, `Calendar`, `Clock`, `Recycle Bin`) arranged directly on the right side of the wallpaper without surrounding card borders.
  - Supports single-click selection, `Ctrl`/`Cmd` multi-select, marquee drag-selection on empty desktop space, double-click or `Enter` to open, and right-click context menus.
- **Centered Bottom Dock (`Taskbar`):**
  - Compact translucent glass dock (`nx-glass-dock`) anchored at the bottom center with pinned quick-launch icons, active/minimized dots, and extra open window slots.
- **Glass Windows & Customization (`AppWindow`, `AppContent`, `useThemeSettings`):**
  - Draggable, maximizable, minimizable frosted-glass windows for all 9 registered apps.
  - Switchable **Dark / Light** themes, 5 wallpaper presets, 5 accent colors, glass blur toggle, desktop label toggle, and wallpaper dim slider.

---

## 4. Verification & Commands

- **Start dev server:** `npm run dev`
- **Production build:** `npm run build` (`tsc -b && vite build`) — passed
- **Lint check:** `npm run lint` (`eslint .`) — passed with 0 errors and 0 warnings

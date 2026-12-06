# NexOS

A lightweight, casual browser desktop environment built with **React**, **TypeScript**, and **Tailwind CSS v4**.

## Live Demo 

<a herf="https://nexos-sigma00.vercel.app/">https://nexos-sigma00.vercel.app/</a>

## Features

- **Minimal Top Menu Bar**: `NexOS` launcher menu, active context title, live date/clock flyout, Notification Center (with Do Not Disturb), and Quick Settings.
- **Clean Desktop Canvas**: Right-aligned borderless desktop icons directly on the wallpaper, marquee drag-selection, keyboard launch (`Enter`), and right-click context menus.
- **Floating Bottom Glass Dock**: Quick-launch pinned apps (`Terminal`, `File Explorer`, `Notepad`, `Calculator`, `Calendar`, `Settings`) plus dynamic slots for other open windows.
- **Draggable Glass Windows**: Minimize, maximize, focus stacking, and drag-to-move window chrome.
- **Built-in Apps**: `About NexOS`, `Calculator`, `Notepad`, `File Explorer`, `Terminal`, `Calendar`, `Clock`, `Recycle Bin`, and `Settings`.
- **Virtual Files**: File Explorer and Notepad share the browser-persisted NexOS filesystem. Notepad can open existing virtual files, create documents, and save them in a selected NexOS folder. The VFS and app preferences are stored in IndexedDB.
- Existing NexOS filesystem and preference data is migrated from legacy browser storage to IndexedDB on first launch.
- **Personalization**: Dark/Light mode, 5 wallpapers, 5 accent colors, glass transparency toggle, desktop label toggle, and wallpaper dim control (persisted to IndexedDB).

## Getting Started

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start Vite development server
- `npm run build` — Type-check and build production bundle (`tsc -b && vite build`)
- `npm run lint` — Run ESLint across the project

## Documentation

See [docs/NEXOS_OVERVIEW.md](./docs/NEXOS_OVERVIEW.md) for the full folder structure and architecture notes.

import { createContext, useContext, type MouseEvent, type PointerEvent } from 'react'

export interface WindowDragHandlers {
  onPointerDown: (event: PointerEvent<HTMLDivElement>) => void
  onPointerMove: (event: PointerEvent<HTMLDivElement>) => void
  onPointerUp: (event: PointerEvent<HTMLDivElement>) => void
  onDoubleClick: (event: MouseEvent<HTMLDivElement>) => void
}

export const WindowDragContext = createContext<WindowDragHandlers | null>(null)

export function useWindowDragHandlers(): WindowDragHandlers {
  const handlers = useContext(WindowDragContext)
  if (!handlers) {
    throw new Error('Window drag handlers are unavailable.')
  }
  return handlers
}

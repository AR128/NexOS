export type PixelArtKind =
  | 'grass-cube'
  | 'terminal'
  | 'chest'
  | 'book'
  | 'window'
  | 'clock'
  | 'shield'
  | 'compass'
  | 'pickaxe'
  | 'torch'

export function PixelArt({
  kind,
  className = 'w-10 h-10',
}: {
  kind: PixelArtKind
  className?: string
}) {
  switch (kind) {
    case 'grass-cube':
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
          <rect x="1" y="1" width="14" height="14" fill="#12180e" />
          <rect x="2" y="2" width="12" height="4" fill="#57c838" />
          <rect x="2" y="2" width="12" height="2" fill="#7ae856" />
          <rect x="4" y="6" width="2" height="2" fill="#46a32b" />
          <rect x="10" y="6" width="3" height="2" fill="#46a32b" />
          <rect x="2" y="6" width="2" height="8" fill="#6f4b2f" />
          <rect x="4" y="8" width="10" height="6" fill="#6f4b2f" />
          <rect x="6" y="6" width="4" height="2" fill="#7f5737" />
          <rect x="5" y="10" width="2" height="2" fill="#553720" />
          <rect x="10" y="11" width="2" height="2" fill="#553720" />
          <rect x="3" y="12" width="2" height="1" fill="#8d6542" />
        </svg>
      )
    case 'terminal':
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
          <rect x="1" y="2" width="14" height="12" fill="#0d1117" />
          <rect x="2" y="3" width="12" height="10" fill="#1a2634" />
          <rect x="3" y="5" width="2" height="2" fill="#4ade80" />
          <rect x="5" y="7" width="2" height="2" fill="#4ade80" />
          <rect x="3" y="9" width="2" height="2" fill="#4ade80" />
          <rect x="8" y="9" width="5" height="2" fill="#38bdf8" />
        </svg>
      )
    case 'chest':
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
          <rect x="1" y="2" width="14" height="12" fill="#23160a" />
          <rect x="2" y="3" width="12" height="4" fill="#b77932" />
          <rect x="2" y="8" width="12" height="5" fill="#9a6326" />
          <rect x="2" y="7" width="12" height="1" fill="#382510" />
          <rect x="7" y="6" width="2" height="3" fill="#facc15" />
          <rect x="3" y="4" width="10" height="1" fill="#d49446" />
        </svg>
      )
    case 'book':
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
          <rect x="2" y="2" width="11" height="12" fill="#1f140d" />
          <rect x="3" y="3" width="9" height="10" fill="#8b5a2b" />
          <rect x="4" y="4" width="7" height="8" fill="#f3ebd3" />
          <rect x="5" y="6" width="5" height="1" fill="#4b5563" />
          <rect x="5" y="8" width="5" height="1" fill="#4b5563" />
          <rect x="5" y="10" width="3" height="1" fill="#4b5563" />
          <rect x="11" y="1" width="3" height="3" fill="#f8fafc" />
        </svg>
      )
    case 'window':
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
          <rect x="1" y="2" width="14" height="12" fill="#0c121b" />
          <rect x="2" y="3" width="12" height="3" fill="#38bdf8" />
          <rect x="10" y="4" width="1" height="1" fill="#facc15" />
          <rect x="12" y="4" width="1" height="1" fill="#f43f5e" />
          <rect x="2" y="6" width="12" height="7" fill="#2d3748" />
          <rect x="4" y="8" width="8" height="3" fill="#4a5568" />
        </svg>
      )
    case 'clock':
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
          <rect x="4" y="2" width="8" height="12" fill="#18181b" />
          <rect x="2" y="4" width="12" height="8" fill="#18181b" />
          <rect x="4" y="3" width="8" height="10" fill="#facc15" />
          <rect x="3" y="4" width="10" height="8" fill="#facc15" />
          <rect x="5" y="5" width="6" height="6" fill="#1e293b" />
          <rect x="7" y="6" width="2" height="3" fill="#38bdf8" />
          <rect x="8" y="8" width="2" height="1" fill="#f43f5e" />
        </svg>
      )
    case 'shield':
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
          <rect x="3" y="2" width="10" height="8" fill="#141820" />
          <rect x="4" y="10" width="8" height="2" fill="#141820" />
          <rect x="6" y="12" width="4" height="2" fill="#141820" />
          <rect x="4" y="3" width="8" height="6" fill="#2dd4bf" />
          <rect x="5" y="9" width="6" height="2" fill="#0d9488" />
          <rect x="7" y="11" width="2" height="2" fill="#0d9488" />
          <rect x="6" y="5" width="4" height="2" fill="#facc15" />
        </svg>
      )
    case 'compass':
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
          <rect x="4" y="2" width="8" height="12" fill="#111827" />
          <rect x="2" y="4" width="12" height="8" fill="#111827" />
          <rect x="4" y="3" width="8" height="10" fill="#94a3b8" />
          <rect x="3" y="4" width="10" height="8" fill="#94a3b8" />
          <rect x="5" y="5" width="6" height="6" fill="#0f172a" />
          <rect x="8" y="5" width="2" height="3" fill="#ef4444" />
          <rect x="6" y="8" width="2" height="3" fill="#e2e8f0" />
        </svg>
      )
    case 'pickaxe':
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
          <rect x="3" y="2" width="8" height="2" fill="#22d3ee" />
          <rect x="9" y="4" width="3" height="2" fill="#06b6d4" />
          <rect x="11" y="5" width="2" height="4" fill="#0891b2" />
          <rect x="8" y="5" width="2" height="2" fill="#8b5a2b" />
          <rect x="6" y="7" width="2" height="2" fill="#8b5a2b" />
          <rect x="4" y="9" width="2" height="2" fill="#6f451d" />
          <rect x="2" y="11" width="2" height="3" fill="#6f451d" />
        </svg>
      )
    case 'torch':
      return (
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
          <rect x="6" y="2" width="4" height="3" fill="#fde047" />
          <rect x="7" y="1" width="2" height="2" fill="#fb923c" />
          <rect x="7" y="5" width="2" height="8" fill="#7c4f2b" />
          <rect x="6" y="5" width="1" height="2" fill="#f97316" />
          <rect x="7" y="12" width="2" height="2" fill="#4f331c" />
        </svg>
      )
  }
}

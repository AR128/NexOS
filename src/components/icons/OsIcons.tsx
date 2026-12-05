import type { IconName } from '../../types/os'

interface OsIconProps {
  name: IconName
  className?: string
}

export function OsIcon({ name, className = 'w-5 h-5' }: OsIconProps) {
  switch (name) {
    case 'nexos':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M5.5 17.5V7.5L12 14.5L18.5 7.5V17.5" />
          <circle cx="12" cy="6.2" r="2.1" fill="var(--nx-accent)" stroke="none" />
          <path d="M4.5 20.2h15" stroke="var(--nx-accent)" strokeWidth="1.6" opacity="0.7" />
        </svg>
      )
    case 'calculator':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="4.5" y="2.8" width="15" height="18.4" rx="2.6" />
          <rect x="7.5" y="5.8" width="9" height="3.6" rx="1" />
          <path d="M8 12.8h1.5M11.3 12.8h1.5M14.6 12.8H16M8 15.8h1.5M11.3 15.8h1.5M14.6 15.8H16M8 18.6h4.8M14.6 18.6H16" />
        </svg>
      )
    case 'notepad':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="4.5" y="3" width="15" height="18" rx="2.5" />
          <path d="M8.2 8.2h7.6M8.2 12h7.6M8.2 15.8h4.8" />
        </svg>
      )
    case 'folder':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2.2h7.2a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
        </svg>
      )
    case 'terminal':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="3" y="4.5" width="18" height="15" rx="2.6" />
          <path d="M7.2 9.4l3.3 2.6-3.3 2.6M12.2 15.2h4.4" />
        </svg>
      )
    case 'calendar':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
          <path d="M3.5 9.8h17M8 3v3.8M16 3v3.8" />
          <path d="M8 14h2.2M11.5 14h4.5" />
        </svg>
      )
    case 'clock':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <circle cx="12" cy="12.5" r="8.4" />
          <path d="M12 8.2v4.5l3.1 1.9M4.6 5.2l2.3-1.9M19.4 5.2l-2.3-1.9" />
          <circle cx="12" cy="12.6" r="1" fill="currentColor" stroke="none" />
        </svg>
      )
    case 'trash':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M4.8 6.8h14.4M9.2 6.8V4.6a1.2 1.2 0 0 1 1.2-1.2h3.2a1.2 1.2 0 0 1 1.2 1.2v2.2" />
          <path d="M6.8 6.8l.9 12a1.8 1.8 0 0 0 1.8 1.7h5a1.8 1.8 0 0 0 1.8-1.7l.9-12" />
          <path d="M10.2 10.6v5.8M13.8 10.6v5.8" />
        </svg>
      )
    case 'gear':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3.2l1.4 2.3 2.6-.6.6 2.6 2.3 1.4-1.2 2.3 1.2 2.3-2.3 1.4-.6 2.6-2.6-.6L12 20.8l-1.4-2.3-2.6.6-.6-2.6-2.3-1.4 1.2-2.3-1.2-2.3 2.3-1.4.6-2.6 2.6.6z" />
        </svg>
      )
    case 'sliders':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
          <circle cx="15" cy="7" r="2" />
          <circle cx="9" cy="17" r="2" />
        </svg>
      )
    case 'bell':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M6.2 16.6V11a5.8 5.8 0 0 1 11.6 0v5.6l1.6 1.8H4.6z" />
          <path d="M10.1 20.6a2.1 2.1 0 0 0 3.8 0" />
        </svg>
      )
    case 'bell-off':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M8.1 6.4A5.8 5.8 0 0 1 17.8 11v5.1M6.2 9.9v6.7l-1.6 1.8h12.9M10.1 20.6a2.1 2.1 0 0 0 3.8 0M3.5 3.5l17 17" />
        </svg>
      )
    case 'sun':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="3.8" />
          <path d="M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5l1.5 1.5M17 17l1.5 1.5M5.5 18.5L7 17M17 7l1.5-1.5" />
        </svg>
      )
    case 'moon':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M19.5 14.6A7.6 7.6 0 0 1 9.4 4.5a7.6 7.6 0 1 0 10.1 10.1z" />
        </svg>
      )
    case 'search':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6" />
          <path d="M15 15l5 5" />
        </svg>
      )
    case 'power':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M12 3.5v8M7.1 6.2a7.5 7.5 0 1 0 9.8 0" />
        </svg>
      )
    case 'restart':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M19.2 12a7.2 7.2 0 1 1-2.1-5.1M19.5 4.5v4.2h-4.2" />
        </svg>
      )
    case 'layers':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M12 4l8.5 4.5L12 13 3.5 8.5zM4.6 12.3L12 16.3l7.4-4M4.6 15.9L12 19.9l7.4-4" />
        </svg>
      )
    case 'eye':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M2.8 12s3.4-6.2 9.2-6.2 9.2 6.2 9.2 6.2-3.4 6.2-9.2 6.2S2.8 12 2.8 12z" />
          <circle cx="12" cy="12" r="2.6" />
        </svg>
      )
    case 'check':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M5 12.5l4.4 4.4L19 7.5" />
        </svg>
      )
  }
}

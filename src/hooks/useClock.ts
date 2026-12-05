import { useEffect, useState } from 'react'

export interface ClockSnapshot {
  timeText: string
  dateShort: string
  dateFull: string
  secondsText: string
  now: Date
}

function formatSnapshot(now: Date): ClockSnapshot {
  const hours = String(now.getHours()).padStart(2, '0')
  const minutes = String(now.getMinutes()).padStart(2, '0')
  const seconds = String(now.getSeconds()).padStart(2, '0')

  const day = now.getDate()
  const monthShort = now.toLocaleDateString('en-US', { month: 'short' })
  const dateFull = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })

  return {
    timeText: `${hours}:${minutes}`,
    dateShort: `${day} ${monthShort}`,
    dateFull,
    secondsText: `${hours}:${minutes}:${seconds}`,
    now,
  }
}

export function useClock(): ClockSnapshot {
  const [snapshot, setSnapshot] = useState<ClockSnapshot>(() => formatSnapshot(new Date()))

  useEffect(() => {
    const id = window.setInterval(() => {
      setSnapshot(formatSnapshot(new Date()))
    }, 1000)
    return () => window.clearInterval(id)
  }, [])

  return snapshot
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { sessionGuard, type SessionWaitStatus } from '../system/sessionGuard'

export type SessionStatus = 'checking' | 'active' | 'blocked' | 'moved' | 'nested'

export function useSessionGuard() {
  const [status, setStatus] = useState<SessionStatus>(() =>
    sessionGuard.isNestedInItself() ? 'nested' : sessionGuard.isActive() ? 'active' : 'checking',
  )
  const [waitStatus, setWaitStatus] = useState<SessionWaitStatus>('idle')
  const takeoverFnRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (sessionGuard.isNestedInItself()) return

    let active = true
    let cleanupStatus: (() => void) | undefined
    const autoTakeover = sessionGuard.consumeAutoTakeoverFlag()

    const unsubscribeTakeover = sessionGuard.onTakeoverRequested(() => {
      sessionGuard.release()
      if (active) {
        setStatus('moved')
      }
    })

    void sessionGuard
      .claim({
        onBlocked: ({ requestTakeover, onStatus }) => {
          if (!active) return
          takeoverFnRef.current = requestTakeover
          setStatus('blocked')
          cleanupStatus = onStatus((nextWaitStatus) => {
            if (active) setWaitStatus(nextWaitStatus)
          })
          if (autoTakeover) {
            requestTakeover()
          }
        },
      })
      .then(() => {
        if (active) {
          takeoverFnRef.current = null
          setWaitStatus('idle')
          setStatus('active')
        }
      })

    return () => {
      active = false
      cleanupStatus?.()
      unsubscribeTakeover()
    }
  }, [])

  const requestTakeover = useCallback(() => {
    takeoverFnRef.current?.()
  }, [])

  const reloadHere = useCallback(() => {
    sessionGuard.markAutoTakeoverFlag()
    window.location.reload()
  }, [])

  return {
    status,
    waitStatus,
    requestTakeover,
    reloadHere,
  }
}

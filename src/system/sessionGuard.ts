import { logSystemEvent } from '../utils/devLogger'

const LOCK_NAME = 'nexos-session'
const CHANNEL_NAME = 'nexos-session'
const TAKEOVER_FLAG = 'nexos:takeover'

type SessionMessage =
  | { type: 'takeover'; from: string }
  | { type: 'ping'; from: string }
  | { type: 'pong'; from: string }

export type SessionWaitStatus = 'idle' | 'requested'

class SessionGuard {
  private readonly tabId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : String(Math.random()).slice(2)

  private releaseLock: (() => void) | null = null
  private channel: BroadcastChannel | null = null
  private claimPromise: Promise<void> | null = null
  private waitingRequestTakeover: (() => void) | null = null
  private statusListeners = new Set<(status: SessionWaitStatus) => void>()
  private active = false
  private takeoverListeners = new Set<() => void>()

  isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      Boolean(navigator.locks?.request) &&
      typeof BroadcastChannel === 'function'
    )
  }

  isNestedInItself(): boolean {
    if (typeof window === 'undefined' || window.top === window.self) return false
    try {
      return window.parent.location.origin === window.location.origin
    } catch {
      return false
    }
  }

  isActive(): boolean {
    return this.active
  }

  hasAutoTakeoverFlag(): boolean {
    try {
      return window.sessionStorage.getItem(TAKEOVER_FLAG) === '1'
    } catch {
      return false
    }
  }

  consumeAutoTakeoverFlag(): boolean {
    try {
      const flagged = window.sessionStorage.getItem(TAKEOVER_FLAG) === '1'
      window.sessionStorage.removeItem(TAKEOVER_FLAG)
      return flagged
    } catch {
      return false
    }
  }

  markAutoTakeoverFlag(): void {
    try {
      window.sessionStorage.setItem(TAKEOVER_FLAG, '1')
    } catch {
      // Ignore restricted sessionStorage
    }
  }

  onTakeoverRequested(listener: () => void): () => void {
    this.takeoverListeners.add(listener)
    return () => {
      this.takeoverListeners.delete(listener)
    }
  }

  async claim(options?: {
    onBlocked?: (controls: {
      requestTakeover: () => void
      onStatus: (listener: (status: SessionWaitStatus) => void) => () => void
    }) => void
  }): Promise<void> {
    if (this.active) return
    if (this.claimPromise) {
      if (this.waitingRequestTakeover) {
        options?.onBlocked?.({
          requestTakeover: this.waitingRequestTakeover,
          onStatus: (listener) => {
            this.statusListeners.add(listener)
            return () => this.statusListeners.delete(listener)
          },
        })
      }
      return this.claimPromise
    }

    this.claimPromise = (async () => {
      this.openChannel()

      if (!this.isSupported()) {
        const occupied = await this.fallbackCheckOccupied()
        if (!occupied) {
          this.active = true
          logSystemEvent('SESSION', `CLAIMED ${this.tabId.slice(0, 8)} (channel fallback)`)
          return
        }
        const requestTakeover = () => {
          this.channel?.postMessage({ type: 'takeover', from: this.tabId } satisfies SessionMessage)
          this.statusListeners.forEach((fn) => fn('requested'))
        }
        this.waitingRequestTakeover = requestTakeover
        options?.onBlocked?.({
          requestTakeover,
          onStatus: (fn) => {
            this.statusListeners.add(fn)
            return () => this.statusListeners.delete(fn)
          },
        })
        await new Promise<void>((resolve) => {
          const timer = window.setInterval(async () => {
            if (!(await this.fallbackCheckOccupied())) {
              window.clearInterval(timer)
              this.waitingRequestTakeover = null
              this.statusListeners.clear()
              this.active = true
              resolve()
            }
          }, 300)
        })
        return
      }

      const acquiredImmediately = await this.acquireLock(false)
      if (acquiredImmediately) {
        this.active = true
        logSystemEvent('SESSION', `CLAIMED ${this.tabId.slice(0, 8)}`)
        return
      }

      logSystemEvent('SESSION', `BLOCKED ${this.tabId.slice(0, 8)} (another tab/window active)`)
      const requestTakeover = () => {
        logSystemEvent('SESSION', `TAKEOVER_REQUESTED by ${this.tabId.slice(0, 8)}`)
        this.channel?.postMessage({ type: 'takeover', from: this.tabId } satisfies SessionMessage)
        this.statusListeners.forEach((listener) => listener('requested'))
      }
      this.waitingRequestTakeover = requestTakeover

      options?.onBlocked?.({
        requestTakeover,
        onStatus: (listener) => {
          this.statusListeners.add(listener)
          return () => this.statusListeners.delete(listener)
        },
      })

      await this.acquireLock(true)
      this.waitingRequestTakeover = null
      this.statusListeners.clear()
      this.active = true
      logSystemEvent('SESSION', `CLAIMED ${this.tabId.slice(0, 8)} (after wait/takeover)`)
    })().finally(() => {
      this.claimPromise = null
    })

    return this.claimPromise
  }

  release(): void {
    const release = this.releaseLock
    this.releaseLock = null
    this.active = false
    if (release) {
      logSystemEvent('SESSION', `RELEASED ${this.tabId.slice(0, 8)}`)
      release()
    }
  }

  private openChannel(): void {
    if (this.channel || typeof BroadcastChannel !== 'function') return
    this.channel = new BroadcastChannel(CHANNEL_NAME)
    this.channel.addEventListener('message', (event: MessageEvent<SessionMessage>) => {
      const data = event.data
      if (!data || data.from === this.tabId) return

      if (data.type === 'ping' && this.active) {
        this.channel?.postMessage({ type: 'pong', from: this.tabId } satisfies SessionMessage)
        return
      }

      if (data.type === 'takeover' && this.active) {
        if (this.takeoverListeners.size > 0) {
          this.takeoverListeners.forEach((listener) => listener())
        } else {
          this.release()
        }
      }
    })
  }

  private fallbackCheckOccupied(): Promise<boolean> {
    if (!this.channel) return Promise.resolve(false)
    return new Promise((resolve) => {
      let acked = false
      const onMessage = (event: MessageEvent<SessionMessage>) => {
        if (event.data?.type === 'pong' && event.data.from !== this.tabId) {
          acked = true
          cleanup()
          resolve(true)
        }
      }
      const cleanup = () => {
        this.channel?.removeEventListener('message', onMessage)
      }
      this.channel?.addEventListener('message', onMessage)
      this.channel?.postMessage({ type: 'ping', from: this.tabId } satisfies SessionMessage)
      window.setTimeout(() => {
        if (!acked) {
          cleanup()
          resolve(false)
        }
      }, 180)
    })
  }

  private acquireLock(wait: boolean): Promise<boolean> {
    return new Promise((resolve, reject) => {
      navigator.locks
        .request(LOCK_NAME, wait ? {} : { ifAvailable: true }, (lock) => {
          if (!lock) {
            resolve(false)
            return undefined
          }
          return new Promise<void>((releaseLock) => {
            this.releaseLock = releaseLock
            resolve(true)
          })
        })
        .catch(reject)
    })
  }
}

export const sessionGuard = new SessionGuard()

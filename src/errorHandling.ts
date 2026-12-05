import { logSystemEvent } from './utils/devLogger'

export const APP_ERROR_EVENT = 'nexos:app-error'

export interface AppErrorDetail {
  source: string
  message: string
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  if (typeof error === 'string' && error.trim()) return error
  return 'An unexpected error occurred.'
}

export function reportAppError(error: unknown, source = 'NexOS'): void {
  const detail: AppErrorDetail = { source, message: getErrorMessage(error) }
  console.error(`[NexOS] ${detail.source}: ${detail.message}`, error)
  logSystemEvent('ERROR', `${detail.source}: ${detail.message}`)
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<AppErrorDetail>(APP_ERROR_EVENT, { detail }))
  }
}

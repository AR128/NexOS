import { getStoredValue, notifyStoredValueChanged, persistStoredValue } from '../../storage/indexedDb'
import type { SearchHistoryEntry, SearchResultItem, SearchStoreState } from './types'

export const SEARCH_HISTORY_KEY = 'nexos:search-history'
const MAX_HISTORY_ENTRIES = 50

export function normalizeSearchQuery(query: string): string {
  return query.trim().replace(/\s+/g, ' ').toLowerCase()
}

function sanitizeResultItem(raw: unknown, index: number): SearchResultItem | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const url = typeof record.url === 'string' ? record.url.trim() : ''
  if (!url) return null

  const id =
    typeof record.id === 'string' && record.id.trim().length > 0
      ? record.id.trim()
      : `${index}-${url}`
  const title =
    typeof record.title === 'string' && record.title.trim().length > 0
      ? record.title.trim()
      : url
  const description =
    typeof record.description === 'string' && record.description.trim().length > 0
      ? record.description.trim()
      : 'No description available for this result.'
  const publishedDate =
    typeof record.publishedDate === 'string' && record.publishedDate.trim().length > 0
      ? record.publishedDate.trim()
      : null
  const score = typeof record.score === 'number' && Number.isFinite(record.score) ? record.score : undefined

  return {
    id,
    title,
    url,
    description,
    publishedDate,
    score,
  }
}

function sanitizeHistoryEntry(raw: unknown): SearchHistoryEntry | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const query = typeof record.query === 'string' ? record.query.trim() : ''
  if (!query) return null

  const id =
    typeof record.id === 'string' && record.id.trim().length > 0
      ? record.id.trim()
      : `search-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const normalizedQuery =
    typeof record.normalizedQuery === 'string' && record.normalizedQuery.trim().length > 0
      ? normalizeSearchQuery(record.normalizedQuery)
      : normalizeSearchQuery(query)
  const createdAt =
    typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)
      ? record.createdAt
      : Date.now()
  const updatedAt =
    typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt)
      ? record.updatedAt
      : createdAt
  const results = Array.isArray(record.results)
    ? record.results
        .map((item, idx) => sanitizeResultItem(item, idx))
        .filter((item): item is SearchResultItem => item !== null)
    : []

  return {
    id,
    query,
    normalizedQuery,
    createdAt,
    updatedAt,
    results,
  }
}

export function sanitizeSearchStoreState(raw: unknown): SearchStoreState {
  if (!raw || typeof raw !== 'object') {
    return { history: [] }
  }
  const record = raw as Record<string, unknown>
  if (!Array.isArray(record.history)) {
    return { history: [] }
  }
  const history = record.history
    .map((entry) => sanitizeHistoryEntry(entry))
    .filter((entry): entry is SearchHistoryEntry => entry !== null)
    .slice(0, MAX_HISTORY_ENTRIES)

  return { history }
}

export async function loadSearchHistory(): Promise<SearchStoreState> {
  const stored = await getStoredValue<unknown>(SEARCH_HISTORY_KEY)
  return sanitizeSearchStoreState(stored)
}

export function saveSearchHistory(state: SearchStoreState): void {
  const sanitized = sanitizeSearchStoreState(state)
  persistStoredValue(SEARCH_HISTORY_KEY, sanitized, () =>
    notifyStoredValueChanged(SEARCH_HISTORY_KEY),
  )
}

export function clearSearchHistory(): SearchStoreState {
  const empty: SearchStoreState = { history: [] }
  saveSearchHistory(empty)
  return empty
}

export function findCachedSearch(
  state: SearchStoreState,
  query: string,
): SearchHistoryEntry | undefined {
  const normalized = normalizeSearchQuery(query)
  if (!normalized) return undefined
  return state.history.find((entry) => entry.normalizedQuery === normalized)
}

export function upsertSearchEntry(
  state: SearchStoreState,
  query: string,
  results: SearchResultItem[],
): { nextState: SearchStoreState; entry: SearchHistoryEntry } {
  const trimmedQuery = query.trim()
  const normalizedQuery = normalizeSearchQuery(trimmedQuery)
  const now = Date.now()
  const existing = state.history.find((item) => item.normalizedQuery === normalizedQuery)

  const entry: SearchHistoryEntry = {
    id: existing?.id ?? `search-${now}-${Math.random().toString(36).slice(2, 8)}`,
    query: trimmedQuery,
    normalizedQuery,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    results,
  }

  const remaining = state.history.filter((item) => item.normalizedQuery !== normalizedQuery)
  const nextState: SearchStoreState = {
    history: [entry, ...remaining].slice(0, MAX_HISTORY_ENTRIES),
  }

  return { nextState, entry }
}

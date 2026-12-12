import { useCallback, useEffect, useRef, useState } from 'react'
import { OsIcon } from '../../components/icons/OsIcons'
import { subscribeToStoredValue } from '../../storage/indexedDb'
import {
  clearSearchHistory,
  findCachedSearch,
  loadSearchHistory,
  saveSearchHistory,
  SEARCH_HISTORY_KEY,
  upsertSearchEntry,
} from './searchStorage'
import { searchWithTavily } from './tavilyService'
import type { SearchHistoryEntry, SearchResultItem, SearchStoreState } from './types'

function resolveDirectUrl(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed || /\s/.test(trimmed)) {
    return null
  }

  const hasProtocol = /^https?:\/\//i.test(trimmed)
  const looksLikeDomain =
    /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+([/:?#].*)?$/.test(trimmed) ||
    /^localhost(:\d+)?([/:?#].*)?$/i.test(trimmed)

  if (!hasProtocol && !looksLikeDomain) {
    return null
  }

  const candidate = hasProtocol ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(candidate)
    if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname) {
      return parsed.href
    }
  } catch {
    return null
  }
  return null
}

function formatDisplayDate(rawDate: string | null): string | null {
  if (!rawDate) return null
  const parsed = new Date(rawDate)
  if (Number.isNaN(parsed.getTime())) {
    return rawDate
  }
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function formatHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export function SearchApp() {
  const [query, setQuery] = useState('')
  const [store, setStore] = useState<SearchStoreState>({ history: [] })
  const [activeEntry, setActiveEntry] = useState<SearchHistoryEntry | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [usedCache, setUsedCache] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    const syncHistory = () => {
      void loadSearchHistory().then((loaded) => {
        if (active) {
          setStore(loaded)
        }
      })
    }

    syncHistory()
    const unsubscribe = subscribeToStoredValue(SEARCH_HISTORY_KEY, syncHistory)
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const runSearch = useCallback(
    async (rawQuery: string, forceRefresh = false) => {
      const trimmed = rawQuery.trim()
      if (!trimmed) return

      const directUrl = resolveDirectUrl(trimmed)
      if (directUrl) {
        setError(null)
        window.open(directUrl, '_blank', 'noopener,noreferrer')
        return
      }

      setQuery(trimmed)
      setError(null)

      if (!forceRefresh) {
        const cached = findCachedSearch(store, trimmed)
        if (cached) {
          setActiveEntry(cached)
          setUsedCache(true)
          return
        }
      }

      setLoading(true)
      setUsedCache(false)
      try {
        const results: SearchResultItem[] = await searchWithTavily(trimmed)
        const { nextState, entry } = upsertSearchEntry(store, trimmed, results)
        setStore(nextState)
        saveSearchHistory(nextState)
        setActiveEntry(entry)
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Failed to fetch search results.'
        setError(message)
      } finally {
        setLoading(false)
      }
    },
    [store],
  )

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    void runSearch(query)
  }

  const handleOpenHistory = (entry: SearchHistoryEntry) => {
    setQuery(entry.query)
    setError(null)
    setActiveEntry(entry)
    setUsedCache(true)
  }

  const handleClearHistory = () => {
    const empty = clearSearchHistory()
    setStore(empty)
    setActiveEntry(null)
    setUsedCache(false)
    setError(null)
  }

  const handleResetHome = () => {
    setActiveEntry(null)
    setError(null)
    setUsedCache(false)
    setQuery('')
    inputRef.current?.focus()
  }

  const showResultsView = activeEntry !== null || loading || error !== null

  return (
    <div className="flex h-full flex-col bg-slate-950/40 text-slate-100 select-text">
      {!showResultsView ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-8">
          <div className="mb-6 text-center">
            <div className="inline-flex items-center gap-2.5 text-3xl font-semibold tracking-tight">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-teal-400/30 bg-teal-500/15 text-teal-300">
                <OsIcon name="search" className="h-5 w-5" />
              </span>
              <span>
                Nex<span className="text-teal-400">Search</span>
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-400">
              Powered by Tavily Web Search
            </p>
          </div>

          <form onSubmit={handleSubmit} className="w-full max-w-xl">
            <div className="flex items-center gap-2 rounded-full border border-white/15 bg-white/8 px-4 py-2.5 shadow-lg transition focus-within:border-teal-400/60 focus-within:bg-white/10">
              <OsIcon name="search" className="h-4 w-4 shrink-0 text-slate-400" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search the web..."
                autoFocus
                className="w-full bg-transparent text-sm text-slate-100 placeholder-slate-400 outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="rounded-full px-2 py-0.5 text-xs text-slate-400 hover:bg-white/10 hover:text-slate-200"
                >
                  Clear
                </button>
              )}
              <button
                type="submit"
                disabled={!query.trim()}
                className="rounded-full bg-teal-500 px-4 py-1.5 text-xs font-medium text-slate-950 transition hover:bg-teal-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Search
              </button>
            </div>
          </form>

          {store.history.length > 0 && (
            <div className="mt-8 w-full max-w-xl">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Recent Searches
                </span>
                <button
                  type="button"
                  onClick={handleClearHistory}
                  className="text-xs text-rose-300/90 transition hover:text-rose-200"
                >
                  Clear history
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {store.history.slice(0, 10).map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => handleOpenHistory(entry)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 transition hover:border-teal-400/40 hover:bg-white/10"
                  >
                    <OsIcon name="search" className="h-3 w-3 text-slate-400" />
                    <span className="max-w-[200px] truncate">{entry.query}</span>
                    <span className="text-[10px] text-slate-400">({entry.results.length})</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 border-b border-white/10 bg-slate-900/60 px-4 py-3">
            <button
              type="button"
              onClick={handleResetHome}
              className="flex items-center gap-1.5 text-sm font-semibold tracking-tight text-slate-100 hover:text-teal-300"
              title="Back to Search Home"
            >
              <OsIcon name="search" className="h-4 w-4 text-teal-400" />
              <span>NexSearch</span>
            </button>

            <form onSubmit={handleSubmit} className="flex min-w-[220px] flex-1 items-center gap-2">
              <div className="flex flex-1 items-center gap-2 rounded-full border border-white/15 bg-white/8 px-3.5 py-1.5 focus-within:border-teal-400/60">
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search the web..."
                  className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-400 outline-none"
                />
                <button
                  type="submit"
                  disabled={!query.trim() || loading}
                  className="rounded-full bg-teal-500 px-3 py-1 text-[11px] font-medium text-slate-950 transition hover:bg-teal-400 disabled:opacity-40"
                >
                  Search
                </button>
              </div>
            </form>

            {activeEntry && !loading && (
              <button
                type="button"
                onClick={() => void runSearch(activeEntry.query, true)}
                className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-slate-300 transition hover:bg-white/10"
                title="Fetch fresh results from Tavily"
              >
                Refresh
              </button>
            )}

            {store.history.length > 0 && (
              <button
                type="button"
                onClick={handleClearHistory}
                className="rounded-lg border border-rose-400/20 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200 transition hover:bg-rose-500/20"
              >
                Clear History
              </button>
            )}
          </div>

          <div className="flex min-h-0 flex-1">
            {store.history.length > 0 && (
              <aside className="hidden w-56 shrink-0 flex-col border-r border-white/10 bg-slate-950/30 p-3 sm:flex">
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  History
                </div>
                <div className="flex-1 space-y-1 overflow-y-auto pr-1">
                  {store.history.map((entry) => {
                    const isCurrent = activeEntry?.id === entry.id
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => handleOpenHistory(entry)}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                          isCurrent
                            ? 'bg-teal-500/20 text-teal-200'
                            : 'text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        <span className="truncate">{entry.query}</span>
                        <span className="ml-2 shrink-0 text-[10px] text-slate-400">
                          {entry.results.length}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </aside>
            )}

            <main className="flex-1 overflow-y-auto px-5 py-4">
              {loading && (
                <div className="space-y-4">
                  <div className="text-xs text-slate-400">Searching Tavily for "{query}"...</div>
                  {[0, 1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="animate-pulse rounded-xl border border-white/10 bg-white/5 p-4"
                    >
                      <div className="mb-2 h-3 w-40 rounded bg-white/10" />
                      <div className="mb-2 h-4 w-3/4 rounded bg-white/15" />
                      <div className="h-3 w-full rounded bg-white/10" />
                    </div>
                  ))}
                </div>
              )}

              {!loading && error && (
                <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-4 text-xs text-rose-200">
                  <div className="font-semibold">Search Error</div>
                  <p className="mt-1 text-rose-200/90">{error}</p>
                </div>
              )}

              {!loading && !error && activeEntry && (
                <div>
                  <div className="mb-4 flex items-center justify-between text-xs text-slate-400">
                    <span>
                      {activeEntry.results.length} result{activeEntry.results.length === 1 ? '' : 's'} for{' '}
                      <span className="font-medium text-slate-200">"{activeEntry.query}"</span>
                    </span>
                    {usedCache && (
                      <span className="rounded-full border border-teal-400/25 bg-teal-500/10 px-2 py-0.5 text-[10px] text-teal-300">
                        Loaded from history
                      </span>
                    )}
                  </div>

                  {activeEntry.results.length === 0 ? (
                    <div className="rounded-xl border border-white/10 bg-white/5 p-6 text-center text-xs text-slate-400">
                      No results found for "{activeEntry.query}". Try a different search query.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {activeEntry.results.map((item) => {
                        const formattedDate = formatDisplayDate(item.publishedDate)
                        return (
                          <article
                            key={item.id}
                            className="rounded-xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-white/20 hover:bg-white/[0.05]"
                          >
                            <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                              <span className="font-medium text-teal-300/90">
                                {formatHostname(item.url)}
                              </span>
                              <span>•</span>
                              <span className="truncate">{item.url}</span>
                              {formattedDate && (
                                <>
                                  <span>•</span>
                                  <span className="text-slate-300">{formattedDate}</span>
                                </>
                              )}
                            </div>

                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-block text-sm font-medium text-sky-300 hover:underline"
                            >
                              {item.title}
                            </a>

                            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                              {item.description}
                            </p>
                          </article>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </main>
          </div>
        </>
      )}
    </div>
  )
}

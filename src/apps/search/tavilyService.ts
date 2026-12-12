import type { SearchResultItem, TavilyApiResponse, TavilyApiResult } from './types'

const TAVILY_SEARCH_ENDPOINT = 'https://api.tavily.com/search'

function getTavilyApiKey(): string {
  const key = import.meta.env.TAVILY_API_KEY
  return typeof key === 'string' ? key.trim() : ''
}

function normalizeResult(item: TavilyApiResult, index: number): SearchResultItem | null {
  const url = typeof item.url === 'string' ? item.url.trim() : ''
  if (!url) {
    return null
  }

  const title =
    typeof item.title === 'string' && item.title.trim().length > 0
      ? item.title.trim()
      : url

  const description =
    typeof item.content === 'string' && item.content.trim().length > 0
      ? item.content.trim()
      : 'No description available for this result.'

  const publishedDate =
    typeof item.published_date === 'string' && item.published_date.trim().length > 0
      ? item.published_date.trim()
      : null

  return {
    id: `${index}-${url}`,
    title,
    url,
    description,
    publishedDate,
    score: typeof item.score === 'number' ? item.score : undefined,
  }
}

export async function searchWithTavily(query: string): Promise<SearchResultItem[]> {
  const trimmedQuery = query.trim()
  if (!trimmedQuery) {
    return []
  }

  const apiKey = getTavilyApiKey()
  if (!apiKey) {
    throw new Error('Tavily API key is missing. Add TAVILY_API_KEY to your .env file.')
  }

  const response = await fetch(TAVILY_SEARCH_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      api_key: apiKey,
      query: trimmedQuery,
      search_depth: 'basic',
      max_results: 10,
      include_answer: false,
      include_raw_content: false,
    }),
  })

  if (!response.ok) {
    let detail = `Tavily search failed (${response.status})`
    try {
      const errBody = (await response.json()) as { detail?: string; error?: string; message?: string }
      const msg = errBody.detail ?? errBody.error ?? errBody.message
      if (typeof msg === 'string' && msg.trim()) {
        detail = msg.trim()
      }
    } catch {
      // Ignore JSON parse errors on error responses
    }
    throw new Error(detail)
  }

  const data = (await response.json()) as TavilyApiResponse
  const rawResults = Array.isArray(data.results) ? data.results : []

  return rawResults
    .map((item, index) => normalizeResult(item, index))
    .filter((item): item is SearchResultItem => item !== null)
}

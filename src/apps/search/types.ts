export interface TavilyApiResult {
  title?: string
  url?: string
  content?: string
  raw_content?: string | null
  score?: number
  published_date?: string | null
}

export interface TavilyApiResponse {
  query?: string
  answer?: string | null
  results?: TavilyApiResult[]
  response_time?: number
}

export interface SearchResultItem {
  id: string
  title: string
  url: string
  description: string
  publishedDate: string | null
  score?: number
}

export interface SearchHistoryEntry {
  id: string
  query: string
  normalizedQuery: string
  createdAt: number
  updatedAt: number
  results: SearchResultItem[]
}

export interface SearchStoreState {
  history: SearchHistoryEntry[]
}

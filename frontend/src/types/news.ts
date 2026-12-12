// News from the RSS feeds (GET /api/news).

// News from the RSS feeds (GET /api/news)
export interface NewsItem {
  id: number
  title: string
  summary: string
  url: string | null
  source_name: string
  lang: 'en' | 'ar'
  published_at: string
}

// 'published' = on the site, 'draft' = hidden by the admin
export type NewsStatus = 'draft' | 'published'

// What the admin sees (GET /api/news/admin)
export interface AdminNewsItem extends NewsItem {
  status: NewsStatus
  country_codes: string[] // the countries the item is about, e.g. ['YE', 'SA'] ([] = none found)
}
